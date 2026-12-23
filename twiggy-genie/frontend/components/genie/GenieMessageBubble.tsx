import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Star,
  Volume2,
} from "lucide-react";
import type {
  CartSummary,
  ChatMessage,
  Order,
  OrderConfirmation,
  ToolTraceEvent,
} from "../../../config/types.ts";
import { api } from "../../lib/api.ts";
import { useI18n } from "../../i18n/index.tsx";
import { GenieFoodCard } from "./GenieFoodCard.tsx";
import { GenieVoiceWaveform } from "./GenieVoiceInput.tsx";
import { extractCardsFromTraces, formatMsgTime } from "./genieUtils.ts";

interface GenieMessageBubbleProps {
  message: ChatMessage;
  speakingMsgId: string | null;
  speechPaused: boolean;
  voiceOutputEnabled: boolean;
  onSpeak: (msgId: string, text: string) => void;
  onPauseResume: () => void;
  onStopSpeech: () => void;
  onRetry?: (prompt: string) => void;
  onAddToCart: (dishId: string) => Promise<void>;
  onViewDetails: (restaurantId: string, dishId?: string) => void;
  onOrderConfirmed: (order: Order, nextCart: CartSummary) => void;
  onOpenFullPreview: (preview: OrderConfirmation) => void;
}

