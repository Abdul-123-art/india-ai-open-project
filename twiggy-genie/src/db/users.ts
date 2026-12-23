import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import {
  DEFAULT_USER_BUDGET_INR,
  SUPPORTED_CITIES,
} from "../../config/constants.ts";
import type { DietType, SpiceLevel, UserProfile } from "../../config/types.ts";
import { pgDb } from "./index.ts";
import { users } from "./schema.ts";

export interface StoredUser extends UserProfile {
  passwordHash: string;
  uid?: string | null;
}

export function sanitizeDbError(error: unknown, context = "Database operation"): Error {
  console.error(`[Cloud SQL Error] ${context}:`, error);
  return new Error("Database query failed. Please try again later.", { cause: error });
}

export function mapUserRow(row: typeof users.$inferSelect): StoredUser {
  const diet = (row.diet === "jain" || row.diet === "non_veg" ? row.diet : "veg") as DietType;
  const spice = row.spicePreference as SpiceLevel | null;
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    passwordHash: row.passwordHash,
    name: row.name,
    address: row.address,
    city: SUPPORTED_CITIES.includes(row.city) ? row.city : row.city || "Chennai",
    diet,
    allergens: Array.isArray(row.allergens) ? row.allergens : [],
    budget: row.budget ?? DEFAULT_USER_BUDGET_INR,
    spicePreference: spice ?? undefined,
    preferenceMemory: Array.isArray(row.preferenceMemory) ? row.preferenceMemory : [],
    isEvalUser: row.isEvalUser,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getUserById(userId: string): Promise<StoredUser | undefined> {
  try {
    const [row] = await pgDb.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ? mapUserRow(row) : undefined;
  } catch (error) {
    throw sanitizeDbError(error, "getUserById");
  }
}

export async function getUserByEmail(email: string): Promise<StoredUser | undefined> {
  try {
    const target = email.trim().toLowerCase();
    const [row] = await pgDb.select().from(users).where(eq(users.email, target)).limit(1);
    return row ? mapUserRow(row) : undefined;
  } catch (error) {
    throw sanitizeDbError(error, "getUserByEmail");
  }
}

export async function getUserByUid(uid: string): Promise<StoredUser | undefined> {
  try {
    const [row] = await pgDb.select().from(users).where(eq(users.uid, uid)).limit(1);
    return row ? mapUserRow(row) : undefined;
  } catch (error) {
    throw sanitizeDbError(error, "getUserByUid");
  }
}

/**
 * Atomic upsert for Firebase-authenticated users.
 * Links by Firebase UID, or seamlessly binds an existing matching email record.
 */
export async function getOrCreateFirebaseUser(input: {
  uid: string;
  email: string;
  name?: string;
}): Promise<StoredUser> {
  const email = input.email.trim().toLowerCase();
  const displayName = input.name?.trim() || email.split("@")[0] || "Twiggy Diner";
  const now = new Date();

  try {
    const [existingByUid] = await pgDb
      .select()
      .from(users)
      .where(eq(users.uid, input.uid))
      .limit(1);

    if (existingByUid) {
      return mapUserRow(existingByUid);
    }

    const [existingByEmail] = await pgDb
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingByEmail) {
      const [linked] = await pgDb
        .update(users)
        .set({
          uid: input.uid,
          updatedAt: now,
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      return mapUserRow(linked);
    }

    const newId = `usr_fb_${crypto.randomBytes(6).toString("hex")}`;
    const [upserted] = await pgDb
      .insert(users)
      .values({
        id: newId,
        uid: input.uid,
        email,
        passwordHash: "",
        name: displayName,
        address: "Chennai Central",
        city: "Chennai",
        diet: "veg",
        allergens: [],
        budget: DEFAULT_USER_BUDGET_INR,
        preferenceMemory: [],
        isEvalUser: false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: now,
        },
      })
      .returning();

    return mapUserRow(upserted);
  } catch (error) {
    throw sanitizeDbError(error, "getOrCreateFirebaseUser");
  }
}

export async function upsertUser(user: StoredUser): Promise<StoredUser> {
  const email = user.email.trim().toLowerCase();
  const now = new Date();
  try {
    const [row] = await pgDb
      .insert(users)
      .values({
        id: user.id,
        uid: user.uid ?? null,
        email,
        passwordHash: user.passwordHash,
        name: user.name,
        address: user.address,
        city: user.city,
        diet: user.diet,
        allergens: user.allergens,
        budget: user.budget,
        spicePreference: user.spicePreference ?? null,
        preferenceMemory: user.preferenceMemory,
        isEvalUser: Boolean(user.isEvalUser),
        createdAt: user.createdAt ? new Date(user.createdAt) : now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          uid: user.uid ?? null,
          email,
          passwordHash: user.passwordHash,
          name: user.name,
          address: user.address,
          city: user.city,
          diet: user.diet,
          allergens: user.allergens,
          budget: user.budget,
          spicePreference: user.spicePreference ?? null,
          preferenceMemory: user.preferenceMemory,
          isEvalUser: Boolean(user.isEvalUser),
          updatedAt: now,
        },
      })
      .returning();
    return mapUserRow(row);
  } catch (error) {
    throw sanitizeDbError(error, "upsertUser");
  }
}
