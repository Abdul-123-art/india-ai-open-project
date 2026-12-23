import { HARD_ORDER_CAP_INR } from "../config/constants.ts";
import { computeOrderTotals, validateDishAgainstProfile } from "../config/safety.ts";
import type { Dish, Restaurant, UserProfile } from "../config/types.ts";
import { db } from "../backend/db.ts";
import { getUserFeedbackMap, getUserSettings, listFavourites } from "../backend/services/settings-service.ts";

export interface WeatherInfo {
  available: boolean;
  city: string;
  temperatureC?: number;
  condition?: string;
  suggestion?: string;
  source: string;
}

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export async function fetchLiveWeather(city: string): Promise<WeatherInfo> {
  const coords = CITY_COORDS[city];
  if (!coords) {
    return { available: false, city, source: "none" };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,precipitation,weather_code`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      return { available: false, city, source: "open-meteo" };
    }
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; precipitation?: number; weather_code?: number };
    };
    const temp = data.current?.temperature_2m;
    const precip = data.current?.precipitation ?? 0;
    const code = data.current?.weather_code ?? 0;

    if (typeof temp !== "number") {
      return { available: false, city, source: "open-meteo" };
    }

    let condition = "Clear";
    let suggestion = "Balanced dishes tailored to your preference profile.";
    if (precip > 0.2 || code >= 51) {
      condition = "Rainy";
      suggestion = "Warm curries, hot soups, dosa, or chai pair well with rain.";
    } else if (temp >= 31) {
      condition = "Warm / Hot";
      suggestion = "Lighter meals, chilled beverages, and fresh salads fit warm weather.";
    } else if (temp <= 22) {
      condition = "Cool";
      suggestion = "Comforting biryani, hot noodles, and spicy mains are great right now.";
    }

    return {
      available: true,
      city,
      temperatureC: Math.round(temp),
      condition,
      suggestion,
      source: "Open-Meteo (live)",
    };
  } catch {
    return {
      available: false,
      city,
      source: "open-meteo-unavailable",
      suggestion: "Live weather data is currently unreachable; showing time-of-day picks only.",
    };
  }
}

export const OCCASION_OPTIONS = [
  { id: "family_dinner", label: "Family Dinner", categories: ["Mains", "Biryani", "Breads", "Combos"] },
  { id: "birthday_treat", label: "Birthday Treat", categories: ["Biryani", "Desserts", "Starters", "Combos"] },
  { id: "weekend_brunch", label: "Weekend Brunch", categories: ["Breakfast", "Dosas", "Chaat", "Beverages"] },
  { id: "office_team", label: "Office / Team Meal", categories: ["Combos", "Biryani", "Noodles", "Rice"] },
  { id: "festive_feast", label: "Festive Feast", categories: ["Mains", "Biryani", "Desserts", "Starters"] },
  { id: "rainy_tea_time", label: "Tea-Time Gathering", categories: ["Chaat", "Snacks", "Dim Sum", "Beverages"] },
];

export async function getPersonalizedRecommendations(
  user: UserProfile,
  opts: { mode?: "for_you" | "different" | "spicy_budget"; occasion?: string; limit?: number } = {}
) {
  const mode = opts.mode ?? "for_you";
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 30);

  const [settings, favs, feedbackMap, orders, allRestaurants, allDishes, weather] =
    await Promise.all([
      getUserSettings(user.id),
      listFavourites(user.id),
      getUserFeedbackMap(user.id),
      db.getOrdersByUser(user.id),
      db.getAllRestaurants(),
      db.getAllDishes(),
      fetchLiveWeather(user.city),
    ]);

  const restMap = new Map<string, Restaurant>();
  for (const r of allRestaurants) restMap.set(r.id, r);

  const pastDishIds = new Set<string>();
  const pastCuisines = new Map<string, number>();
  for (const o of orders) {
    for (const item of o.items) {
      pastDishIds.add(item.dishId);
    }
    const r = restMap.get(o.restaurantId);
    if (r) {
      for (const c of r.cuisine) {
        pastCuisines.set(c, (pastCuisines.get(c) ?? 0) + 1);
      }
    }
  }
  const favDishSet = new Set(favs.dishIds);
  const favRestSet = new Set(favs.restaurantIds);
  const occasionMeta = opts.occasion
    ? OCCASION_OPTIONS.find((o) => o.id === opts.occasion)
    : undefined;

  const scored: Array<{
    dish: Dish;
    restaurant: Restaurant;
    score: number;
    reasons: string[];
    feedback: string | null;
    isFavourite: boolean;
  }> = [];

  for (const d of allDishes) {
    const rest = restMap.get(d.restaurantId);
    if (!rest || !rest.isOpen || !d.available) continue;
    if (rest.city.toLowerCase() !== user.city.toLowerCase()) continue;

    // Strict server-side safety guardrails ALWAYS enforced
    const safety = validateDishAgainstProfile(user, d);
    if (!safety.allowed) continue;

    const fb = feedbackMap.get(d.id) ?? null;
    if (fb === "dislike" || fb === "not_interested") continue;

    if (mode === "spicy_budget" && d.spiceLevel !== "spicy" && d.spiceLevel !== "extra_spicy") {
      continue;
    }
    if (mode === "spicy_budget" && d.price > user.budget) continue;

    if (occasionMeta && !occasionMeta.categories.includes(d.category)) continue;

    let score = rest.rating * 10;
    const reasons: string[] = [];

    if (d.price <= user.budget) {
      score += 12;
      reasons.push(`Fits within your ₹${user.budget} budget`);
    } else {
      score -= 10;
    }

    if (settings.personalizationEnabled) {
      if (favDishSet.has(d.id)) {
        score += 30;
        reasons.push("Saved in your favourites");
      }
      if (favRestSet.has(rest.id)) {
        score += 18;
        reasons.push(`From your favourite restaurant ${rest.name}`);
      }
      if (fb === "like") {
        score += 22;
        reasons.push("Matches a dish you liked");
      }
      if (user.spicePreference && d.spiceLevel === user.spicePreference) {
        score += 14;
        reasons.push(`Matches your ${d.spiceLevel.replace("_", " ")} spice preference`);
      }

      const cuisineOrderCount = pastCuisines.get(d.cuisine) ?? 0;
      if (mode === "different") {
        if (cuisineOrderCount === 0 && !pastDishIds.has(d.id)) {
          score += 26;
          reasons.push(`Offers a new cuisine (${d.cuisine}) you haven't ordered yet`);
        }
      } else {
        if (cuisineOrderCount > 0) {
          score += Math.min(20, cuisineOrderCount * 8);
          reasons.push(`Based on your past ${d.cuisine} orders`);
        }
      }
    }

    if (occasionMeta) {
      reasons.push(`Great fit for ${occasionMeta.label}`);
    }

    if (rest.rating >= 4.4) {
      reasons.push(`Highly rated restaurant (${rest.rating}★)`);
    }

    if (d.prepTimeMin <= 18) {
      score += 8;
      reasons.push(`Quick prep (${d.prepTimeMin}m)`);
    }

    if (reasons.length === 0) {
      reasons.push(`Safe ${d.diet} option open now in ${user.city}`);
    }

    scored.push({
      dish: d,
      restaurant: rest,
      score,
      reasons,
      feedback: fb,
      isFavourite: favDishSet.has(d.id),
    });
  }

  scored.sort((a, b) => b.score - a.score);

  return {
    mode,
    personalizationEnabled: settings.personalizationEnabled,
    weather,
    occasions: OCCASION_OPTIONS,
    recommendations: scored.slice(0, limit).map((s) => ({
      id: s.dish.id,
      restaurantId: s.restaurant.id,
      restaurantName: s.restaurant.name,
      rating: s.restaurant.rating,
      name: s.dish.name,
      category: s.dish.category,
      cuisine: s.dish.cuisine,
      price: s.dish.price,
      diet: s.dish.diet,
      isJainCompatible: s.dish.isJainCompatible,
      spiceLevel: s.dish.spiceLevel,
      prepTimeMin: s.dish.prepTimeMin,
      allergens: s.dish.allergens,
      calories: s.dish.calories ?? null,
      imageCategory: s.dish.imageCategory,
      reasons: s.reasons.slice(0, 3),
      feedback: s.feedback,
      isFavourite: s.isFavourite,
    })),
  };
}

