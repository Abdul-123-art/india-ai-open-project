import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { generateOfficialDataset } from "../../scripts/generate-dataset.ts";
import type { Dish, Restaurant } from "../../config/types.ts";
import { pgDb, pool } from "../../src/db/index.ts";
import { dishes, restaurants, users } from "../../src/db/schema.ts";

async function seedDatabase() {
  const datasetDir = path.resolve(process.cwd(), "dataset");
  const restPath = path.join(datasetDir, "restaurants.json");
  const dishPath = path.join(datasetDir, "dishes.json");

  let restRows: Restaurant[];
  let dishRows: Dish[];

  if (fs.existsSync(restPath) && fs.existsSync(dishPath)) {
    restRows = JSON.parse(fs.readFileSync(restPath, "utf8")) as Restaurant[];
    dishRows = JSON.parse(fs.readFileSync(dishPath, "utf8")) as Dish[];
  } else {
    const generated = generateOfficialDataset();
    restRows = generated.restaurants;
    dishRows = generated.dishes;
  }

  console.log(`Seeding ${restRows.length} restaurants and ${dishRows.length} dishes into Cloud SQL...`);

  // 1. Restaurants (batches of 50)
  for (let i = 0; i < restRows.length; i += 50) {
    const batch = restRows.slice(i, i + 50).map((r) => ({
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
      imageCategory: r.imageCategory,
      hasPromptInjection: Boolean(r.hasPromptInjection),
    }));
    await pgDb.insert(restaurants).values(batch).onConflictDoNothing({ target: restaurants.id });
  }

  // 2. Dishes (batches of 200)
  for (let i = 0; i < dishRows.length; i += 200) {
    const batch = dishRows.slice(i, i + 200).map((d) => ({
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      description: d.description,
      category: d.category,
      cuisine: d.cuisine,
      price: d.price,
      diet: d.diet,
      isJainCompatible: d.isJainCompatible,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens, // preserves explicit null for missing-allergen safety tests
      ingredients: d.ingredients,
      prepTimeMin: d.prepTimeMin,
      available: d.available,
      calories: d.calories ?? null,
      imageCategory: d.imageCategory,
    }));
    await pgDb.insert(dishes).values(batch).onConflictDoNothing({ target: dishes.id });
  }

  // 3. Default non-privileged demo diner account
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync("TwiggyDemo#2026", salt, 64).toString("hex");
  const now = new Date();
  await pgDb
    .insert(users)
    .values({
      id: "usr_demo_001",
      uid: null,
      email: "diner@twiggy.app",
      passwordHash: `${salt}:${hash}`,
      name: "Ananya Iyer",
      address: "14 Besant Nagar 2nd Avenue, Adyar",
      city: "Chennai",
      diet: "veg",
      allergens: ["peanuts"],
      budget: 500,
      spicePreference: "spicy",
      preferenceMemory: [
        "Prefers vegetarian South Indian and North Indian dishes",
        "Strict peanut allergy — never recommend groundnut dishes",
      ],
      isEvalUser: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: users.email });

  console.log("Cloud SQL seed complete.");
}

seedDatabase()
  .catch((err) => {
    console.error("Failed to seed Cloud SQL database:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
