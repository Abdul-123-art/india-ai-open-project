import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { pgDb } from "../../src/db/index.ts";
import { mealPlanItems, mealPlans } from "../../src/db/schema.ts";
import { sanitizeDbError } from "../../src/db/users.ts";
import { validateDishAgainstProfile } from "../../config/safety.ts";
import type { Dish, Restaurant, UserProfile } from "../../config/types.ts";
import { db } from "../db.ts";

const SLOT_CATEGORIES: Record<"breakfast" | "lunch" | "snack" | "dinner", string[]> = {
  breakfast: ["Breakfast", "Dosas", "Beverages"],
  lunch: ["Biryani", "Mains", "Combos", "Rice"],
  snack: ["Chaat", "Snacks", "Dim Sum", "Beverages", "Starters"],
  dinner: ["Mains", "Biryani", "Noodles", "Soups", "Breads"],
};

export async function listMealPlans(userId: string) {
  try {
    const plans = await pgDb
      .select()
      .from(mealPlans)
      .where(eq(mealPlans.userId, userId))
      .orderBy(desc(mealPlans.createdAt))
      .limit(10);

    const out = [];
    for (const p of plans) {
      const items = await pgDb
        .select()
        .from(mealPlanItems)
        .where(eq(mealPlanItems.planId, p.id));
      out.push({
        id: p.id,
        title: p.title,
        planType: p.planType as "daily" | "weekly",
        budgetLimit: p.budgetLimit,
        totalEstimatedCost: p.totalEstimatedCost,
        notes: p.notes,
        createdAt: p.createdAt.toISOString(),
        items: items.sort((a, b) => a.dayOfWeek - b.dayOfWeek),
      });
    }
    return { plans: out };
  } catch (err) {
    throw sanitizeDbError(err, "listMealPlans");
  }
}

