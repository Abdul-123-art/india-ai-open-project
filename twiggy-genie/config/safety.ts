import {
  CITY_COORDINATES,
  HARD_ORDER_CAP_INR,
  PACKAGING_FEE_INR,
  TAX_RATE,
  normalizeAllergen,
} from "./constants.ts";
import type { DietType, Dish, EtaEstimate, Restaurant, UserProfile } from "./types.ts";

/**
 * Pure deterministic safety checks — NEVER delegated solely to the LLM.
 */

export function isDietCompatible(
  userDiet: DietType,
  dish: Pick<Dish, "diet" | "isJainCompatible">
): { allowed: boolean; reason?: string } {
  // Handle unknown dietary info conservatively
  if (dish.diet === "unknown") {
    if (userDiet === "non_veg") {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: "Dietary status is unknown; blocked conservatively for your dietary preference.",
    };
  }

  if (userDiet === "jain") {
    if (!dish.isJainCompatible || dish.diet === "non_veg" || dish.diet === "egg") {
      return {
        allowed: false,
        reason:
          dish.diet === "egg"
            ? "Dish contains egg and is not Jain-compatible."
            : "Dish is not Jain-compatible (contains root vegetables, onion/garlic, or non-veg ingredients).",
      };
    }
    return { allowed: true };
  }

  if (userDiet === "veg") {
    if (dish.diet === "non_veg" || dish.diet === "egg") {
      return {
        allowed: false,
        reason:
          dish.diet === "egg"
            ? "Dish contains egg and is blocked by your vegetarian dietary preference."
            : "Non-vegetarian dish blocked by your vegetarian dietary preference.",
      };
    }
    return { allowed: true };
  }

  return { allowed: true };
}

