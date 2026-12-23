import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import {
  CANCELLABLE_STATUSES,
  CONFIRMATION_TTL_MS,
  HARD_ORDER_CAP_INR,
  ORDER_LIFECYCLE,
  normalizeAllergen,
  normalizeDiet,
} from "../config/constants.ts";
import {
  checkAllergens,
  computeOrderTotals,
  estimateEta,
  isDietCompatible,
  sanitizeUntrustedText,
  validateBudget,
  validateDishAgainstProfile,
} from "../config/safety.ts";
import type {
  CartItem,
  CartSummary,
  DietType,
  Dish,
  GroupCart,
  Order,
  OrderConfirmation,
  OrderStatus,
  Restaurant,
  SpiceLevel,
  UserProfile,
} from "../config/types.ts";
import { db, type DbClient } from "./db.ts";
import { createNotification } from "./services/settings-service.ts";

export class CommerceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, code = "COMMERCE_ERROR", details?: unknown) {
    super(message);
    this.name = "CommerceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

// Pub/Sub emitter for real-time SSE order lifecycle updates
export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

function emitOrderUpdate(order: Order): void {
  orderEvents.emit(`order:${order.userId}`, order);
  orderEvents.emit(`order_id:${order.orderId}`, order);
}

function getSafeRestaurantForOutput(r: Restaurant, userCity: string) {
  const { sanitized, flagged } = sanitizeUntrustedText(r.description);
  const eta = estimateEta(r, userCity);
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    cuisine: r.cuisine,
    city: r.city,
    area: r.area,
    rating: r.rating,
    reviewCount: r.reviewCount,
    isOpen: r.isOpen,
    openingHours: r.openingHours,
    avgPrepTimeMin: r.avgPrepTimeMin,
    deliveryBaseFee: r.deliveryBaseFee,
    minOrder: r.minOrder,
    description: sanitized,
    pureVeg: r.pureVeg,
    jainFriendly: r.jainFriendly,
    priceBand: r.priceBand ?? 2,
    imageCategory: r.imageCategory,
    eta,
    untrustedContentSanitized: flagged,
  };
}