/**
 * Smart Budget Optimizer: finds real single-restaurant meal combos whose
 * SERVER-CALCULATED final total (subtotal + delivery + packaging + GST) <= budget & <= ₹2,000.
 */
export async function optimizeBudgetCombos(
  user: UserProfile,
  rawBudget: number,
  includeCharges = true
) {
  const budget = Math.min(HARD_ORDER_CAP_INR, Math.max(100, Math.round(Number(rawBudget) || user.budget)));
  const [allRestaurants, allDishes] = await Promise.all([
    db.getAllRestaurants(),
    db.getAllDishes(),
  ]);

  const openCityRests = allRestaurants
    .filter((r) => r.isOpen && r.city.toLowerCase() === user.city.toLowerCase())
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 25);

  const dishesByRest = new Map<string, Dish[]>();
  for (const d of allDishes) {
    if (!d.available) continue;
    const list = dishesByRest.get(d.restaurantId) ?? [];
    list.push(d);
    dishesByRest.set(d.restaurantId, list);
  }

  const combos: Array<{
    restaurantId: string;
    restaurantName: string;
    rating: number;
    items: Array<{ id: string; name: string; category: string; price: number; spiceLevel: string; diet: string; calories: number | null }>;
    subtotal: number;
    deliveryFee: number;
    packagingFee: number;
    taxes: number;
    finalTotal: number;
    remainingBudget: number;
    score: number;
  }> = [];

  for (const rest of openCityRests) {
    const safeDishes = (dishesByRest.get(rest.id) ?? [])
      .filter((d) => validateDishAgainstProfile(user, d).allowed)
      .sort((a, b) => a.price - b.price);

    if (safeDishes.length === 0) continue;

    // Pick a balanced combo: greedily add distinct categories while budget stays respected
    const chosen: Dish[] = [];
    const usedCategories = new Set<string>();
    const mainsFirst = [...safeDishes].sort((a, b) => {
      const aScore = (a.category === "Mains" || a.category === "Biryani" || a.category === "Dosas" ? 0 : 1);
      const bScore = (b.category === "Mains" || b.category === "Biryani" || b.category === "Dosas" ? 0 : 1);
      if (aScore !== bScore) return aScore - bScore;
      return b.price - a.price;
    });

    for (const candidate of mainsFirst) {
      if (chosen.length >= 3) break;
      if (usedCategories.has(candidate.category) && chosen.length >= 1) continue;
      const testSubtotal = chosen.reduce((s, d) => s + d.price, 0) + candidate.price;
      const totals = computeOrderTotals(testSubtotal, rest.deliveryBaseFee);
      const checkedAmount = includeCharges ? totals.total : totals.subtotal;
      if (checkedAmount <= budget && totals.total <= HARD_ORDER_CAP_INR) {
        chosen.push(candidate);
        usedCategories.add(candidate.category);
      }
    }

    if (chosen.length === 0) continue;
    const subtotal = chosen.reduce((s, d) => s + d.price, 0);
    const totals = computeOrderTotals(subtotal, rest.deliveryBaseFee);
    const checkedAmount = includeCharges ? totals.total : totals.subtotal;
    if (checkedAmount > budget || totals.total > HARD_ORDER_CAP_INR) continue;

    const score = chosen.length * 25 + rest.rating * 10 + (checkedAmount / budget) * 20;
    combos.push({
      restaurantId: rest.id,
      restaurantName: rest.name,
      rating: rest.rating,
      items: chosen.map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        price: d.price,
        spiceLevel: d.spiceLevel,
        diet: d.diet,
        calories: d.calories ?? null,
      })),
      subtotal: totals.subtotal,
      deliveryFee: totals.deliveryFee,
      packagingFee: totals.packagingFee,
      taxes: totals.taxes,
      finalTotal: totals.total,
      remainingBudget: Math.max(0, budget - checkedAmount),
      score,
    });
  }

  combos.sort((a, b) => b.score - a.score);

  return {
    budget,
    includeCharges,
    hardCap: HARD_ORDER_CAP_INR,
    city: user.city,
    combos: combos.slice(0, 6),
  };
}
