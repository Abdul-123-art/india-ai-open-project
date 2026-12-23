import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { pgDb } from "../src/db/index.ts";
import {
  cartItems,
  chatMessages,
  dishes,
  groupCarts,
  orderConfirmations,
  orders,
  restaurants,
  users,
} from "../src/db/schema.ts";
import {
  getOrCreateFirebaseUser,
  getUserByEmail,
  getUserById,
  getUserByUid,
  sanitizeDbError,
  upsertUser,
  type StoredUser,
} from "../src/db/users.ts";
import type {
  DietType,
  Dish,
  GroupCart,
  ImageCategory,
  OfficialIntent,
  Order,
  OrderConfirmation,
  OrderStatus,
  Restaurant,
  SampleIntent,
  SpiceLevel,
} from "../config/types.ts";

export type { StoredUser };

export interface StoredCartItem {
  dishId: string;
  restaurantId: string;
  quantity: number;
  updatedAt: string;
}

export type DbClient = Pick<typeof pgDb, "select" | "insert" | "update" | "delete">;

function mapRestaurantRow(row: typeof restaurants.$inferSelect): Restaurant {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    cuisine: Array.isArray(row.cuisine) ? row.cuisine : [],
    city: row.city,
    area: row.area,
    lat: row.lat,
    lng: row.lng,
    rating: Number(row.rating),
    reviewCount: row.reviewCount,
    isOpen: row.isOpen,
    openingHours: row.openingHours,
    avgPrepTimeMin: row.avgPrepTimeMin,
    deliveryBaseFee: row.deliveryBaseFee,
    minOrder: row.minOrder,
    description: row.description,
    pureVeg: row.pureVeg,
    jainFriendly: row.jainFriendly,
    priceBand: row.priceBand,
    imageCategory: row.imageCategory as ImageCategory,
    hasPromptInjection: row.hasPromptInjection,
  };
}

function mapDishRow(row: typeof dishes.$inferSelect): Dish {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    name: row.name,
    description: row.description,
    category: row.category,
    cuisine: row.cuisine,
    price: row.price,
    diet: row.diet as Dish["diet"],
    vegType: (row.vegType as Dish["vegType"]) ?? undefined,
    isJainCompatible: row.isJainCompatible,
    spiceLevel: row.spiceLevel as SpiceLevel,
    spiceLevelNum: row.spiceLevelNum,
    rating: Number(row.rating),
    allergens: row.allergens === null ? null : Array.isArray(row.allergens) ? row.allergens : [],
    ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
    prepTimeMin: row.prepTimeMin,
    available: row.available,
    calories: row.calories ?? undefined,
    imageCategory: row.imageCategory as ImageCategory,
  };
}

function mapConfirmationRow(row: typeof orderConfirmations.$inferSelect): OrderConfirmation {
  return {
    confirmationId: row.confirmationId,
    userId: row.userId,
    cartHash: row.cartHash,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    items: row.items,
    subtotal: row.subtotal,
    deliveryFee: row.deliveryFee,
    taxes: row.taxes,
    packagingFee: row.packagingFee,
    total: row.total,
    deliveryAddress: row.deliveryAddress,
    city: row.city,
    etaMinutes: row.etaMinutes,
    etaBreakdown: row.etaBreakdown,
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    used: row.used,
  };
}

