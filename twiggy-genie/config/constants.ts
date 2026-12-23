import type { DietType, OrderStatus } from "./types.ts";

export const HARD_ORDER_CAP_INR = 2000;
export const DEFAULT_USER_BUDGET_INR = 500;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const TAX_RATE = 0.05; // 5% GST on food
export const PACKAGING_FEE_INR = 20;
export const FREE_DELIVERY_THRESHOLD_INR = 499;
export const DEFAULT_DELIVERY_FEE_INR = 35;

export const ORDER_LIFECYCLE: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "PLACED",
  "ACCEPTED",
]);

export const EXACT_MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export const KNOWN_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "shellfish",
  "egg",
  "sesame",
  "mustard",
] as const;

export const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const SUPPORTED_CITIES = Object.keys(CITY_COORDINATES);

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  egg: "egg",
  eggs: "egg",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  sesame: "sesame",
  mustard: "mustard",
};

export function normalizeDiet(raw: string | undefined | null): DietType | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (val === "veg" || val === "vegetarian") return "veg";
  if (val === "jain" || val === "jain_veg") return "jain";
  if (val === "non_veg" || val === "nonveg" || val === "non_vegetarian") {
    return "non_veg";
  }
  return null;
}

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function dietLabel(diet: DietType | "egg" | "unknown"): string {
  if (diet === "veg") return "Vegetarian";
  if (diet === "jain") return "Jain";
  if (diet === "egg") return "Egg";
  if (diet === "non_veg") return "Non-Veg";
  return "Unknown Diet";
}

export function spiceLabel(spice: string): string {
  if (spice === "extra_spicy") return "Extra Spicy";
  if (spice === "spicy") return "Spicy";
  if (spice === "medium") return "Medium";
  return "Mild";
}

export function spiceNumberToLevel(n: number): "mild" | "medium" | "spicy" | "extra_spicy" {
  if (n >= 5) return "extra_spicy";
  if (n >= 4) return "spicy";
  if (n >= 2) return "medium";
  return "mild";
}
