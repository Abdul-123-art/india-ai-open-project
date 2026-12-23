import { estimateEta, sanitizeUntrustedText, validateDishAgainstProfile } from "../../config/safety.ts";
import type { UserProfile } from "../../config/types.ts";
import { db } from "../db.ts";

export async function compareRestaurants(user: UserProfile, restaurantIds: string[]) {
  const uniqueIds = Array.from(new Set(restaurantIds.filter(Boolean))).slice(0, 4);
  const results = [];

  for (const id of uniqueIds) {
    const rest = await db.getRestaurantById(id);
    if (!rest) continue;
    const restDishes = await db.getDishesByRestaurant(rest.id);
    const safePrices = restDishes
      .filter((d) => d.available && validateDishAgainstProfile(user, d).allowed)
      .map((d) => d.price);
    const eta = estimateEta(rest, user.city);
    results.push({
      id: rest.id,
      name: rest.name,
      city: rest.city,
      area: rest.area,
      cuisine: rest.cuisine,
      rating: rest.rating,
      reviewCount: rest.reviewCount,
      isOpen: rest.isOpen,
      pureVeg: rest.pureVeg,
      jainFriendly: rest.jainFriendly,
      avgPrepTimeMin: rest.avgPrepTimeMin,
      deliveryBaseFee: rest.deliveryBaseFee,
      minOrder: rest.minOrder,
      etaMin: eta.totalEtaMin,
      distanceKm: eta.distanceKm,
      safeDishCount: safePrices.length,
      minDishPrice: safePrices.length ? Math.min(...safePrices) : null,
      avgDishPrice: safePrices.length
        ? Math.round(safePrices.reduce((s, p) => s + p, 0) / safePrices.length)
        : null,
      description: sanitizeUntrustedText(rest.description).sanitized,
    });
  }

  return { restaurants: results };
}

/**
 * Compares 2-4 dishes strictly using verified dataset attributes.
 * Unavailable nutrition fields (protein, carbs, fat, fibre, sugar, sodium) are explicitly
 * returned as null with availabilityNote so nothing is ever fabricated.
 */
export async function compareDishes(user: UserProfile, dishIds: string[]) {
  const uniqueIds = Array.from(new Set(dishIds.filter(Boolean))).slice(0, 4);
  const results = [];

  for (const id of uniqueIds) {
    const d = await db.getDishById(id);
    if (!d) continue;
    const rest = await db.getRestaurantById(d.restaurantId);
    const safety = validateDishAgainstProfile(user, d);

    results.push({
      id: d.id,
      name: d.name,
      restaurantId: d.restaurantId,
      restaurantName: rest?.name ?? d.restaurantId,
      restaurantRating: rest?.rating ?? null,
      price: d.price,
      category: d.category,
      cuisine: d.cuisine,
      diet: d.diet,
      isJainCompatible: d.isJainCompatible,
      spiceLevel: d.spiceLevel,
      ingredients: d.ingredients,
      allergens: d.allergens,
      allergenStatus: d.allergens === null ? "missing" : "known",
      prepTimeMin: d.prepTimeMin,
      available: d.available && Boolean(rest?.isOpen),
      safeForUser: safety.allowed,
      safetyIssues: safety.violations,
      nutrition: {
        calories: d.calories ?? null,
        proteinG: null,
        carbsG: null,
        fatG: null,
        fibreG: null,
        sugarG: null,
        sodiumMg: null,
        sourceNote:
          d.calories !== undefined
            ? "Calories from catalog dataset. Macronutrient breakdown (protein, carbs, fat, fibre, sugar, sodium) is unavailable in the official dataset."
            : "Detailed nutrition data is unavailable in the official dataset.",
      },
    });
  }

  return { dishes: results };
}
