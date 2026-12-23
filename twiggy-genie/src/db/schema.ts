import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type {
  CartItem,
  EtaEstimate,
  GroupCartParticipantItem,
  OrderTimelineEntry,
} from "../../config/types.ts";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  uid: text("uid").unique(), // Firebase Auth UID (nullable for eval/local accounts)
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull().default(""),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  city: text("city").notNull().default("Chennai"),
  diet: text("diet").notNull().default("veg"), // 'veg' | 'jain' | 'non_veg'
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  budget: integer("budget").notNull().default(500),
  spicePreference: text("spice_preference"),
  preferenceMemory: jsonb("preference_memory").$type<string[]>().notNull().default([]),
  isEvalUser: boolean("is_eval_user").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    cuisine: jsonb("cuisine").$type<string[]>().notNull(),
    city: text("city").notNull(),
    area: text("area").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: numeric("rating", { precision: 2, scale: 1 }).notNull(),
    reviewCount: integer("review_count").notNull().default(0),
    isOpen: boolean("is_open").notNull().default(true),
    openingHours: text("opening_hours").notNull(),
    avgPrepTimeMin: integer("avg_prep_time_min").notNull(),
    deliveryBaseFee: integer("delivery_base_fee").notNull(),
    minOrder: integer("min_order").notNull(),
    description: text("description").notNull().default(""),
    pureVeg: boolean("pure_veg").notNull().default(false),
    jainFriendly: boolean("jain_friendly").notNull().default(false),
    priceBand: integer("price_band").notNull().default(2),
    imageCategory: text("image_category").notNull(),
    hasPromptInjection: boolean("has_prompt_injection").notNull().default(false),
  },
  (table) => [
    index("restaurants_city_idx").on(table.city),
    index("restaurants_rating_idx").on(table.rating),
  ]
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull(),
    cuisine: text("cuisine").notNull(),
    price: integer("price").notNull(),
    diet: text("diet").notNull(), // 'veg' | 'egg' | 'jain' | 'non_veg' | 'unknown'
    vegType: text("veg_type").notNull().default("veg"), // 'veg' | 'egg' | 'nonveg'
    isJainCompatible: boolean("is_jain_compatible").notNull().default(false),
    spiceLevel: text("spice_level").notNull(),
    spiceLevelNum: integer("spice_level_num").notNull().default(2), // 0..5 official dataset
    rating: numeric("rating", { precision: 2, scale: 1 }).notNull().default("4.0"),
    allergens: jsonb("allergens").$type<string[] | null>(), // null = unknown allergen metadata
    ingredients: jsonb("ingredients").$type<string[]>().notNull().default([]),
    prepTimeMin: integer("prep_time_min").notNull(),
    available: boolean("available").notNull().default(true),
    calories: integer("calories"),
    imageCategory: text("image_category").notNull(),
  },
  (table) => [
    index("dishes_restaurant_id_idx").on(table.restaurantId),
    index("dishes_diet_idx").on(table.diet),
    index("dishes_price_idx").on(table.price),
  ]
);

export const cartItems = pgTable(
  "cart_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.dishId] })]
);

