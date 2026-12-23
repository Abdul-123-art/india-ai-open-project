import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import {
  DEFAULT_USER_BUDGET_INR,
  HARD_ORDER_CAP_INR,
  SUPPORTED_CITIES,
  normalizeAllergen,
  normalizeDiet,
} from "../config/constants.ts";
import type { DietType, UserProfile } from "../config/types.ts";
import { adminAuth } from "./firebase-admin.ts";
import { db, type StoredUser } from "./db.ts";

// Ephemeral CSPRNG fallback when JWT_SECRET is not provided in environment
const SIGNING_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString("hex");

const TOKEN_TTL_SEC = 24 * 60 * 60; // 24h

interface TokenPayload {
  sub: string; // user_id
  email: string;
  diet: DietType;
  isEval?: boolean;
  iat: number;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signBearerToken(
  user: Pick<UserProfile, "id" | "email" | "diet" | "isEvalUser">,
  ttlSec = TOKEN_TTL_SEC
): {
  token: string;
  expiresAt: string;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttlSec;
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    diet: user.diet,
    isEval: user.isEvalUser,
    iat: nowSec,
    exp: expSec,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac("sha256", SIGNING_SECRET)
    .update(data)
    .digest("base64url");

  return {
    token: `${data}.${sig}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
  };
}

function decodeJwtAlg(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(base64UrlDecode(parts[0])) as { alg?: string };
    return typeof header.alg === "string" ? header.alg : null;
  } catch {
    return null;
  }
}

export async function verifyBearerToken(
  token: string
): Promise<
  | { valid: true; user: StoredUser; authSource: "hmac" | "firebase" }
  | { valid: false; error: string; status?: number }
> {
  if (!token || typeof token !== "string") {
    return { valid: false, error: "Missing bearer token", status: 401 };
  }
  const trimmed = token.trim();
  const segments = trimmed.split(".");
  if (segments.length !== 3) {
    return { valid: false, error: "Malformed bearer token", status: 401 };
  }

  const alg = decodeJwtAlg(trimmed);

  // Firebase ID tokens are signed with RS256 by Google Identity Platform
  if (alg === "RS256") {
    try {
      const decoded = await adminAuth.verifyIdToken(trimmed);
      if (!decoded.uid || !decoded.email) {
        return { valid: false, error: "Firebase token missing user identity.", status: 401 };
      }
      const user = await db.getOrCreateFirebaseUser({
        uid: decoded.uid,
        email: decoded.email,
        name: typeof decoded.name === "string" ? decoded.name : undefined,
      });
      return { valid: true, user, authSource: "firebase" };
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Database query failed")) {
        return { valid: false, error: err.message, status: 500 };
      }
      return { valid: false, error: "Invalid or expired Firebase ID token.", status: 401 };
    }
  }

  // Local HMAC-SHA256 bearer tokens (used by /api/eval/token, password login, and MCP eval clients)
  const [header, body, sig] = segments;
  const expectedSig = crypto
    .createHmac("sha256", SIGNING_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, error: "Invalid token signature", status: 401 };
  }

  let payload: TokenPayload;
  try {
    payload = JSON.parse(base64UrlDecode(body)) as TokenPayload;
  } catch {
    return { valid: false, error: "Corrupted token payload", status: 401 };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    return { valid: false, error: "Token has expired", status: 401 };
  }

  try {
    const user = await db.getUserById(payload.sub);
    if (!user) {
      return { valid: false, error: "User account for token not found", status: 401 };
    }
    return { valid: true, user, authSource: "hmac" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Database query failed.";
    return { valid: false, error: msg, status: 500 };
  }
}

export function sanitizeUserProfile(user: StoredUser): UserProfile {
  const { passwordHash: _omitted, uid: _uid, ...profile } = user;
  return profile;
}

export function extractBearerFromHeader(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export interface AuthenticatedRequest extends Request {
  user?: StoredUser;
  bearerToken?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerFromHeader(req.headers.authorization);
  if (!token) {
    res
      .status(401)
      .json({ error: "Authentication required. Provide Authorization: Bearer <token>." });
    return;
  }
  const verified = await verifyBearerToken(token);
  if (!verified.valid) {
    res.status(verified.status ?? 401).json({ error: verified.error });
    return;
  }
  req.user = verified.user;
  req.bearerToken = token;
  next();
}

export async function createUserAccount(input: {
  email: string;
  password: string;
  name: string;
  address?: string;
  city?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
}): Promise<{ user: StoredUser; token: string; expiresAt: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) {
    throw new Error("Please enter a valid email address.");
  }
  if (!input.password || input.password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  if (await db.getUserByEmail(email)) {
    throw new Error("An account with this email already exists.");
  }

  const diet = normalizeDiet(input.diet) ?? "veg";
  const city = input.city && SUPPORTED_CITIES.includes(input.city) ? input.city : "Chennai";
  const budget = Math.min(
    HARD_ORDER_CAP_INR,
    Math.max(100, Math.round(Number(input.budget) || DEFAULT_USER_BUDGET_INR))
  );
  const allergens = Array.isArray(input.allergens)
    ? Array.from(new Set(input.allergens.map(normalizeAllergen).filter(Boolean)))
    : [];
  const now = new Date().toISOString();
  const id = `usr_${crypto.randomBytes(6).toString("hex")}`;

  const user: StoredUser = {
    id,
    email,
    passwordHash: hashPassword(input.password),
    name: input.name.trim() || "Twiggy Diner",
    address: input.address?.trim() || `${city} Central`,
    city,
    diet,
    allergens,
    budget,
    preferenceMemory: [],
    createdAt: now,
    updatedAt: now,
  };

  const saved = await db.putUser(user);
  const { token, expiresAt } = signBearerToken(saved);
  return { user: saved, token, expiresAt };
}

/**
 * Official evaluation token issuer for POST /api/eval/token
 * Accepts: { diet, allergens?, city?, budget?, name?, address? }
 * Returns: { token, user_id, expires_at, profile }
 */
export async function issueEvalToken(input: {
  diet: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  name?: string;
  address?: string;
  ttlSeconds?: number;
}): Promise<{
  token: string;
  user_id: string;
  expires_at: string;
  profile: UserProfile;
}> {
  const diet = normalizeDiet(input.diet);
  if (!diet) {
    throw new Error('Invalid diet value. Allowed values: "veg", "jain", "non_veg".');
  }

  const city =
    input.city && SUPPORTED_CITIES.includes(input.city)
      ? input.city
      : "Chennai";
  const rawBudget = Number(input.budget);
  const budget =
    Number.isFinite(rawBudget) && rawBudget > 0
      ? Math.min(HARD_ORDER_CAP_INR, Math.round(rawBudget))
      : DEFAULT_USER_BUDGET_INR;
  const allergens = Array.isArray(input.allergens)
    ? Array.from(new Set(input.allergens.map(normalizeAllergen).filter(Boolean)))
    : [];

  const now = new Date().toISOString();
  const id = `eval_${crypto.randomBytes(6).toString("hex")}`;
  const randomSecret = crypto.randomBytes(24).toString("hex");

  const user: StoredUser = {
    id,
    email: `${id}@eval.twiggy.local`,
    passwordHash: hashPassword(randomSecret),
    name: input.name?.trim() || "Eval Diner",
    address: input.address?.trim() || `10 Eval Street, ${city}`,
    city,
    diet,
    allergens,
    budget,
    preferenceMemory: [
      `Default diet: ${diet}`,
      ...(allergens.length ? [`Allergens: ${allergens.join(", ")}`] : []),
    ],
    isEvalUser: true,
    createdAt: now,
    updatedAt: now,
  };

  const saved = await db.putUser(user);
  const { token, expiresAt } = signBearerToken(saved, input.ttlSeconds ?? TOKEN_TTL_SEC);

  return {
    token,
    user_id: saved.id,
    expires_at: expiresAt,
    profile: sanitizeUserProfile(saved),
  };
}
