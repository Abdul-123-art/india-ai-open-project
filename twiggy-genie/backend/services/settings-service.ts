import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { pgDb } from "../../src/db/index.ts";
import {
  analyticsEvents,
  recommendationFeedback,
  userFavourites,
  userNotifications,
  userSettings,
} from "../../src/db/schema.ts";
import { sanitizeDbError } from "../../src/db/users.ts";
import { db } from "../db.ts";

export interface UserSettingsDTO {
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

export async function getUserSettings(userId: string): Promise<UserSettingsDTO> {
  try {
    const [row] = await pgDb
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    if (!row) {
      return {
        userId,
        language: "en",
        autoDetectLanguage: true,
        theme: "light",
        fontSize: "md",
        personalizationEnabled: true,
        voiceInputEnabled: true,
        voiceOutputEnabled: true,
        voiceAutoRead: false,
        voiceSpeed: 1,
        voiceLang: "en-IN",
        notifyOrders: true,
        notifyAvailability: true,
        notifyGroups: true,
        selectedOccasions: [],
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      userId: row.userId,
      language: row.language as UserSettingsDTO["language"],
      autoDetectLanguage: row.autoDetectLanguage,
      theme: row.theme as UserSettingsDTO["theme"],
      fontSize: row.fontSize as UserSettingsDTO["fontSize"],
      personalizationEnabled: row.personalizationEnabled,
      voiceInputEnabled: row.voiceInputEnabled,
      voiceOutputEnabled: row.voiceOutputEnabled,
      voiceAutoRead: row.voiceAutoRead,
      voiceSpeed: Number(row.voiceSpeed) || 1,
      voiceLang: row.voiceLang,
      notifyOrders: row.notifyOrders,
      notifyAvailability: row.notifyAvailability,
      notifyGroups: row.notifyGroups,
      selectedOccasions: Array.isArray(row.selectedOccasions) ? row.selectedOccasions : [],
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (err) {
    throw sanitizeDbError(err, "getUserSettings");
  }
}

export async function updateUserSettings(
  userId: string,
  patch: Partial<Omit<UserSettingsDTO, "userId" | "updatedAt">>
): Promise<UserSettingsDTO> {
  try {
    const current = await getUserSettings(userId);
    const merged: UserSettingsDTO = {
      ...current,
      ...patch,
      userId,
      updatedAt: new Date().toISOString(),
    };
    const voiceSpeedStr = Math.min(1.6, Math.max(0.6, Number(merged.voiceSpeed) || 1)).toFixed(2);
    const now = new Date();

    await pgDb
      .insert(userSettings)
      .values({
        userId,
        language: merged.language,
        autoDetectLanguage: merged.autoDetectLanguage,
        theme: merged.theme,
        fontSize: merged.fontSize,
        personalizationEnabled: merged.personalizationEnabled,
        voiceInputEnabled: merged.voiceInputEnabled,
        voiceOutputEnabled: merged.voiceOutputEnabled,
        voiceAutoRead: merged.voiceAutoRead,
        voiceSpeed: voiceSpeedStr,
        voiceLang: merged.voiceLang,
        notifyOrders: merged.notifyOrders,
        notifyAvailability: merged.notifyAvailability,
        notifyGroups: merged.notifyGroups,
        selectedOccasions: merged.selectedOccasions,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          language: merged.language,
          autoDetectLanguage: merged.autoDetectLanguage,
          theme: merged.theme,
          fontSize: merged.fontSize,
          personalizationEnabled: merged.personalizationEnabled,
          voiceInputEnabled: merged.voiceInputEnabled,
          voiceOutputEnabled: merged.voiceOutputEnabled,
          voiceAutoRead: merged.voiceAutoRead,
          voiceSpeed: voiceSpeedStr,
          voiceLang: merged.voiceLang,
          notifyOrders: merged.notifyOrders,
          notifyAvailability: merged.notifyAvailability,
          notifyGroups: merged.notifyGroups,
          selectedOccasions: merged.selectedOccasions,
          updatedAt: now,
        },
      });

    return {
      ...merged,
      voiceSpeed: Number(voiceSpeedStr),
      updatedAt: now.toISOString(),
    };
  } catch (err) {
    throw sanitizeDbError(err, "updateUserSettings");
  }
}

// ---- Favourites & Real Availability Alerts ----
export async function listFavourites(userId: string) {
  try {
    const rows = await pgDb
      .select()
      .from(userFavourites)
      .where(eq(userFavourites.userId, userId))
      .orderBy(desc(userFavourites.createdAt));

    const dishesOut = [];
    const restaurantsOut = [];

    for (const row of rows) {
      if (row.itemType === "dish") {
        const d = await db.getDishById(row.itemId);
        if (d) {
          const r = await db.getRestaurantById(d.restaurantId);
          dishesOut.push({
            itemId: d.id,
            name: d.name,
            restaurantId: d.restaurantId,
            restaurantName: r?.name ?? d.restaurantId,
            price: d.price,
            diet: d.diet,
            available: d.available && Boolean(r?.isOpen),
            imageCategory: d.imageCategory,
          });
        }
      } else if (row.itemType === "restaurant") {
        const r = await db.getRestaurantById(row.itemId);
        if (r) {
          restaurantsOut.push({
            itemId: r.id,
            name: r.name,
            city: r.city,
            rating: r.rating,
            isOpen: r.isOpen,
            cuisine: r.cuisine,
            imageCategory: r.imageCategory,
          });
        }
      }
    }

    return {
      dishIds: dishesOut.map((d) => d.itemId),
      restaurantIds: restaurantsOut.map((r) => r.itemId),
      dishes: dishesOut,
      restaurants: restaurantsOut,
    };
  } catch (err) {
    throw sanitizeDbError(err, "listFavourites");
  }
}

export async function toggleFavourite(
  userId: string,
  itemType: "dish" | "restaurant",
  itemId: string
): Promise<{ saved: boolean }> {
  try {
    const [existing] = await pgDb
      .select()
      .from(userFavourites)
      .where(
        and(
          eq(userFavourites.userId, userId),
          eq(userFavourites.itemType, itemType),
          eq(userFavourites.itemId, itemId)
        )
      )
      .limit(1);

    if (existing) {
      await pgDb
        .delete(userFavourites)
        .where(
          and(
            eq(userFavourites.userId, userId),
            eq(userFavourites.itemType, itemType),
            eq(userFavourites.itemId, itemId)
          )
        );
      return { saved: false };
    }

    let available: boolean | null = null;
    if (itemType === "dish") {
      const d = await db.getDishById(itemId);
      if (!d) throw new Error("Dish not found.");
      const r = await db.getRestaurantById(d.restaurantId);
      available = d.available && Boolean(r?.isOpen);
    } else {
      const r = await db.getRestaurantById(itemId);
      if (!r) throw new Error("Restaurant not found.");
      available = r.isOpen;
    }

    await pgDb.insert(userFavourites).values({
      userId,
      itemType,
      itemId,
      lastKnownAvailable: available,
      createdAt: new Date(),
    });

    await logAnalyticsEvent(userId, "favourite_added", { itemType, itemId });
    return { saved: true };
  } catch (err) {
    if (err instanceof Error && err.message.includes("not found")) throw err;
    throw sanitizeDbError(err, "toggleFavourite");
  }
}

// ---- Recommendation Feedback ----
export async function recordFeedback(
  userId: string,
  dishId: string,
  feedback: "like" | "dislike" | "not_interested"
) {
  try {
    await pgDb
      .delete(recommendationFeedback)
      .where(
        and(
          eq(recommendationFeedback.userId, userId),
          eq(recommendationFeedback.dishId, dishId)
        )
      );

    await pgDb.insert(recommendationFeedback).values({
      id: `fb_${crypto.randomBytes(6).toString("hex")}`,
      userId,
      dishId,
      feedback,
      createdAt: new Date(),
    });

    await logAnalyticsEvent(userId, "recommendation_feedback", { dishId, feedback });
    return { ok: true, dishId, feedback };
  } catch (err) {
    throw sanitizeDbError(err, "recordFeedback");
  }
}

export async function getUserFeedbackMap(userId: string): Promise<Map<string, string>> {
  try {
    const rows = await pgDb
      .select()
      .from(recommendationFeedback)
      .where(eq(recommendationFeedback.userId, userId));
    const map = new Map<string, string>();
    for (const r of rows) map.set(r.dishId, r.feedback);
    return map;
  } catch (err) {
    throw sanitizeDbError(err, "getUserFeedbackMap");
  }
}

// ---- Notifications & Real Availability Checks ----
export async function createNotification(
  userId: string,
  category: "order" | "availability" | "group" | "account",
  title: string,
  message: string,
  metadata: Record<string, unknown> = {}
) {
  try {
    const settings = await getUserSettings(userId);
    if (category === "order" && !settings.notifyOrders) return null;
    if (category === "availability" && !settings.notifyAvailability) return null;
    if (category === "group" && !settings.notifyGroups) return null;

    const [inserted] = await pgDb
      .insert(userNotifications)
      .values({
        id: `ntf_${crypto.randomBytes(6).toString("hex")}`,
        userId,
        category,
        title,
        message,
        metadata,
        read: false,
        createdAt: new Date(),
      })
      .returning();
    return inserted;
  } catch (err) {
    throw sanitizeDbError(err, "createNotification");
  }
}

export async function listNotifications(userId: string) {
  try {
    // Check live availability of saved favourites and emit honest alerts if state changed
    const settings = await getUserSettings(userId);
    if (settings.notifyAvailability) {
      const favRows = await pgDb
        .select()
        .from(userFavourites)
        .where(eq(userFavourites.userId, userId));

      for (const fav of favRows) {
        let nowAvail = false;
        let label = fav.itemId;
        if (fav.itemType === "dish") {
          const d = await db.getDishById(fav.itemId);
          if (!d) continue;
          const r = await db.getRestaurantById(d.restaurantId);
          nowAvail = d.available && Boolean(r?.isOpen);
          label = d.name;
        } else {
          const r = await db.getRestaurantById(fav.itemId);
          if (!r) continue;
          nowAvail = r.isOpen;
          label = r.name;
        }

        if (fav.lastKnownAvailable !== null && fav.lastKnownAvailable !== nowAvail) {
          await pgDb
            .update(userFavourites)
            .set({ lastKnownAvailable: nowAvail })
            .where(
              and(
                eq(userFavourites.userId, userId),
                eq(userFavourites.itemType, fav.itemType),
                eq(userFavourites.itemId, fav.itemId)
              )
            );
          await createNotification(
            userId,
            "availability",
            nowAvail ? `${label} is now available` : `${label} is currently unavailable`,
            nowAvail
              ? `Your saved ${fav.itemType} "${label}" can be ordered now.`
              : `Your saved ${fav.itemType} "${label}" is currently closed or out of stock.`,
            { itemType: fav.itemType, itemId: fav.itemId, available: nowAvail }
          );
        }
      }
    }

    const rows = await pgDb
      .select()
      .from(userNotifications)
      .where(eq(userNotifications.userId, userId))
      .orderBy(desc(userNotifications.createdAt))
      .limit(30);

    return {
      unreadCount: rows.filter((r) => !r.read).length,
      notifications: rows.map((r) => ({
        id: r.id,
        category: r.category,
        title: r.title,
        message: r.message,
        metadata: r.metadata,
        read: r.read,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  } catch (err) {
    throw sanitizeDbError(err, "listNotifications");
  }
}

export async function markNotificationsRead(userId: string, id?: string) {
  try {
    if (id) {
      await pgDb
        .update(userNotifications)
        .set({ read: true })
        .where(and(eq(userNotifications.userId, userId), eq(userNotifications.id, id)));
    } else {
      await pgDb
        .update(userNotifications)
        .set({ read: true })
        .where(eq(userNotifications.userId, userId));
    }
    return { ok: true };
  } catch (err) {
    throw sanitizeDbError(err, "markNotificationsRead");
  }
}

export async function logAnalyticsEvent(
  userId: string,
  eventType: string,
  payload: Record<string, unknown> = {}
) {
  try {
    await pgDb.insert(analyticsEvents).values({
      id: `evt_${crypto.randomBytes(6).toString("hex")}`,
      userId,
      eventType,
      payload,
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking telemetry helper
  }
}