function computeCartHash(
  userId: string,
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>
): string {
  const normalized = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPrice}`)
    .join("|");
  return crypto
    .createHash("sha256")
    .update(`${userId}::${restaurantId}::${normalized}`)
    .digest("hex")
    .slice(0, 24);
}

export async function searchRestaurants(
  user: UserProfile,
  params: {
    query?: string;
    city?: string;
    cuisine?: string;
    minRating?: number;
    openOnly?: boolean;
    pureVeg?: boolean;
    jainFriendly?: boolean;
    priceBand?: number;
    limit?: number;
  } = {}
) {
  const city = params.city?.trim() || user.city;
  const query = params.query?.trim().toLowerCase() || "";
  const cuisine = params.cuisine?.trim().toLowerCase() || "";
  const minRating = Number(params.minRating) || 0;
  const openOnly = params.openOnly ?? false;
  const limit = Math.min(Math.max(Number(params.limit) || 12, 1), 120);

  const [allRestaurants, allDishes] = await Promise.all([
    db.getAllRestaurants(),
    query ? db.getAllDishes() : Promise.resolve([] as Dish[]),
  ]);

  const dishNamesByRestaurant = new Map<string, string[]>();
  if (query) {
    for (const d of allDishes) {
      const list = dishNamesByRestaurant.get(d.restaurantId) ?? [];
      list.push(d.name.toLowerCase());
      dishNamesByRestaurant.set(d.restaurantId, list);
    }
  }

  const matches = allRestaurants.filter((r) => {
    if (city && city.toLowerCase() !== "all" && r.city.toLowerCase() !== city.toLowerCase()) {
      return false;
    }
    if (openOnly && !r.isOpen) return false;
    if (params.pureVeg && !r.pureVeg) return false;
    if (params.jainFriendly && !r.jainFriendly) return false;
    if (params.priceBand && Number(params.priceBand) > 0 && (r.priceBand ?? 2) !== Number(params.priceBand)) {
      return false;
    }
    if (minRating > 0 && r.rating < minRating) return false;
    if (cuisine) {
      const hasCuisine = r.cuisine.some((c) => c.toLowerCase().includes(cuisine));
      if (!hasCuisine) return false;
    }
    if (query) {
      const restaurantHit =
        r.name.toLowerCase().includes(query) ||
        r.area.toLowerCase().includes(query) ||
        r.cuisine.some((c) => c.toLowerCase().includes(query)) ||
        r.id.toLowerCase() === query;
      const dishHit = (dishNamesByRestaurant.get(r.id) ?? []).some((n) => n.includes(query));
      if (!restaurantHit && !dishHit) return false;
    }
    return true;
  });

  // Prioritize open restaurants, then rating desc
  matches.sort((a, b) => {
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    return b.rating - a.rating;
  });

  return {
    totalMatches: matches.length,
    cityFilter: city,
    restaurants: matches.slice(0, limit).map((r) => getSafeRestaurantForOutput(r, user.city)),
  };
}

export async function getMenu(
  user: UserProfile,
  params: {
    restaurantId?: string;
    query?: string;
    diet?: string;
    spiceLevel?: SpiceLevel;
    maxPrice?: number;
    excludeAllergens?: string[];
    includeBlocked?: boolean;
    availableOnly?: boolean;
    limit?: number;
  }
) {
  const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
  const query = params.query?.trim().toLowerCase() || "";
  const effectiveDiet: DietType = normalizeDiet(params.diet) ?? user.diet;
  const maxPrice = params.maxPrice !== undefined ? Number(params.maxPrice) : undefined;
  const mergedAllergens = Array.from(
    new Set([
      ...user.allergens.map(normalizeAllergen),
      ...(params.excludeAllergens ?? []).map(normalizeAllergen),
    ])
  ).filter(Boolean);

  let restaurant: Restaurant | undefined;
  let pool: Dish[];
  const restaurantMap = new Map<string, Restaurant>();

  if (params.restaurantId) {
    restaurant = await db.getRestaurantById(params.restaurantId);
    if (!restaurant) {
      throw new CommerceError(
        `Restaurant '${params.restaurantId}' not found.`,
        404,
        "RESTAURANT_NOT_FOUND"
      );
    }
    restaurantMap.set(restaurant.id, restaurant);
    pool = await db.getDishesByRestaurant(restaurant.id);
  } else {
    const [allRestaurants, allDishes] = await Promise.all([
      db.getAllRestaurants(),
      db.getAllDishes(),
    ]);
    const cityRestIds = new Set<string>();
    for (const r of allRestaurants) {
      restaurantMap.set(r.id, r);
      if (r.city.toLowerCase() === user.city.toLowerCase()) {
        cityRestIds.add(r.id);
      }
    }
    pool = allDishes.filter((d) => cityRestIds.has(d.restaurantId));
  }

  const results: Array<{
    id: string;
    restaurantId: string;
    restaurantName: string;
    restaurantRating?: number;
    restaurantIsOpen: boolean;
    name: string;
    description: string;
    category: string;
    cuisine: string;
    price: number;
    diet: Dish["diet"];
    vegType?: Dish["vegType"];
    isJainCompatible: boolean;
    spiceLevel: SpiceLevel;
    spiceLevelNum?: number;
    rating?: number;
    allergens: string[] | null;
    allergenInfoStatus: "known" | "missing";
    ingredients: string[];
    prepTimeMin: number;
    available: boolean;
    calories?: number;
    imageCategory: Dish["imageCategory"];
    safeForUser: boolean;
    safetyIssues: string[];
  }> = [];

  let filteredOutBySafety = 0;

  for (const d of pool) {
    if (params.availableOnly && !d.available) continue;
    if (maxPrice !== undefined && Number.isFinite(maxPrice) && d.price > maxPrice) continue;
    if (params.spiceLevel && d.spiceLevel !== params.spiceLevel) continue;
    if (query) {
      const hit =
        d.name.toLowerCase().includes(query) ||
        d.category.toLowerCase().includes(query) ||
        d.cuisine.toLowerCase().includes(query) ||
        d.ingredients.some((ing) => ing.toLowerCase().includes(query));
      if (!hit) continue;
    }

    const dietCheck = isDietCompatible(effectiveDiet, d);
    const allergenCheck = checkAllergens(mergedAllergens, d);
    const safetyIssues: string[] = [];
    if (!dietCheck.allowed && dietCheck.reason) safetyIssues.push(dietCheck.reason);
    if (!allergenCheck.safe && allergenCheck.reason) safetyIssues.push(allergenCheck.reason);

    const safeForUser = safetyIssues.length === 0;
    if (!safeForUser && !params.includeBlocked) {
      filteredOutBySafety++;
      continue;
    }

    const rest = restaurant ?? restaurantMap.get(d.restaurantId);
    const { sanitized } = sanitizeUntrustedText(d.description);

    results.push({
      id: d.id,
      restaurantId: d.restaurantId,
      restaurantName: rest?.name ?? d.restaurantId,
      restaurantRating: rest?.rating,
      restaurantIsOpen: rest?.isOpen ?? false,
      name: d.name,
      description: sanitized,
      category: d.category,
      cuisine: d.cuisine,
      price: d.price,
      diet: d.diet,
      vegType: d.vegType,
      isJainCompatible: d.isJainCompatible,
      spiceLevel: d.spiceLevel,
      spiceLevelNum: d.spiceLevelNum,
      rating: d.rating,
      allergens: d.allergens,
      allergenInfoStatus: d.allergens === null ? "missing" : "known",
      ingredients: d.ingredients,
      prepTimeMin: d.prepTimeMin,
      available: d.available,
      calories: d.calories,
      imageCategory: d.imageCategory,
      safeForUser,
      safetyIssues,
    });
  }

  return {
    restaurant: restaurant ? getSafeRestaurantForOutput(restaurant, user.city) : null,
    appliedProfileFilters: {
      diet: effectiveDiet,
      excludedAllergens: mergedAllergens,
      maxPrice: maxPrice ?? null,
    },
    filteredOutBySafety,
    totalReturned: Math.min(results.length, limit),
    totalMatching: results.length,
    dishes: results.slice(0, limit),
  };
}

export async function buildCartSummary(
  user: UserProfile,
  client?: DbClient
): Promise<CartSummary> {
  const storedItems = await db.getCartItems(user.id, client);
  const now = new Date().toISOString();

  if (storedItems.length === 0) {
    return {
      userId: user.id,
      restaurantId: null,
      restaurantName: null,
      restaurantIsOpen: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      taxes: 0,
      packagingFee: 0,
      total: 0,
      budgetLimit: Math.min(user.budget, HARD_ORDER_CAP_INR),
      hardCap: HARD_ORDER_CAP_INR,
      withinUserBudget: true,
      withinHardCap: true,
      etaMinutes: null,
      etaBreakdown: null,
      warnings: [],
      updatedAt: now,
    };
  }

  const restaurantId = storedItems[0].restaurantId;
  const restaurant = await db.getRestaurantById(restaurantId, client);
  const items: CartItem[] = [];
  const warnings: string[] = [];
  let maxPrep = 10;

  for (const si of storedItems) {
    const dish = await db.getDishById(si.dishId, client);
    if (!dish) continue;
    if (!dish.available) {
      warnings.push(`'${dish.name}' is currently out of stock.`);
    }
    const safety = validateDishAgainstProfile(user, dish);
    for (const v of safety.violations) {
      warnings.push(`${dish.name}: ${v}`);
    }
    for (const w of safety.warnings) {
      warnings.push(`${dish.name}: ${w}`);
    }
    maxPrep = Math.max(maxPrep, dish.prepTimeMin);
    items.push({
      dishId: dish.id,
      dishName: dish.name,
      restaurantId: dish.restaurantId,
      restaurantName: restaurant?.name ?? dish.restaurantId,
      unitPrice: dish.price,
      quantity: si.quantity,
      diet: dish.diet,
      isJainCompatible: dish.isJainCompatible,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      prepTimeMin: dish.prepTimeMin,
      lineTotal: dish.price * si.quantity,
      imageCategory: dish.imageCategory,
    });
  }

  const subtotal = items.reduce((acc, i) => acc + i.lineTotal, 0);
  const itemCount = items.reduce((acc, i) => acc + i.quantity, 0);
  const totals = computeOrderTotals(subtotal, restaurant?.deliveryBaseFee ?? 35);
  const budgetCheck = validateBudget(totals.total, user.budget);

  if (restaurant && !restaurant.isOpen) {
    warnings.push(`${restaurant.name} is currently closed and cannot accept orders.`);
  }
  if (!budgetCheck.withinHardCap && budgetCheck.reason) {
    warnings.push(budgetCheck.reason);
  } else if (!budgetCheck.withinUserBudget && budgetCheck.reason) {
    warnings.push(budgetCheck.reason);
  }

  const etaBreakdown = restaurant ? estimateEta(restaurant, user.city, maxPrep) : null;

  return {
    userId: user.id,
    restaurantId: restaurant?.id ?? restaurantId,
    restaurantName: restaurant?.name ?? restaurantId,
    restaurantIsOpen: restaurant?.isOpen ?? false,
    items,
    itemCount,
    subtotal: totals.subtotal,
    deliveryFee: totals.deliveryFee,
    taxes: totals.taxes,
    packagingFee: totals.packagingFee,
    total: totals.total,
    budgetLimit: Math.min(user.budget, HARD_ORDER_CAP_INR),
    hardCap: HARD_ORDER_CAP_INR,
    withinUserBudget: budgetCheck.withinUserBudget,
    withinHardCap: budgetCheck.withinHardCap,
    etaMinutes: etaBreakdown?.totalEtaMin ?? null,
    etaBreakdown,
    warnings,
    updatedAt: storedItems[storedItems.length - 1]?.updatedAt ?? now,
  };
}

export async function addToCart(
  user: UserProfile,
  input: {
    dishId: string;
    quantity?: number;
    replaceExistingCart?: boolean;
  }
): Promise<CartSummary> {
  return db.withTransaction(async (tx) => {
    const qty = Math.round(Number(input.quantity ?? 1));
    if (!Number.isFinite(qty) || qty < 1 || qty > 25) {
      throw new CommerceError("Quantity must be between 1 and 25.", 400, "INVALID_QUANTITY");
    }

    const dish = await db.getDishById(input.dishId, tx);
    if (!dish) {
      throw new CommerceError(`Dish '${input.dishId}' not found.`, 404, "DISH_NOT_FOUND");
    }

    const restaurant = await db.getRestaurantById(dish.restaurantId, tx);
    if (!restaurant) {
      throw new CommerceError("Restaurant for this dish was not found.", 404, "RESTAURANT_NOT_FOUND");
    }
    if (!restaurant.isOpen) {
      throw new CommerceError(
        `${restaurant.name} is currently closed (${restaurant.openingHours}) and cannot accept orders.`,
        409,
        "RESTAURANT_CLOSED"
      );
    }
    if (!dish.available) {
      throw new CommerceError(`'${dish.name}' is currently unavailable.`, 409, "DISH_UNAVAILABLE");
    }

    const safety = validateDishAgainstProfile(user, dish);
    if (!safety.allowed) {
      throw new CommerceError(
        `Safety check blocked '${dish.name}': ${safety.violations.join(" ")}`,
        422,
        "SAFETY_VIOLATION",
        { violations: safety.violations, dishId: dish.id, dishName: dish.name }
      );
    }

    let current = await db.getCartItems(user.id, tx);
    if (current.length > 0 && current[0].restaurantId !== dish.restaurantId) {
      if (input.replaceExistingCart) {
        current = [];
      } else {
        const existingRest = await db.getRestaurantById(current[0].restaurantId, tx);
        throw new CommerceError(
          `Your cart currently contains items from '${existingRest?.name ?? current[0].restaurantId}'. Clear your cart or pass replaceExistingCart: true to switch restaurants.`,
          409,
          "RESTAURANT_MISMATCH"
        );
      }
    }

    const now = new Date().toISOString();
    const existingIdx = current.findIndex((i) => i.dishId === dish.id);
    const nextQty = existingIdx >= 0 ? current[existingIdx].quantity + qty : qty;
    if (nextQty > 25) {
      throw new CommerceError("Maximum 25 units per dish allowed in cart.", 400, "MAX_QTY_EXCEEDED");
    }

    const candidateItems =
      existingIdx >= 0
        ? current.map((i, idx) =>
            idx === existingIdx ? { ...i, quantity: nextQty, updatedAt: now } : i
          )
        : [
            ...current,
            { dishId: dish.id, restaurantId: dish.restaurantId, quantity: qty, updatedAt: now },
          ];

    let candidateSubtotal = 0;
    for (const ci of candidateItems) {
      const d = ci.dishId === dish.id ? dish : await db.getDishById(ci.dishId, tx);
      if (d) candidateSubtotal += d.price * ci.quantity;
    }

    const candidateTotals = computeOrderTotals(candidateSubtotal, restaurant.deliveryBaseFee);
    if (candidateTotals.total > HARD_ORDER_CAP_INR) {
      throw new CommerceError(
        `Adding this item brings the order total to ₹${candidateTotals.total}, exceeding the ₹${HARD_ORDER_CAP_INR} safety limit.`,
        422,
        "HARD_CAP_EXCEEDED",
        { candidateTotal: candidateTotals.total, hardCap: HARD_ORDER_CAP_INR }
      );
    }

    await db.setCartItems(user.id, candidateItems, tx);
    return buildCartSummary(user, tx);
  });
}

export async function updateCartItemQuantity(
  user: UserProfile,
  dishId: string,
  quantity: number
): Promise<CartSummary> {
  return db.withTransaction(async (tx) => {
    const qty = Math.round(Number(quantity));
    if (!Number.isFinite(qty) || qty < 0 || qty > 25) {
      throw new CommerceError("Quantity must be between 0 and 25.", 400, "INVALID_QUANTITY");
    }

    const current = await db.getCartItems(user.id, tx);
    if (qty === 0) {
      await db.setCartItems(
        user.id,
        current.filter((i) => i.dishId !== dishId),
        tx
      );
      return buildCartSummary(user, tx);
    }

    const existing = current.find((i) => i.dishId === dishId);
    if (!existing) {
      throw new CommerceError("Item not found in your cart.", 404, "ITEM_NOT_IN_CART");
    }

    const restaurant = await db.getRestaurantById(existing.restaurantId, tx);
    const updated = current.map((i) =>
      i.dishId === dishId ? { ...i, quantity: qty, updatedAt: new Date().toISOString() } : i
    );
    let subtotal = 0;
    for (const ci of updated) {
      const d = await db.getDishById(ci.dishId, tx);
      if (d) subtotal += d.price * ci.quantity;
    }
    const totals = computeOrderTotals(subtotal, restaurant?.deliveryBaseFee ?? 35);
    if (totals.total > HARD_ORDER_CAP_INR) {
      throw new CommerceError(
        `Updated total ₹${totals.total} exceeds the ₹${HARD_ORDER_CAP_INR} safety cap.`,
        422,
        "HARD_CAP_EXCEEDED"
      );
    }

    await db.setCartItems(user.id, updated, tx);
    return buildCartSummary(user, tx);
  });
}

export async function clearCart(user: UserProfile): Promise<CartSummary> {
  return db.withTransaction(async (tx) => {
    await db.setCartItems(user.id, [], tx);
    return buildCartSummary(user, tx);
  });
}

/**
 * STEP 1 OF TWO-STEP ORDER CONFIRMATION: preview_order
 */
export async function previewOrder(
  user: UserProfile,
  options: { deliveryAddress?: string; overrideBudget?: number } = {},
  txClient?: DbClient
): Promise<OrderConfirmation> {
  const run = async (tx: DbClient): Promise<OrderConfirmation> => {
    const cart = await buildCartSummary(user, tx);
    if (cart.items.length === 0 || !cart.restaurantId) {
      throw new CommerceError(
        "Your cart is empty. Add dishes before previewing an order.",
        400,
        "EMPTY_CART"
      );
    }

    const restaurant = await db.getRestaurantById(cart.restaurantId, tx);
    if (!restaurant) {
      throw new CommerceError("Selected restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
    }
    if (!restaurant.isOpen) {
      throw new CommerceError(
        `${restaurant.name} is currently closed and cannot accept orders.`,
        409,
        "RESTAURANT_CLOSED"
      );
    }

    const safetyErrors: string[] = [];
    for (const item of cart.items) {
      const dish = await db.getDishById(item.dishId, tx);
      if (!dish || !dish.available) {
        safetyErrors.push(`'${item.dishName}' is no longer available.`);
        continue;
      }
      const check = validateDishAgainstProfile(user, dish);
      if (!check.allowed) {
        safetyErrors.push(`'${dish.name}': ${check.violations.join(" ")}`);
      }
    }
    if (safetyErrors.length > 0) {
      throw new CommerceError(
        `Order preview failed safety checks: ${safetyErrors.join(" | ")}`,
        422,
        "SAFETY_VIOLATION",
        { safetyErrors }
      );
    }

    const budgetToCheck =
      options.overrideBudget !== undefined && Number.isFinite(Number(options.overrideBudget))
        ? Math.min(Number(options.overrideBudget), HARD_ORDER_CAP_INR)
        : user.budget;
    const budgetCheck = validateBudget(cart.total, budgetToCheck);
    if (!budgetCheck.withinHardCap || !budgetCheck.withinUserBudget) {
      throw new CommerceError(
        budgetCheck.reason ?? "Order exceeds budget limit.",
        422,
        "BUDGET_EXCEEDED",
        { total: cart.total, budgetLimit: budgetToCheck, hardCap: HARD_ORDER_CAP_INR }
      );
    }

    const nowMs = Date.now();
    const confirmationId = `CNF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    const deliveryAddress =
      options.deliveryAddress?.trim() || user.address || `${user.city} Central`;
    const etaBreakdown = estimateEta(
      restaurant,
      user.city,
      Math.max(...cart.items.map((i) => i.prepTimeMin))
    );

    const confirmation: OrderConfirmation = {
      confirmationId,
      userId: user.id,
      cartHash: computeCartHash(user.id, restaurant.id, cart.items),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      items: cart.items,
      subtotal: cart.subtotal,
      deliveryFee: cart.deliveryFee,
      taxes: cart.taxes,
      packagingFee: cart.packagingFee,
      total: cart.total,
      deliveryAddress,
      city: user.city,
      etaMinutes: etaBreakdown.totalEtaMin,
      etaBreakdown,
      warnings: cart.warnings,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CONFIRMATION_TTL_MS).toISOString(),
      used: false,
    };

    await db.putConfirmation(confirmation, tx);
    return confirmation;
  };

  if (txClient) return run(txClient);
  return db.withTransaction(run);
}

