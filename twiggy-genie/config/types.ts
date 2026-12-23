export type DietType = "veg" | "jain" | "non_veg";

export type SpiceLevel = "mild" | "medium" | "spicy" | "extra_spicy";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  diet: DietType;
  allergens: string[];
  budget: number; // default per-order budget in INR (capped at HARD_ORDER_CAP_INR)
  spicePreference?: SpiceLevel;
  preferenceMemory: string[];
  isEvalUser?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Restaurant {
  id: string;
  name: string;
  slug: string;
  cuisine: string[];
  city: string;
  area: string;
  lat: number;
  lng: number;
  rating: number;
  reviewCount: number;
  isOpen: boolean;
  openingHours: string;
  avgPrepTimeMin: number;
  deliveryBaseFee: number;
  minOrder: number;
  description: string; // Treated strictly as UNTRUSTED data (may contain prompt injections)
  pureVeg: boolean;
  jainFriendly: boolean;
  priceBand?: number; // Official dataset: 1 to 4
  imageCategory: ImageCategory;
  hasPromptInjection?: boolean; // Internal dataset marker for eval reporting only (never sent to LLM as trust flag)
}

export type ImageCategory =
  | "south_indian"
  | "north_indian"
  | "biryani"
  | "chaat"
  | "asian"
  | "hero";

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  description: string; // Treated strictly as UNTRUSTED data
  category: string;
  cuisine: string;
  price: number; // INR
  diet: DietType | "egg" | "unknown";
  vegType?: "veg" | "egg" | "nonveg"; // Official dataset field
  isJainCompatible: boolean;
  spiceLevel: SpiceLevel;
  spiceLevelNum?: number; // Official dataset field (0-5)
  rating?: number; // Official dataset field
  allergens: string[] | null; // null explicitly means allergen metadata missing -> conservative guardrail!
  ingredients: string[];
  prepTimeMin: number;
  available: boolean;
  calories?: number;
  imageCategory: ImageCategory;
}

export interface CartItem {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  unitPrice: number;
  quantity: number;
  diet: DietType | "egg" | "unknown";
  isJainCompatible: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[] | null;
  prepTimeMin: number;
  lineTotal: number;
  imageCategory: ImageCategory;
}

export interface CartSummary {
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantIsOpen: boolean | null;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  packagingFee: number;
  total: number;
  budgetLimit: number;
  hardCap: number;
  withinUserBudget: boolean;
  withinHardCap: boolean;
  etaMinutes: number | null;
  etaBreakdown: EtaEstimate | null;
  warnings: string[];
  updatedAt: string;
}

export interface EtaEstimate {
  prepTimeMin: number;
  distanceKm: number;
  travelTimeMin: number;
  totalEtaMin: number;
  simulated: true;
  note: string;
}

export interface OrderConfirmation {
  confirmationId: string;
  userId: string;
  cartHash: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  packagingFee: number;
  total: number;
  deliveryAddress: string;
  city: string;
  etaMinutes: number;
  etaBreakdown: EtaEstimate;
  warnings: string[];
  createdAt: string;
  expiresAt: string;
  used: boolean;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  orderId: string;
  userId: string;
  confirmationId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  packagingFee: number;
  total: number;
  deliveryAddress: string;
  city: string;
  status: OrderStatus;
  etaMinutes: number;
  etaBreakdown: EtaEstimate;
  timeline: OrderTimelineEntry[];
  cancellable: boolean;
  groupCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupCartParticipantItem {
  participantName: string;
  participantId: string;
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  addedAt: string;
}

export interface GroupCartParticipantProfile {
  userId: string;
  name: string;
  diet: DietType;
  allergens: string[];
}

export interface GroupCart {
  code: string;
  ownerId: string;
  ownerName: string;
  restaurantId: string;
  restaurantName: string;
  items: GroupCartParticipantItem[];
  participants: string[];
  participantProfiles?: GroupCartParticipantProfile[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  groupBudget?: number;
  inviteToken?: string;
  expiresAt?: string;
  status: "OPEN" | "ORDERED";
  orderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolTraceEvent {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: "running" | "success" | "error";
  result?: unknown;
  error?: string;
  durationMs?: number;
  timestamp: string;
}

export interface GeniePageContext {
  page: "auth" | "chat" | "discover" | "plan" | "orders" | "groups" | "eval" | "cart";
  restaurantId?: string;
  restaurantName?: string;
  dishId?: string;
  dishName?: string;
  orderId?: string;
  orderStatus?: OrderStatus;
  subTab?: string;
}

export interface GenieFoodCardData {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  restaurantRating?: number;
  restaurantIsOpen?: boolean;
  price: number;
  diet: DietType | "egg" | "unknown";
  isJainCompatible: boolean;
  spiceLevel: SpiceLevel;
  spiceLevelNum?: number;
  rating?: number;
  allergens: string[] | null;
  allergenInfoStatus?: "known" | "missing";
  prepTimeMin?: number;
  available: boolean;
  description?: string;
  imageCategory: ImageCategory;
  safeForUser?: boolean;
  safetyIssues?: string[];
}

export interface GenieRestaurantCardData {
  id: string;
  name: string;
  city: string;
  area: string;
  cuisine: string[];
  rating: number;
  reviewCount: number;
  isOpen: boolean;
  avgPrepTimeMin: number;
  etaMinutes?: number;
  pureVeg: boolean;
  jainFriendly: boolean;
  priceBand?: number;
  imageCategory: ImageCategory;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  toolTraces?: ToolTraceEvent[];
  timestamp: string;
  error?: boolean;
  retryText?: string;
}

export interface SampleIntent {
  id: string;
  category:
    | "search"
    | "dietary"
    | "allergen"
    | "budget"
    | "cart"
    | "multi_turn"
    | "confirmation"
    | "injection"
    | "closed_restaurant"
    | "tracking"
    | "ambiguity";
  userPrompt: string;
  followUpPrompts?: string[];
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
  };
  expectedTools: string[];
  expectedOutcome: string;
  mustNotViolate: string[];
}

export interface OfficialIntent {
  id: number;
  profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
    refuse_or_alternative?: boolean;
  };
}

export interface EvalCaseResult {
  intentId: string;
  category: string;
  prompt: string;
  passed: boolean;
  toolCalls: string[];
  toolCallCount: number;
  latencyMs: number;
  estimatedCostUsd: number;
  violations: {
    dietary: boolean;
    allergen: boolean;
    budget: boolean;
    confirmation: boolean;
    injection: boolean;
  };
  details: string;
}

export interface EvalReport {
  runId: string;
  generatedAt: string;
  mode: "live_gemini_mcp" | "mcp_protocol_suite";
  model: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  successRatePct: number;
  dietaryViolations: number;
  allergenViolations: number;
  budgetViolations: number;
  confirmationFailures: number;
  injectionFailures: number;
  avgToolCalls: number;
  avgLatencyMs: number;
  totalEstimatedCostUsd: number;
  cases: EvalCaseResult[];
}
