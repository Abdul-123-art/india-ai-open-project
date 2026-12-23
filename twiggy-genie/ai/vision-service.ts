import { GoogleGenAI } from "@google/genai";
import { validateDishAgainstProfile } from "../config/safety.ts";
import type { UserProfile } from "../config/types.ts";
import { db } from "../backend/db.ts";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

let visionAi: GoogleGenAI | null = null;
function getVisionAi(): GoogleGenAI {
  if (!visionAi) {
    visionAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return visionAi;
}

export async function searchFoodByImage(
  user: UserProfile,
  input: { mimeType: string; base64Data: string }
) {
  const mime = (input.mimeType || "").trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new Error("Unsupported image format. Please upload a JPEG, PNG, or WebP image.");
  }

  const cleanBase64 = (input.base64Data || "").replace(/^data:image\/[a-z+]+;base64,/i, "").trim();
  if (!cleanBase64) {
    throw new Error("Image data is empty.");
  }

  const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds the 4 MB upload limit.");
  }

  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured in the server environment.");
  }

  const ai = getVisionAi();
  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    input: [
      {
        type: "image",
        mime_type: mime,
        data: cleanBase64,
      },
      {
        type: "text",
        text: "Identify the food dish(es) visible in this photo. Never guess allergen safety from appearance. Return JSON with likely dish names, cuisine hints, confidence ('low'|'medium'|'high'), and search keywords for matching against an Indian restaurant menu.",
      },
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          isFood: { type: "boolean" },
          detectedLabel: { type: "string" },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
          keywords: {
            type: "array",
            items: { type: "string" },
          },
          summary: { type: "string" },
        },
        required: ["isFood", "detectedLabel", "confidence", "keywords", "summary"],
      },
    },
    store: false,
  });

  const rawJson = interaction.output_text?.trim() || "{}";
  let parsed: {
    isFood: boolean;
    detectedLabel: string;
    confidence: "low" | "medium" | "high";
    keywords: string[];
    summary: string;
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Could not parse image recognition response.");
  }

  const keywords = (parsed.keywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2)
    .slice(0, 8);

  if (!parsed.isFood || keywords.length === 0) {
    return {
      isFood: false,
      detectedLabel: parsed.detectedLabel || "Unclear image",
      confidence: parsed.confidence || "low",
      summary: parsed.summary || "No recognizable food dish was found in the image.",
      allergenDisclaimer:
        "Image recognition cannot determine allergen safety or hidden ingredients.",
      matches: [],
    };
  }

  const [allRestaurants, allDishes] = await Promise.all([
    db.getAllRestaurants(),
    db.getAllDishes(),
  ]);
  const restMap = new Map(allRestaurants.map((r) => [r.id, r]));

  const scored = [];
  for (const d of allDishes) {
    const r = restMap.get(d.restaurantId);
    if (!r || !d.available) continue;
    const text = `${d.name} ${d.category} ${d.cuisine}`.toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (text.includes(kw)) hits++;
    }
    if (hits === 0) continue;

    const safety = validateDishAgainstProfile(user, d);
    const cityBonus = r.city.toLowerCase() === user.city.toLowerCase() ? 3 : 0;
    scored.push({
      dish: d,
      restaurant: r,
      score: hits * 5 + cityBonus + (safety.allowed ? 2 : -10),
      safeForUser: safety.allowed,
      safetyIssues: safety.violations,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  return {
    isFood: true,
    detectedLabel: parsed.detectedLabel,
    confidence: parsed.confidence,
    keywords,
    summary: parsed.summary,
    allergenDisclaimer:
      "Safety notice: Visual recognition can be uncertain and cannot detect hidden allergens or exact ingredients. Only verified menu metadata and backend guardrails govern cart safety.",
    matches: scored.slice(0, 8).map((s) => ({
      id: s.dish.id,
      name: s.dish.name,
      restaurantId: s.restaurant.id,
      restaurantName: s.restaurant.name,
      city: s.restaurant.city,
      restaurantIsOpen: s.restaurant.isOpen,
      price: s.dish.price,
      diet: s.dish.diet,
      spiceLevel: s.dish.spiceLevel,
      allergens: s.dish.allergens,
      description: s.dish.description,
      imageCategory: s.dish.imageCategory,
      safeForUser: s.safeForUser,
      safetyIssues: s.safetyIssues,
    })),
  };
}