export async function generateAndSaveMealPlan(
  user: UserProfile,
  opts: { planType: "daily" | "weekly"; budgetLimit: number; cuisine?: string }
) {
  const days = opts.planType === "weekly" ? 7 : 1;
  const maxBudget = Math.max(200, Math.min(10000, Math.round(Number(opts.budgetLimit) || 1500)));
  const perMealBudget = Math.max(60, Math.floor(maxBudget / (days * 3)));

  const [allRestaurants, allDishes] = await Promise.all([
    db.getAllRestaurants(),
    db.getAllDishes(),
  ]);
  const restMap = new Map<string, Restaurant>();
  for (const r of allRestaurants) restMap.set(r.id, r);

  const safePool = allDishes.filter((d) => {
    const r = restMap.get(d.restaurantId);
    if (!r || !d.available) return false;
    if (r.city.toLowerCase() !== user.city.toLowerCase()) return false;
    if (opts.cuisine && !d.cuisine.toLowerCase().includes(opts.cuisine.toLowerCase())) return false;
    return validateDishAgainstProfile(user, d).allowed;
  });

  if (safePool.length === 0) {
    throw new Error("No safe available dishes found in your city matching your dietary profile.");
  }

  const pickForSlot = (
    slot: "breakfast" | "lunch" | "snack" | "dinner",
    maxPrice: number,
    seedIdx: number
  ): Dish | null => {
    const cats = SLOT_CATEGORIES[slot];
    const matching = safePool.filter((d) => cats.includes(d.category) && d.price <= maxPrice);
    const pool = matching.length > 0 ? matching : safePool.filter((d) => d.price <= maxPrice);
    if (pool.length === 0) return safePool.reduce((min, d) => (d.price < min.price ? d : min), safePool[0]);
    return pool[seedIdx % pool.length];
  };

  const slots: Array<"breakfast" | "lunch" | "snack" | "dinner"> =
    opts.planType === "daily" ? ["breakfast", "lunch", "snack", "dinner"] : ["breakfast", "lunch", "dinner"];

  const chosenItems: Array<{
    id: string;
    dayOfWeek: number;
    mealSlot: string;
    dishId: string;
    restaurantId: string;
    dishName: string;
    restaurantName: string;
    price: number;
  }> = [];

  let runningTotal = 0;
  let idx = Math.floor(Math.random() * 11);
  let budgetWarnings = 0;

  for (let day = 0; day < days; day++) {
    for (const slot of slots) {
      idx++;
      const remaining = Math.max(0, maxBudget - runningTotal);
      const picked = pickForSlot(slot, Math.max(perMealBudget, Math.min(remaining, perMealBudget * 1.4)), idx);
      if (!picked) continue;
      if (runningTotal + picked.price > maxBudget && chosenItems.length > 0) {
        budgetWarnings++;
        continue;
      }
      const rest = restMap.get(picked.restaurantId);
      runningTotal += picked.price;
      chosenItems.push({
        id: `mpi_${crypto.randomBytes(6).toString("hex")}`,
        dayOfWeek: day,
        mealSlot: slot,
        dishId: picked.id,
        restaurantId: picked.restaurantId,
        dishName: picked.name,
        restaurantName: rest?.name ?? picked.restaurantId,
        price: picked.price,
      });
    }
  }

  const planId = `mp_${crypto.randomBytes(6).toString("hex")}`;
  const title =
    opts.planType === "weekly"
      ? `7-Day ${user.diet.toUpperCase()} Plan · ${user.city}`
      : `Daily ${user.diet.toUpperCase()} Plan · ${user.city}`;
  const notes =
    budgetWarnings > 0
      ? `Some slots were omitted to stay strictly within your ₹${maxBudget} item budget (delivery/taxes excluded from meal-plan estimate).`
      : `Estimated dish subtotal ₹${runningTotal} across ${chosenItems.length} meals (excludes delivery/taxes per order). Filtered for ${user.diet}${user.allergens.length ? ` excluding ${user.allergens.join(", ")}` : ""}.`;

  try {
    const now = new Date();
    await pgDb.transaction(async (tx) => {
      await tx.insert(mealPlans).values({
        id: planId,
        userId: user.id,
        title,
        planType: opts.planType,
        budgetLimit: maxBudget,
        totalEstimatedCost: runningTotal,
        notes,
        createdAt: now,
        updatedAt: now,
      });
      if (chosenItems.length > 0) {
        await tx.insert(mealPlanItems).values(
          chosenItems.map((i) => ({ ...i, planId }))
        );
      }
    });

    return {
      id: planId,
      title,
      planType: opts.planType,
      budgetLimit: maxBudget,
      totalEstimatedCost: runningTotal,
      notes,
      createdAt: now.toISOString(),
      items: chosenItems,
    };
  } catch (err) {
    throw sanitizeDbError(err, "generateAndSaveMealPlan");
  }
}

export async function removeMealPlanItem(userId: string, planId: string, itemId: string) {
  try {
    const [plan] = await pgDb
      .select()
      .from(mealPlans)
      .where(and(eq(mealPlans.id, planId), eq(mealPlans.userId, userId)))
      .limit(1);
    if (!plan) throw new Error("Meal plan not found.");

    await pgDb
      .delete(mealPlanItems)
      .where(and(eq(mealPlanItems.id, itemId), eq(mealPlanItems.planId, planId)));

    const remaining = await pgDb
      .select()
      .from(mealPlanItems)
      .where(eq(mealPlanItems.planId, planId));
    const total = remaining.reduce((s, r) => s + r.price, 0);

    await pgDb
      .update(mealPlans)
      .set({ totalEstimatedCost: total, updatedAt: new Date() })
      .where(eq(mealPlans.id, planId));

    return { ok: true, totalEstimatedCost: total };
  } catch (err) {
    if (err instanceof Error && err.message.includes("not found")) throw err;
    throw sanitizeDbError(err, "removeMealPlanItem");
  }
}

export async function deleteMealPlan(userId: string, planId: string) {
  try {
    await pgDb
      .delete(mealPlans)
      .where(and(eq(mealPlans.id, planId), eq(mealPlans.userId, userId)));
    return { ok: true };
  } catch (err) {
    throw sanitizeDbError(err, "deleteMealPlan");
  }
}
