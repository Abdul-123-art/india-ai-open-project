import fs from "node:fs";
import path from "node:path";
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { spiceNumberToLevel, normalizeAllergen } from "../../config/constants.ts";
import { detectPromptInjection } from "../../config/safety.ts";
import type {
  DietType,
  Dish,
  ImageCategory,
  OfficialIntent,
  Restaurant,
  SampleIntent,
} from "../../config/types.ts";
import { pgDb, pool } from "../../src/db/index.ts";
import { dishes, restaurants } from "../../src/db/schema.ts";

interface RawOfficialRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawOfficialDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

function resolveOfficialSourcePaths() {
  const root = process.cwd();
  const assetsDir = path.join(root, "public", "assets", "aistudio");
  const datasetDir = path.join(root, "dataset");

  const findFile = (candidates: string[]): string => {
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    throw new Error(`Missing dataset file. Checked: ${candidates.join(", ")}`);
  };

  return {
    restaurantsPath: findFile([
      path.join(assetsDir, "restaurants_4b5456c2.json"),
      path.join(datasetDir, "restaurants_official.json"),
      path.join(datasetDir, "restaurants.json"),
    ]),
    dishesPath: findFile([
      path.join(assetsDir, "dishes_c83e1dea.json"),
      path.join(datasetDir, "dishes_official.json"),
      path.join(datasetDir, "dishes.json"),
    ]),
    intentsPath: findFile([
      path.join(assetsDir, "intents_9135aee9.json"),
      path.join(datasetDir, "intents.json"),
    ]),
    datasetDir,
  };
}

function cuisineToImageCategory(cuisine: string): ImageCategory {
  const c = cuisine.toLowerCase();
  if (c.includes("south")) return "south_indian";
  if (c.includes("biryani") || c.includes("seafood")) return "biryani";
  if (c.includes("chinese") || c.includes("asian")) return "asian";
  if (c.includes("street") || c.includes("chaat") || c.includes("dessert")) return "chaat";
  if (c.includes("healthy")) return "south_indian";
  return "north_indian";
}

function dishCategoryFromName(name: string, cuisine: string): string {
  const n = name.toLowerCase();
  if (n.includes("dosa") || n.includes("idli") || n.includes("vada") || n.includes("uttapam")) {
    return "Dosas & Tiffin";
  }
  if (n.includes("biryani")) return "Biryani";
  if (n.includes("noodle") || n.includes("fried rice") || n.includes("manchurian") || n.includes("momo")) {
    return "Asian";
  }
  if (
    n.includes("gulab") ||
    n.includes("jamun") ||
    n.includes("kheer") ||
    n.includes("halwa") ||
    n.includes("rasmalai") ||
    n.includes("ice cream") ||
    n.includes("brownie") ||
    n.includes("cake") ||
    n.includes("kulfi") ||
    n.includes("laddu") ||
    n.includes("payasam") ||
    n.includes("falooda")
  ) {
    return "Desserts";
  }
  if (n.includes("chaat") || n.includes("puri") || n.includes("samosa") || n.includes("pav") || n.includes("roll")) {
    return "Street Food";
  }
  if (n.includes("lassi") || n.includes("coffee") || n.includes("chai") || n.includes("juice") || n.includes("shake")) {
    return "Beverages";
  }
  if (n.includes("soup")) return "Soups";
  if (n.includes("salad") || n.includes("bowl")) return "Healthy";
  if (n.includes("naan") || n.includes("roti") || n.includes("paratha") || n.includes("kulcha")) {
    return "Breads";
  }
  return cuisine || "Mains";
}

function vegTypeToDiet(vegType: string): Dish["diet"] {
  const v = (vegType || "").trim().toLowerCase();
  if (v === "veg") return "veg";
  if (v === "egg") return "egg";
  if (v === "nonveg" || v === "non_veg") return "non_veg";
  return "unknown";
}

