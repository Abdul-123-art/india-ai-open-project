import type {
  CartSummary,
  EvalReport,
  GeniePageContext,
  GroupCart,
  Order,
  OrderConfirmation,
  SampleIntent,
  SpiceLevel,
  ToolTraceEvent,
  UserProfile,
} from "../../config/types.ts";

// Bearer token is held strictly in JS memory (never localStorage/sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  const res = await fetch(url, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () =>
    apiFetch<{
      ok: boolean;
      aiConfigured: boolean;
      mcpEndpoint: string;
      dataset: {
        restaurants: number;
        openRestaurants: number;
        closedRestaurants: number;
        injectionTestRestaurants: number;
        dishes: number;
        missingAllergenDishes: number;
        unknownDietDishes: number;
        sampleIntents: number;
      };
    }>("/api/health"),

  mcpInfo: () =>
    apiFetch<{
      endpoint: string;
      transport: string;
      authHeader: string;
      tokenMintEndpoint: string;
      toolCount: number;
      tools: Array<{ name: string; description: string; args: string[] }>;
    }>("/api/mcp/info"),

  login: (email: string, password: string) =>
    apiFetch<{ token: string; expiresAt: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    address: string;
    city: string;
    diet: string;
    allergens: string[];
    budget: number;
  }) =>
    apiFetch<{ token: string; expiresAt: string; user: UserProfile }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  issueEvalToken: (payload: {
    diet: string;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
    address?: string;
  }) =>
    apiFetch<{
      token: string;
      user_id: string;
      expires_at: string;
      profile: UserProfile;
    }>("/api/eval/token", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProfile: () =>
    apiFetch<{
      user: UserProfile;
      chatHistory: Array<{ role: "user" | "assistant"; text: string; timestamp: string }>;
    }>("/api/profile"),

  updateProfile: (patch: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile; cart: CartSummary }>("/api/profile", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),

  clearChatHistory: () =>
    apiFetch<{ ok: boolean }>("/api/chat/history", { method: "DELETE" }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    return apiFetch<{
      totalMatches: number;
      cityFilter: string;
      restaurants: Array<{
        id: string;
        name: string;
        cuisine: string[];
        city: string;
        area: string;
        rating: number;
        reviewCount: number;
        isOpen: boolean;
        openingHours: string;
        avgPrepTimeMin: number;
        deliveryBaseFee: number;
        minOrder: number;
        description: string;
        pureVeg: boolean;
        jainFriendly: boolean;
        priceBand?: number;
        imageCategory: string;
        untrustedContentSanitized: boolean;
        eta: {
          prepTimeMin: number;
          distanceKm: number;
          travelTimeMin: number;
          totalEtaMin: number;
          simulated: true;
          note: string;
        };
      }>;
    }>(`/api/restaurants?${qs.toString()}`);
  },

  getMenu: (
    restaurantId: string,
    params: {
      q?: string;
      diet?: string;
      spiceLevel?: SpiceLevel | "";
      maxPrice?: number;
      includeBlocked?: boolean;
      availableOnly?: boolean;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    return apiFetch<{
      restaurant: {
        id: string;
        name: string;
        city: string;
        area: string;
        isOpen: boolean;
        rating: number;
        cuisine: string[];
        description: string;
        openingHours: string;
        untrustedContentSanitized: boolean;
        eta: { totalEtaMin: number; prepTimeMin: number; travelTimeMin: number; distanceKm: number; note: string };
      } | null;
      filteredOutBySafety: number;
      totalMatching: number;
      dishes: Array<{
        id: string;
        restaurantId: string;
        restaurantName: string;
        restaurantIsOpen: boolean;
        name: string;
        description: string;
        category: string;
        cuisine: string;
        price: number;
        diet: "veg" | "egg" | "jain" | "non_veg" | "unknown";
        vegType?: "veg" | "egg" | "nonveg";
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
        imageCategory: string;
        safeForUser: boolean;
        safetyIssues: string[];
      }>;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${qs.toString()}`);
  },

  getCart: () => apiFetch<{ cart: CartSummary }>("/api/cart"),

  addToCart: (dishId: string, quantity = 1, replaceExistingCart = false) =>
    apiFetch<{ cart: CartSummary }>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ dishId, quantity, replaceExistingCart }),
    }),

  updateCartItem: (dishId: string, quantity: number) =>
    apiFetch<{ cart: CartSummary }>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => apiFetch<{ cart: CartSummary }>("/api/cart", { method: "DELETE" }),

  previewOrder: (deliveryAddress?: string) =>
    apiFetch<{ preview: OrderConfirmation }>("/api/orders/preview", {
      method: "POST",
      body: JSON.stringify({ deliveryAddress }),
    }),

  placeOrder: (confirmationId: string) =>
    apiFetch<{ order: Order; cart: CartSummary }>("/api/orders/place", {
      method: "POST",
      body: JSON.stringify({ confirmationId }),
    }),

  listOrders: () => apiFetch<{ orders: Order[] }>("/api/orders"),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  advanceOrder: (orderId: string) =>
    apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, {
      method: "POST",
    }),

  getContextRecommendations: () =>
    apiFetch<{
      mealPeriod: string;
      city: string;
      localHour: number;
      weatherHint: string;
      dishes: Array<{
        id: string;
        restaurantId: string;
        restaurantName: string;
        name: string;
        price: number;
        diet: "veg" | "jain" | "non_veg" | "unknown";
        spiceLevel: SpiceLevel;
        prepTimeMin: number;
        imageCategory: string;
      }>;
    }>("/api/context/recommendations"),

  listGroupCarts: () => apiFetch<{ groupCarts: GroupCart[] }>("/api/group-carts"),
  createGroupCart: (restaurantId: string, groupBudget?: number) =>
    apiFetch<{ groupCart: GroupCart }>("/api/group-carts", {
      method: "POST",
      body: JSON.stringify({ restaurantId, ...(groupBudget ? { groupBudget } : {}) }),
    }),
  getGroupCart: (code: string) =>
    apiFetch<{ groupCart: GroupCart }>(`/api/group-carts/${encodeURIComponent(code)}`),
  addGroupCartItem: (code: string, dishId: string, quantity: number, participantName?: string) =>
    apiFetch<{ groupCart: GroupCart }>(`/api/group-carts/${encodeURIComponent(code)}/items`, {
      method: "POST",
      body: JSON.stringify({ dishId, quantity, participantName }),
    }),
  checkoutGroupCart: (code: string) =>
    apiFetch<{ preview: OrderConfirmation; cart: CartSummary }>(
      `/api/group-carts/${encodeURIComponent(code)}/checkout`,
      { method: "POST" }
    ),

  // ---- Twiggy Genie 2.0 APIs ----
  getSettings: () => apiFetch<{ settings: UserSettingsClient }>("/api/settings"),
  updateSettings: (patch: Partial<UserSettingsClient>) =>
    apiFetch<{ settings: UserSettingsClient }>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),

  getMemory: () => apiFetch<{ memory: string[] }>("/api/memory"),
  addMemory: (entry: string) =>
    apiFetch<{ memory: string[]; user: UserProfile }>("/api/memory", {
      method: "POST",
      body: JSON.stringify({ entry }),
    }),
  deleteMemoryItem: (index: number) =>
    apiFetch<{ memory: string[]; user: UserProfile }>(`/api/memory/${index}`, {
      method: "DELETE",
    }),
  clearMemory: () =>
    apiFetch<{ memory: string[]; user: UserProfile }>("/api/memory", { method: "DELETE" }),

  getFavourites: () =>
    apiFetch<{
      dishIds: string[];
      restaurantIds: string[];
      dishes: Array<{
        itemId: string;
        name: string;
        restaurantId: string;
        restaurantName: string;
        price: number;
        diet: string;
        available: boolean;
        imageCategory: string;
      }>;
      restaurants: Array<{
        itemId: string;
        name: string;
        city: string;
        rating: number;
        isOpen: boolean;
        cuisine: string[];
        imageCategory: string;
      }>;
    }>("/api/favourites"),
  toggleFavourite: (itemType: "dish" | "restaurant", itemId: string) =>
    apiFetch<{ saved: boolean }>("/api/favourites/toggle", {
      method: "POST",
      body: JSON.stringify({ itemType, itemId }),
    }),
  sendRecommendationFeedback: (dishId: string, feedback: "like" | "dislike" | "not_interested") =>
    apiFetch<{ ok: boolean; dishId: string; feedback: string }>("/api/recommendations/feedback", {
      method: "POST",
      body: JSON.stringify({ dishId, feedback }),
    }),

  getRecommendations: (params: { mode?: "for_you" | "different" | "spicy_budget"; occasion?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.mode) qs.set("mode", params.mode);
    if (params.occasion) qs.set("occasion", params.occasion);
    if (params.limit) qs.set("limit", String(params.limit));
    return apiFetch<{
      mode: string;
      personalizationEnabled: boolean;
      weather: WeatherInfoClient;
      occasions: Array<{ id: string; label: string; categories: string[] }>;
      recommendations: Array<{
        id: string;
        restaurantId: string;
        restaurantName: string;
        rating: number;
        name: string;
        category: string;
        cuisine: string;
        price: number;
        diet: "veg" | "jain" | "non_veg" | "unknown";
        isJainCompatible: boolean;
        spiceLevel: SpiceLevel;
        prepTimeMin: number;
        allergens: string[] | null;
        calories: number | null;
        imageCategory: string;
        reasons: string[];
        feedback: string | null;
        isFavourite: boolean;
      }>;
    }>(`/api/recommendations?${qs.toString()}`);
  },

  optimizeBudget: (budget: number, includeCharges = true) =>
    apiFetch<{
      budget: number;
      includeCharges?: boolean;
      hardCap: number;
      city: string;
      combos: Array<{
        restaurantId: string;
        restaurantName: string;
        rating: number;
        items: Array<{
          id: string;
          name: string;
          category: string;
          price: number;
          spiceLevel: string;
          diet: string;
          calories: number | null;
        }>;
        subtotal: number;
        deliveryFee: number;
        packagingFee: number;
        taxes: number;
        finalTotal: number;
        remainingBudget: number;
      }>;
    }>("/api/budget/optimize", {
      method: "POST",
      body: JSON.stringify({ budget, includeCharges }),
    }),

  compareRestaurants: (restaurantIds: string[]) =>
    apiFetch<{
      restaurants: Array<{
        id: string;
        name: string;
        city: string;
        area: string;
        cuisine: string[];
        rating: number;
        reviewCount: number;
        isOpen: boolean;
        pureVeg: boolean;
        jainFriendly: boolean;
        avgPrepTimeMin: number;
        deliveryBaseFee: number;
        minOrder: number;
        etaMin: number;
        distanceKm: number;
        safeDishCount: number;
        minDishPrice: number | null;
        avgDishPrice: number | null;
      }>;
    }>("/api/compare/restaurants", {
      method: "POST",
      body: JSON.stringify({ restaurantIds }),
    }),

  compareDishes: (dishIds: string[]) =>
    apiFetch<{
      dishes: Array<{
        id: string;
        name: string;
        restaurantId: string;
        restaurantName: string;
        restaurantRating: number | null;
        price: number;
        category: string;
        cuisine: string;
        diet: "veg" | "jain" | "non_veg" | "unknown";
        isJainCompatible: boolean;
        spiceLevel: SpiceLevel;
        ingredients: string[];
        allergens: string[] | null;
        allergenStatus: "known" | "missing";
        prepTimeMin: number;
        available: boolean;
        safeForUser: boolean;
        safetyIssues: string[];
        nutrition: {
          calories: number | null;
          proteinG: number | null;
          carbsG: number | null;
          fatG: number | null;
          fibreG: number | null;
          sugarG: number | null;
          sodiumMg: number | null;
          sourceNote: string;
        };
      }>;
    }>("/api/compare/dishes", {
      method: "POST",
      body: JSON.stringify({ dishIds }),
    }),

  listMealPlans: () => apiFetch<{ plans: MealPlanClient[] }>("/api/meal-plans"),
  generateMealPlan: (payload: { planType: "daily" | "weekly"; budgetLimit: number; cuisine?: string }) =>
    apiFetch<{ plan: MealPlanClient }>("/api/meal-plans/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  removeMealPlanItem: (planId: string, itemId: string) =>
    apiFetch<{ ok: boolean; totalEstimatedCost: number }>(
      `/api/meal-plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" }
    ),
  deleteMealPlan: (planId: string) =>
    apiFetch<{ ok: boolean }>(`/api/meal-plans/${encodeURIComponent(planId)}`, {
      method: "DELETE",
    }),

  visionSearch: (mimeType: "image/jpeg" | "image/png" | "image/webp", base64Data: string) =>
    apiFetch<{
      isFood: boolean;
      detectedLabel: string;
      confidence: "low" | "medium" | "high";
      keywords?: string[];
      summary: string;
      allergenDisclaimer: string;
      matches: Array<{
        id: string;
        name: string;
        restaurantId: string;
        restaurantName: string;
        city: string;
        restaurantIsOpen: boolean;
        price: number;
        diet: "veg" | "jain" | "non_veg" | "unknown";
        spiceLevel: SpiceLevel;
        allergens: string[] | null;
        description: string;
        imageCategory: string;
        safeForUser: boolean;
        safetyIssues: string[];
      }>;
    }>("/api/vision/search", {
      method: "POST",
      body: JSON.stringify({ mimeType, base64Data }),
    }),

  smartReorder: (orderId: string) =>
    apiFetch<{
      preview: OrderConfirmation;
      cart: CartSummary;
      skippedItems: Array<{ name: string; reason: string }>;
    }>(`/api/orders/${encodeURIComponent(orderId)}/reorder`, { method: "POST" }),

  getAnalytics: () =>
    apiFetch<{
      totalOrders: number;
      cancelledOrders: number;
      totalSpend: number;
      avgOrderValue: number;
      mostOrderedCuisine: string;
      monthlySpend: Array<{ month: string; spend: number; count: number }>;
      cuisineBreakdown: Array<{ cuisine: string; count: number }>;
      favouriteDishes: Array<{ name: string; count: number; total: number }>;
      favouriteRestaurants: Array<{ name: string; count: number; total: number }>;
      recentOrders: Array<{
        orderId: string;
        restaurantName: string;
        total: number;
        status: string;
        createdAt: string;
      }>;
    }>("/api/analytics"),

  getNotifications: () =>
    apiFetch<{
      unreadCount: number;
      notifications: Array<{
        id: string;
        category: string;
        title: string;
        message: string;
        read: boolean;
        createdAt: string;
      }>;
    }>("/api/notifications"),
  markNotificationsRead: (id?: string) =>
    apiFetch<{ ok: boolean }>("/api/notifications/read", {
      method: "POST",
      body: JSON.stringify(id ? { id } : {}),
    }),

  getEvalIntents: () => apiFetch<{ intents: SampleIntent[] }>("/api/eval/intents"),
  getEvalReport: () => apiFetch<{ report: EvalReport | null }>("/api/eval/report"),
  runEval: () => apiFetch<{ report: EvalReport }>("/api/eval/run", { method: "POST" }),
};

export interface UserSettingsClient {
  userId: string;
  language: "en" | "te" | "hi" | "ta" | "ur" | "ml";
  autoDetectLanguage: boolean;
  theme: "light" | "dark" | "system";
  fontSize: "sm" | "md" | "lg";
  personalizationEnabled: boolean;
  voiceInputEnabled: boolean;
  voiceOutputEnabled: boolean;
  voiceAutoRead: boolean;
  voiceSpeed: number;
  voiceLang: string;
  notifyOrders: boolean;
  notifyAvailability: boolean;
  notifyGroups: boolean;
  selectedOccasions: string[];
  updatedAt: string;
}

export interface WeatherInfoClient {
  available: boolean;
  city: string;
  temperatureC?: number;
  condition?: string;
  suggestion?: string;
  source: string;
}

export interface MealPlanClient {
  id: string;
  title: string;
  planType: "daily" | "weekly";
  budgetLimit: number;
  totalEstimatedCost: number;
  notes: string;
  createdAt: string;
  items: Array<{
    id: string;
    dayOfWeek: number;
    mealSlot: string;
    dishId: string;
    restaurantId: string;
    dishName: string;
    restaurantName: string;
    price: number;
  }>;
}

/**
 * Streams SSE events from POST /api/agent/chat using Authorization: Bearer header.
 */
export async function streamAgentChat(
  message: string,
  history: Array<{ role: "user" | "assistant"; text: string }>,
  handlers: {
    onStatus: (msg: string) => void;
    onToolStart: (trace: ToolTraceEvent) => void;
    onToolEnd: (trace: ToolTraceEvent) => void;
    onTextDelta: (chunk: string) => void;
    onCartUpdate: (cart: CartSummary) => void;
    onDone: (payload: { text: string; toolTraces: ToolTraceEvent[]; model: string }) => void;
    onError: (err: string) => void;
  },
  extra?: {
    pageContext?: GeniePageContext;
    languageOverride?: "en" | "te" | "hi" | "ta" | "ur" | "ml";
  }
): Promise<void> {
  const res = await fetch("/api/agent/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify({
      message,
      history,
      ...(extra?.pageContext ? { pageContext: extra.pageContext } : {}),
      ...(extra?.languageOverride ? { languageOverride: extra.languageOverride } : {}),
    }),
  });

  if (!res.ok || !res.body) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    handlers.onError(errBody.error || `Chat request failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length === 0) continue;
      const raw = dataLines.join("\n");
      try {
        const payload = JSON.parse(raw);
        if (eventName === "status") handlers.onStatus(payload.message);
        else if (eventName === "tool_start") handlers.onToolStart(payload);
        else if (eventName === "tool_end") handlers.onToolEnd(payload);
        else if (eventName === "text_delta") handlers.onTextDelta(payload.text);
        else if (eventName === "cart_update") handlers.onCartUpdate(payload.cart);
        else if (eventName === "done") handlers.onDone(payload);
        else if (eventName === "error") handlers.onError(payload.error);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}

/**
 * Authenticated SSE subscription for live order lifecycle updates.
 */
export function subscribeOrderStream(
  onOrderUpdate: (order: Order) => void
): () => void {
  const controller = new AbortController();

  (async () => {
    let delayMs = 2000;
    while (!controller.signal.aborted) {
      try {
        const res = await fetch("/api/orders/stream", {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          // Stop reconnecting if token is missing/expired
          return;
        }
        if (!res.ok || !res.body) {
          throw new Error(`Stream status ${res.status}`);
        }
        delayMs = 2000;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            let eventName = "";
            let dataLine = "";
            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              if (line.startsWith("data:")) dataLine = line.slice(5).trim();
            }
            if (eventName === "order_update" && dataLine) {
              try {
                onOrderUpdate(JSON.parse(dataLine) as Order);
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
      }

      if (controller.signal.aborted) return;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, delayMs);
        controller.signal.addEventListener(
          "abort",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
      delayMs = Math.min(delayMs * 2, 30_000);
    }
  })();

  return () => controller.abort();
}