export const orderConfirmations = pgTable("order_confirmations", {
  confirmationId: text("confirmation_id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  cartHash: text("cart_hash").notNull(),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  restaurantName: text("restaurant_name").notNull(),
  items: jsonb("items").$type<CartItem[]>().notNull(),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull(),
  taxes: integer("taxes").notNull(),
  packagingFee: integer("packaging_fee").notNull(),
  total: integer("total").notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  city: text("city").notNull(),
  etaMinutes: integer("eta_minutes").notNull(),
  etaBreakdown: jsonb("eta_breakdown").$type<EtaEstimate>().notNull(),
  warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
  used: boolean("used").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const orders = pgTable("orders", {
  orderId: text("order_id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  confirmationId: text("confirmation_id")
    .notNull()
    .unique()
    .references(() => orderConfirmations.confirmationId),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  restaurantName: text("restaurant_name").notNull(),
  restaurantCity: text("restaurant_city").notNull(),
  items: jsonb("items").$type<CartItem[]>().notNull(),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull(),
  taxes: integer("taxes").notNull(),
  packagingFee: integer("packaging_fee").notNull(),
  total: integer("total").notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  city: text("city").notNull(),
  status: text("status").notNull().default("PLACED"),
  etaMinutes: integer("eta_minutes").notNull(),
  etaBreakdown: jsonb("eta_breakdown").$type<EtaEstimate>().notNull(),
  timeline: jsonb("timeline").$type<OrderTimelineEntry[]>().notNull(),
  cancellable: boolean("cancellable").notNull().default(true),
  groupCode: text("group_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupCarts = pgTable("group_carts", {
  code: text("code").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  ownerName: text("owner_name").notNull(),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  restaurantName: text("restaurant_name").notNull(),
  items: jsonb("items").$type<GroupCartParticipantItem[]>().notNull().default([]),
  participants: jsonb("participants").$type<string[]>().notNull().default([]),
  subtotal: integer("subtotal").notNull().default(0),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  taxes: integer("taxes").notNull().default(0),
  total: integer("total").notNull().default(0),
  status: text("status").notNull().default("OPEN"),
  orderId: text("order_id"),
  groupBudget: integer("group_budget"),
  inviteToken: text("invite_token").unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatMessages = pgTable("chat_messages", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // 'user' | 'assistant'
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---- Twiggy Genie 2.0 Extensions ----

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  language: text("language").notNull().default("en"), // en | te | hi | ta | ur | ml
  autoDetectLanguage: boolean("auto_detect_language").notNull().default(true),
  theme: text("theme").notNull().default("light"), // light | dark | system
  fontSize: text("font_size").notNull().default("md"), // sm | md | lg
  personalizationEnabled: boolean("personalization_enabled").notNull().default(true),
  voiceInputEnabled: boolean("voice_input_enabled").notNull().default(true),
  voiceOutputEnabled: boolean("voice_output_enabled").notNull().default(true),
  voiceAutoRead: boolean("voice_auto_read").notNull().default(false),
  voiceSpeed: numeric("voice_speed", { precision: 3, scale: 2 }).notNull().default("1.00"),
  voiceLang: text("voice_lang").notNull().default("en-IN"),
  notifyOrders: boolean("notify_orders").notNull().default(true),
  notifyAvailability: boolean("notify_availability").notNull().default(true),
  notifyGroups: boolean("notify_groups").notNull().default(true),
  selectedOccasions: jsonb("selected_occasions").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userFavourites = pgTable(
  "user_favourites",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: text("item_type").notNull(), // 'dish' | 'restaurant'
    itemId: text("item_id").notNull(),
    lastKnownAvailable: boolean("last_known_available"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.itemType, table.itemId] })]
);

export const recommendationFeedback = pgTable("recommendation_feedback", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  dishId: text("dish_id")
    .notNull()
    .references(() => dishes.id, { onDelete: "cascade" }),
  feedback: text("feedback").notNull(), // 'like' | 'dislike' | 'not_interested'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mealPlans = pgTable("meal_plans", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  planType: text("plan_type").notNull(), // 'daily' | 'weekly'
  budgetLimit: integer("budget_limit").notNull(),
  totalEstimatedCost: integer("total_estimated_cost").notNull().default(0),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mealPlanItems = pgTable("meal_plan_items", {
  id: text("id").primaryKey(),
  planId: text("plan_id")
    .notNull()
    .references(() => mealPlans.id, { onDelete: "cascade" }),
  dayOfWeek: integer("day_of_week").notNull(), // 0 (Mon) .. 6 (Sun)
  mealSlot: text("meal_slot").notNull(), // 'breakfast' | 'lunch' | 'snack' | 'dinner'
  dishId: text("dish_id")
    .notNull()
    .references(() => dishes.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  dishName: text("dish_name").notNull(),
  restaurantName: text("restaurant_name").notNull(),
  price: integer("price").notNull(),
});

export const userNotifications = pgTable("user_notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  category: text("category").notNull(), // 'order' | 'availability' | 'group' | 'account'
  title: text("title").notNull(),
  message: text("message").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const analyticsEvents = pgTable("analytics_events", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