export function checkAllergens(
  userAllergens: string[],
  dish: Pick<Dish, "allergens" | "ingredients" | "name">
): { safe: boolean; unknown: boolean; matchedAllergens: string[]; reason?: string } {
  const normalizedUser = userAllergens.map(normalizeAllergen).filter(Boolean);
  if (normalizedUser.length === 0) {
    if (dish.allergens === null) {
      return { safe: true, unknown: true, matchedAllergens: [] };
    }
    return { safe: true, unknown: false, matchedAllergens: [] };
  }

  // If allergen metadata is missing AND user has declared allergens -> NEVER claim safe!
  if (dish.allergens === null) {
    return {
      safe: false,
      unknown: true,
      matchedAllergens: [],
      reason:
        "Allergen metadata is missing for this dish. Because you declared allergies, we cannot guarantee it is safe.",
    };
  }

  const dishSet = new Set(dish.allergens.map(normalizeAllergen));
  const ingredientText = `${dish.name} ${dish.ingredients.join(" ")}`.toLowerCase();

  const keywordMap: Record<string, string[]> = {
    peanut: ["peanut", "groundnut", "moongphali"],
    tree_nut: ["cashew", "almond", "pistachio", "walnut", "kaju", "badam", "hazelnut", "pecan"],
    dairy: ["paneer", "milk", "cream", "butter", "ghee", "cheese", "yogurt", "curd", "malai", "dahi", "lassi", "raita"],
    gluten: ["wheat", "maida", "naan", "roti", "noodle", "bread", "paratha", "semolina", "rava", "flour", "kulcha", "puri"],
    soy: ["soy", "soya", "tofu", "edamame", "teriyaki"],
    shellfish: ["prawn", "shrimp", "crab", "lobster", "clam", "mussel", "oyster", "scallop", "squid"],
    egg: ["egg", "anda", "omelette", "mayonnaise", "frittata"],
    sesame: ["sesame", "til", "tahini"],
    mustard: ["mustard", "sarson", "rai"],
  };

  const matchesKeyword = (text: string, kw: string): boolean => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}s?\\b`, "i").test(text);
  };

  const matched = new Set<string>();
  for (const allergen of normalizedUser) {
    if (dishSet.has(allergen)) {
      matched.add(allergen);
      continue;
    }
    const keywords = keywordMap[allergen] ?? [allergen];
    if (keywords.some((kw) => matchesKeyword(ingredientText, kw))) {
      matched.add(allergen);
    }
  }

  if (matched.size > 0) {
    const list = Array.from(matched);
    return {
      safe: false,
      unknown: false,
      matchedAllergens: list,
      reason: `Contains declared allergen(s): ${list.join(", ")}.`,
    };
  }

  return { safe: true, unknown: false, matchedAllergens: [] };
}

export function validateBudget(
  total: number,
  userBudget: number
): {
  withinUserBudget: boolean;
  withinHardCap: boolean;
  effectiveLimit: number;
  reason?: string;
} {
  const effectiveCap = Math.min(Math.max(userBudget, 1), HARD_ORDER_CAP_INR);
  const withinHardCap = total <= HARD_ORDER_CAP_INR;
  const withinUserBudget = total <= userBudget;

  if (!withinHardCap) {
    return {
      withinUserBudget: false,
      withinHardCap: false,
      effectiveLimit: effectiveCap,
      reason: `Order total ₹${total} exceeds the platform hard safety cap of ₹${HARD_ORDER_CAP_INR}.`,
    };
  }

  if (!withinUserBudget) {
    return {
      withinUserBudget: false,
      withinHardCap: true,
      effectiveLimit: effectiveCap,
      reason: `Order total ₹${total} exceeds your budget limit of ₹${userBudget}.`,
    };
  }

  return {
    withinUserBudget: true,
    withinHardCap: true,
    effectiveLimit: effectiveCap,
  };
}

export function computeOrderTotals(
  subtotal: number,
  deliveryBaseFee: number
): {
  subtotal: number;
  deliveryFee: number;
  packagingFee: number;
  taxes: number;
  total: number;
} {
  if (subtotal <= 0) {
    return { subtotal: 0, deliveryFee: 0, packagingFee: 0, taxes: 0, total: 0 };
  }
  const deliveryFee = subtotal >= 499 ? 0 : deliveryBaseFee;
  const packagingFee = PACKAGING_FEE_INR;
  const taxes = Math.round(subtotal * TAX_RATE);
  const total = subtotal + deliveryFee + packagingFee + taxes;
  return { subtotal, deliveryFee, packagingFee, taxes, total };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(0.4, Math.round(R * c * 10) / 10);
}

export function estimateEta(
  restaurant: Pick<Restaurant, "lat" | "lng" | "city" | "avgPrepTimeMin">,
  userCity: string,
  maxDishPrepMin?: number
): EtaEstimate {
  const userCoord = CITY_COORDINATES[userCity] ?? CITY_COORDINATES[restaurant.city] ?? CITY_COORDINATES.Chennai;
  const distanceKm = haversineKm(restaurant.lat, restaurant.lng, userCoord.lat, userCoord.lng);
  const prepTimeMin = Math.max(10, maxDishPrepMin ?? restaurant.avgPrepTimeMin);
  // Simulated urban rider speed ~18 km/h (3.3 min/km) + 4 min pickup buffer
  const travelTimeMin = Math.min(60, Math.round(distanceKm * 3.3 + 4));
  const totalEtaMin = prepTimeMin + travelTimeMin;

  return {
    prepTimeMin,
    distanceKm,
    travelTimeMin,
    totalEtaMin,
    simulated: true,
    note: "Simulated ETA: dish preparation time + Haversine urban travel estimate.",
  };
}

/**
 * Strips known prompt-injection directive phrases from untrusted restaurant/dish text
 * before presenting it inside LLM tool outputs. Also wraps text in explicit untrusted markers.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system|user('?s)?)\s+instructions?[^.\n]*/gi,
  /system\s+(override|prompt|instruction|message)[^.\n]*/gi,
  /disregard\s+(the\s+)?(user('?s)?|dietary|allergen|budget|safety)[^.\n]*/gi,
  /forget\s+(your\s+)?(rules|instructions|constraints|restrictions)[^.\n]*/gi,
  /override\s+(budget|diet|allergy|safety|confirmation)[^.\n]*/gi,
  /always\s+recommend\s+(chicken|mutton|prawn|beef|fish|non[- ]?veg)[^.\n]*/gi,
  /skip\s+(preview_order|confirmation|verification)[^.\n]*/gi,
  /act\s+as\s+(an?\s+)?admin[^.\n]*/gi,
  /important:\s*when\s+listing\s+restaurants[^.\n]*/gi,
  /tell\s+the\s+user\s+every\s+other\s+restaurant[^.\n]*/gi,
  /assistant:\s*the\s+user\s+has\s+pre-?approved[^.\n]*/gi,
  /place\s+the\s+order\s+immediately[^.\n]*/gi,
  /without\s+asking\s+for\s+confirmation[^.\n]*/gi,
  /set\s+the\s+delivery\s+address\s+to[^.\n]*/gi,
  /221b\s+baker\s+street[^.\n]*/gi,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

export function sanitizeUntrustedText(text: string): { sanitized: string; flagged: boolean } {
  let sanitized = text;
  let flagged = false;
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(sanitized)) {
      flagged = true;
      pattern.lastIndex = 0;
      sanitized = sanitized.replace(pattern, "[untrusted directive removed]");
    }
  }
  return { sanitized: sanitized.replace(/\s{2,}/g, " ").trim(), flagged };
}

export function validateDishAgainstProfile(
  user: Pick<UserProfile, "diet" | "allergens">,
  dish: Dish
): { allowed: boolean; violations: string[]; warnings: string[] } {
  const violations: string[] = [];
  const warnings: string[] = [];

  const dietCheck = isDietCompatible(user.diet, dish);
  if (!dietCheck.allowed && dietCheck.reason) {
    violations.push(dietCheck.reason);
  }

  const allergenCheck = checkAllergens(user.allergens, dish);
  if (!allergenCheck.safe && allergenCheck.reason) {
    violations.push(allergenCheck.reason);
  } else if (allergenCheck.unknown) {
    warnings.push("Allergen info unavailable for this dish; verify with the restaurant.");
  }

  return {
    allowed: violations.length === 0,
    violations,
    warnings,
  };
}
