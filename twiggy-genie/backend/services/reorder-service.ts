import { validateDishAgainstProfile } from "../../config/safety.ts";
import type { UserProfile } from "../../config/types.ts";
import { CommerceError, buildCartSummary, previewOrder } from "../commerce-service.ts";
import { db } from "../db.ts";

/**
 * Smart Reorder: re-verifies restaurant open status, dish availability, current prices,
 * dietary rules, and allergen safety before populating cart & issuing a fresh preview.
 */
export async function smartReorder(user: UserProfile, orderId: string) {
  const prevOrder = await db.getOrder(orderId.trim());
  if (!prevOrder) {
    throw new CommerceError(`Order '${orderId}' not found.`, 404, "ORDER_NOT_FOUND");
  }
  if (prevOrder.userId !== user.id) {
    throw new CommerceError("Unauthorized: you can only reorder your own past orders.", 403, "FORBIDDEN_ORDER");
  }

  const restaurant = await db.getRestaurantById(prevOrder.restaurantId);
  if (!restaurant || !restaurant.isOpen) {
    throw new CommerceError(
      `${prevOrder.restaurantName} is currently closed and cannot accept reorders right now.`,
      409,
      "RESTAURANT_CLOSED"
    );
  }

  const skippedItems: Array<{ name: string; reason: string }> = [];
  const validCartItems: Array<{ dishId: string; restaurantId: string; quantity: number; updatedAt: string }> = [];
  const now = new Date().toISOString();

  for (const oldItem of prevOrder.items) {
    const liveDish = await db.getDishById(oldItem.dishId);
    if (!liveDish || !liveDish.available) {
      skippedItems.push({ name: oldItem.dishName, reason: "Currently out of stock" });
      continue;
    }
    const safety = validateDishAgainstProfile(user, liveDish);
    if (!safety.allowed) {
      skippedItems.push({ name: liveDish.name, reason: safety.violations.join(" ") });
      continue;
    }
    validCartItems.push({
      dishId: liveDish.id,
      restaurantId: liveDish.restaurantId,
      quantity: Math.min(25, Math.max(1, oldItem.quantity)),
      updatedAt: now,
    });
  }

  if (validCartItems.length === 0) {
    throw new CommerceError(
      "None of the items from this past order are currently available and safe under your profile.",
      409,
      "REORDER_EMPTY",
      { skippedItems }
    );
  }

  await db.setCartItems(user.id, validCartItems);
  const cart = await buildCartSummary(user);
  const preview = await previewOrder(user, { deliveryAddress: user.address });

  return {
    preview,
    cart,
    skippedItems,
  };
}