export function GenieMessageBubble({
  message,
  speakingMsgId,
  speechPaused,
  voiceOutputEnabled,
  onSpeak,
  onPauseResume,
  onStopSpeech,
  onRetry,
  onAddToCart,
  onViewDetails,
  onOrderConfirmed,
  onOpenFullPreview,
}: GenieMessageBubbleProps) {
  const { t } = useI18n();
  const [traceOpen, setTraceOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);

  const extracted = useMemo(
    () => extractCardsFromTraces(message.toolTraces),
    [message.toolTraces]
  );

  const isUser = message.role === "user";
  const isSpeaking = speakingMsgId === message.id;
  const timeStr = formatMsgTime(message.timestamp);

  const handleConfirmOrder = async (preview: OrderConfirmation) => {
    if (confirmBusy || placedOrderId) return;
    setConfirmBusy(true);
    setConfirmError("");
    try {
      const res = await api.placeOrder(preview.confirmationId);
      setPlacedOrderId(res.order.orderId);
      const cartRes = await api.getCart();
      onOrderConfirmed(res.order, cartRes.cart);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : "Could not place order. Please preview again."
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-end"
      >
        <div className="max-w-[84%] rounded-2xl rounded-br-md bg-[#141517] px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-sm">
          {message.text}
        </div>
        {timeStr && (
          <span className="mt-1 px-1 text-[10px] text-[#787B80] tabular-nums">{timeStr}</span>
        )}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-start gap-2"
    >
      {/* Collapsible MCP Tool Trace Summary */}
      {message.toolTraces && message.toolTraces.length > 0 && (
        <div className="w-full max-w-[94%]">
          <button
            type="button"
            onClick={() => setTraceOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-2.5 py-1 text-[11px] text-[#5A5D62] transition-colors hover:bg-[#EFEFEA] hover:text-[#141517]"
          >
            {message.toolTraces.some((tr) => tr.status === "running") ? (
              <Loader2 className="h-3 w-3 animate-spin text-[#C8431B]" />
            ) : message.toolTraces.some((tr) => tr.status === "error") ? (
              <AlertCircle className="h-3 w-3 text-[#991B1B]" />
            ) : (
              <CheckCircle2 className="h-3 w-3 text-[#166534]" />
            )}
            <span className="font-mono">
              {message.toolTraces.length} tool{message.toolTraces.length > 1 ? "s" : ""}
            </span>
            {traceOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>

          {traceOpen && (
            <div className="mt-1.5 space-y-1 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-2">
              {message.toolTraces.map((tr: ToolTraceEvent) => (
                <div
                  key={tr.id}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="truncate font-mono text-[#141517]">{tr.toolName}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[#787B80] tabular-nums">
                    {tr.status === "error"
                      ? "Blocked"
                      : tr.status === "running"
                      ? "Running"
                      : tr.durationMs !== undefined
                      ? `${tr.durationMs}ms`
                      : "OK"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Assistant text bubble */}
      {(message.text || message.error) && (
        <div
          className={`w-full max-w-[92%] rounded-2xl rounded-bl-md border px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
            message.error
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#E3E2DC] bg-white text-[#141517] shadow-sm"
          }`}
        >
          {message.text}
          {message.error && message.retryText && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(message.retryText!)}
              className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-[11px] font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t("genie.retry")}</span>
            </button>
          )}
        </div>
      )}

      {/* Interactive real food cards from get_menu */}
      {extracted.dishes.length > 0 && (
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
          {extracted.dishes.map((dish, idx) => (
            <GenieFoodCard
              key={dish.id}
              dish={dish}
              index={idx}
              onAddToCart={onAddToCart}
              onViewDetails={(restId, dishId) => onViewDetails(restId, dishId)}
            />
          ))}
        </div>
      )}

      {/* Compact verified restaurant cards from search_restaurants (when no dish cards already shown) */}
      {extracted.dishes.length === 0 && extracted.restaurants.length > 0 && (
        <div className="grid w-full grid-cols-1 gap-2">
          {extracted.restaurants.map((rest) => (
            <button
              key={rest.id}
              type="button"
              onClick={() => onViewDetails(rest.id)}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#E3E2DC] bg-white px-3 py-2.5 text-left transition-colors hover:border-[#C8431B]/50 hover:bg-[#FDF0EB]/40"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#141517]">{rest.name}</p>
                <p className="mt-0.5 truncate text-[11px] text-[#5A5D62]">
                  {rest.cuisine.slice(0, 2).join(", ")} · {rest.area}
                </p>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-[#787B80] tabular-nums">
                  <span className="inline-flex items-center gap-0.5 font-medium text-[#141517]">
                    <Star className="h-2.5 w-2.5 fill-[#C8431B] text-[#C8431B]" />
                    {rest.rating.toFixed(1)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Clock className="h-2.5 w-2.5" />
                    {rest.etaMinutes ?? rest.avgPrepTimeMin} min
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={rest.isOpen ? "text-[#166534]" : "text-[#991B1B]"}>
                    {rest.isOpen ? "Open" : "Closed"}
                  </span>
                </div>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-[#C8431B]">
                {t("discover.viewMenu")}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Server-verified two-step Order Preview confirmation card */}
      {extracted.orderPreview && (
        <div className="w-full rounded-xl border border-[#E3E2DC] bg-[#FAFAF8] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141517]">
              <ShieldCheck className="h-4 w-4 text-[#166534]" />
              <span>{t("cart.previewTitle")}</span>
            </div>
            <span className="font-mono text-[10px] text-[#787B80]">
              {extracted.orderPreview.confirmationId}
            </span>
          </div>

          <p className="mt-1 text-[11px] text-[#5A5D62]">
            {extracted.orderPreview.restaurantName} · {extracted.orderPreview.items.length} item(s) · Est. {extracted.orderPreview.etaMinutes} min
          </p>

          <div className="mt-2 space-y-0.5 border-t border-[#E3E2DC] pt-2 text-[11px]">
            <div className="flex justify-between text-[#5A5D62]">
              <span>{t("genie.subtotal")}</span>
              <span className="font-mono tabular-nums text-[#141517]">₹{extracted.orderPreview.subtotal}</span>
            </div>
            <div className="flex justify-between text-[#5A5D62]">
              <span>{t("genie.delivery")} + {t("genie.taxes")}</span>
              <span className="font-mono tabular-nums text-[#141517]">
                ₹{extracted.orderPreview.deliveryFee + extracted.orderPreview.taxes + extracted.orderPreview.packagingFee}
              </span>
            </div>
            <div className="flex justify-between pt-0.5 text-xs font-semibold text-[#141517]">
              <span>{t("genie.total")}</span>
              <span className="font-mono tabular-nums">₹{extracted.orderPreview.total}</span>
            </div>
          </div>

          <p className="mt-2 text-[10px] text-[#787B80]">{t("genie.confirmPrompt")}</p>

          {confirmError && (
            <p className="mt-1.5 text-[11px] text-[#991B1B]">{confirmError}</p>
          )}

          {placedOrderId ? (
            <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-[#166534]/10 px-2.5 py-1.5 text-xs font-medium text-[#166534]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {t("genie.orderPlaced")}: {placedOrderId}
              </span>
            </div>
          ) : (
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => handleConfirmOrder(extracted.orderPreview!)}
                className="flex-1 rounded-lg bg-[#166534] py-2 text-xs font-medium text-white transition-colors hover:bg-[#14532D] disabled:opacity-50"
              >
                {confirmBusy ? "Confirming..." : t("genie.confirmOrder")}
              </button>
              <button
                type="button"
                onClick={() => onOpenFullPreview(extracted.orderPreview!)}
                className="rounded-lg border border-[#E3E2DC] bg-white px-2.5 py-2 text-xs font-medium text-[#5A5D62] hover:text-[#141517]"
              >
                {t("genie.viewDetails")}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Footer: timestamp + TTS controls */}
      <div className="flex flex-wrap items-center gap-2.5 px-1 text-[10px] text-[#787B80]">
        {timeStr && <span className="tabular-nums">{timeStr}</span>}
        {!message.error && message.text && voiceOutputEnabled && (
          <div className="flex items-center gap-2">
            {isSpeaking ? (
              <>
                <GenieVoiceWaveform active={!speechPaused} />
                <span className="font-medium text-[#C8431B]">
                  {speechPaused ? t("chat.pause") : t("genie.speaking")}
                </span>
                <button
                  type="button"
                  onClick={onPauseResume}
                  className="inline-flex items-center gap-0.5 font-medium text-[#C8431B] hover:underline"
                >
                  {speechPaused ? <Play className="h-2.5 w-2.5" /> : <Pause className="h-2.5 w-2.5" />}
                  <span>{speechPaused ? t("chat.play") : t("chat.pause")}</span>
                </button>
                <button
                  type="button"
                  onClick={onStopSpeech}
                  className="inline-flex items-center gap-0.5 font-medium text-[#991B1B] hover:underline"
                >
                  <Square className="h-2.5 w-2.5" />
                  <span>{t("genie.stopSpeaking")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSpeak(message.id, message.text)}
                  className="inline-flex items-center gap-0.5 hover:text-[#141517]"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>{t("genie.replay")}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onSpeak(message.id, message.text)}
                className="inline-flex items-center gap-1 hover:text-[#141517]"
              >
                <Volume2 className="h-3 w-3" />
                <span>{t("chat.play")}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
