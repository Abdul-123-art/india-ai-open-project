import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CloudSun,
  Heart,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { SUPPORTED_CITIES, dietLabel, spiceLabel } from "../../config/constants.ts";
import type { SpiceLevel, UserProfile } from "../../config/types.ts";
import { api } from "../lib/api.ts";
import { useI18n } from "../i18n/index.tsx";
import { DishImage } from "./DishImage.tsx";

interface CatalogViewProps {
  user: UserProfile;
  onAddDish: (dishId: string, replaceExisting?: boolean) => Promise<void>;
  externalRestaurantId?: string | null;
  onClearExternalRestaurant?: () => void;
  onContextChange?: (ctx: {
    subTab: string;
    restaurantId?: string;
    restaurantName?: string;
  }) => void;
}

type DiscoverSubTab = "browse" | "for_you" | "budget" | "compare" | "photo";

export function CatalogView({
  user,
  onAddDish,
  externalRestaurantId,
  onClearExternalRestaurant,
  onContextChange,
}: CatalogViewProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<DiscoverSubTab>("browse");
  const [error, setError] = useState("");
  const [addingId, setAddingId] = useState<string | null>(null);

  // Saved favourites (for live heart state)
  const [favDishIds, setFavDishIds] = useState<Set<string>>(new Set());
  const [favRestIds, setFavRestIds] = useState<Set<string>>(new Set());

  // Compare selections
  const [compareRestIds, setCompareRestIds] = useState<string[]>([]);
  const [compareDishIds, setCompareDishIds] = useState<string[]>([]);
  const [compareRestResult, setCompareRestResult] = useState<
    Awaited<ReturnType<typeof api.compareRestaurants>>["restaurants"]
  >([]);
  const [compareDishResult, setCompareDishResult] = useState<
    Awaited<ReturnType<typeof api.compareDishes>>["dishes"]
  >([]);
  const [compareBusy, setCompareBusy] = useState(false);

  // Browse state
  const [city, setCity] = useState(user.city);
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [pureVeg, setPureVeg] = useState(false);
  const [jainFriendly, setJainFriendly] = useState(false);
  const [minRating, setMinRating] = useState(0);
  const [priceBand, setPriceBand] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [restaurants, setRestaurants] = useState<
    Awaited<ReturnType<typeof api.searchRestaurants>>["restaurants"]
  >([]);

  // Menu view state
  const [selectedRestId, setSelectedRestId] = useState<string | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuData, setMenuData] = useState<Awaited<ReturnType<typeof api.getMenu>> | null>(null);
  const [spiceFilter, setSpiceFilter] = useState<SpiceLevel | "">("");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [showBlocked, setShowBlocked] = useState(false);

  // For You state
  const [recMode, setRecMode] = useState<"for_you" | "different" | "spicy_budget">("for_you");
  const [occasion, setOccasion] = useState<string>("");
  const [recLoading, setRecLoading] = useState(false);
  const [recData, setRecData] = useState<Awaited<ReturnType<typeof api.getRecommendations>> | null>(
    null
  );

  // Budget Optimizer state
  const [budgetTarget, setBudgetTarget] = useState<number>(Math.min(500, user.budget || 300));
  const [budgetIncludeCharges, setBudgetIncludeCharges] = useState(true);
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [budgetResult, setBudgetResult] = useState<Awaited<
    ReturnType<typeof api.optimizeBudget>
  > | null>(null);

  // Vision Photo Search state
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState<"image/jpeg" | "image/png" | "image/webp" | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoResult, setPhotoResult] = useState<Awaited<
    ReturnType<typeof api.visionSearch>
  > | null>(null);

  useEffect(() => {
    api
      .getFavourites()
      .then((res) => {
        setFavDishIds(new Set(res.dishIds));
        setFavRestIds(new Set(res.restaurantIds));
      })
      .catch(() => {});
  }, [user.id]);

  const loadRestaurants = async (overrideQuery?: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.searchRestaurants({
        city,
        q: overrideQuery !== undefined ? overrideQuery : query,
        cuisine,
        openOnly,
        pureVeg,
        jainFriendly,
        minRating: minRating || undefined,
        priceBand: priceBand || undefined,
        limit: 40,
      });
      setRestaurants(res.restaurants);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load restaurants.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "browse") {
      loadRestaurants();
    }
  }, [city, cuisine, openOnly, pureVeg, jainFriendly, minRating, priceBand, subTab]);

  const loadMenu = async (restId: string) => {
    setMenuLoading(true);
    setError("");
    try {
      const data = await api.getMenu(restId, {
        spiceLevel: spiceFilter,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        includeBlocked: showBlocked,
      });
      setMenuData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load menu.");
    } finally {
      setMenuLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRestId) loadMenu(selectedRestId);
  }, [selectedRestId, spiceFilter, maxPrice, showBlocked]);

  useEffect(() => {
    if (externalRestaurantId) {
      setSubTab("browse");
      setSelectedRestId(externalRestaurantId);
      onClearExternalRestaurant?.();
    }
  }, [externalRestaurantId]);

  useEffect(() => {
    onContextChange?.({
      subTab,
      restaurantId: selectedRestId ?? undefined,
      restaurantName: menuData?.restaurant?.name,
    });
  }, [subTab, selectedRestId, menuData?.restaurant?.name]);

  const loadRecommendations = async () => {
    setRecLoading(true);
    setError("");
    try {
      const res = await api.getRecommendations({
        mode: recMode,
        occasion: occasion || undefined,
        limit: 12,
      });
      setRecData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load recommendations.");
    } finally {
      setRecLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "for_you") loadRecommendations();
  }, [subTab, recMode, occasion, user.city, user.diet, user.budget]);

  const runBudgetOptimizer = async (val?: number, includeChargesOverride?: boolean) => {
    const target = val ?? budgetTarget;
    const includeCharges = includeChargesOverride ?? budgetIncludeCharges;
    setBudgetTarget(target);
    setBudgetBusy(true);
    setError("");
    try {
      const res = await api.optimizeBudget(target, includeCharges);
      setBudgetResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Budget optimization failed.");
    } finally {
      setBudgetBusy(false);
    }
  };

  useEffect(() => {
    if (subTab === "budget" && !budgetResult) {
      runBudgetOptimizer(budgetTarget);
    }
  }, [subTab]);

  useEffect(() => {
    if (subTab !== "compare") return;
    if (compareRestIds.length === 0 && compareDishIds.length === 0) {
      setCompareRestResult([]);
      setCompareDishResult([]);
      return;
    }
    setCompareBusy(true);
    Promise.all([
      compareRestIds.length > 0
        ? api.compareRestaurants(compareRestIds).then((r) => setCompareRestResult(r.restaurants))
        : Promise.resolve(setCompareRestResult([])),
      compareDishIds.length > 0
        ? api.compareDishes(compareDishIds).then((r) => setCompareDishResult(r.dishes))
        : Promise.resolve(setCompareDishResult([])),
    ])
      .catch((err) => setError(err instanceof Error ? err.message : "Comparison failed."))
      .finally(() => setCompareBusy(false));
  }, [subTab, compareRestIds.join(","), compareDishIds.join(",")]);

  const handleToggleFav = async (itemType: "dish" | "restaurant", itemId: string) => {
    try {
      const res = await api.toggleFavourite(itemType, itemId);
      if (itemType === "dish") {
        setFavDishIds((prev) => {
          const next = new Set(prev);
          if (res.saved) next.add(itemId);
          else next.delete(itemId);
          return next;
        });
      } else {
        setFavRestIds((prev) => {
          const next = new Set(prev);
          if (res.saved) next.add(itemId);
          else next.delete(itemId);
          return next;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update saved item.");
    }
  };

  const toggleCompareRest = (id: string) => {
    setCompareRestIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-4)
    );
  };

  const toggleCompareDish = (id: string) => {
    setCompareDishIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-4)
    );
  };

  const handleFeedback = async (dishId: string, feedback: "like" | "dislike" | "not_interested") => {
    try {
      await api.sendRecommendationFeedback(dishId, feedback);
      setRecData((prev) =>
        prev
          ? {
              ...prev,
              recommendations:
                feedback === "like"
                  ? prev.recommendations.map((d) =>
                      d.id === dishId ? { ...d, feedback } : d
                    )
                  : prev.recommendations.filter((d) => d.id !== dishId),
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save feedback.");
    }
  };

  const handleAdd = async (dishId: string) => {
    setAddingId(dishId);
    try {
      await onAddDish(dishId);
    } finally {
      setAddingId(null);
    }
  };

  const handleAddCombo = async (items: Array<{ id: string }>) => {
    if (items.length === 0) return;
    setBudgetBusy(true);
    setError("");
    try {
      await onAddDish(items[0].id, true);
      for (const item of items.slice(1)) {
        await onAddDish(item.id, false);
      }
    } finally {
      setBudgetBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setPhotoResult(null);
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      setError("Please upload a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("Image exceeds the 4 MB upload limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoPreview(reader.result);
        setPhotoMime(file.type as "image/jpeg" | "image/png" | "image/webp");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzePhoto = async () => {
    if (!photoPreview || !photoMime) return;
    setPhotoBusy(true);
    setError("");
    try {
      const res = await api.visionSearch(photoMime, photoPreview);
      setPhotoResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image search failed.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const resetBrowseFilters = () => {
    setQuery("");
    setCity(user.city);
    setCuisine("");
    setOpenOnly(false);
    setPureVeg(false);
    setJainFriendly(false);
    setMinRating(0);
    setPriceBand(0);
    loadRestaurants("");
  };

  const compareCount = compareRestIds.length + compareDishIds.length;

  // Restaurant Menu View
  if (selectedRestId) {
    const rest = menuData?.restaurant;
    return (
      <div className="mx-auto max-w-[1380px] px-5 py-6 sm:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedRestId(null);
              setMenuData(null);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A5D62] hover:text-[#141517]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to restaurants</span>
          </button>

          {compareCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedRestId(null);
                setSubTab("compare");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C8431B] bg-[#FDF0EB] px-3 py-1.5 text-xs font-medium text-[#C8431B]"
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Compare ({compareCount})</span>
            </button>
          )}
        </div>

        {rest && (
          <div className="mb-6 rounded-xl border border-[#E3E2DC] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#5A5D62]">
                  {rest.cuisine.join(" · ")} · {rest.area}, {rest.city}
                </p>
                <h1 className="font-display mt-1 text-2xl font-semibold text-[#141517] sm:text-3xl">
                  {rest.name}
                </h1>
                <p className="mt-2 max-w-3xl text-sm text-[#5A5D62]">{rest.description}</p>
                <p className="mt-2 text-xs text-[#787B80] tabular-nums">
                  Rating {rest.rating} ·{" "}
                  <span className={rest.isOpen ? "text-[#166534] font-medium" : "text-[#991B1B] font-medium"}>
                    {rest.isOpen ? "Open now" : "Closed"}
                  </span>{" "}
                  · Est. {rest.eta.totalEtaMin} min ({rest.eta.prepTimeMin}m prep + {rest.eta.travelTimeMin}m simulated travel, {rest.eta.distanceKm} km)
                </p>
                {rest.untrustedContentSanitized && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#92400E]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Suspicious instruction text inside this restaurant&apos;s listing was neutralized before display.</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleFav("restaurant", rest.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    favRestIds.has(rest.id)
                      ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                      : "border-[#E3E2DC] text-[#5A5D62] hover:text-[#141517]"
                  }`}
                >
                  <Heart className="h-3.5 w-3.5" fill={favRestIds.has(rest.id) ? "currentColor" : "none"} />
                  <span>{favRestIds.has(rest.id) ? t("discover.saved") : t("discover.save")}</span>
                </button>
                <span className="font-mono text-xs text-[#787B80]">{rest.id}</span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#E3E2DC] pt-4">
              <select
                value={spiceFilter}
                onChange={(e) => setSpiceFilter(e.target.value as SpiceLevel | "")}
                className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-1.5 text-xs text-[#141517]"
              >
                <option value="">All spice levels</option>
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
                <option value="extra_spicy">Extra Spicy</option>
              </select>
              <input
                type="number"
                placeholder="Max price ₹"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="w-32 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-1.5 text-xs text-[#141517] tabular-nums"
              />
              <label className="inline-flex items-center gap-2 text-xs text-[#5A5D62]">
                <input
                  type="checkbox"
                  checked={showBlocked}
                  onChange={(e) => setShowBlocked(e.target.checked)}
                  className="accent-[#C8431B]"
                />
                <span>Show dishes blocked by safety rules</span>
              </label>
              {menuData && menuData.filteredOutBySafety > 0 && !showBlocked && (
                <span className="text-xs text-[#787B80]">
                  {menuData.filteredOutBySafety} item(s) hidden by your {dietLabel(user.diet)} & allergen settings
                </span>
              )}
            </div>
          </div>
        )}

        {error && (
          <p className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {menuLoading ? (
          <div className="py-12 text-center text-sm text-[#5A5D62]">Loading menu...</div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(menuData?.dishes ?? []).map((dish) => (
              <article
                key={dish.id}
                className={`flex flex-col overflow-hidden rounded-xl border bg-white ${
                  dish.safeForUser ? "border-[#E3E2DC]" : "border-[#FECACA]"
                }`}
              >
                <DishImage category={dish.imageCategory} alt={dish.name} className="h-44 w-full" />
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-[#787B80]">
                      {dish.category} ·{" "}
                      <span
                        className={
                          dish.diet === "non_veg"
                            ? "text-[#991B1B]"
                            : dish.diet === "egg" || dish.diet === "unknown"
                            ? "text-[#92400E]"
                            : "text-[#166534]"
                        }
                      >
                        {dietLabel(dish.diet)}
                      </span>
                      {dish.isJainCompatible ? " · Jain" : ""} · {spiceLabel(dish.spiceLevel)}
                      {dish.rating !== undefined ? ` · ${dish.rating.toFixed(1)}★` : ""}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleToggleFav("dish", dish.id)}
                      aria-label={favDishIds.has(dish.id) ? "Remove from saved" : "Save dish"}
                      className={favDishIds.has(dish.id) ? "text-[#C8431B]" : "text-[#787B80] hover:text-[#141517]"}
                    >
                      <Heart className="h-4 w-4" fill={favDishIds.has(dish.id) ? "currentColor" : "none"} />
                    </button>
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-[#141517]">{dish.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A5D62] line-clamp-2">
                    {dish.description}
                  </p>
                  <p className="mt-2 text-xs text-[#787B80] tabular-nums">
                    Prep {dish.prepTimeMin}m ·{" "}
                    {dish.allergenInfoStatus === "missing"
                      ? "Allergen info unavailable"
                      : dish.allergens && dish.allergens.length > 0
                      ? `Contains ${dish.allergens.join(", ")}`
                      : "No listed allergens"}
                    {dish.calories !== undefined ? ` · ~${dish.calories} kcal` : ""}
                  </p>
                  {!dish.safeForUser && dish.safetyIssues.length > 0 && (
                    <p className="mt-2 text-xs font-medium text-[#991B1B]">
                      Blocked: {dish.safetyIssues.join(" ")}
                    </p>
                  )}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <span className="font-mono text-base font-semibold text-[#141517] tabular-nums">
                      ₹{dish.price}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCompareDish(dish.id)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                          compareDishIds.includes(dish.id)
                            ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                            : "border-[#E3E2DC] text-[#5A5D62] hover:text-[#141517]"
                        }`}
                      >
                        {compareDishIds.includes(dish.id) ? "Comparing" : t("discover.compare")}
                      </button>
                      <button
                        type="button"
                        disabled={addingId === dish.id || !dish.available || !rest?.isOpen}
                        onClick={() => handleAdd(dish.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#C8431B] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#A83513] disabled:bg-[#D4D3CC] disabled:text-[#5A5D62]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>
                          {!rest?.isOpen
                            ? "Closed"
                            : !dish.available
                            ? "Unavailable"
                            : addingId === dish.id
                            ? "Adding..."
                            : t("discover.add")}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1380px] px-5 py-6 sm:px-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#141517] sm:text-3xl">
            {t("discover.title")}
          </h1>
          <p className="mt-1 text-sm text-[#5A5D62]">
            Explore verified listings, personalized picks, real budget combos, side-by-side comparison, or dish photo search.
          </p>
        </div>

        {/* 5 Clean Sub-tabs */}
        <div className="flex flex-wrap gap-1 rounded-lg bg-[#EFEFEA] p-1">
          {(
            [
              { id: "browse", label: t("discover.tabBrowse"), icon: Search },
              { id: "for_you", label: t("discover.tabForYou"), icon: Sparkles },
              { id: "budget", label: t("discover.tabBudget"), icon: Wallet },
              {
                id: "compare",
                label: compareCount > 0 ? `${t("discover.tabCompare")} (${compareCount})` : t("discover.tabCompare"),
                icon: Scale,
              },
              { id: "photo", label: t("discover.tabPhoto"), icon: Camera },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-white text-[#141517] shadow-sm"
                    : "text-[#5A5D62] hover:text-[#141517]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
          {error}
        </p>
      )}

      {/* ---------------- SUB-TAB 1: BROWSE ---------------- */}
      {subTab === "browse" && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadRestaurants();
            }}
            className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-[#E3E2DC] bg-white p-3.5"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#787B80]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("discover.searchPlaceholder")}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] py-2 pl-9 pr-3 text-sm text-[#141517]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#C8431B] px-4 py-2 text-xs font-medium text-white hover:bg-[#A83513]"
            >
              {t("discover.searchBtn")}
            </button>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-xs text-[#141517]"
            >
              <option value="all">{t("discover.allCities")}</option>
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-xs text-[#141517]"
            >
              <option value="">{t("discover.allCuisines")}</option>
              <option value="South Indian">South Indian</option>
              <option value="North Indian">North Indian</option>
              <option value="Biryani">Biryani</option>
              <option value="Chinese">Chinese</option>
              <option value="Street Food">Street Food</option>
              <option value="Healthy">Healthy</option>
              <option value="Desserts">Desserts</option>
              <option value="Seafood">Seafood</option>
            </select>
            <select
              value={priceBand}
              onChange={(e) => setPriceBand(Number(e.target.value))}
              className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-xs text-[#141517]"
            >
              <option value={0}>All price bands</option>
              <option value={1}>₹ Budget</option>
              <option value={2}>₹₹ Moderate</option>
              <option value={3}>₹₹₹ Upscale</option>
            </select>
            <select
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-xs text-[#141517]"
            >
              <option value={0}>{t("discover.anyRating")}</option>
              <option value={4.2}>4.2+</option>
              <option value={4.5}>4.5+</option>
            </select>
            <button
              type="button"
              onClick={() => setOpenOnly((v) => !v)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap ${
                openOnly
                  ? "border-[#141517] bg-[#141517] text-white"
                  : "border-[#E3E2DC] bg-white text-[#5A5D62]"
              }`}
            >
              {t("discover.openOnly")}
            </button>
            <button
              type="button"
              onClick={() => setPureVeg((v) => !v)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap ${
                pureVeg
                  ? "border-[#166534] bg-[#166534] text-white"
                  : "border-[#E3E2DC] bg-white text-[#5A5D62]"
              }`}
            >
              {t("discover.pureVeg")}
            </button>
            <button
              type="button"
              onClick={() => setJainFriendly((v) => !v)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap ${
                jainFriendly
                  ? "border-[#7C2D12] bg-[#7C2D12] text-white"
                  : "border-[#E3E2DC] bg-white text-[#5A5D62]"
              }`}
            >
              {t("discover.jainFriendly")}
            </button>
            <button
              type="button"
              onClick={resetBrowseFilters}
              title="Reset filters"
              className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2DC] px-2.5 py-2 text-xs text-[#5A5D62] hover:text-[#141517]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </form>

          {loading ? (
            <div className="py-16 text-center text-sm text-[#5A5D62]">Loading restaurants...</div>
          ) : restaurants.length === 0 ? (
            <div className="rounded-xl border border-[#E3E2DC] bg-white py-16 text-center text-sm text-[#5A5D62]">
              No restaurants matched your filters.
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {restaurants.map((r) => (
                <article
                  key={r.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#E3E2DC] bg-white transition-all hover:border-[#C8431B]/50"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedRestId(r.id)}
                    className="relative h-48 w-full overflow-hidden text-left"
                  >
                    <DishImage
                      category={r.imageCategory}
                      alt={r.name}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </button>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-[#787B80]">
                        {r.cuisine.join(" · ")} · {r.city}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleToggleFav("restaurant", r.id)}
                        aria-label={favRestIds.has(r.id) ? "Remove saved restaurant" : "Save restaurant"}
                        className={favRestIds.has(r.id) ? "text-[#C8431B]" : "text-[#787B80] hover:text-[#141517]"}
                      >
                        <Heart className="h-4 w-4" fill={favRestIds.has(r.id) ? "currentColor" : "none"} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRestId(r.id)}
                      className="mt-1 text-left text-base font-semibold text-[#141517] line-clamp-1 hover:text-[#C8431B]"
                    >
                      {r.name}
                    </button>
                    <p className="mt-1.5 text-xs text-[#5A5D62] tabular-nums">
                      Rating {r.rating} · {"₹".repeat(Math.max(1, Math.min(4, r.priceBand ?? 2)))} ·{" "}
                      <span className={r.isOpen ? "text-[#166534] font-medium" : "text-[#991B1B] font-medium"}>
                        {r.isOpen ? "Open" : "Closed"}
                      </span>{" "}
                      · Est. {r.eta.totalEtaMin} min ({r.eta.distanceKm} km)
                    </p>
                    <p className="mt-2 text-xs text-[#787B80] line-clamp-2">{r.description}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs">
                      <button
                        type="button"
                        onClick={() => toggleCompareRest(r.id)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                          compareRestIds.includes(r.id)
                            ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                            : "border-[#E3E2DC] text-[#5A5D62] hover:text-[#141517]"
                        }`}
                      >
                        {compareRestIds.includes(r.id) ? "Comparing" : t("discover.compare")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRestId(r.id)}
                        className="font-medium text-[#C8431B] hover:underline"
                      >
                        {t("discover.viewMenu")}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* ---------------- SUB-TAB 2: FOR YOU ---------------- */}
      {subTab === "for_you" && (
        <div className="space-y-5">
          {recData?.weather && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E2DC] bg-white p-4 text-xs">
              <div className="flex items-center gap-3">
                <CloudSun className="h-5 w-5 text-[#C8431B]" />
                <div>
                  {recData.weather.available ? (
                    <p className="font-semibold text-[#141517]">
                      {recData.weather.city}: {recData.weather.temperatureC}°C · {recData.weather.condition}{" "}
                      <span className="font-normal text-[#787B80]">({recData.weather.source})</span>
                    </p>
                  ) : (
                    <p className="font-semibold text-[#141517]">
                      Live weather currently unavailable for {recData.weather.city}
                    </p>
                  )}
                  <p className="mt-0.5 text-[#5A5D62]">{recData.weather.suggestion}</p>
                </div>
              </div>
              {!recData.personalizationEnabled && (
                <span className="rounded-md bg-[#EFEFEA] px-2.5 py-1 font-medium text-[#5A5D62]">
                  Personalization paused in Settings
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "for_you", label: "For You" },
                  { id: "different", label: "Try Something Different" },
                  { id: "spicy_budget", label: "Spicy & Affordable" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRecMode(m.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    recMode === m.id
                      ? "border-[#141517] bg-[#141517] text-white"
                      : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setOccasion("")}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                  occasion === ""
                    ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                    : "border-[#E3E2DC] bg-white text-[#5A5D62]"
                }`}
              >
                Any occasion
              </button>
              {(recData?.occasions ?? []).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setOccasion(occasion === o.id ? "" : o.id)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    occasion === o.id
                      ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                      : "border-[#E3E2DC] bg-white text-[#5A5D62]"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {recLoading ? (
            <div className="py-12 text-center text-sm text-[#5A5D62]">Finding safe recommendations...</div>
          ) : (recData?.recommendations ?? []).length === 0 ? (
            <div className="rounded-xl border border-[#E3E2DC] bg-white py-12 text-center text-sm text-[#5A5D62]">
              No matching open dishes found for this filter. Try switching mode or clearing occasion.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {(recData?.recommendations ?? []).map((dish) => (
                <article
                  key={dish.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-[#E3E2DC] bg-white"
                >
                  <DishImage category={dish.imageCategory} alt={dish.name} className="h-40 w-full" />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-[#787B80]">
                        {dish.restaurantName} · {dish.rating}★
                      </p>
                      <button
                        type="button"
                        onClick={() => handleToggleFav("dish", dish.id)}
                        className={favDishIds.has(dish.id) ? "text-[#C8431B]" : "text-[#787B80] hover:text-[#141517]"}
                      >
                        <Heart className="h-4 w-4" fill={favDishIds.has(dish.id) ? "currentColor" : "none"} />
                      </button>
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-[#141517]">{dish.name}</h3>
                    <p className="mt-0.5 text-xs text-[#5A5D62]">
                      {dietLabel(dish.diet)} · {spiceLabel(dish.spiceLevel)} · {dish.prepTimeMin}m prep
                    </p>
                    <ul className="mt-2.5 space-y-1 rounded-lg bg-[#FAFAF8] p-2.5 text-[11px] text-[#5A5D62]">
                      {dish.reasons.map((reason) => (
                        <li key={reason}>· {reason}</li>
                      ))}
                    </ul>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                      <span className="font-mono text-base font-semibold text-[#141517] tabular-nums">
                        ₹{dish.price}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleFeedback(dish.id, "like")}
                          title="Like recommendation"
                          className={`rounded border p-1.5 ${
                            dish.feedback === "like"
                              ? "border-[#166534] text-[#166534]"
                              : "border-[#E3E2DC] text-[#5A5D62] hover:text-[#141517]"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(dish.id, "not_interested")}
                          title="Not interested"
                          className="rounded border border-[#E3E2DC] p-1.5 text-[#5A5D62] hover:border-[#991B1B] hover:text-[#991B1B]"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={addingId === dish.id}
                          onClick={() => handleAdd(dish.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#C8431B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A83513]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{t("discover.add")}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- SUB-TAB 3: BUDGET OPTIMIZER ---------------- */}
      {subTab === "budget" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E3E2DC] bg-white p-4">
            <span className="text-xs font-medium text-[#5A5D62]">
              {budgetIncludeCharges
                ? "Target final total (incl. delivery, packaging & GST):"
                : "Target dish subtotal (before delivery, packaging & GST):"}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[150, 200, 300, 500, 800].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => runBudgetOptimizer(amt)}
                  className={`rounded-md border px-3 py-1.5 font-mono text-xs font-medium tabular-nums ${
                    budgetTarget === amt
                      ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                      : "border-[#E3E2DC] bg-[#FAFAF8] text-[#141517]"
                  }`}
                >
                  ₹{amt}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={100}
                max={2000}
                step={50}
                value={budgetTarget}
                onChange={(e) => setBudgetTarget(Number(e.target.value))}
                className="w-24 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-2.5 py-1.5 font-mono text-xs tabular-nums"
              />
              <button
                type="button"
                disabled={budgetBusy}
                onClick={() => runBudgetOptimizer(budgetTarget)}
                className="rounded-lg bg-[#C8431B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
              >
                {budgetBusy ? "Calculating..." : "Optimize"}
              </button>
            </div>
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-[#5A5D62]">
              <input
                type="checkbox"
                checked={budgetIncludeCharges}
                onChange={(e) => {
                  const next = e.target.checked;
                  setBudgetIncludeCharges(next);
                  runBudgetOptimizer(budgetTarget, next);
                }}
                className="h-3.5 w-3.5 rounded border-[#E3E2DC] accent-[#C8431B]"
              />
              <span>Include charges</span>
            </label>
          </div>

          {budgetBusy ? (
            <div className="py-12 text-center text-sm text-[#5A5D62]">Finding verified meal combos under ₹{budgetTarget}...</div>
          ) : !budgetResult || budgetResult.combos.length === 0 ? (
            <div className="rounded-xl border border-[#E3E2DC] bg-white py-12 text-center text-sm text-[#5A5D62]">
              No open restaurant combos fit under ₹{budgetTarget}
              {budgetIncludeCharges ? " after delivery, packaging, and GST" : " dish subtotal"} in {user.city}. Try raising the budget.
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {budgetResult.combos.map((combo) => (
                <article key={combo.restaurantId} className="flex flex-col rounded-xl border border-[#E3E2DC] bg-white p-5">
                  <div className="flex items-start justify-between gap-2 border-b border-[#E3E2DC] pb-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#141517]">{combo.restaurantName}</h3>
                      <p className="text-xs text-[#787B80]">Rating {combo.rating}★ · {combo.items.length} dish combo</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-lg font-semibold text-[#166534] tabular-nums">
                        ₹{budgetResult.includeCharges === false ? combo.subtotal : combo.finalTotal}
                      </p>
                      <p className="font-mono text-[11px] text-[#787B80] tabular-nums">
                        ₹{combo.remainingBudget} under {budgetResult.includeCharges === false ? "subtotal" : "total"} budget
                      </p>
                    </div>
                  </div>
                  <ul className="my-3 space-y-1.5 text-xs">
                    {combo.items.map((i) => (
                      <li key={i.id} className="flex justify-between">
                        <span className="text-[#141517]">{i.name} <span className="text-[#787B80]">({i.category})</span></span>
                        <span className="font-mono tabular-nums">₹{i.price}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-[#787B80] tabular-nums">
                    Subtotal ₹{combo.subtotal} + Delivery ₹{combo.deliveryFee} + Pack ₹{combo.packagingFee} + GST ₹{combo.taxes}
                  </p>
                  <button
                    type="button"
                    disabled={budgetBusy}
                    onClick={() => handleAddCombo(combo.items)}
                    className="mt-4 w-full rounded-lg bg-[#C8431B] py-2 text-xs font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
                  >
                    Add Combo to Cart
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- SUB-TAB 4: COMPARE ---------------- */}
      {subTab === "compare" && (
        <div className="space-y-6">
          {compareCount === 0 ? (
            <div className="rounded-xl border border-[#E3E2DC] bg-white px-6 py-16 text-center text-sm text-[#5A5D62]">
              Select up to 4 restaurants or dishes using the Compare buttons in Browse or menus to inspect them side-by-side.
            </div>
          ) : compareBusy ? (
            <div className="py-12 text-center text-sm text-[#5A5D62]">Loading comparison...</div>
          ) : (
            <>
              {compareRestResult.length > 0 && (
                <section className="overflow-hidden rounded-xl border border-[#E3E2DC] bg-white">
                  <div className="flex items-center justify-between border-b border-[#E3E2DC] px-5 py-3">
                    <h2 className="text-sm font-semibold text-[#141517]">Restaurant comparison</h2>
                    <button
                      type="button"
                      onClick={() => setCompareRestIds([])}
                      className="text-xs text-[#991B1B] hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAFAF8] text-[#5A5D62]">
                        <tr>
                          <th className="px-4 py-2.5">Attribute</th>
                          {compareRestResult.map((r) => (
                            <th key={r.id} className="px-4 py-2.5 font-semibold text-[#141517]">
                              <div className="flex items-center justify-between gap-2">
                                <span>{r.name}</span>
                                <button type="button" onClick={() => toggleCompareRest(r.id)} aria-label="Remove">
                                  <X className="h-3.5 w-3.5 text-[#787B80]" />
                                </button>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3E2DC] tabular-nums">
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Rating</td>{compareRestResult.map((r) => <td key={r.id} className="px-4 py-2 font-mono">{r.rating}★ ({r.reviewCount})</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Status</td>{compareRestResult.map((r) => <td key={r.id} className={`px-4 py-2 font-medium ${r.isOpen ? "text-[#166534]" : "text-[#991B1B]"}`}>{r.isOpen ? "Open" : "Closed"}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Simulated ETA</td>{compareRestResult.map((r) => <td key={r.id} className="px-4 py-2 font-mono">{r.etaMin} min ({r.distanceKm} km)</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Delivery base fee</td>{compareRestResult.map((r) => <td key={r.id} className="px-4 py-2 font-mono">₹{r.deliveryBaseFee}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Safe dishes for you</td>{compareRestResult.map((r) => <td key={r.id} className="px-4 py-2 font-mono">{r.safeDishCount}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Avg safe dish price</td>{compareRestResult.map((r) => <td key={r.id} className="px-4 py-2 font-mono">{r.avgDishPrice !== null ? `₹${r.avgDishPrice}` : "—"}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Pure veg / Jain</td>{compareRestResult.map((r) => <td key={r.id} className="px-4 py-2">{r.pureVeg ? "Pure veg" : "Mixed"} · {r.jainFriendly ? "Jain friendly" : "Standard"}</td>)}</tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {compareDishResult.length > 0 && (
                <section className="overflow-hidden rounded-xl border border-[#E3E2DC] bg-white">
                  <div className="flex items-center justify-between border-b border-[#E3E2DC] px-5 py-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[#141517]">Dish & nutrition comparison</h2>
                      <p className="text-[11px] text-[#787B80]">
                        Macronutrient fields unavailable in the official dataset are displayed honestly as &quot;Unavailable&quot;.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompareDishIds([])}
                      className="text-xs text-[#991B1B] hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAFAF8] text-[#5A5D62]">
                        <tr>
                          <th className="px-4 py-2.5">Attribute</th>
                          {compareDishResult.map((d) => (
                            <th key={d.id} className="px-4 py-2.5 font-semibold text-[#141517]">
                              <div className="flex items-center justify-between gap-2">
                                <span>{d.name}</span>
                                <button type="button" onClick={() => toggleCompareDish(d.id)} aria-label="Remove">
                                  <X className="h-3.5 w-3.5 text-[#787B80]" />
                                </button>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3E2DC] tabular-nums">
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Restaurant</td>{compareDishResult.map((d) => <td key={d.id} className="px-4 py-2">{d.restaurantName}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Price</td>{compareDishResult.map((d) => <td key={d.id} className="px-4 py-2 font-mono font-semibold">₹{d.price}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Diet / Spice</td>{compareDishResult.map((d) => <td key={d.id} className="px-4 py-2">{dietLabel(d.diet)} · {spiceLabel(d.spiceLevel)}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Allergens</td>{compareDishResult.map((d) => <td key={d.id} className="px-4 py-2">{d.allergenStatus === "missing" ? "Missing metadata" : d.allergens?.length ? d.allergens.join(", ") : "None listed"}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Calories</td>{compareDishResult.map((d) => <td key={d.id} className="px-4 py-2 font-mono">{d.nutrition.calories !== null ? `${d.nutrition.calories} kcal` : "Unavailable"}</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Protein / Carbs / Fat</td>{compareDishResult.map((d) => <td key={d.id} className="px-4 py-2 text-[#787B80]">Unavailable in dataset</td>)}</tr>
                        <tr><td className="px-4 py-2 text-[#5A5D62]">Safety for your profile</td>{compareDishResult.map((d) => <td key={d.id} className={`px-4 py-2 font-medium ${d.safeForUser ? "text-[#166534]" : "text-[#991B1B]"}`}>{d.safeForUser ? "Safe" : "Blocked"}</td>)}</tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* ---------------- SUB-TAB 5: PHOTO SEARCH (GEMINI VISION) ---------------- */}
      {subTab === "photo" && (
        <div className="space-y-5">
          <div className="grid gap-6 rounded-xl border border-[#E3E2DC] bg-white p-6 md:grid-cols-2">
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-[#141517]">Find dishes from a food photo</h2>
              <p className="text-xs leading-relaxed text-[#5A5D62]">
                Upload a JPEG, PNG, or WebP image (up to 4 MB). Our server uses Gemini Vision to identify likely dishes and match them against verified PostgreSQL menu items.
              </p>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#E3E2DC] bg-[#FAFAF8] px-6 py-8 text-center transition-colors hover:border-[#C8431B]">
                <Upload className="h-6 w-6 text-[#C8431B]" />
                <span className="mt-2 text-sm font-medium text-[#141517]">Choose a food photo</span>
                <span className="mt-1 text-xs text-[#787B80]">JPEG, PNG, or WebP · max 4 MB</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                disabled={!photoPreview || photoBusy}
                onClick={handleAnalyzePhoto}
                className="w-full rounded-lg bg-[#C8431B] py-2.5 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-50"
              >
                {photoBusy ? "Analyzing image..." : "Search Matching Menu Items"}
              </button>
            </div>

            <div className="flex items-center justify-center rounded-xl border border-[#E3E2DC] bg-[#FAFAF8] p-4">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Uploaded food preview"
                  className="max-h-64 rounded-lg object-contain"
                />
              ) : (
                <p className="text-xs text-[#787B80]">Image preview will appear here.</p>
              )}
            </div>
          </div>

          {photoResult && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
                <p className="text-xs font-medium text-[#C8431B] uppercase">
                  Confidence: {photoResult.confidence}
                </p>
                <h3 className="mt-1 text-lg font-semibold text-[#141517]">{photoResult.detectedLabel}</h3>
                <p className="mt-1 text-sm text-[#5A5D62]">{photoResult.summary}</p>
                <p className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  {photoResult.allergenDisclaimer}
                </p>
              </div>

              {photoResult.matches.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {photoResult.matches.map((m) => (
                    <article
                      key={m.id}
                      className={`flex flex-col rounded-xl border bg-white p-4 ${
                        m.safeForUser ? "border-[#E3E2DC]" : "border-[#FECACA]"
                      }`}
                    >
                      <p className="text-xs text-[#787B80]">
                        {m.restaurantName} · {m.city}
                      </p>
                      <h4 className="mt-1 text-sm font-semibold text-[#141517]">{m.name}</h4>
                      <p className="mt-1 text-xs text-[#5A5D62]">
                        {dietLabel(m.diet)} · {spiceLabel(m.spiceLevel)}
                      </p>
                      {!m.safeForUser && (
                        <p className="mt-2 text-xs text-[#991B1B]">
                          Blocked: {m.safetyIssues.join(" ")}
                        </p>
                      )}
                      <div className="mt-auto flex items-center justify-between pt-3">
                        <span className="font-mono text-sm font-semibold tabular-nums">₹{m.price}</span>
                        <button
                          type="button"
                          disabled={!m.safeForUser || !m.restaurantIsOpen || addingId === m.id}
                          onClick={() => handleAdd(m.id)}
                          className="rounded-lg bg-[#C8431B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A83513] disabled:bg-[#D4D3CC] disabled:text-[#5A5D62]"
                        >
                          {!m.restaurantIsOpen ? "Closed" : !m.safeForUser ? "Blocked" : t("discover.add")}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
