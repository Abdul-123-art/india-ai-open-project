import { useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check, Clock, ExternalLink, Plus, Star } from "lucide-react";
import { dietLabel, spiceLabel } from "../../../config/constants.ts";
import type { GenieFoodCardData } from "../../../config/types.ts";
import { useI18n } from "../../i18n/index.tsx";
import { DishImage } from "../DishImage.tsx";

interface GenieFoodCardProps {
  dish: GenieFoodCardData;
  onAddToCart: (dishId: string) => Promise<void>;
  onViewDetails: (restaurantId: string, dishId: string) => void;
  index?: number;
}

export function GenieFoodCard({
  dish,
  onAddToCart,
  onViewDetails,
  index = 0,
}: GenieFoodCardProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);

  const handleAdd = async () => {
    if (busy || !dish.available || dish.restaurantIsOpen === false) return;
    setBusy(true);
    try {
      await onAddToCart(dish.id);
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    } finally {
      setBusy(false);
    }
  };

  const allergenText =
    dish.allergens === null || dish.allergenInfoStatus === "missing"
      ? t("genie.allergenMissing")
      : dish.allergens.length > 0
      ? `Contains: ${dish.allergens.join(", ")}`
      : t("genie.allergenNone");

  const missingAllergens = dish.allergens === null || dish.allergenInfoStatus === "missing";
  const unavailable = !dish.available || dish.restaurantIsOpen === false;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.05, 0.25) }}
      className="flex flex-col overflow-hidden rounded-xl border border-[#E3E2DC] bg-white transition-shadow hover:shadow-md"
    >
      <div className="relative h-24 w-full overflow-hidden bg-[#EFEFEA]">
        <DishImage
          category={dish.imageCategory}
          alt={dish.name}
          className="h-full w-full"
        />
        {unavailable && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 px-2 text-center text-[11px] font-medium text-white">
            {dish.restaurantIsOpen === false ? "Restaurant closed" : "Unavailable"}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2.5">
        <div className="flex items-start justify-between gap-2">
          <h4 className="line-clamp-1 text-xs font-semibold text-[#141517]">
            {dish.name}
          </h4>
          <span className="shrink-0 font-mono text-xs font-semibold text-[#141517] tabular-nums">
            ₹{dish.price}
          </span>
        </div>

        <p className="mt-0.5 line-clamp-1 text-[11px] text-[#5A5D62]">
          {dish.restaurantName}
        </p>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-[#787B80]">
          <span
            className={
              dish.diet === "veg" || dish.diet === "jain"
                ? "font-medium text-[#166534]"
                : dish.diet === "non_veg"
                ? "font-medium text-[#991B1B]"
                : "font-medium text-[#92400E]"
            }
          >
            {dietLabel(dish.diet)}
          </span>
          <span aria-hidden="true">·</span>
          <span>{spiceLabel(dish.spiceLevel)}</span>
          {(dish.rating ?? dish.restaurantRating) !== undefined && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5 tabular-nums text-[#5A5D62]">
                <Star className="h-2.5 w-2.5 fill-[#C8431B] text-[#C8431B]" />
                {(dish.rating ?? dish.restaurantRating)!.toFixed(1)}
              </span>
            </>
          )}
          {dish.prepTimeMin !== undefined && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5 tabular-nums">
                <Clock className="h-2.5 w-2.5" />
                {dish.prepTimeMin}m
              </span>
            </>
          )}
        </div>

        <p
          className={`mt-1 flex items-center gap-1 text-[10px] ${
            missingAllergens ? "text-[#92400E]" : "text-[#787B80]"
          }`}
        >
          {missingAllergens && <AlertTriangle className="h-2.5 w-2.5 shrink-0" />}
          <span className="truncate">{allergenText}</span>
        </p>

        <div className="mt-auto flex items-center gap-1.5 pt-2.5">
          <button
            type="button"
            disabled={busy || unavailable}
            onClick={handleAdd}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-45 ${
              added
                ? "bg-[#166534] text-white"
                : "bg-[#C8431B] text-white hover:bg-[#A83513]"
            }`}
          >
            {added ? (
              <>
                <Check className="h-3 w-3" />
                <span>{t("genie.added")}</span>
              </>
            ) : (
              <>
                <Plus className="h-3 w-3" />
                <span>{busy ? t("genie.adding") : t("genie.addToCart")}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onViewDetails(dish.restaurantId, dish.id)}
            aria-label={t("genie.viewDetails")}
            title={t("genie.viewDetails")}
            className="inline-flex items-center justify-center rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-2 py-1.5 text-[11px] font-medium text-[#5A5D62] transition-colors hover:bg-[#EFEFEA] hover:text-[#141517]"
          >
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
