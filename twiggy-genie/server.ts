import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import { z } from "zod";
import {
  HARD_ORDER_CAP_INR,
  SUPPORTED_CITIES,
  normalizeAllergen,
  normalizeDiet,
} from "./config/constants.ts";
import {
  type AuthenticatedRequest,
  createUserAccount,
  issueEvalToken,
  requireAuth,
  sanitizeUserProfile,
  signBearerToken,
  verifyPassword,
} from "./backend/auth.ts";
import {
  CommerceError,
  addGroupCartItem,
  addToCart,
  advanceOrderStatus,
  buildCartSummary,
  cancelOrder,
  checkoutGroupCart,
  clearCart,
  createGroupCart,
  getContextRecommendations,
  getMenu,
  listOrders,
  orderEvents,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
} from "./backend/commerce-service.ts";
import { db } from "./backend/db.ts";
import { MCP_TOOL_METADATA, handleMcpHttpRequest } from "./mcp/mcp-server.ts";
import { runGenieAgentTurn } from "./ai/agent.ts";
import { loadLatestReport, runMcpEvaluationSuite } from "./tests/eval-runner.ts";
import { getUserAnalytics } from "./backend/services/analytics-service.ts";
import {
  deleteMealPlan,
  generateAndSaveMealPlan,
  listMealPlans,
  removeMealPlanItem,
} from "./backend/services/meal-planner-service.ts";
import { compareDishes, compareRestaurants } from "./backend/services/nutrition-compare-service.ts";
import {
  OCCASION_OPTIONS,
  fetchLiveWeather,
  getPersonalizedRecommendations,
  optimizeBudgetCombos,
} from "./ai/recommendation-service.ts";
import { smartReorder } from "./backend/services/reorder-service.ts";
import {
  getUserSettings,
  listFavourites,
  listNotifications,
  markNotificationsRead,
  recordFeedback,
  toggleFavourite,
  updateUserSettings,
} from "./backend/services/settings-service.ts";
import { searchFoodByImage } from "./ai/vision-service.ts";
import { pool } from "./src/db/index.ts";
import type { Order, SpiceLevel } from "./config/types.ts";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

// Simple sliding-window in-memory rate limiter for auth/token/eval endpoints
const rateBuckets = new Map<string, number[]>();
const rateCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of rateBuckets.entries()) {
    const active = timestamps.filter((t) => now - t < 60_000);
    if (active.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, active);
  }
}, 5 * 60_000);
rateCleanupTimer.unref?.();

function rateLimit(maxPerMin: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const list = (rateBuckets.get(key) ?? []).filter((t) => now - t < 60_000);
    if (list.length >= maxPerMin) {
      res.status(429).json({ error: "Too many requests. Please wait a minute and retry." });
      return;
    }
    list.push(now);
    rateBuckets.set(key, list);
    next();
  };
}

function sendError(res: Response, err: unknown) {
  if (err instanceof CommerceError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      details: err.details ?? null,
    });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: "Invalid request payload.",
      code: "VALIDATION_ERROR",
      details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }
  console.error("[API ERROR]", err);
  const message = IS_PROD
    ? "Unexpected server error."
    : err instanceof Error
      ? err.message
      : "Unexpected server error.";
  res.status(500).json({ error: message, code: "INTERNAL_ERROR" });
}

