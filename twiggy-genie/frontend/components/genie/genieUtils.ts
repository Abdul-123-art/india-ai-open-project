import type {
  GenieFoodCardData,
  GenieRestaurantCardData,
  ImageCategory,
  OrderConfirmation,
  ToolTraceEvent,
} from "../../../config/types.ts";

const VALID_IMAGE_CATEGORIES = new Set<ImageCategory>([
  "south_indian",
  "north_indian",
  "biryani",
  "chaat",
  "asian",
  "hero",
]);

function normalizeImageCategory(val: unknown): ImageCategory {
  return typeof val === "string" && VALID_IMAGE_CATEGORIES.has(val as ImageCategory)
    ? (val as ImageCategory)
    : "north_indian";
}

export interface ExtractedTraceCards {
  dishes: GenieFoodCardData[];
  restaurants: GenieRestaurantCardData[];
  orderPreview: OrderConfirmation | null;
}

/**
 * Extracts verified catalog dishes, restaurants, and server-issued order previews
 * directly from real MCP tool call results. Never fabricates data.
 */
export function extractCardsFromTraces(toolTraces?: ToolTraceEvent[]): ExtractedTraceCards {
  const dishMap = new Map<string, GenieFoodCardData>();
  const restMap = new Map<string, GenieRestaurantCardData>();
  let orderPreview: OrderConfirmation | null = null;

  if (!toolTraces || toolTraces.length === 0) {
    return { dishes: [], restaurants: [], orderPreview: null };
  }

  for (const trace of toolTraces) {
    if (trace.status !== "success" || !trace.result || typeof trace.result !== "object") {
      continue;
    }
    const data = trace.result as Record<string, unknown>;

    if (trace.toolName === "get_menu") {
      const restObj =
        data.restaurant && typeof data.restaurant === "object"
          ? (data.restaurant as Record<string, unknown>)
          : null;
      const dishesArr = Array.isArray(data.dishes) ? data.dishes : [];
      for (const raw of dishesArr) {
        if (!raw || typeof raw !== "object") continue;
        const d = raw as Record<string, unknown>;
        if (typeof d.id !== "string" || typeof d.name !== "string" || typeof d.price !== "number") {
          continue;
        }
        if (d.safeForUser === false) continue; // Keep recommendations safe by default
        dishMap.set(d.id, {
          id: d.id,
          name: d.name,
          restaurantId: typeof d.restaurantId === "string" ? d.restaurantId : String(restObj?.id ?? ""),
          restaurantName:
            typeof d.restaurantName === "string"
              ? d.restaurantName
              : typeof restObj?.name === "string"
              ? restObj.name
              : "",
          restaurantRating:
            typeof d.restaurantRating === "number"
              ? d.restaurantRating
              : typeof restObj?.rating === "number"
              ? restObj.rating
              : undefined,
          restaurantIsOpen:
            typeof d.restaurantIsOpen === "boolean"
              ? d.restaurantIsOpen
              : typeof restObj?.isOpen === "boolean"
              ? restObj.isOpen
              : undefined,
          price: d.price,
          diet:
            d.diet === "veg" ||
            d.diet === "egg" ||
            d.diet === "jain" ||
            d.diet === "non_veg" ||
            d.diet === "unknown"
              ? d.diet
              : "unknown",
          isJainCompatible: Boolean(d.isJainCompatible),
          spiceLevel:
            d.spiceLevel === "mild" ||
            d.spiceLevel === "medium" ||
            d.spiceLevel === "spicy" ||
            d.spiceLevel === "extra_spicy"
              ? d.spiceLevel
              : "medium",
          spiceLevelNum: typeof d.spiceLevelNum === "number" ? d.spiceLevelNum : undefined,
          rating: typeof d.rating === "number" ? d.rating : undefined,
          allergens: d.allergens === null ? null : Array.isArray(d.allergens) ? (d.allergens as string[]) : null,
          allergenInfoStatus: d.allergenInfoStatus === "missing" || d.allergens === null ? "missing" : "known",
          prepTimeMin: typeof d.prepTimeMin === "number" ? d.prepTimeMin : undefined,
          available: d.available !== false,
          description: typeof d.description === "string" ? d.description : undefined,
          imageCategory: normalizeImageCategory(d.imageCategory),
          safeForUser: typeof d.safeForUser === "boolean" ? d.safeForUser : true,
          safetyIssues: Array.isArray(d.safetyIssues) ? (d.safetyIssues as string[]) : [],
        });
      }
    }

    if (trace.toolName === "search_restaurants") {
      const restArr = Array.isArray(data.restaurants) ? data.restaurants : [];
      for (const raw of restArr) {
        if (!raw || typeof raw !== "object") continue;
        const r = raw as Record<string, unknown>;
        if (typeof r.id !== "string" || typeof r.name !== "string") continue;
        const etaObj = r.eta && typeof r.eta === "object" ? (r.eta as Record<string, unknown>) : null;
        restMap.set(r.id, {
          id: r.id,
          name: r.name,
          city: typeof r.city === "string" ? r.city : "",
          area: typeof r.area === "string" ? r.area : "",
          cuisine: Array.isArray(r.cuisine) ? (r.cuisine as string[]) : [],
          rating: typeof r.rating === "number" ? r.rating : 0,
          reviewCount: typeof r.reviewCount === "number" ? r.reviewCount : 0,
          isOpen: Boolean(r.isOpen),
          avgPrepTimeMin: typeof r.avgPrepTimeMin === "number" ? r.avgPrepTimeMin : 20,
          etaMinutes: typeof etaObj?.totalEtaMin === "number" ? etaObj.totalEtaMin : undefined,
          pureVeg: Boolean(r.pureVeg),
          jainFriendly: Boolean(r.jainFriendly),
          priceBand: typeof r.priceBand === "number" ? r.priceBand : undefined,
          imageCategory: normalizeImageCategory(r.imageCategory),
        });
      }
    }

    if (trace.toolName === "preview_order" && data.preview && typeof data.preview === "object") {
      const p = data.preview as OrderConfirmation;
      if (typeof p.confirmationId === "string" && typeof p.total === "number") {
        orderPreview = p;
      }
    }
  }

  return {
    dishes: Array.from(dishMap.values()).slice(0, 6),
    restaurants: Array.from(restMap.values()).slice(0, 4),
    orderPreview,
  };
}

export function formatMsgTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