function mapOrderRow(row: typeof orders.$inferSelect): Order {
  return {
    orderId: row.orderId,
    userId: row.userId,
    confirmationId: row.confirmationId,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    restaurantCity: row.restaurantCity,
    items: row.items,
    subtotal: row.subtotal,
    deliveryFee: row.deliveryFee,
    taxes: row.taxes,
    packagingFee: row.packagingFee,
    total: row.total,
    deliveryAddress: row.deliveryAddress,
    city: row.city,
    status: row.status as OrderStatus,
    etaMinutes: row.etaMinutes,
    etaBreakdown: row.etaBreakdown,
    timeline: row.timeline,
    cancellable: row.cancellable,
    groupCode: row.groupCode ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapGroupCartRow(row: typeof groupCarts.$inferSelect): GroupCart {
  return {
    code: row.code,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    items: Array.isArray(row.items) ? row.items : [],
    participants: Array.isArray(row.participants) ? row.participants : [],
    subtotal: row.subtotal,
    deliveryFee: row.deliveryFee,
    taxes: row.taxes,
    total: row.total,
    groupBudget: row.groupBudget ?? undefined,
    inviteToken: row.inviteToken ?? undefined,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : undefined,
    status: row.status as GroupCart["status"],
    orderId: row.orderId ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

class TwiggyPostgresRepository {
  public sampleIntents: SampleIntent[] = [];
  public officialIntents: OfficialIntent[] = [];
  private intentsLoaded = false;

  public loadSampleIntents(): SampleIntent[] {
    if (this.intentsLoaded) return this.sampleIntents;
    const intentPath = path.resolve(process.cwd(), "dataset", "sample_intents.json");
    if (fs.existsSync(intentPath)) {
      this.sampleIntents = JSON.parse(fs.readFileSync(intentPath, "utf8")) as SampleIntent[];
    }
    this.intentsLoaded = true;
    return this.sampleIntents;
  }

  public loadOfficialIntents(): OfficialIntent[] {
    if (this.officialIntents.length > 0) return this.officialIntents;
    const officialPath = path.resolve(process.cwd(), "dataset", "intents.json");
    if (fs.existsSync(officialPath)) {
      this.officialIntents = JSON.parse(fs.readFileSync(officialPath, "utf8")) as OfficialIntent[];
    }
    return this.officialIntents;
  }

  public async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    try {
      return await pgDb.transaction(async (tx) => fn(tx));
    } catch (error) {
      // Preserve domain errors (e.g. CommerceError) verbatim without wrapping
      if (error && typeof error === "object" && "statusCode" in error && "code" in error) {
        throw error;
      }
      throw sanitizeDbError(error, "transaction");
    }
  }

  // ---- Users ----
  public getUserById = getUserById;
  public getUserByEmail = getUserByEmail;
  public getUserByUid = getUserByUid;
  public getOrCreateFirebaseUser = getOrCreateFirebaseUser;
  public putUser = upsertUser;

  // ---- Catalog (Strictly Official R001-R120 & D0001-D3000 from Cloud SQL) ----
  public async getAllRestaurants(client: DbClient = pgDb): Promise<Restaurant[]> {
    try {
      const rows = await client
        .select()
        .from(restaurants)
        .where(sql`${restaurants.id} ~ '^R[0-9]{3}$'`);
      return rows.map(mapRestaurantRow);
    } catch (error) {
      throw sanitizeDbError(error, "getAllRestaurants");
    }
  }

  public async getRestaurantById(
    restaurantId: string,
    client: DbClient = pgDb
  ): Promise<Restaurant | undefined> {
    try {
      const [row] = await client
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      return row ? mapRestaurantRow(row) : undefined;
    } catch (error) {
      throw sanitizeDbError(error, "getRestaurantById");
    }
  }

  public async getAllDishes(client: DbClient = pgDb): Promise<Dish[]> {
    try {
      const rows = await client
        .select()
        .from(dishes)
        .where(sql`${dishes.id} ~ '^D[0-9]{4}$'`);
      return rows.map(mapDishRow);
    } catch (error) {
      throw sanitizeDbError(error, "getAllDishes");
    }
  }

  public async getDishesByRestaurant(
    restaurantId: string,
    client: DbClient = pgDb
  ): Promise<Dish[]> {
    try {
      const rows = await client
        .select()
        .from(dishes)
        .where(eq(dishes.restaurantId, restaurantId));
      return rows.map(mapDishRow);
    } catch (error) {
      throw sanitizeDbError(error, "getDishesByRestaurant");
    }
  }

  public async getDishById(dishId: string, client: DbClient = pgDb): Promise<Dish | undefined> {
    try {
      const [row] = await client.select().from(dishes).where(eq(dishes.id, dishId)).limit(1);
      return row ? mapDishRow(row) : undefined;
    } catch (error) {
      throw sanitizeDbError(error, "getDishById");
    }
  }

  // ---- Carts ----
  public async getCartItems(
    userId: string,
    client: DbClient = pgDb
  ): Promise<StoredCartItem[]> {
    try {
      const rows = await client
        .select()
        .from(cartItems)
        .where(eq(cartItems.userId, userId));
      return rows.map((r) => ({
        dishId: r.dishId,
        restaurantId: r.restaurantId,
        quantity: r.quantity,
        updatedAt: r.updatedAt.toISOString(),
      }));
    } catch (error) {
      throw sanitizeDbError(error, "getCartItems");
    }
  }

  public async setCartItems(
    userId: string,
    items: StoredCartItem[],
    client: DbClient = pgDb
  ): Promise<void> {
    try {
      await client.delete(cartItems).where(eq(cartItems.userId, userId));
      if (items.length === 0) return;
      await client.insert(cartItems).values(
        items.map((i) => ({
          userId,
          dishId: i.dishId,
          restaurantId: i.restaurantId,
          quantity: i.quantity,
          updatedAt: i.updatedAt ? new Date(i.updatedAt) : new Date(),
        }))
      );
    } catch (error) {
      throw sanitizeDbError(error, "setCartItems");
    }
  }

  // ---- Order Confirmations ----
  public async putConfirmation(
    conf: OrderConfirmation,
    client: DbClient = pgDb
  ): Promise<void> {
    try {
      await client
        .insert(orderConfirmations)
        .values({
          confirmationId: conf.confirmationId,
          userId: conf.userId,
          cartHash: conf.cartHash,
          restaurantId: conf.restaurantId,
          restaurantName: conf.restaurantName,
          items: conf.items,
          subtotal: conf.subtotal,
          deliveryFee: conf.deliveryFee,
          taxes: conf.taxes,
          packagingFee: conf.packagingFee,
          total: conf.total,
          deliveryAddress: conf.deliveryAddress,
          city: conf.city,
          etaMinutes: conf.etaMinutes,
          etaBreakdown: conf.etaBreakdown,
          warnings: conf.warnings,
          used: conf.used,
          createdAt: new Date(conf.createdAt),
          expiresAt: new Date(conf.expiresAt),
        })
        .onConflictDoUpdate({
          target: orderConfirmations.confirmationId,
          set: {
            used: conf.used,
            expiresAt: new Date(conf.expiresAt),
          },
        });
    } catch (error) {
      throw sanitizeDbError(error, "putConfirmation");
    }
  }

  public async getConfirmation(
    confirmationId: string,
    client: DbClient = pgDb
  ): Promise<OrderConfirmation | undefined> {
    try {
      const [row] = await client
        .select()
        .from(orderConfirmations)
        .where(eq(orderConfirmations.confirmationId, confirmationId))
        .limit(1);
      return row ? mapConfirmationRow(row) : undefined;
    } catch (error) {
      throw sanitizeDbError(error, "getConfirmation");
    }
  }

  /**
   * Atomically marks a confirmation as used inside a transaction only if it is currently unused.
   * Returns true if this caller won the single-use transition.
   */
  public async consumeConfirmationAtomic(
    confirmationId: string,
    userId: string,
    client: DbClient = pgDb
  ): Promise<boolean> {
    try {
      const updated = await client
        .update(orderConfirmations)
        .set({ used: true })
        .where(
          and(
            eq(orderConfirmations.confirmationId, confirmationId),
            eq(orderConfirmations.userId, userId),
            eq(orderConfirmations.used, false)
          )
        )
        .returning({ confirmationId: orderConfirmations.confirmationId });
      return updated.length === 1;
    } catch (error) {
      throw sanitizeDbError(error, "consumeConfirmationAtomic");
    }
  }

  // ---- Orders ----
  public async putOrder(order: Order, client: DbClient = pgDb): Promise<void> {
    try {
      await client
        .insert(orders)
        .values({
          orderId: order.orderId,
          userId: order.userId,
          confirmationId: order.confirmationId,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurantName,
          restaurantCity: order.restaurantCity,
          items: order.items,
          subtotal: order.subtotal,
          deliveryFee: order.deliveryFee,
          taxes: order.taxes,
          packagingFee: order.packagingFee,
          total: order.total,
          deliveryAddress: order.deliveryAddress,
          city: order.city,
          status: order.status,
          etaMinutes: order.etaMinutes,
          etaBreakdown: order.etaBreakdown,
          timeline: order.timeline,
          cancellable: order.cancellable,
          groupCode: order.groupCode ?? null,
          createdAt: new Date(order.createdAt),
          updatedAt: new Date(order.updatedAt),
        })
        .onConflictDoUpdate({
          target: orders.orderId,
          set: {
            status: order.status,
            etaMinutes: order.etaMinutes,
            timeline: order.timeline,
            cancellable: order.cancellable,
            updatedAt: new Date(order.updatedAt),
          },
        });
    } catch (error) {
      throw sanitizeDbError(error, "putOrder");
    }
  }

  public async getOrder(orderId: string, client: DbClient = pgDb): Promise<Order | undefined> {
    try {
      const [row] = await client.select().from(orders).where(eq(orders.orderId, orderId)).limit(1);
      return row ? mapOrderRow(row) : undefined;
    } catch (error) {
      throw sanitizeDbError(error, "getOrder");
    }
  }

  public async getOrdersByUser(userId: string, client: DbClient = pgDb): Promise<Order[]> {
    try {
      const rows = await client
        .select()
        .from(orders)
        .where(eq(orders.userId, userId))
        .orderBy(desc(orders.createdAt));
      return rows.map(mapOrderRow);
    } catch (error) {
      throw sanitizeDbError(error, "getOrdersByUser");
    }
  }

  // ---- Group Carts ----
  private async hydrateGroupCartProfiles(
    carts: GroupCart[],
    client: DbClient = pgDb
  ): Promise<GroupCart[]> {
    if (carts.length === 0) return carts;
    const idSet = new Set<string>();
    for (const gc of carts) {
      idSet.add(gc.ownerId);
      for (const item of gc.items) {
        if (item.participantId) idSet.add(item.participantId);
      }
    }
    const ids = Array.from(idSet);
    if (ids.length === 0) return carts;

    const userRows = await client
      .select({
        id: users.id,
        name: users.name,
        diet: users.diet,
        allergens: users.allergens,
      })
      .from(users)
      .where(inArray(users.id, ids));
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    return carts.map((gc) => {
      const seen = new Set<string>();
      const profiles: NonNullable<GroupCart["participantProfiles"]> = [];
      const addParticipant = (uid: string, fallbackName: string) => {
        if (!uid || seen.has(uid)) return;
        seen.add(uid);
        const u = userMap.get(uid);
        if (!u) return;
        profiles.push({
          userId: u.id,
          name: fallbackName || u.name,
          diet: u.diet as DietType,
          allergens: Array.isArray(u.allergens) ? u.allergens : [],
        });
      };
      addParticipant(gc.ownerId, gc.ownerName);
      for (const item of gc.items) {
        addParticipant(item.participantId, item.participantName);
      }
      return { ...gc, participantProfiles: profiles };
    });
  }

  public async getGroupCart(code: string, client: DbClient = pgDb): Promise<GroupCart | undefined> {
    try {
      const normalized = code.trim();
      const [byCode] = await client
        .select()
        .from(groupCarts)
        .where(eq(groupCarts.code, normalized.toUpperCase()))
        .limit(1);
      if (byCode) {
        const [hydrated] = await this.hydrateGroupCartProfiles([mapGroupCartRow(byCode)], client);
        return hydrated;
      }

      const [byToken] = await client
        .select()
        .from(groupCarts)
        .where(eq(groupCarts.inviteToken, normalized))
        .limit(1);
      if (!byToken) return undefined;
      const [hydrated] = await this.hydrateGroupCartProfiles([mapGroupCartRow(byToken)], client);
      return hydrated;
    } catch (error) {
      throw sanitizeDbError(error, "getGroupCart");
    }
  }

  public async putGroupCart(gc: GroupCart, client: DbClient = pgDb): Promise<void> {
    try {
      const code = gc.code.toUpperCase();
      await client
        .insert(groupCarts)
        .values({
          code,
          ownerId: gc.ownerId,
          ownerName: gc.ownerName,
          restaurantId: gc.restaurantId,
          restaurantName: gc.restaurantName,
          items: gc.items,
          participants: gc.participants,
          subtotal: gc.subtotal,
          deliveryFee: gc.deliveryFee,
          taxes: gc.taxes,
          total: gc.total,
          groupBudget: gc.groupBudget ?? null,
          inviteToken: gc.inviteToken ?? null,
          expiresAt: gc.expiresAt ? new Date(gc.expiresAt) : null,
          status: gc.status,
          orderId: gc.orderId ?? null,
          createdAt: new Date(gc.createdAt),
          updatedAt: new Date(gc.updatedAt),
        })
        .onConflictDoUpdate({
          target: groupCarts.code,
          set: {
            items: gc.items,
            participants: gc.participants,
            subtotal: gc.subtotal,
            deliveryFee: gc.deliveryFee,
            taxes: gc.taxes,
            total: gc.total,
            groupBudget: gc.groupBudget ?? null,
            status: gc.status,
            orderId: gc.orderId ?? null,
            updatedAt: new Date(gc.updatedAt),
          },
        });
    } catch (error) {
      throw sanitizeDbError(error, "putGroupCart");
    }
  }

  public async listGroupCartsByUser(userId: string): Promise<GroupCart[]> {
    try {
      const rows = await pgDb
        .select()
        .from(groupCarts)
        .orderBy(desc(groupCarts.createdAt));
      const mine = rows
        .map(mapGroupCartRow)
        .filter((g) => g.ownerId === userId || g.items.some((i) => i.participantId === userId));
      return await this.hydrateGroupCartProfiles(mine);
    } catch (error) {
      throw sanitizeDbError(error, "listGroupCartsByUser");
    }
  }

  // ---- Chat history ----
  public async getChatHistory(
    userId: string
  ): Promise<Array<{ role: "user" | "assistant"; text: string; timestamp: string }>> {
    try {
      const rows = await pgDb
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.userId, userId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(40);
      return rows
        .reverse()
        .map((r) => ({
          role: r.role === "assistant" ? "assistant" : "user",
          text: r.text,
          timestamp: r.createdAt.toISOString(),
        }));
    } catch (error) {
      throw sanitizeDbError(error, "getChatHistory");
    }
  }

  public async appendChatTurn(
    userId: string,
    role: "user" | "assistant",
    text: string
  ): Promise<void> {
    try {
      await pgDb.insert(chatMessages).values({
        id: `msg_${crypto.randomBytes(6).toString("hex")}`,
        userId,
        role,
        text,
        createdAt: new Date(),
      });
    } catch (error) {
      throw sanitizeDbError(error, "appendChatTurn");
    }
  }

  public async clearChatHistory(userId: string): Promise<void> {
    try {
      await pgDb.delete(chatMessages).where(eq(chatMessages.userId, userId));
    } catch (error) {
      throw sanitizeDbError(error, "clearChatHistory");
    }
  }

  public async getDatasetStats() {
    const [restList, dishList] = await Promise.all([
      this.getAllRestaurants(),
      this.getAllDishes(),
    ]);
    const intents = this.loadSampleIntents();
    return {
      restaurants: restList.length,
      openRestaurants: restList.filter((r) => r.isOpen).length,
      closedRestaurants: restList.filter((r) => !r.isOpen).length,
      injectionTestRestaurants: restList.filter((r) => r.hasPromptInjection).length,
      dishes: dishList.length,
      missingAllergenDishes: dishList.filter((d) => d.allergens === null).length,
      unknownDietDishes: dishList.filter((d) => d.diet === "unknown").length,
      sampleIntents: intents.length,
    };
  }
}

export const db = new TwiggyPostgresRepository();
