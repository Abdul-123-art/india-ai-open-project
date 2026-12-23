import { useEffect, useState } from "react";
import { BarChart3, CalendarDays, Plus, Trash2 } from "lucide-react";
import { api, type MealPlanClient } from "../lib/api.ts";
import { useI18n } from "../i18n/index.tsx";
import type { UserProfile } from "../../config/types.ts";

interface PlanAnalyticsViewProps {
  user: UserProfile;
  onAddDish: (dishId: string) => Promise<void>;
}

const DAY_LABELS = ["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6", "Day 7"];

export function PlanAnalyticsView({ user, onAddDish }: PlanAnalyticsViewProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<"planner" | "analytics">("planner");
  const [plans, setPlans] = useState<MealPlanClient[]>([]);
  const [planType, setPlanType] = useState<"daily" | "weekly">("daily");
  const [budgetLimit, setBudgetLimit] = useState(1200);
  const [cuisine, setCuisine] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof api.getAnalytics>> | null>(
    null
  );
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const loadPlans = async () => {
    try {
      const res = await api.listMealPlans();
      setPlans(res.plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load meal plans.");
    }
  };

  const loadAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const res = await api.getAnalytics();
      setAnalytics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load analytics.");
    } finally {
      setAnalyticsLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "planner") loadPlans();
    else loadAnalytics();
  }, [subTab]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api.generateMealPlan({
        planType,
        budgetLimit: Number(budgetLimit) || 1200,
        cuisine: cuisine || undefined,
      });
      setPlans((prev) => [res.plan, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate meal plan.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveItem = async (planId: string, itemId: string) => {
    setError("");
    try {
      const res = await api.removeMealPlanItem(planId, itemId);
      setPlans((prev) =>
        prev.map((p) =>
          p.id === planId
            ? {
                ...p,
                totalEstimatedCost: res.totalEstimatedCost,
                items: p.items.filter((i) => i.id !== itemId),
              }
            : p
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove meal item.");
    }
  };

  const handleDeletePlan = async (planId: string) => {
    setError("");
    try {
      await api.deleteMealPlan(planId);
      setPlans((prev) => prev.filter((p) => p.id !== planId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete meal plan.");
    }
  };

  const maxMonthSpend = Math.max(
    1,
    ...(analytics?.monthlySpend.map((m) => m.spend) ?? [1])
  );
  const maxCuisineCount = Math.max(
    1,
    ...(analytics?.cuisineBreakdown.map((c) => c.count) ?? [1])
  );

  return (
    <div className="mx-auto max-w-[1200px] px-5 py-6 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#141517] sm:text-3xl">
            {t("plan.title")}
          </h1>
          <p className="mt-1 text-sm text-[#5A5D62]">
            Safety-filtered meal planning and spending insights computed directly from your PostgreSQL order history.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#EFEFEA] p-1">
          <button
            type="button"
            onClick={() => setSubTab("planner")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium ${
              subTab === "planner"
                ? "bg-white text-[#141517] shadow-sm"
                : "text-[#5A5D62] hover:text-[#141517]"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            <span>{t("plan.tabPlanner")}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("analytics")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium ${
              subTab === "analytics"
                ? "bg-white text-[#141517] shadow-sm"
                : "text-[#5A5D62] hover:text-[#141517]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>{t("plan.tabAnalytics")}</span>
          </button>
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
          {error}
        </p>
      )}

      {subTab === "planner" ? (
        <div className="space-y-6">
          <form
            onSubmit={handleGenerate}
            className="grid gap-4 rounded-xl border border-[#E3E2DC] bg-white p-5 sm:grid-cols-4 sm:items-end"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">Plan duration</label>
              <select
                value={planType}
                onChange={(e) => {
                  const next = e.target.value as "daily" | "weekly";
                  setPlanType(next);
                  setBudgetLimit(next === "weekly" ? 4500 : 1200);
                }}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
              >
                <option value="daily">Daily (4 slots)</option>
                <option value="weekly">Weekly (7 days)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                Item budget (INR)
              </label>
              <input
                type="number"
                min={200}
                max={10000}
                step={100}
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517] tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                Cuisine (optional)
              </label>
              <select
                value={cuisine}
                onChange={(e) => setCuisine(e.target.value)}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
              >
                <option value="">Any safe cuisine</option>
                <option value="South Indian">South Indian</option>
                <option value="North Indian">North Indian</option>
                <option value="Biryani">Biryani</option>
                <option value="Chinese">Chinese</option>
                <option value="Street Food">Street Food</option>
                <option value="Healthy">Healthy</option>
                <option value="Desserts">Desserts</option>
                <option value="Seafood">Seafood</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#C8431B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
            >
              {busy ? "Generating..." : "Generate Plan"}
            </button>
          </form>

          {plans.length === 0 ? (
            <div className="rounded-xl border border-[#E3E2DC] bg-white px-6 py-16 text-center text-sm text-[#5A5D62]">
              No saved meal plans yet. Generate a daily or weekly plan tailored to {user.city} ({user.diet}).
            </div>
          ) : (
            <div className="space-y-5">
              {plans.map((plan) => (
                <article key={plan.id} className="rounded-xl border border-[#E3E2DC] bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E2DC] pb-3.5">
                    <div>
                      <h2 className="text-base font-semibold text-[#141517]">{plan.title}</h2>
                      <p className="mt-1 text-xs text-[#5A5D62]">{plan.notes}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold text-[#141517] tabular-nums">
                          ₹{plan.totalEstimatedCost} / ₹{plan.budgetLimit}
                        </p>
                        <p className="text-[11px] text-[#787B80]">
                          {plan.items.length} meals planned
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(plan.id)}
                        aria-label="Delete meal plan"
                        className="rounded-lg border border-[#E3E2DC] p-2 text-[#787B80] hover:bg-[#FEF2F2] hover:text-[#991B1B]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {plan.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium uppercase tracking-wide text-[#C8431B]">
                              {plan.planType === "weekly" ? `${DAY_LABELS[item.dayOfWeek] ?? `Day ${item.dayOfWeek + 1}`} · ` : ""}
                              {item.mealSlot}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(plan.id, item.id)}
                              aria-label="Remove meal item"
                              className="text-[#787B80] hover:text-[#991B1B]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                          <p className="mt-1 text-sm font-medium text-[#141517]">{item.dishName}</p>
                          <p className="text-[#5A5D62]">{item.restaurantName}</p>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-[#E3E2DC] pt-2">
                          <span className="font-mono font-semibold text-[#141517] tabular-nums">
                            ₹{item.price}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddDish(item.dishId)}
                            className="inline-flex items-center gap-1 font-medium text-[#C8431B] hover:underline"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Add to cart</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : analyticsLoading ? (
        <div className="py-16 text-center text-sm text-[#5A5D62]">Loading your order analytics...</div>
      ) : !analytics || analytics.totalOrders === 0 ? (
        <div className="rounded-xl border border-[#E3E2DC] bg-white px-6 py-16 text-center text-sm text-[#5A5D62]">
          No completed orders yet. Place your first order to unlock real spending, cuisine, and favourite-dish charts.
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <p className="text-xs text-[#787B80]">Total orders</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                {analytics.totalOrders}
              </p>
              <p className="mt-1 text-[11px] text-[#5A5D62]">
                {analytics.cancelledOrders} cancelled
              </p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <p className="text-xs text-[#787B80]">Total spend</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                ₹{analytics.totalSpend}
              </p>
              <p className="mt-1 text-[11px] text-[#5A5D62]">Excluding cancelled orders</p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <p className="text-xs text-[#787B80]">Average order value</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                ₹{analytics.avgOrderValue}
              </p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <p className="text-xs text-[#787B80]">Most ordered cuisine</p>
              <p className="mt-1 text-xl font-semibold text-[#141517]">
                {analytics.mostOrderedCuisine}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Monthly spend chart */}
            <section className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#141517]">Monthly spend</h2>
              <div className="mt-4 space-y-3">
                {analytics.monthlySpend.map((m) => (
                  <div key={m.month} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-mono text-[#5A5D62]">{m.month}</span>
                      <span className="font-mono font-medium text-[#141517] tabular-nums">
                        ₹{m.spend} ({m.count} orders)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                      <div
                        className="h-full rounded-full bg-[#C8431B]"
                        style={{ width: `${Math.max(4, Math.round((m.spend / maxMonthSpend) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Cuisine breakdown chart */}
            <section className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#141517]">Cuisine distribution</h2>
              <div className="mt-4 space-y-3">
                {analytics.cuisineBreakdown.map((c) => (
                  <div key={c.cuisine} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#141517]">{c.cuisine}</span>
                      <span className="font-mono text-[#5A5D62] tabular-nums">{c.count}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                      <div
                        className="h-full rounded-full bg-[#166534]"
                        style={{ width: `${Math.max(6, Math.round((c.count / maxCuisineCount) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-[#141517]">Top ordered dishes</h2>
              <ul className="divide-y divide-[#E3E2DC] text-xs">
                {analytics.favouriteDishes.map((d) => (
                  <li key={d.name} className="flex justify-between py-2">
                    <span className="text-[#141517]">
                      {d.name} <span className="text-[#787B80]">({d.count}×)</span>
                    </span>
                    <span className="font-mono font-medium text-[#141517] tabular-nums">₹{d.total}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-[#141517]">Top restaurants</h2>
              <ul className="divide-y divide-[#E3E2DC] text-xs">
                {analytics.favouriteRestaurants.map((r) => (
                  <li key={r.name} className="flex justify-between py-2">
                    <span className="text-[#141517]">
                      {r.name} <span className="text-[#787B80]">({r.count} orders)</span>
                    </span>
                    <span className="font-mono font-medium text-[#141517] tabular-nums">₹{r.total}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
