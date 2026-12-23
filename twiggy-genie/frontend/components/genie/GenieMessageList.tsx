import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown } from "lucide-react";
import type {
  CartSummary,
  ChatMessage,
  GeniePageContext,
  Order,
  OrderConfirmation,
  UserProfile,
} from "../../../config/types.ts";
import { useI18n } from "../../i18n/index.tsx";
import { GenieMessageBubble } from "./GenieMessageBubble.tsx";
import { GenieQuickActions } from "./GenieQuickActions.tsx";
import { GenieTypingIndicator } from "./GenieTypingIndicator.tsx";

interface GenieMessageListProps {
  user: UserProfile;
  messages: ChatMessage[];
  streaming: boolean;
  statusNote: string;
  pageContext?: GeniePageContext;
  speakingMsgId: string | null;
  speechPaused: boolean;
  voiceOutputEnabled: boolean;
  onSendPrompt: (prompt: string) => void;
  onOpenCartPreview: () => void;
  onSpeak: (msgId: string, text: string) => void;
  onPauseResume: () => void;
  onStopSpeech: () => void;
  onAddToCart: (dishId: string) => Promise<void>;
  onViewDetails: (restaurantId: string, dishId?: string) => void;
  onOrderConfirmed: (order: Order, nextCart: CartSummary) => void;
  onOpenFullPreview: (preview: OrderConfirmation) => void;
}

export function GenieMessageList({
  user,
  messages,
  streaming,
  statusNote,
  pageContext,
  speakingMsgId,
  speechPaused,
  voiceOutputEnabled,
  onSendPrompt,
  onOpenCartPreview,
  onSpeak,
  onPauseResume,
  onStopSpeech,
  onAddToCart,
  onViewDetails,
  onOrderConfirmed,
  onOpenFullPreview,
}: GenieMessageListProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distance > 90);
  };

  const scrollToBottom = (smooth = true) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
  };

  useEffect(() => {
    if (!showScrollBtn) {
      scrollToBottom(true);
    }
  }, [messages.length, streaming, statusNote]);

  const contextHint =
    pageContext?.restaurantName
      ? `${pageContext.restaurantName}`
      : pageContext?.dishName
      ? `${pageContext.dishName}`
      : pageContext?.orderId
      ? `Order ${pageContext.orderId}`
      : null;

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full space-y-4 overflow-y-auto px-3.5 py-4 clean-scroll"
      >
        {contextHint && (
          <div className="flex items-center justify-between rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-2.5 py-1.5 text-[11px] text-[#5A5D62]">
            <span className="truncate">
              <strong className="font-medium text-[#141517]">{t("genie.contextLabel")}:</strong>{" "}
              {contextHint}
            </span>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <div>
              <h3 className="font-display text-lg font-semibold leading-snug text-[#141517]">
                {t("genie.greeting", { name: user.name.split(" ")[0] })}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#5A5D62]">
                {t("genie.greetingShort")}
              </p>
            </div>

            <GenieQuickActions
              disabled={streaming}
              onSendPrompt={onSendPrompt}
              onOpenCartPreview={onOpenCartPreview}
            />
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <GenieMessageBubble
                key={msg.id}
                message={msg}
                speakingMsgId={speakingMsgId}
                speechPaused={speechPaused}
                voiceOutputEnabled={voiceOutputEnabled}
                onSpeak={onSpeak}
                onPauseResume={onPauseResume}
                onStopSpeech={onStopSpeech}
                onRetry={onSendPrompt}
                onAddToCart={onAddToCart}
                onViewDetails={onViewDetails}
                onOrderConfirmed={onOrderConfirmed}
                onOpenFullPreview={onOpenFullPreview}
              />
            ))}

            {/* Quick action pill row under conversation for one-tap follow-ups */}
            {!streaming && (
              <div className="pt-1">
                <GenieQuickActions
                  compact
                  disabled={streaming}
                  onSendPrompt={onSendPrompt}
                  onOpenCartPreview={onOpenCartPreview}
                />
              </div>
            )}
          </>
        )}

        <AnimatePresence>
          {streaming && <GenieTypingIndicator label={statusNote} />}
        </AnimatePresence>

        <div ref={bottomRef} />
      </div>

      <AnimatePresence>
        {showScrollBtn && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            onClick={() => scrollToBottom(true)}
            aria-label={t("genie.scrollLatest")}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full border border-[#E3E2DC] bg-white px-3 py-1.5 text-[11px] font-medium text-[#141517] shadow-md hover:bg-[#EFEFEA]"
          >
            <ArrowDown className="h-3 w-3 text-[#C8431B]" />
            <span>{t("genie.scrollLatest")}</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
