import { useEffect, useState } from "react";
import { Minus, Plus, Trash2, X, CheckCircle2, AlertTriangle } from "lucide-react";
import type { CartSummary, Order, OrderConfirmation, UserProfile } from "../../config/types.ts";
import { api } from "../lib/api.ts";
import { useI18n } from "../i18n/index.tsx";

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  cart: CartSummary | null;
  onCartUpdate: (cart: CartSummary) => void;
  onOrderPlaced: (order: Order, nextCart: CartSummary) => void;
  externalPreview?: OrderConfirmation | null;
  onClearExternalPreview?: () => void;
  onEditProfile?: () => void;
}

export function CartDrawer({
  open,
  onClose,
  user,
  cart,
  onCartUpdate,
  onOrderPlaced,
  externalPreview,
  onClearExternalPreview,
  onEditProfile,
}: CartDrawerProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [address, setAddress] = useState(user.address);
  const [preview, setPreview] = useState<OrderConfirmation | null>(null);

  useEffect(() => {
    setAddress(user.address);
  }, [user.address, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activePreview = externalPreview ?? preview;

  const updateQty = async (dishId: string, qty: number) => {
    setBusy(true);
    setError("");
    setPreview(null);
    onClearExternalPreview?.();
    try {
      const res = await api.updateCartItem(dishId, qty);
      onCartUpdate(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update item.");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setBusy(true);
    setError("");
    setPreview(null);
    onClearExternalPreview?.();
    try {
      const res = await api.clearCart();
      onCartUpdate(res.cart);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewOrder = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api.previewOrder(address);
      setPreview(res.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPlace = async () => {
    if (!activePreview) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.placeOrder(activePreview.confirmationId);
      setPreview(null);
      onClearExternalPreview?.();
      onOrderPlaced(res.order, res.cart);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order placement failed.");
    } finally {
      setBusy(false);
    }
  };

  const budgetPct =
    cart && cart.budgetLimit > 0
      ? Math.min(100, Math.round((cart.total / cart.budgetLimit) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141517]/40 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart and order preview"
        className="flex h-full w-full max-w-md flex-col border-l border-[#E3E2DC] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#E3E2DC] px-5 py-4">
          <h2 className="text-base font-semibold text-[#141517]">
            {activePreview ? t("cart.previewTitle") : t("cart.title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="rounded-lg p-1.5 text-[#5A5D62] hover:bg-[#EFEFEA] hover:text-[#141517]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="clean-scroll flex-1 overflow-y-auto px-5 py-5">
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <span>{error}</span>
                {onEditProfile && cart && !cart.withinUserBudget && cart.withinHardCap && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditProfile();
                    }}
                    className="ml-2 font-semibold underline hover:no-underline"
                  >
                    Update budget
                  </button>
                )}
              </div>
            </div>
          )}

          {activePreview ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-4">
                <p className="text-xs text-[#787B80]">Confirmation ID</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#141517]">
                  {activePreview.confirmationId}
                </p>
                <p className="mt-1 text-xs text-[#5A5D62]">
                  Expires {new Date(activePreview.expiresAt).toLocaleTimeString()} · Single-use server token
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-[#5A5D62]">{activePreview.restaurantName}</p>
                <ul className="mt-2 divide-y divide-[#E3E2DC] border-y border-[#E3E2DC]">
                  {activePreview.items.map((item) => (
                    <li key={item.dishId} className="flex justify-between py-2.5 text-sm">
                      <span className="text-[#141517]">
                        {item.quantity} × {item.dishName}
                      </span>
                      <span className="font-mono text-[#141517] tabular-nums">
                        ₹{item.lineTotal}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums">₹{activePreview.subtotal}</dd>
                </div>
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>Delivery fee</dt>
                  <dd className="font-mono tabular-nums">
                    {activePreview.deliveryFee === 0 ? "Free" : `₹${activePreview.deliveryFee}`}
                  </dd>
                </div>
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>Packaging</dt>
                  <dd className="font-mono tabular-nums">₹{activePreview.packagingFee}</dd>
                </div>
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>GST (5%)</dt>
                  <dd className="font-mono tabular-nums">₹{activePreview.taxes}</dd>
                </div>
                <div className="flex justify-between border-t border-[#E3E2DC] pt-2 text-base font-semibold text-[#141517]">
                  <dt>Final Total</dt>
                  <dd className="font-mono tabular-nums">₹{activePreview.total}</dd>
                </div>
              </dl>

              <div className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3 text-xs text-[#5A5D62]">
                <p className="font-medium text-[#141517]">Delivery to: {activePreview.deliveryAddress}</p>
                <p className="mt-1 tabular-nums">
                  Simulated ETA: {activePreview.etaMinutes} min ({activePreview.etaBreakdown.prepTimeMin}m prep + {activePreview.etaBreakdown.travelTimeMin}m travel)
                </p>
              </div>
            </div>
          ) : !cart || cart.items.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#5A5D62]">
              Your cart is empty. Add dishes from the assistant or restaurant menus.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#141517]">{cart.restaurantName}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 text-xs text-[#991B1B] hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              </div>

              <ul className="divide-y divide-[#E3E2DC] border-y border-[#E3E2DC]">
                {cart.items.map((item) => (
                  <li key={item.dishId} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#141517]">{item.dishName}</p>
                      <p className="font-mono text-xs text-[#787B80] tabular-nums">
                        ₹{item.unitPrice} each
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateQty(item.dishId, item.quantity - 1)}
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#E3E2DC] text-[#141517] hover:bg-[#EFEFEA]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-5 text-center font-mono text-sm tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateQty(item.dishId, item.quantity + 1)}
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#E3E2DC] text-[#141517] hover:bg-[#EFEFEA]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                  Delivery address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                />
              </div>

              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums">₹{cart.subtotal}</dd>
                </div>
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>Delivery fee</dt>
                  <dd className="font-mono tabular-nums">
                    {cart.deliveryFee === 0 ? "Free" : `₹${cart.deliveryFee}`}
                  </dd>
                </div>
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>Packaging</dt>
                  <dd className="font-mono tabular-nums">₹{cart.packagingFee}</dd>
                </div>
                <div className="flex justify-between text-[#5A5D62]">
                  <dt>GST (5%)</dt>
                  <dd className="font-mono tabular-nums">₹{cart.taxes}</dd>
                </div>
                <div className="flex justify-between border-t border-[#E3E2DC] pt-2 text-base font-semibold text-[#141517]">
                  <dt>Total</dt>
                  <dd className="font-mono tabular-nums">₹{cart.total}</dd>
                </div>
              </dl>

              <div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                  <div
                    className={`h-full transition-all ${
                      cart.withinUserBudget ? "bg-[#166534]" : "bg-[#991B1B]"
                    }`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5D62] tabular-nums">
                  <span>
                    {cart.withinHardCap && cart.withinUserBudget
                      ? `Within budget (₹${cart.total} / ₹${cart.budgetLimit} profile · ₹2,000 cap)`
                      : !cart.withinHardCap
                      ? `Exceeds ₹${cart.hardCap} platform cap — remove items before ordering`
                      : `₹${cart.total - cart.budgetLimit} over your ₹${cart.budgetLimit} budget`}
                  </span>
                  {onEditProfile && !cart.withinUserBudget && cart.withinHardCap && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEditProfile();
                      }}
                      className="font-medium text-[#C8431B] hover:underline"
                    >
                      Update budget
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="border-t border-[#E3E2DC] bg-[#FAFAF8] p-5">
          {activePreview ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmPlace}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C8431B] py-2.5 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{busy ? "Placing order..." : t("cart.confirmBtn")}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  onClearExternalPreview?.();
                }}
                className="w-full rounded-lg border border-[#E3E2DC] bg-white py-2 text-sm font-medium text-[#5A5D62] hover:text-[#141517]"
              >
                {t("cart.backBtn")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy || !cart || cart.items.length === 0}
              onClick={handlePreviewOrder}
              className="w-full rounded-lg bg-[#C8431B] py-2.5 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-50"
            >
              {busy ? "Validating..." : t("cart.previewBtn")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
