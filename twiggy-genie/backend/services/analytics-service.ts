import { db } from "../db.ts";

export async function getUserAnalytics(userId: string) {
  const [orders, allRestaurants] = await Promise.all([
    db.getOrdersByUser(userId),
    db.getAllRestaurants(),
  ]);

  const restMap = new Map(allRestaurants.map((r) => [r.id, r]));
  const activeOrders = orders.filter((o) => o.status !== "CANCELLED");

  const totalOrders = orders.length;
  const completedOrActiveOrders = activeOrders.length;
  const totalSpend = activeOrders.reduce((s, o) => s + o.total, 0);
  const avgOrderValue = completedOrActiveOrders > 0 ? Math.round(totalSpend / completedOrActiveOrders) : 0;

  const monthlySpendMap = new Map<string, { month: string; spend: number; count: number }>();
  const cuisineMap = new Map<string, number>();
  const dishCountMap = new Map<string, { name: string; count: number; total: number }>();
  const restCountMap = new Map<string, { name: string; count: number; total: number }>();

  for (const o of activeOrders) {
    const dt = new Date(o.createdAt);
    const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const existingM = monthlySpendMap.get(monthKey) ?? { month: monthKey, spend: 0, count: 0 };
    existingM.spend += o.total;
    existingM.count += 1;
    monthlySpendMap.set(monthKey, existingM);

    const rest = restMap.get(o.restaurantId);
    if (rest) {
      for (const c of rest.cuisine) {
        cuisineMap.set(c, (cuisineMap.get(c) ?? 0) + 1);
      }
    }

    const rc = restCountMap.get(o.restaurantId) ?? { name: o.restaurantName, count: 0, total: 0 };
    rc.count += 1;
    rc.total += o.total;
    restCountMap.set(o.restaurantId, rc);

    for (const item of o.items) {
      const dc = dishCountMap.get(item.dishId) ?? { name: item.dishName, count: 0, total: 0 };
      dc.count += item.quantity;
      dc.total += item.lineTotal;
      dishCountMap.set(item.dishId, dc);
    }
  }

  const cuisineBreakdown = Array.from(cuisineMap.entries())
    .map(([cuisine, count]) => ({ cuisine, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const favouriteDishes = Array.from(dishCountMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const favouriteRestaurants = Array.from(restCountMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const monthlySpend = Array.from(monthlySpendMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  return {
    totalOrders,
    cancelledOrders: totalOrders - completedOrActiveOrders,
    totalSpend,
    avgOrderValue,
    mostOrderedCuisine: cuisineBreakdown[0]?.cuisine ?? "None yet",
    monthlySpend,
    cuisineBreakdown,
    favouriteDishes,
    favouriteRestaurants,
    recentOrders: orders.slice(0, 5).map((o) => ({
      orderId: o.orderId,
      restaurantName: o.restaurantName,
      total: o.total,
      status: o.status,
      createdAt: o.createdAt,
    })),
  };
}