async function startServer() {
  db.loadSampleIntents();
  const app = express();
  app.set("trust proxy", 1);

  // Strict CORS allowlist (never wildcard '*' or loose substring matching)
  const extraOrigins = new Set(
    (process.env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  let appOrigin: string | null = null;
  let appRunSuffix: string | null = null;
  if (process.env.APP_URL) {
    try {
      const parsedAppUrl = new URL(process.env.APP_URL);
      appOrigin = parsedAppUrl.origin;
      const runMatch = parsedAppUrl.hostname.match(/^ais-(?:dev|pre)(-[a-z0-9-]+\.[a-z0-9-]+\.run\.app)$/i);
      if (runMatch) {
        appRunSuffix = runMatch[1].toLowerCase();
      }
    } catch {
      appOrigin = null;
    }
  }

  function isAllowedOrigin(origin: string): boolean {
    if (extraOrigins.has(origin) || (appOrigin && origin === appOrigin)) {
      return true;
    }
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        (host === "localhost" || host === "127.0.0.1")
      ) {
        return true;
      }
      if (
        parsed.protocol === "https:" &&
        appRunSuffix &&
        (host === `ais-dev${appRunSuffix}` || host === `ais-pre${appRunSuffix}`)
      ) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true); // same-origin / curl / MCP Inspector / server-to-server
        return cb(null, isAllowedOrigin(origin));
      },
      credentials: false,
      allowedHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id"],
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );

  // Register vision upload route BEFORE global 1MB JSON parser so valid <=4MB images (base64 ~5.3MB) succeed
  app.post(
    "/api/vision/search",
    express.json({ limit: "6mb" }),
    requireAuth,
    rateLimit(15),
    async (req: AuthenticatedRequest, res) => {
      try {
        const schema = z.object({
          mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
          base64Data: z.string().min(10),
        });
        const parsed = schema.parse(req.body);
        const result = await searchFoodByImage(sanitizeUserProfile(req.user!), parsed);
        res.json(result);
      } catch (err) {
        if (err instanceof Error && /(Unsupported image|Image data is empty|4 MB upload limit)/.test(err.message)) {
          res.status(400).json({ error: err.message, code: "INVALID_IMAGE" });
          return;
        }
        sendError(res, err);
      }
    }
  );

  app.use(express.json({ limit: "1mb" }));

  // Basic security headers (omit X-Frame-Options to allow embedded hosting)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // ---------------- HEALTH & DATASET META ----------------
  app.get("/api/health", async (_req, res) => {
    try {
      res.json({
        ok: true,
        service: "twiggy-genie",
        dataset: await db.getDatasetStats(),
        aiConfigured: Boolean(process.env.GEMINI_API_KEY),
        mcpEndpoint: "/mcp",
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/mcp/info", (_req, res) => {
    res.json({
      endpoint: "/mcp",
      transport: "Streamable HTTP (stateless per-user Bearer auth)",
      authHeader: "Authorization: Bearer <token>",
      tokenMintEndpoint: "POST /api/eval/token",
      toolCount: MCP_TOOL_METADATA.length,
      tools: MCP_TOOL_METADATA,
    });
  });

  // ---------------- EVAL TOKEN ENDPOINT ----------------
  app.post("/api/eval/token", rateLimit(120), async (req, res) => {
    try {
      const schema = z.object({
        diet: z.string().min(1),
        allergens: z.array(z.string()).optional().default([]),
        city: z.string().optional(),
        budget: z.number().positive().max(HARD_ORDER_CAP_INR).optional(),
        name: z.string().max(80).optional(),
        address: z.string().max(240).optional(),
      });
      const parsed = schema.parse(req.body);
      const issued = await issueEvalToken(parsed);
      res.status(200).json(issued);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Invalid diet")) {
        res.status(400).json({ error: err.message, code: "INVALID_DIET" });
        return;
      }
      sendError(res, err);
    }
  });

  // ---------------- AUTHENTICATION & PROFILE ----------------
  app.post("/api/auth/register", rateLimit(30), async (req, res) => {
    try {
      const schema = z.object({
        email: z.string().email(),
        password: z.string().min(6),
        name: z.string().min(1).max(80),
        address: z.string().max(240).optional(),
        city: z.string().optional(),
        diet: z.string().optional(),
        allergens: z.array(z.string()).optional(),
        budget: z.number().positive().max(HARD_ORDER_CAP_INR).optional(),
      });
      const parsed = schema.parse(req.body);
      const { user, token, expiresAt } = await createUserAccount(parsed);
      res.status(201).json({
        token,
        expiresAt,
        user: sanitizeUserProfile(user),
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes("already exists")) {
        res.status(409).json({ error: err.message, code: "EMAIL_EXISTS" });
        return;
      }
      sendError(res, err);
    }
  });

  app.post("/api/auth/login", rateLimit(40), async (req, res) => {
    try {
      const schema = z.object({
        email: z.string().email(),
        password: z.string().min(1),
      });
      const { email, password } = schema.parse(req.body);
      const user = await db.getUserByEmail(email);
      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: "Invalid email or password.", code: "INVALID_CREDENTIALS" });
        return;
      }
      const { token, expiresAt } = signBearerToken(user);
      res.json({
        token,
        expiresAt,
        user: sanitizeUserProfile(user),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json({
        user: sanitizeUserProfile(req.user!),
        chatHistory: await db.getChatHistory(req.user!.id),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        name: z.string().min(1).max(80).optional(),
        address: z.string().min(2).max(240).optional(),
        city: z.string().optional(),
        diet: z.string().optional(),
        allergens: z.array(z.string()).optional(),
        budget: z.number().min(100).max(HARD_ORDER_CAP_INR).optional(),
        spicePreference: z.enum(["mild", "medium", "spicy", "extra_spicy"]).optional(),
        preferenceMemory: z.array(z.string().max(160)).max(12).optional(),
      });
      const patch = schema.parse(req.body);
      const user = req.user!;

      if (patch.name !== undefined) user.name = patch.name.trim();
      if (patch.address !== undefined) user.address = patch.address.trim();
      if (patch.city && SUPPORTED_CITIES.includes(patch.city)) user.city = patch.city;
      if (patch.diet) {
        const diet = normalizeDiet(patch.diet);
        if (!diet) {
          res.status(400).json({ error: "Invalid diet value." });
          return;
        }
        user.diet = diet;
      }
      if (patch.allergens !== undefined) {
        user.allergens = Array.from(new Set(patch.allergens.map(normalizeAllergen).filter(Boolean)));
      }
      if (patch.budget !== undefined) {
        user.budget = Math.min(HARD_ORDER_CAP_INR, Math.round(patch.budget));
      }
      if (patch.spicePreference !== undefined) {
        user.spicePreference = patch.spicePreference;
      }
      if (patch.preferenceMemory !== undefined) {
        user.preferenceMemory = patch.preferenceMemory;
      }
      user.updatedAt = new Date().toISOString();
      const saved = await db.putUser(user);
      const profile = sanitizeUserProfile(saved);

      res.json({
        user: profile,
        cart: await buildCartSummary(profile),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/chat/history", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await db.clearChatHistory(req.user!.id);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- COMMERCE API ----------------
  app.get("/api/restaurants", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const profile = sanitizeUserProfile(req.user!);
      const result = await searchRestaurants(profile, {
        query: typeof req.query.q === "string" ? req.query.q : undefined,
        city: typeof req.query.city === "string" ? req.query.city : undefined,
        cuisine: typeof req.query.cuisine === "string" ? req.query.cuisine : undefined,
        minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
        priceBand: req.query.priceBand ? Number(req.query.priceBand) : undefined,
        openOnly: req.query.openOnly === "true",
        pureVeg: req.query.pureVeg === "true",
        jainFriendly: req.query.jainFriendly === "true",
        limit: req.query.limit ? Number(req.query.limit) : 40,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/restaurants/:id/menu", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const profile = sanitizeUserProfile(req.user!);
      const result = await getMenu(profile, {
        restaurantId: String(req.params.id),
        query: typeof req.query.q === "string" ? req.query.q : undefined,
        diet: typeof req.query.diet === "string" ? req.query.diet : undefined,
        spiceLevel:
          typeof req.query.spiceLevel === "string"
            ? (req.query.spiceLevel as SpiceLevel)
            : undefined,
        maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
        includeBlocked: req.query.includeBlocked === "true",
        availableOnly: req.query.availableOnly === "true",
        limit: req.query.limit ? Number(req.query.limit) : 50,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/dishes", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const profile = sanitizeUserProfile(req.user!);
      const result = await getMenu(profile, {
        query: typeof req.query.q === "string" ? req.query.q : undefined,
        diet: typeof req.query.diet === "string" ? req.query.diet : undefined,
        spiceLevel:
          typeof req.query.spiceLevel === "string"
            ? (req.query.spiceLevel as SpiceLevel)
            : undefined,
        maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
        includeBlocked: req.query.includeBlocked === "true",
        availableOnly: req.query.availableOnly === "true",
        limit: req.query.limit ? Number(req.query.limit) : 40,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  // Cart endpoints
  app.get("/api/cart", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json({ cart: await buildCartSummary(sanitizeUserProfile(req.user!)) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cart/items", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(25).optional().default(1),
        replaceExistingCart: z.boolean().optional(),
      });
      const parsed = schema.parse(req.body);
      const cart = await addToCart(sanitizeUserProfile(req.user!), parsed);
      res.json({ cart });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.patch("/api/cart/items/:dishId", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ quantity: z.number().int().min(0).max(25) });
      const { quantity } = schema.parse(req.body);
      const cart = await updateCartItemQuantity(
        sanitizeUserProfile(req.user!),
        String(req.params.dishId),
        quantity
      );
      res.json({ cart });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/cart", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cart = await clearCart(sanitizeUserProfile(req.user!));
      res.json({ cart });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Order preview / place / list / track / cancel / simulate
  app.post("/api/orders/preview", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ deliveryAddress: z.string().max(240).optional() });
      const parsed = schema.parse(req.body ?? {});
      const preview = await previewOrder(sanitizeUserProfile(req.user!), parsed);
      res.json({ preview });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/orders/place", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ confirmationId: z.string().min(1) });
      const parsed = schema.parse(req.body);
      const order = await placeOrder(sanitizeUserProfile(req.user!), parsed);
      res.status(201).json({
        order,
        cart: await buildCartSummary(sanitizeUserProfile(req.user!)),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/orders", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json({ orders: await listOrders(sanitizeUserProfile(req.user!)) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Live Order Status SSE Stream (authenticated via Bearer header)
  app.get("/api/orders/stream", requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const listener = (order: Order) => {
      if (!res.writableEnded) {
        res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
      }
    };
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(`: ping\n\n`);
      }
    }, 20_000);

    const cleanup = () => {
      clearInterval(heartbeat);
      orderEvents.off(`order:${userId}`, listener);
    };
    orderEvents.on(`order:${userId}`, listener);
    req.on("close", cleanup);
    res.on("error", cleanup);
  });

  app.get("/api/orders/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const order = await trackOrder(sanitizeUserProfile(req.user!), String(req.params.id));
      res.json({ order });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/orders/:id/cancel", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ reason: z.string().max(240).optional() });
      const { reason } = schema.parse(req.body ?? {});
      const order = await cancelOrder(sanitizeUserProfile(req.user!), String(req.params.id), reason);
      res.json({ order });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/orders/:id/advance", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const order = await advanceOrderStatus(sanitizeUserProfile(req.user!), String(req.params.id));
      res.json({ order });
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- BONUS: CONTEXT RECOMMENDATIONS ----------------
  app.get("/api/context/recommendations", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json(await getContextRecommendations(sanitizeUserProfile(req.user!)));
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- TWIGGY GENIE 2.0: SETTINGS & MEMORY ----------------
  app.get("/api/settings", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json({ settings: await getUserSettings(req.user!.id) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.put("/api/settings", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        language: z.enum(["en", "te", "hi", "ta", "ur", "ml"]).optional(),
        autoDetectLanguage: z.boolean().optional(),
        theme: z.enum(["light", "dark", "system"]).optional(),
        fontSize: z.enum(["sm", "md", "lg"]).optional(),
        personalizationEnabled: z.boolean().optional(),
        voiceInputEnabled: z.boolean().optional(),
        voiceOutputEnabled: z.boolean().optional(),
        voiceAutoRead: z.boolean().optional(),
        voiceSpeed: z.number().min(0.6).max(1.6).optional(),
        voiceLang: z.string().min(2).max(16).optional(),
        notifyOrders: z.boolean().optional(),
        notifyAvailability: z.boolean().optional(),
        notifyGroups: z.boolean().optional(),
        selectedOccasions: z.array(z.string().max(40)).max(6).optional(),
      });
      const patch = schema.parse(req.body);
      const settings = await updateUserSettings(req.user!.id, patch);
      res.json({ settings });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/memory", requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ memory: req.user!.preferenceMemory });
  });

  app.post("/api/memory", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ entry: z.string().trim().min(2).max(160) });
      const { entry } = schema.parse(req.body);
      const user = req.user!;
      const merged = Array.from(new Set([...user.preferenceMemory, entry])).slice(-12);
      user.preferenceMemory = merged;
      user.updatedAt = new Date().toISOString();
      await db.putUser(user);
      res.json({ memory: merged, user: sanitizeUserProfile(user) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/memory/:index", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const idx = Number(req.params.index);
      const user = req.user!;
      if (!Number.isInteger(idx) || idx < 0 || idx >= user.preferenceMemory.length) {
        res.status(400).json({ error: "Invalid memory index." });
        return;
      }
      user.preferenceMemory = user.preferenceMemory.filter((_, i) => i !== idx);
      user.updatedAt = new Date().toISOString();
      await db.putUser(user);
      res.json({ memory: user.preferenceMemory, user: sanitizeUserProfile(user) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/memory", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user!;
      user.preferenceMemory = [];
      user.updatedAt = new Date().toISOString();
      await db.putUser(user);
      res.json({ memory: [], user: sanitizeUserProfile(user) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- TWIGGY GENIE 2.0: FAVOURITES & FEEDBACK ----------------
  app.get("/api/favourites", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json(await listFavourites(req.user!.id));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/favourites/toggle", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        itemType: z.enum(["dish", "restaurant"]),
        itemId: z.string().min(1),
      });
      const { itemType, itemId } = schema.parse(req.body);
      const result = await toggleFavourite(req.user!.id, itemType, itemId);
      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message.includes("not found")) {
        res.status(404).json({ error: err.message });
        return;
      }
      sendError(res, err);
    }
  });

  app.post("/api/recommendations/feedback", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        dishId: z.string().min(1),
        feedback: z.enum(["like", "dislike", "not_interested"]),
      });
      const { dishId, feedback } = schema.parse(req.body);
      res.json(await recordFeedback(req.user!.id, dishId, feedback));
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- TWIGGY GENIE 2.0: PERSONALIZED RECS, WEATHER & BUDGET ----------------
  app.get("/api/recommendations", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const modeParam = typeof req.query.mode === "string" ? req.query.mode : "for_you";
      const mode =
        modeParam === "different" || modeParam === "spicy_budget" ? modeParam : "for_you";
      const occasion = typeof req.query.occasion === "string" ? req.query.occasion : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 12;
      res.json(
        await getPersonalizedRecommendations(sanitizeUserProfile(req.user!), {
          mode,
          occasion,
          limit,
        })
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/weather", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const city =
        typeof req.query.city === "string" && req.query.city.trim()
          ? req.query.city.trim()
          : req.user!.city;
      const weather = await fetchLiveWeather(city);
      res.json({ weather, occasions: OCCASION_OPTIONS });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/budget/optimize", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        budget: z.number().min(100).max(HARD_ORDER_CAP_INR),
        includeCharges: z.boolean().optional(),
      });
      const { budget, includeCharges = true } = schema.parse(req.body);
      res.json(await optimizeBudgetCombos(sanitizeUserProfile(req.user!), budget, includeCharges));
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- TWIGGY GENIE 2.0: NUTRITION & COMPARISON ----------------
  app.post("/api/compare/restaurants", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ restaurantIds: z.array(z.string().min(1)).min(1).max(4) });
      const { restaurantIds } = schema.parse(req.body);
      res.json(await compareRestaurants(sanitizeUserProfile(req.user!), restaurantIds));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/compare/dishes", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ dishIds: z.array(z.string().min(1)).min(1).max(4) });
      const { dishIds } = schema.parse(req.body);
      res.json(await compareDishes(sanitizeUserProfile(req.user!), dishIds));
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- TWIGGY GENIE 2.0: MEAL PLANNER ----------------
  app.get("/api/meal-plans", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json(await listMealPlans(req.user!.id));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/meal-plans/generate", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        planType: z.enum(["daily", "weekly"]),
        budgetLimit: z.number().min(200).max(10000),
        cuisine: z.string().max(60).optional(),
      });
      const parsed = schema.parse(req.body);
      const plan = await generateAndSaveMealPlan(sanitizeUserProfile(req.user!), parsed);
      res.status(201).json({ plan });
    } catch (err) {
      if (err instanceof Error && err.message.includes("No safe available dishes")) {
        res.status(409).json({ error: err.message });
        return;
      }
      sendError(res, err);
    }
  });

  app.delete(
    "/api/meal-plans/:planId/items/:itemId",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        res.json(
          await removeMealPlanItem(
            req.user!.id,
            String(req.params.planId),
            String(req.params.itemId)
          )
        );
      } catch (err) {
        if (err instanceof Error && err.message.includes("not found")) {
          res.status(404).json({ error: err.message });
          return;
        }
        sendError(res, err);
      }
    }
  );

  app.delete("/api/meal-plans/:planId", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json(await deleteMealPlan(req.user!.id, String(req.params.planId)));
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- TWIGGY GENIE 2.0: SMART REORDER, ANALYTICS & NOTIFICATIONS ----------------
  app.post("/api/orders/:id/reorder", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await smartReorder(sanitizeUserProfile(req.user!), String(req.params.id));
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/analytics", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json(await getUserAnalytics(req.user!.id));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/notifications", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json(await listNotifications(req.user!.id));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/notifications/read", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({ id: z.string().optional() });
      const { id } = schema.parse(req.body ?? {});
      res.json(await markNotificationsRead(req.user!.id, id));
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- BONUS: GROUP ORDERING ----------------
  app.get("/api/group-carts", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.json({ groupCarts: await db.listGroupCartsByUser(req.user!.id) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/group-carts", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        restaurantId: z.string().min(1),
        groupBudget: z.number().min(100).max(HARD_ORDER_CAP_INR).optional(),
      });
      const { restaurantId, groupBudget } = schema.parse(req.body);
      const groupCart = await createGroupCart(
        sanitizeUserProfile(req.user!),
        restaurantId,
        groupBudget
      );
      res.status(201).json({ groupCart });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/group-carts/:code", requireAuth, rateLimit(60), async (req: AuthenticatedRequest, res) => {
    try {
      const gc = await db.getGroupCart(String(req.params.code));
      if (!gc) {
        res.status(404).json({ error: "Group cart code not found." });
        return;
      }
      if (gc.expiresAt && Date.now() > new Date(gc.expiresAt).getTime()) {
        res.status(410).json({ error: "This group cart invite link has expired." });
        return;
      }
      if (gc.ownerId !== req.user!.id) {
        const {
          inviteToken: _hiddenToken,
          ownerId: _hiddenOwner,
          participantProfiles,
          ...publicFields
        } = gc;
        res.json({
          groupCart: {
            ...publicFields,
            items: gc.items.map(({ participantId: _hiddenParticipant, ...item }) => item),
            participantProfiles: participantProfiles?.map(
              ({ userId: _hiddenUserId, ...pub }) => ({ ...pub, userId: "" })
            ),
          },
        });
        return;
      }
      res.json({ groupCart: gc });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/group-carts/:code/items", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(10).optional().default(1),
        participantName: z.string().max(60).optional(),
      });
      const parsed = schema.parse(req.body);
      const groupCart = await addGroupCartItem(
        sanitizeUserProfile(req.user!),
        String(req.params.code),
        parsed.dishId,
        parsed.quantity,
        parsed.participantName
      );
      res.json({ groupCart });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/group-carts/:code/checkout", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const preview = await checkoutGroupCart(
        sanitizeUserProfile(req.user!),
        String(req.params.code)
      );
      res.json({ preview, cart: await buildCartSummary(sanitizeUserProfile(req.user!)) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // ---------------- REMOTE MCP SERVER ----------------
  app.all("/mcp", handleMcpHttpRequest);

  // ---------------- GENIE ASSISTANT STREAMING CHAT ----------------
  app.post("/api/agent/chat", requireAuth, async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      message: z.string().min(1).max(1000),
      history: z
        .array(
          z.object({
            role: z.enum(["user", "assistant"]),
            text: z.string().max(4000),
          })
        )
        .optional()
        .default([]),
      languageOverride: z.enum(["en", "te", "hi", "ta", "ur", "ml"]).optional(),
      pageContext: z
        .object({
          page: z.enum(["auth", "chat", "discover", "plan", "orders", "groups", "eval", "cart"]),
          restaurantId: z.string().max(80).optional(),
          restaurantName: z.string().max(120).optional(),
          dishId: z.string().max(80).optional(),
          dishName: z.string().max(120).optional(),
          orderId: z.string().max(80).optional(),
          orderStatus: z
            .enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"])
            .optional(),
          subTab: z.string().max(40).optional(),
        })
        .optional(),
    });

    let parsed;
    try {
      parsed = schema.parse(req.body);
    } catch (err) {
      sendError(res, err);
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    let clientClosed = false;
    req.on("close", () => {
      clientClosed = true;
    });

    const writeEvent = (event: string, data: unknown) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    const mcpUrl = `http://127.0.0.1:${PORT}/mcp`;
    try {
      const [settings, favs] = await Promise.all([
        getUserSettings(req.user!.id),
        listFavourites(req.user!.id),
      ]);
      const favouriteSummary = [
        favs.restaurants.length > 0
          ? `Restaurants: ${favs.restaurants.slice(0, 5).map((r) => r.name).join(", ")}`
          : "",
        favs.dishes.length > 0
          ? `Dishes: ${favs.dishes.slice(0, 6).map((d) => `${d.name} (${d.restaurantName})`).join(", ")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      await runGenieAgentTurn({
        user: sanitizeUserProfile(req.user!),
        bearerToken: req.bearerToken!,
        mcpUrl,
        userMessage: parsed.message,
        history: parsed.history,
        userContext: {
          preferredLanguage: parsed.languageOverride ?? settings.language,
          autoDetectLanguage: settings.autoDetectLanguage,
          personalizationEnabled: settings.personalizationEnabled,
          favouriteSummary,
          pageContext: parsed.pageContext,
        },
        callbacks: {
          onStatus: (message) => writeEvent("status", { message }),
          onToolStart: (trace) => writeEvent("tool_start", trace),
          onToolEnd: (trace) => writeEvent("tool_end", trace),
          onTextDelta: (chunk) => writeEvent("text_delta", { text: chunk }),
          onCartUpdate: (cart) => writeEvent("cart_update", { cart }),
          onFinal: (payload) => writeEvent("done", payload),
          onError: (error) => writeEvent("error", { error }),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Agent request failed.";
      writeEvent("error", { error: message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // ---------------- EVALUATION LAB ----------------
  app.get("/api/eval/intents", requireAuth, (_req, res) => {
    res.json({ intents: db.loadSampleIntents() });
  });

  app.get("/api/eval/report", requireAuth, (_req, res) => {
    res.json({ report: loadLatestReport() });
  });

  app.post("/api/eval/run", requireAuth, rateLimit(10), async (_req, res) => {
    try {
      const mcpUrl = `http://127.0.0.1:${PORT}/mcp`;
      const report = await runMcpEvaluationSuite(mcpUrl);
      res.json({ report });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Fallback 404 for unknown API paths
  app.use("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  // ---------------- VITE / STATIC SPA SERVING ----------------
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    // Skip Vite's client HMR WebSocket connection when HMR is disabled behind a proxy.
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          "transport.connect(createHMRHandler(handleMessage));",
          "/* HMR WebSocket disabled */"
        );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Twiggy Genie server running on http://localhost:${PORT}`);
    console.log(`  Commerce API: http://localhost:${PORT}/api/health`);
    console.log(`  Remote MCP:   http://localhost:${PORT}/mcp`);
    if (IS_PROD && (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16)) {
      console.warn(
        "[SECURITY WARNING] JWT_SECRET is unset or shorter than 16 chars in production; " +
          "ephemeral key will invalidate HMAC bearer tokens across restarts or multiple Cloud Run instances."
      );
    }
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully...`);
    clearInterval(rateCleanupTimer);
    httpServer.close(() => {
      pool
        .end()
        .catch(() => {})
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref?.();
  };
  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

startServer().catch((err) => {
  console.error("Failed to start Twiggy Genie server:", err);
  process.exit(1);
});
