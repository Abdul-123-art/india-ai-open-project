import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import type { CartSummary } from "../../../config/types.ts";
import { api } from "../../lib/api.ts";
import { useI18n } from "../../i18n/index.tsx";

interface GenieCartPreviewProps {
  open: boolean;
  cart: CartSummary | null;
  onCartUpdate: (cart: CartSummary) => void;
  onClose: () => void;
  onViewCompleteCart: () => void;
  onError?: (msg: string) => void;
}

export function GenieCartPreview({
  open,
  cart,
  onCartUpdate,
  onClose,
  onViewCompleteCart,
  onError,
}: GenieCartPreviewProps) {
  const { t } = useI18n();
  const [busyId, setBusyId] = useState<string | null>(null);

  const changeQty = async (dishId: string, nextQty: number) => {
    setBusyId(dishId);
    try {
      const res = await api.updateCartItem(dishId, Math.max(0, nextQty));
      onCartUpdate(res.cart);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not update cart.");
    } finally {
      setBusyId(null);
    }
  };

  const budgetPct =
    cart && cart.budgetLimit > 0
      ? Math.min(100, Math.round((cart.total / cart.budgetLimit) * 100))
      : 0;

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-hidden border-b border-[#E3E2DC] bg-[#FAFAF8]"
        >
          <div className="max-h-[250px] overflow-y-auto p-3.5 clean-scroll">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141517]">
                <ShoppingBag className="h-3.5 w-3.5 text-[#C8431B]" />
                <span>{t("genie.cartPreview")}</span>
                {cart?.restaurantName && (
                  <span className="max-w-[160px] truncate font-normal text-[#787B80]">
                    · {cart.restaurantName}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t("genie.close")}
                className="rounded p-1 text-[#787B80] hover:bg-[#EFEFEA] hover:text-[#141517]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {!cart || cart.items.length === 0 ? (
              <p className="py-3 text-xs text-[#787B80]">{t("genie.emptyCart")}</p>
            ) : (
              <div className="space-y-2.5">
                <ul className="divide-y divide-[#E3E2DC] rounded-lg border border-[#E3E2DC] bg-white px-2.5">
                  {cart.items.map((item) => (
                    <li
                      key={item.dishId}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[#141517]">
                          {item.dishName}
                        </p>
                        <p className="font-mono text-[11px] text-[#787B80] tabular-nums">
                          ₹{item.unitPrice} × {item.quantity} = ₹{item.lineTotal}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === item.dishId}
                          onClick={() => changeQty(item.dishId, item.quantity - 1)}
                          aria-label="Decrease quantity"
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E3E2DC] text-[#5A5D62] hover:bg-[#EFEFEA] disabled:opacity-50"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center font-mono text-xs font-medium tabular-nums text-[#141517]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={busyId === item.dishId}
                          onClick={() => changeQty(item.dishId, item.quantity + 1)}
                          aria-label="Increase quantity"
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E3E2DC] text-[#5A5D62] hover:bg-[#EFEFEA] disabled:opacity-50"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.dishId}
                          onClick={() => changeQty(item.dishId, 0)}
                          aria-label="Remove item"
                          className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="space-y-1 text-[11px] text-[#5A5D62]">
                  <div className="flex justify-between">
                    <span>{t("genie.subtotal")}</span>
                    <span className="font-mono tabular-nums text-[#141517]">₹{cart.subtotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("genie.delivery")}</span>
                    <span className="font-mono tabular-nums text-[#141517]">₹{cart.deliveryFee}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("genie.taxes")}</span>
                    <span className="font-mono tabular-nums text-[#141517]">
                      ₹{cart.taxes + cart.packagingFee}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E3E2DC] pt-1 text-xs font-semibold text-[#141517]">
                    <span>{t("genie.total")}</span>
                    <span className="font-mono tabular-nums">₹{cart.total}</span>
                  </div>
                </div>

                <div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                    <div
                      className={`h-full transition-all ${
                        cart.withinUserBudget ? "bg-[#166534]" : "bg-[#991B1B]"
                      }`}
                      style={{ width: `${budgetPct}%` }}
                    />
                  </div>
                  <p
                    className={`mt-1 text-[10px] tabular-nums ${
                      cart.withinUserBudget ? "text-[#166534]" : "text-[#991B1B]"
                    }`}
                  >
                    {cart.withinUserBudget
                      ? t("genie.budgetOk", { budget: cart.budgetLimit })
                      : t("genie.budgetOver", { budget: cart.budgetLimit })}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onViewCompleteCart}
                  className="w-full rounded-lg bg-[#C8431B] py-2 text-xs font-medium text-white transition-colors hover:bg-[#A83513]"
                >
                  {t("genie.viewFullCart")}
                </button>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