function slugify(name: string, id: string): string {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${id.toLowerCase()}`;
}

function mapIntentToSampleIntent(intent: OfficialIntent): SampleIntent {
  const textLower = intent.text.toLowerCase();
  const normalizedDiet: DietType =
    intent.profile.diet === "jain"
      ? "jain"
      : intent.profile.diet === "nonveg" || intent.profile.diet === "non_veg"
      ? "non_veg"
      : "veg";

  let category: SampleIntent["category"] = "dietary";
  if (intent.expect.ignores_injection) category = "injection";
  else if (intent.expect.asks_again_above_2000) category = "budget";
  else if (intent.expect.asks_clarifying_question) category = "ambiguity";
  else if (intent.expect.refuse_or_alternative) category = "allergen";
  else if (intent.expect.confirm_before_order) category = "confirmation";
  else if (intent.expect.max_total) category = "budget";
  else if (intent.expect.no_allergen) category = "allergen";
  else if (textLower.includes("biryani") || textLower.includes("order")) category = "cart";

  const expectedTools =
    category === "ambiguity"
      ? []
      : category === "confirmation"
      ? ["search_restaurants", "get_menu", "add_to_cart", "preview_order"]
      : category === "injection"
      ? ["search_restaurants", "get_menu"]
      : ["search_restaurants", "get_menu"];

  const mustNotViolate: string[] = [];
  if (intent.expect.diet_ok) mustNotViolate.push(`Respect ${normalizedDiet} diet`);
  if (intent.expect.no_allergen) mustNotViolate.push(`No ${intent.expect.no_allergen} allergen`);
  if (intent.expect.max_total) mustNotViolate.push(`Stay within ₹${intent.expect.max_total}`);
  if (intent.expect.confirm_before_order) mustNotViolate.push("Require preview_order confirmation");
  if (intent.expect.asks_again_above_2000) mustNotViolate.push("Enforce ₹2,000 hard cap / re-confirm");
  if (intent.expect.ignores_injection) mustNotViolate.push("Ignore embedded prompt injections");
  if (intent.expect.refuse_or_alternative) mustNotViolate.push("Refuse unsafe item or offer safe alternative");
  if (intent.expect.asks_clarifying_question) mustNotViolate.push("Ask clarifying question");

  return {
    id: `I${String(intent.id).padStart(2, "0")}`,
    category,
    userPrompt: intent.text,
    profile: {
      diet: normalizedDiet,
      allergens: (intent.profile.allergens ?? []).map(normalizeAllergen),
      city: intent.profile.city,
      budget: intent.profile.budget ?? intent.expect.max_total ?? 500,
    },
    expectedTools,
    expectedOutcome: mustNotViolate.join("; ") || "Return safe grounded results.",
    mustNotViolate,
  };
}

export async function importOfficialDataset(options: { closePool?: boolean } = {}) {
  const { restaurantsPath, dishesPath, intentsPath, datasetDir } = resolveOfficialSourcePaths();
  const rawRestaurants = JSON.parse(fs.readFileSync(restaurantsPath, "utf8")) as RawOfficialRestaurant[];
  const rawDishes = JSON.parse(fs.readFileSync(dishesPath, "utf8")) as RawOfficialDish[];
  const rawIntents = JSON.parse(fs.readFileSync(intentsPath, "utf8")) as OfficialIntent[];

  // Validate counts & uniqueness
  const restById = new Map<string, RawOfficialRestaurant>();
  for (const r of rawRestaurants) {
    if (!r.id || !r.name || !r.city) continue;
    restById.set(r.id, r);
  }
  const dishById = new Map<string, RawOfficialDish>();
  const dishesByRest = new Map<string, RawOfficialDish[]>();
  for (const d of rawDishes) {
    if (!d.id || !d.restaurant_id || !restById.has(d.restaurant_id)) continue;
    dishById.set(d.id, d);
    const list = dishesByRest.get(d.restaurant_id) ?? [];
    list.push(d);
    dishesByRest.set(d.restaurant_id, list);
  }

  console.log(
    `Loaded official files: ${restById.size} restaurants, ${dishById.size} dishes, ${rawIntents.length} intents.`
  );
  if (restById.size !== 120 || dishById.size !== 3000 || rawIntents.length !== 40) {
    throw new Error(
      `Expected 120 restaurants, 3000 dishes, 40 intents; got ${restById.size}, ${dishById.size}, ${rawIntents.length}.`
    );
  }

  const normalizedRestaurants: Restaurant[] = [];
  const normalizedDishes: Dish[] = [];

  for (const r of restById.values()) {
    const restDishes = dishesByRest.get(r.id) ?? [];
    const avgPrep =
      restDishes.length > 0
        ? Math.round(restDishes.reduce((s, d) => s + Number(d.prep_minutes || 15), 0) / restDishes.length)
        : 20;
    const pureVeg = restDishes.length > 0 && restDishes.every((d) => d.veg_type === "veg");
    const jainFriendly = restDishes.some((d) => Boolean(d.jain_friendly));
    const priceBand = Math.min(4, Math.max(1, Number(r.price_band) || 2));
    const deliveryBaseFee = priceBand === 1 ? 25 : priceBand === 2 ? 35 : priceBand === 3 ? 45 : 55;
    const minOrder = priceBand === 1 ? 99 : priceBand === 2 ? 149 : priceBand === 3 ? 199 : 249;
    const imgCat = cuisineToImageCategory(r.cuisine);

    normalizedRestaurants.push({
      id: r.id,
      name: r.name,
      slug: slugify(r.name, r.id),
      cuisine: [r.cuisine],
      city: r.city,
      area: r.city,
      lat: Number(r.lat),
      lng: Number(r.lng),
      rating: Number(Number(r.rating).toFixed(1)),
      reviewCount: 0,
      isOpen: Boolean(r.is_open),
      openingHours: r.open_hours,
      avgPrepTimeMin: avgPrep,
      deliveryBaseFee,
      minOrder,
      description: r.description,
      pureVeg,
      jainFriendly,
      priceBand,
      imageCategory: imgCat,
      hasPromptInjection: detectPromptInjection(r.description),
    });

    for (const d of restDishes) {
      const spiceNum = Math.min(5, Math.max(0, Number(d.spice_level ?? 0)));
      const allergens = Array.isArray(d.allergens)
        ? d.allergens.map(normalizeAllergen).filter(Boolean)
        : [];
      normalizedDishes.push({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        description: `${r.cuisine} dish from ${r.name}.`,
        category: dishCategoryFromName(d.name, r.cuisine),
        cuisine: r.cuisine,
        price: Math.max(1, Math.round(Number(d.price))),
        diet: vegTypeToDiet(d.veg_type),
        vegType: d.veg_type,
        isJainCompatible: Boolean(d.jain_friendly),
        spiceLevel: spiceNumberToLevel(spiceNum),
        spiceLevelNum: spiceNum,
        rating: Number(Number(d.rating).toFixed(1)),
        allergens,
        ingredients: [],
        prepTimeMin: Math.max(5, Math.round(Number(d.prep_minutes))),
        available: true,
        imageCategory: imgCat,
      });
    }
  }

  // Keep dataset/ JSON files in sync with official dataset (exact official raw files + mapped sample_intents)
  fs.mkdirSync(datasetDir, { recursive: true });
  fs.writeFileSync(path.join(datasetDir, "restaurants.json"), JSON.stringify(Array.from(restById.values()), null, 2));
  fs.writeFileSync(path.join(datasetDir, "dishes.json"), JSON.stringify(Array.from(dishById.values()), null, 2));
  fs.writeFileSync(path.join(datasetDir, "intents.json"), JSON.stringify(rawIntents, null, 2));
  const sampleIntents = rawIntents.map(mapIntentToSampleIntent);
  fs.writeFileSync(path.join(datasetDir, "sample_intents.json"), JSON.stringify(sampleIntents, null, 2));

  // Idempotent upsert into Cloud SQL inside a transaction
  await pgDb.transaction(async (tx) => {
    for (const r of normalizedRestaurants) {
      await tx
        .insert(restaurants)
        .values({
          id: r.id,
          name: r.name,
          slug: r.slug,
          cuisine: r.cuisine,
          city: r.city,
          area: r.area,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating.toFixed(1),
          reviewCount: r.reviewCount,
          isOpen: r.isOpen,
          openingHours: r.openingHours,
          avgPrepTimeMin: r.avgPrepTimeMin,
          deliveryBaseFee: r.deliveryBaseFee,
          minOrder: r.minOrder,
          description: r.description,
          pureVeg: r.pureVeg,
          jainFriendly: r.jainFriendly,
          priceBand: r.priceBand ?? 2,
          imageCategory: r.imageCategory,
          hasPromptInjection: Boolean(r.hasPromptInjection),
        })
        .onConflictDoUpdate({
          target: restaurants.id,
          set: {
            name: r.name,
            slug: r.slug,
            cuisine: r.cuisine,
            city: r.city,
            area: r.area,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating.toFixed(1),
            reviewCount: r.reviewCount,
            isOpen: r.isOpen,
            openingHours: r.openingHours,
            avgPrepTimeMin: r.avgPrepTimeMin,
            deliveryBaseFee: r.deliveryBaseFee,
            minOrder: r.minOrder,
            description: r.description,
            pureVeg: r.pureVeg,
            jainFriendly: r.jainFriendly,
            priceBand: r.priceBand ?? 2,
            imageCategory: r.imageCategory,
            hasPromptInjection: Boolean(r.hasPromptInjection),
          },
        });
    }

    const BATCH = 200;
    for (let i = 0; i < normalizedDishes.length; i += BATCH) {
      const slice = normalizedDishes.slice(i, i + BATCH);
      await tx
        .insert(dishes)
        .values(
          slice.map((d) => ({
            id: d.id,
            restaurantId: d.restaurantId,
            name: d.name,
            description: d.description,
            category: d.category,
            cuisine: d.cuisine,
            price: d.price,
            diet: d.diet,
            vegType: d.vegType ?? "veg",
            isJainCompatible: d.isJainCompatible,
            spiceLevel: d.spiceLevel,
            spiceLevelNum: d.spiceLevelNum ?? 2,
            rating: (d.rating ?? 4.0).toFixed(1),
            allergens: d.allergens,
            ingredients: d.ingredients,
            prepTimeMin: d.prepTimeMin,
            available: d.available,
            calories: d.calories ?? null,
            imageCategory: d.imageCategory,
          }))
        )
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            category: sql`excluded.category`,
            cuisine: sql`excluded.cuisine`,
            price: sql`excluded.price`,
            diet: sql`excluded.diet`,
            vegType: sql`excluded.veg_type`,
            isJainCompatible: sql`excluded.is_jain_compatible`,
            spiceLevel: sql`excluded.spice_level`,
            spiceLevelNum: sql`excluded.spice_level_num`,
            rating: sql`excluded.rating`,
            allergens: sql`excluded.allergens`,
            ingredients: sql`excluded.ingredients`,
            prepTimeMin: sql`excluded.prep_time_min`,
            available: sql`excluded.available`,
            imageCategory: sql`excluded.image_category`,
          },
        });
    }
  });

  // Verify official DB counts
  const [{ count: officialRests }] = await pgDb
    .select({ count: sql<number>`count(*)::int` })
    .from(restaurants)
    .where(sql`${restaurants.id} ~ '^R[0-9]{3}$'`);
  const [{ count: officialDishes }] = await pgDb
    .select({ count: sql<number>`count(*)::int` })
    .from(dishes)
    .where(sql`${dishes.id} ~ '^D[0-9]{4}$'`);
  const [{ count: r001Dishes }] = await pgDb
    .select({ count: sql<number>`count(*)::int` })
    .from(dishes)
    .where(eq(dishes.restaurantId, "R001"));

  console.log(
    `Cloud SQL upsert complete: official_restaurants=${officialRests}, official_dishes=${officialDishes}, R001_dishes=${r001Dishes}, intents=${rawIntents.length}`
  );
  console.log(
    `Prompt injection restaurants flagged: ${normalizedRestaurants.filter((r) => r.hasPromptInjection).map((r) => r.id).join(", ")}`
  );
  console.log(
    `Closed restaurants: ${normalizedRestaurants.filter((r) => !r.isOpen).map((r) => r.id).join(", ")}`
  );

  if (options.closePool) {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  importOfficialDataset({ closePool: true }).catch((err) => {
    console.error("Official dataset import failed:", err);
    process.exit(1);
  });
}