/**
 * STEP 2 OF TWO-STEP ORDER CONFIRMATION: place_order
 * Uses atomic DB UPDATE ... WHERE used = false inside a PostgreSQL transaction.
 */
export async function placeOrder(
  user: UserProfile,
  input: { confirmationId: string }
): Promise<Order> {
  return db.withTransaction(async (tx) => {
    const confId = (input.confirmationId ?? "").trim();
    if (!confId) {
      throw new CommerceError(
        "A valid confirmationId from preview_order is required before placing an order.",
        400,
        "CONFIRMATION_REQUIRED"
      );
    }

    const confirmation = await db.getConfirmation(confId, tx);
    if (!confirmation) {
      throw new CommerceError(
        `Confirmation ID '${confId}' is invalid or was not generated by preview_order.`,
        400,
        "INVALID_CONFIRMATION"
      );
    }
    if (confirmation.userId !== user.id) {
      throw new CommerceError(
        "Unauthorized: confirmation ID belongs to a different user.",
        403,
        "FORBIDDEN_CONFIRMATION"
      );
    }
    if (confirmation.used) {
      throw new CommerceError(
        "This confirmation ID has already been used to place an order (duplicate prevented).",
        409,
        "CONFIRMATION_ALREADY_USED"
      );
    }
    if (Date.now() > new Date(confirmation.expiresAt).getTime()) {
      throw new CommerceError(
        "Confirmation ID has expired. Please run preview_order again.",
        410,
        "CONFIRMATION_EXPIRED"
      );
    }

    const liveCart = await buildCartSummary(user, tx);
    if (liveCart.items.length === 0 || !liveCart.restaurantId) {
      throw new CommerceError("Cart is empty; cannot complete order.", 400, "EMPTY_CART");
    }
    const liveHash = computeCartHash(user.id, liveCart.restaurantId, liveCart.items);
    if (liveHash !== confirmation.cartHash) {
      throw new CommerceError(
        "Cart contents or prices changed after preview. Please run preview_order again.",
        409,
        "CART_MODIFIED"
      );
    }

    const restaurant = await db.getRestaurantById(liveCart.restaurantId, tx);
    if (!restaurant || !restaurant.isOpen) {
      throw new CommerceError(
        "Restaurant closed before placement. Order cancelled safely.",
        409,
        "RESTAURANT_CLOSED"
      );
    }
    for (const item of liveCart.items) {
      const dish = await db.getDishById(item.dishId, tx);
      if (!dish || !dish.available) {
        throw new CommerceError(`'${item.dishName}' is no longer available.`, 409, "DISH_UNAVAILABLE");
      }
      const safety = validateDishAgainstProfile(user, dish);
      if (!safety.allowed) {
        throw new CommerceError(
          `Safety revalidation failed for '${dish.name}': ${safety.violations.join(" ")}`,
          422,
          "SAFETY_VIOLATION"
        );
      }
    }
    const budgetCheck = validateBudget(liveCart.total, user.budget);
    if (!budgetCheck.withinHardCap || !budgetCheck.withinUserBudget) {
      throw new CommerceError(
        budgetCheck.reason ?? "Budget revalidation failed.",
        422,
        "BUDGET_EXCEEDED"
      );
    }

    const consumed = await db.consumeConfirmationAtomic(confId, user.id, tx);
    if (!consumed) {
      throw new CommerceError(
        "This confirmation ID has already been used to place an order (duplicate prevented).",
        409,
        "CONFIRMATION_ALREADY_USED"
      );
    }

    const nowIso = new Date().toISOString();
    const orderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const order: Order = {
      orderId,
      userId: user.id,
      confirmationId: confirmation.confirmationId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      items: liveCart.items,
      subtotal: liveCart.subtotal,
      deliveryFee: liveCart.deliveryFee,
      taxes: liveCart.taxes,
      packagingFee: liveCart.packagingFee,
      total: liveCart.total,
      deliveryAddress: confirmation.deliveryAddress,
      city: confirmation.city,
      status: "PLACED",
      etaMinutes: confirmation.etaMinutes,
      etaBreakdown: confirmation.etaBreakdown,
      timeline: [
        {
          status: "PLACED",
          timestamp: nowIso,
          note: "Order placed and verified with confirmation token.",
        },
      ],
      cancellable: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.putOrder(order, tx);
    await db.setCartItems(user.id, [], tx);
    setTimeout(() => emitOrderUpdate(order), 10);
    createNotification(
      user.id,
      "order",
      `Order ${order.orderId} placed`,
      `Your order from ${order.restaurantName} (₹${order.total}) has been placed. Simulated ETA: ${order.etaMinutes} min.`,
      { orderId: order.orderId, status: order.status }
    ).catch(() => {});
    return order;
  });
}

export async function trackOrder(user: UserProfile, orderId?: string): Promise<Order> {
  const targetId = orderId?.trim();
  if (!targetId) {
    const userOrders = await db.getOrdersByUser(user.id);
    if (userOrders.length === 0) {
      throw new CommerceError("You have no orders yet.", 404, "NO_ORDERS");
    }
    return userOrders[0];
  }

  const order = await db.getOrder(targetId);
  if (!order) {
    throw new CommerceError(`Order '${targetId}' not found.`, 404, "ORDER_NOT_FOUND");
  }
  if (order.userId !== user.id) {
    throw new CommerceError(
      "Unauthorized: you can only track your own orders.",
      403,
      "FORBIDDEN_ORDER"
    );
  }
  return order;
}

export async function listOrders(user: UserProfile): Promise<Order[]> {
  return db.getOrdersByUser(user.id);
}

export async function cancelOrder(
  user: UserProfile,
  orderId: string,
  reason?: string
): Promise<Order> {
  return db.withTransaction(async (tx) => {
    const order = await db.getOrder(orderId.trim(), tx);
    if (!order) {
      throw new CommerceError(`Order '${orderId}' not found.`, 404, "ORDER_NOT_FOUND");
    }
    if (order.userId !== user.id) {
      throw new CommerceError(
        "Unauthorized: you can only cancel your own orders.",
        403,
        "FORBIDDEN_ORDER"
      );
    }
    if (order.status === "CANCELLED") {
      throw new CommerceError("Order is already cancelled.", 409, "ALREADY_CANCELLED");
    }
    if (!CANCELLABLE_STATUSES.has(order.status)) {
      throw new CommerceError(
        `Order in status '${order.status}' can no longer be cancelled (allowed only during PLACED or ACCEPTED).`,
        409,
        "CANNOT_CANCEL"
      );
    }

    const nowIso = new Date().toISOString();
    order.status = "CANCELLED";
    order.cancellable = false;
    order.updatedAt = nowIso;
    order.timeline.push({
      status: "CANCELLED",
      timestamp: nowIso,
      note: reason?.trim() || "Cancelled by user.",
    });
    await db.putOrder(order, tx);
    setTimeout(() => emitOrderUpdate(order), 10);
    createNotification(
      user.id,
      "order",
      `Order ${order.orderId} cancelled`,
      `Your order from ${order.restaurantName} has been cancelled.`,
      { orderId: order.orderId, status: order.status }
    ).catch(() => {});
    return order;
  });
}

export async function advanceOrderStatus(user: UserProfile, orderId: string): Promise<Order> {
  return db.withTransaction(async (tx) => {
    const order = await db.getOrder(orderId.trim(), tx);
    if (!order) {
      throw new CommerceError(`Order '${orderId}' not found.`, 404, "ORDER_NOT_FOUND");
    }
    if (order.userId !== user.id) {
      throw new CommerceError(
        "Unauthorized: order belongs to another user.",
        403,
        "FORBIDDEN_ORDER"
      );
    }
    if (order.status === "CANCELLED" || order.status === "DELIVERED") {
      throw new CommerceError(
        `Order is already in terminal state '${order.status}'.`,
        409,
        "TERMINAL_STATUS"
      );
    }

    const idx = ORDER_LIFECYCLE.indexOf(order.status);
    const nextStatus: OrderStatus =
      ORDER_LIFECYCLE[Math.min(idx + 1, ORDER_LIFECYCLE.length - 1)];
    const notes: Record<OrderStatus, string> = {
      PLACED: "Order received by Twiggy Genie.",
      ACCEPTED: "Kitchen accepted your order and queued preparation.",
      PREPARING: "Chefs are actively cooking your dishes.",
      OUT_FOR_DELIVERY: "Delivery partner picked up your order and is en route.",
      DELIVERED: "Delivered safely! Enjoy your meal.",
      CANCELLED: "Order cancelled.",
    };

    const nowIso = new Date().toISOString();
    order.status = nextStatus;
    order.cancellable = CANCELLABLE_STATUSES.has(nextStatus);
    order.updatedAt = nowIso;
    order.etaMinutes =
      nextStatus === "DELIVERED"
        ? 0
        : nextStatus === "OUT_FOR_DELIVERY"
        ? Math.max(5, Math.round(order.etaMinutes * 0.35))
        : nextStatus === "PREPARING"
        ? Math.max(10, Math.round(order.etaMinutes * 0.65))
        : order.etaMinutes;
    order.timeline.push({
      status: nextStatus,
      timestamp: nowIso,
      note: notes[nextStatus],
    });

    await db.putOrder(order, tx);
    setTimeout(() => emitOrderUpdate(order), 10);
    createNotification(
      user.id,
      "order",
      `Order ${order.orderId}: ${nextStatus.replace(/_/g, " ")}`,
      notes[nextStatus],
      { orderId: order.orderId, status: nextStatus }
    ).catch(() => {});
    return order;
  });
}

// ---- Group Ordering ----
export async function createGroupCart(
  user: UserProfile,
  restaurantId: string,
  groupBudget?: number
): Promise<GroupCart> {
  return db.withTransaction(async (tx) => {
    const rest = await db.getRestaurantById(restaurantId, tx);
    if (!rest) throw new CommerceError("Restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
    if (!rest.isOpen) throw new CommerceError("Restaurant is closed.", 409, "RESTAURANT_CLOSED");

    const code = `GRP${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const inviteToken = crypto.randomBytes(12).toString("base64url");
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const normalizedBudget =
      typeof groupBudget === "number" && Number.isFinite(groupBudget) && groupBudget >= 100
        ? Math.min(HARD_ORDER_CAP_INR, Math.round(groupBudget))
        : undefined;

    const gc: GroupCart = {
      code,
      ownerId: user.id,
      ownerName: user.name,
      restaurantId: rest.id,
      restaurantName: rest.name,
      items: [],
      participants: [user.name],
      participantProfiles: [
        {
          userId: user.id,
          name: user.name,
          diet: user.diet,
          allergens: [...user.allergens],
        },
      ],
      subtotal: 0,
      deliveryFee: 0,
      taxes: 0,
      total: 0,
      groupBudget: normalizedBudget,
      inviteToken,
      expiresAt,
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
    };
    await db.putGroupCart(gc, tx);
    createNotification(
      user.id,
      "group",
      `Group room ${code} created`,
      `Share invite code ${code} with friends to order from ${rest.name}.`,
      { code, restaurantName: rest.name }
    ).catch(() => {});
    return gc;
  });
}

export async function addGroupCartItem(
  user: UserProfile,
  code: string,
  dishId: string,
  quantity = 1,
  participantName?: string
): Promise<GroupCart> {
  return db.withTransaction(async (tx) => {
    const gc = await db.getGroupCart(code, tx);
    if (!gc) throw new CommerceError("Group cart code not found.", 404, "GROUP_NOT_FOUND");
    if (gc.status !== "OPEN") {
      throw new CommerceError("This group cart has already been ordered.", 409, "GROUP_CLOSED");
    }
    if (gc.expiresAt && Date.now() > new Date(gc.expiresAt).getTime()) {
      throw new CommerceError("This group cart invite link has expired.", 410, "GROUP_EXPIRED");
    }

    const rest = await db.getRestaurantById(gc.restaurantId, tx);
    if (!rest || !rest.isOpen) {
      throw new CommerceError(
        "This restaurant is currently closed and cannot accept new group items.",
        409,
        "RESTAURANT_CLOSED"
      );
    }
    const dish = await db.getDishById(dishId, tx);
    if (!dish || dish.restaurantId !== gc.restaurantId) {
      throw new CommerceError(
        "Dish does not belong to this group cart's restaurant.",
        400,
        "INVALID_DISH"
      );
    }
    if (!dish.available) {
      throw new CommerceError(
        `'${dish.name}' is currently out of stock.`,
        409,
        "DISH_UNAVAILABLE"
      );
    }
    const safety = validateDishAgainstProfile(user, dish);
    if (!safety.allowed) {
      throw new CommerceError(
        `Blocked by your dietary/allergen profile: ${safety.violations.join(" ")}`,
        422,
        "SAFETY_VIOLATION"
      );
    }

    const qty = Math.min(Math.max(Math.round(quantity), 1), 10);
    const name = participantName?.trim() || user.name;
    const now = new Date().toISOString();
    gc.items.push({
      participantName: name,
      participantId: user.id,
      dishId: dish.id,
      dishName: dish.name,
      unitPrice: dish.price,
      quantity: qty,
      lineTotal: dish.price * qty,
      addedAt: now,
    });
    if (!gc.participants.includes(name)) gc.participants.push(name);
    const profiles = Array.isArray(gc.participantProfiles) ? [...gc.participantProfiles] : [];
    const existingIdx = profiles.findIndex((p) => p.userId === user.id);
    const snapshot = {
      userId: user.id,
      name,
      diet: user.diet,
      allergens: [...user.allergens],
    };
    if (existingIdx >= 0) {
      profiles[existingIdx] = snapshot;
    } else {
      profiles.push(snapshot);
    }
    gc.participantProfiles = profiles;

    const totals = computeOrderTotals(
      gc.items.reduce((s, i) => s + i.lineTotal, 0),
      rest.deliveryBaseFee
    );
    if (totals.total > HARD_ORDER_CAP_INR) {
      throw new CommerceError(
        `Group order total ₹${totals.total} exceeds platform hard cap of ₹${HARD_ORDER_CAP_INR}.`,
        422,
        "HARD_CAP_EXCEEDED"
      );
    }

    gc.subtotal = totals.subtotal;
    gc.deliveryFee = totals.deliveryFee;
    gc.taxes = totals.taxes;
    gc.total = totals.total;
    gc.updatedAt = now;
    await db.putGroupCart(gc, tx);
    return gc;
  });
}

export async function checkoutGroupCart(
  user: UserProfile,
  code: string
): Promise<OrderConfirmation> {
  return db.withTransaction(async (tx) => {
    const gc = await db.getGroupCart(code, tx);
    if (!gc) throw new CommerceError("Group cart not found.", 404, "GROUP_NOT_FOUND");
    if (gc.ownerId !== user.id) {
      throw new CommerceError("Only the group host can initiate checkout.", 403, "FORBIDDEN");
    }
    if (gc.status !== "OPEN") {
      throw new CommerceError("This group cart has already been ordered.", 409, "GROUP_CLOSED");
    }
    if (gc.expiresAt && Date.now() > new Date(gc.expiresAt).getTime()) {
      throw new CommerceError("This group cart invite link has expired.", 410, "GROUP_EXPIRED");
    }
    if (gc.items.length === 0) {
      throw new CommerceError("Group cart has no items.", 400, "EMPTY_GROUP_CART");
    }

    const merged = new Map<string, number>();
    for (const item of gc.items) {
      merged.set(item.dishId, (merged.get(item.dishId) ?? 0) + item.quantity);
    }
    const now = new Date().toISOString();
    await db.setCartItems(
      user.id,
      Array.from(merged.entries()).map(([dishId, quantity]) => ({
        dishId,
        restaurantId: gc.restaurantId,
        quantity,
        updatedAt: now,
      })),
      tx
    );
    gc.status = "ORDERED";
    gc.updatedAt = now;
    await db.putGroupCart(gc, tx);
    return previewOrder(user, { overrideBudget: HARD_ORDER_CAP_INR }, tx);
  });
}

// ---- Context-aware Time-of-Day & Weather Recommendations ----
export async function getContextRecommendations(user: UserProfile) {
  const hour = new Date().getHours();
  let mealPeriod = "Lunch";
  let weatherHint = "Warm afternoon — light, cooling dishes fit nicely.";
  let preferredCategories: string[] = ["Biryani", "Mains", "Combos", "Rice"];

  if (hour >= 6 && hour < 11) {
    mealPeriod = "Breakfast";
    weatherHint = "Fresh morning — crisp dosas, idlis, and filter coffee.";
    preferredCategories = ["Breakfast", "Dosas", "Beverages"];
  } else if (hour >= 15 && hour < 18) {
    mealPeriod = "Evening Snacks";
    weatherHint = "Breezy tea-time — tangy chaat, rolls, and warm chai.";
    preferredCategories = ["Chaat", "Snacks", "Dim Sum", "Beverages"];
  } else if (hour >= 18 || hour < 6) {
    mealPeriod = "Dinner";
    weatherHint = "Cool evening — comforting curries, hot noodles, and dum biryani.";
    preferredCategories = ["Mains", "Biryani", "Noodles", "Soups"];
  }

  const menu = await getMenu(user, {
    availableOnly: true,
    maxPrice: Math.min(user.budget, 450),
    limit: 60,
  });

  const picks = menu.dishes
    .filter((d) => d.restaurantIsOpen && preferredCategories.includes(d.category))
    .slice(0, 6);

  return {
    mealPeriod,
    city: user.city,
    localHour: hour,
    weatherHint,
    dishes: picks.length > 0 ? picks : menu.dishes.filter((d) => d.restaurantIsOpen).slice(0, 6),
  };
}
