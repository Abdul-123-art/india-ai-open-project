import { useState } from "react";
import { FastForward, RotateCcw, XCircle } from "lucide-react";
import { ORDER_LIFECYCLE } from "../../config/constants.ts";
import type { CartSummary, Order, OrderConfirmation } from "../../config/types.ts";
import { api } from "../lib/api.ts";
import { useI18n } from "../i18n/index.tsx";

interface OrdersViewProps {
  orders: Order[];
  onOrdersChange: (orders: Order[]) => void;
  onReorderPreview: (preview: OrderConfirmation, cart: CartSummary, skippedCount: number) => void;
}

export function OrdersView({ orders, onOrdersChange, onReorderPreview }: OrdersViewProps) {
  const { t } = useI18n();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const handleAdvance = async (orderId: string) => {
    setBusyId(orderId);
    setError("");
    try {
      const res = await api.advanceOrder(orderId);
      onOrdersChange(orders.map((o) => (o.orderId === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not advance status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (orderId: string) => {
    setBusyId(orderId);
    setError("");
    try {
      const res = await api.cancelOrder(orderId, "Cancelled from Orders view");
      onOrdersChange(orders.map((o) => (o.orderId === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSmartReorder = async (orderId: string) => {
    setBusyId(orderId);
    setError("");
    setNotice("");
    try {
      const res = await api.smartReorder(orderId);
      if (res.skippedItems.length > 0) {
        setNotice(
          `Skipped ${res.skippedItems.length} item(s): ${res.skippedItems
            .map((s) => `${s.name} (${s.reason})`)
            .join(", ")}`
        );
      }
      onReorderPreview(res.preview, res.cart, res.skippedItems.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reorder.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-5 py-6 sm:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-[#141517] sm:text-3xl">
          {t("orders.title")}
        </h1>
        <p className="mt-1 text-sm text-[#5A5D62]">
          Real-time lifecycle updates stream over SSE (simulated delivery progression & ETA). Cancellation is available during PLACED or ACCEPTED states.
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
          {error}
        </p>
      )}
      {notice && (
        <p className="mb-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-4 py-2.5 text-xs text-[#5A5D62]">
          {notice}
        </p>
      )}

      {orders.length === 0 ? (
        <div className="rounded-xl border border-[#E3E2DC] bg-white px-6 py-16 text-center text-sm text-[#5A5D62]">
          {t("orders.empty")}
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const activeIdx = ORDER_LIFECYCLE.indexOf(order.status);
            const isTerminal = order.status === "DELIVERED" || order.status === "CANCELLED";

            return (
              <article
                key={order.orderId}
                className="rounded-xl border border-[#E3E2DC] bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#787B80] tabular-nums">
                      <span className="font-mono text-[#141517] font-medium">{order.orderId}</span> ·{" "}
                      Confirmation <span className="font-mono">{order.confirmationId}</span> ·{" "}
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-[#141517]">
                      {order.restaurantName}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5A5D62]">
                      Delivering to {order.deliveryAddress} ·{" "}
                      <span
                        className={`font-medium ${
                          order.status === "CANCELLED"
                            ? "text-[#991B1B]"
                            : order.status === "DELIVERED"
                            ? "text-[#166534]"
                            : "text-[#C8431B]"
                        }`}
                      >
                        {order.status.replace(/_/g, " ")}
                      </span>
                      {order.status !== "DELIVERED" && order.status !== "CANCELLED"
                        ? ` · Est. ${order.etaMinutes} min (simulated)`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === order.orderId}
                      onClick={() => handleSmartReorder(order.orderId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C8431B]/40 bg-[#FDF0EB] px-3 py-1.5 text-xs font-medium text-[#C8431B] hover:bg-[#FDF0EB]/80 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t("orders.reorder")}</span>
                    </button>
                    {!isTerminal && (
                      <button
                        type="button"
                        disabled={busyId === order.orderId}
                        onClick={() => handleAdvance(order.orderId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-1.5 text-xs font-medium text-[#141517] hover:bg-[#EFEFEA] disabled:opacity-50"
                      >
                        <FastForward className="h-3.5 w-3.5" />
                        <span>{t("orders.simulateNext")}</span>
                      </button>
                    )}
                    {order.cancellable && (
                      <button
                        type="button"
                        disabled={busyId === order.orderId}
                        onClick={() => handleCancel(order.orderId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{t("orders.cancel")}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Exact 5-step lifecycle bar */}
                {order.status !== "CANCELLED" && (
                  <div className="mt-5 grid grid-cols-5 gap-2">
                    {ORDER_LIFECYCLE.map((step, idx) => {
                      const reached = idx <= activeIdx;
                      return (
                        <div key={step}>
                          <div
                            className={`h-1.5 rounded-full ${
                              reached ? "bg-[#C8431B]" : "bg-[#EFEFEA]"
                            }`}
                          />
                          <p
                            className={`mt-1.5 text-[11px] font-medium truncate ${
                              reached ? "text-[#141517]" : "text-[#787B80]"
                            }`}
                          >
                            {step.replace(/_/g, " ")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-5 grid gap-5 border-t border-[#E3E2DC] pt-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-medium text-[#5A5D62]">Items</p>
                    <ul className="space-y-1 text-sm">
                      {order.items.map((item) => (
                        <li key={item.dishId} className="flex justify-between">
                          <span className="text-[#141517]">
                            {item.quantity} × {item.dishName}
                          </span>
                          <span className="font-mono text-[#5A5D62] tabular-nums">
                            ₹{item.lineTotal}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 flex justify-between border-t border-[#E3E2DC] pt-2 text-sm font-semibold text-[#141517]">
                      <span>Total paid</span>
                      <span className="font-mono tabular-nums">₹{order.total}</span>
                    </p>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium text-[#5A5D62]">Timeline</p>
                    <ul className="space-y-1.5 text-xs text-[#5A5D62]">
                      {order.timeline.map((t, i) => (
                        <li key={`${t.status}-${i}`} className="tabular-nums">
                          <span className="font-mono text-[#141517]">
                            {new Date(t.timestamp).toLocaleTimeString()}
                          </span>{" "}
                          · <strong className="font-medium text-[#141517]">{t.status}</strong> — {t.note}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
