import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Send } from "lucide-react";
import type {
  CartSummary,
  ChatMessage,
  GeniePageContext,
  Order,
  OrderConfirmation,
  UserProfile,
} from "../../../config/types.ts";
import { api, streamAgentChat, type UserSettingsClient } from "../../lib/api.ts";
import { useI18n, type SupportedLang } from "../../i18n/index.tsx";
import { GenieCartPreview } from "./GenieCartPreview.tsx";
import { GenieChatHeader } from "./GenieChatHeader.tsx";
import { GenieMessageList } from "./GenieMessageList.tsx";
import { GenieVoiceInput, GenieVoiceWaveform } from "./GenieVoiceInput.tsx";

interface GenieChatWindowProps {
  open: boolean;
  onClose: () => void;
  onMinimize: () => void;
  user: UserProfile;
  settings: UserSettingsClient | null;
  cart: CartSummary | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  pageContext: GeniePageContext;
  onCartUpdate: (cart: CartSummary) => void;
  onAddDish: (dishId: string) => Promise<void>;
  onViewDetails: (restaurantId: string, dishId?: string) => void;
  onOpenFullCart: (preview?: OrderConfirmation) => void;
  onOrderPlaced: (order: Order, nextCart: CartSummary) => void;
  onLanguageChange: (lang: SupportedLang) => void;
  onToast: (msg: string, tone?: "ok" | "error") => void;
}

export function GenieChatWindow({
  open,
  onClose,
  onMinimize,
  user,
  settings,
  cart,
  messages,
  setMessages,
  pageContext,
  onCartUpdate,
  onAddDish,
  onViewDetails,
  onOpenFullCart,
  onOrderPlaced,
  onLanguageChange,
  onToast,
}: GenieChatWindowProps) {
  const { t, lang, langMeta, isRtl } = useI18n();
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [cartPreviewOpen, setCartPreviewOpen] = useState(false);
  const [autoRead, setAutoRead] = useState(Boolean(settings?.voiceAutoRead));
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [speechPaused, setSpeechPaused] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLocale, setVoiceLocale] = useState(
    settings?.voiceLang || langMeta.speechLocale || "en-IN"
  );

  useEffect(() => {
    if (settings) {
      setAutoRead(settings.voiceAutoRead);
      if (settings.voiceLang) setVoiceLocale(settings.voiceLang);
    }
  }, [settings?.voiceAutoRead, settings?.voiceLang]);

  useEffect(() => {
    setVoiceLocale(langMeta.speechLocale || "en-IN");
  }, [langMeta.speechLocale]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeech = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setSpeechPaused(false);
  };

  const pauseOrResumeSpeech = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setSpeechPaused(false);
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      setSpeechPaused(true);
    }
  };

  const speakMessage = (msgId: string, text: string) => {
    if (settings && !settings.voiceOutputEnabled) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onToast("Speech playback is not supported in this browser.", "error");
      return;
    }
    stopSpeech();
    const cleaned = text.replace(/[#*_`]/g, "").slice(0, 700);
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = voiceLocale || langMeta.speechLocale || "en-IN";
    utter.rate = settings?.voiceSpeed ?? 1;
    utter.onend = () => {
      setSpeakingMsgId(null);
      setSpeechPaused(false);
    };
    utter.onerror = () => {
      setSpeakingMsgId(null);
      setSpeechPaused(false);
    };
    setSpeakingMsgId(msgId);
    setSpeechPaused(false);
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    setInput("");
    setStreaming(true);
    setStatusNote("Connecting to Twiggy Genie...");

    const userMsg: ChatMessage = {
      id: `fg_u_${Date.now()}`,
      role: "user",
      text,
      timestamp: new Date().toISOString(),
    };
    const assistantId = `fg_a_${Date.now() + 1}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: "assistant",
      text: "",
      toolTraces: [],
      timestamp: new Date().toISOString(),
    };

    const historyPayload = messages
      .filter((m) => !m.error && m.text.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg, placeholder]);

    try {
      await streamAgentChat(
        text,
        historyPayload,
        {
          onStatus: (msg) => setStatusNote(msg),
          onToolStart: (trace) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, toolTraces: [...(m.toolTraces ?? []), trace] }
                  : m
              )
            );
          },
          onToolEnd: (trace) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolTraces: (m.toolTraces ?? []).map((tr) =>
                        tr.id === trace.id ? trace : tr
                      ),
                    }
                  : m
              )
            );
          },
          onTextDelta: (chunk) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, text: m.text + chunk } : m
              )
            );
          },
          onCartUpdate: (updatedCart) => onCartUpdate(updatedCart),
          onDone: (payload) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, text: payload.text, toolTraces: payload.toolTraces }
                  : m
              )
            );
            if (autoRead && (settings?.voiceOutputEnabled ?? true)) {
              speakMessage(assistantId, payload.text);
            }
          },
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, text: err, error: true, retryText: text }
                  : m
              )
            );
          },
        },
        {
          pageContext,
          languageOverride: lang,
        }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not reach Genie right now.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, text: msg, error: true, retryText: text } : m
        )
      );
    } finally {
      setStreaming(false);
      setStatusNote("");
    }
  };

  const handleReset = async () => {
    stopSpeech();
    await api.clearChatHistory().catch(() => {});
    setMessages([]);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          role="dialog"
          aria-label={t("genie.title")}
          initial={{ opacity: 0, y: 24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.95 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className={`genie-glass fixed inset-0 z-50 flex flex-col overflow-hidden border-[#E3E2DC] shadow-2xl sm:inset-auto sm:bottom-[92px] sm:h-[630px] sm:max-h-[calc(100vh-116px)] sm:w-[420px] sm:rounded-2xl sm:border ${
            isRtl ? "sm:left-6" : "sm:right-6"
          }`}
        >
          <GenieChatHeader
            cartCount={cart?.itemCount ?? 0}
            cartOpen={cartPreviewOpen}
            autoRead={autoRead}
            onToggleCart={() => setCartPreviewOpen((v) => !v)}
            onToggleAutoRead={() => {
              if (autoRead) stopSpeech();
              setAutoRead((v) => !v);
            }}
            onLanguageChange={onLanguageChange}
            onResetChat={handleReset}
            onMinimize={onMinimize}
            onClose={() => {
              stopSpeech();
              onClose();
            }}
          />

          <GenieCartPreview
            open={cartPreviewOpen}
            cart={cart}
            onCartUpdate={onCartUpdate}
            onClose={() => setCartPreviewOpen(false)}
            onViewCompleteCart={() => {
              setCartPreviewOpen(false);
              onOpenFullCart();
            }}
            onError={(msg) => onToast(msg, "error")}
          />

          <GenieMessageList
            user={user}
            messages={messages}
            streaming={streaming}
            statusNote={statusNote}
            pageContext={pageContext}
            speakingMsgId={speakingMsgId}
            speechPaused={speechPaused}
            voiceOutputEnabled={settings?.voiceOutputEnabled ?? true}
            onSendPrompt={(prompt) => sendMessage(prompt)}
            onOpenCartPreview={() => setCartPreviewOpen(true)}
            onSpeak={speakMessage}
            onPauseResume={pauseOrResumeSpeech}
            onStopSpeech={stopSpeech}
            onAddToCart={onAddDish}
            onViewDetails={(restId, dishId) => {
              onViewDetails(restId, dishId);
              if (window.innerWidth < 640) onClose();
            }}
            onOrderConfirmed={(order, nextCart) => {
              onOrderPlaced(order, nextCart);
              onToast(`Order ${order.orderId} placed successfully.`, "ok");
            }}
            onOpenFullPreview={(preview) => {
              onOpenFullCart(preview);
              if (window.innerWidth < 640) onClose();
            }}
          />

          {/* Composer + Listening indicator */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="border-t border-[#E3E2DC] bg-[#FAFAF8]/95 px-3 py-2.5"
          >
            <AnimatePresence>
              {listening && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-2 flex items-center gap-2 overflow-hidden rounded-lg border border-[#C8431B]/30 bg-[#FDF0EB] px-2.5 py-1.5 text-[11px] font-medium text-[#C8431B]"
                >
                  <GenieVoiceWaveform active />
                  <span>{t("genie.listening")}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-center gap-2">
              <GenieVoiceInput
                voiceLocale={voiceLocale}
                onVoiceLocaleChange={setVoiceLocale}
                disabled={streaming || settings?.voiceInputEnabled === false}
                onListeningChange={setListening}
                onTranscript={(transcript) =>
                  setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
                }
                onStatus={(msg) => onToast(msg, "error")}
              />

              <input
                type="text"
                value={input}
                disabled={streaming}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("genie.placeholder")}
                className="h-10 min-w-0 flex-1 rounded-lg border border-[#E3E2DC] bg-white px-3 text-[13px] text-[#141517] placeholder:text-[#787B80] disabled:opacity-60"
              />

              <motion.button
                type="submit"
                whileTap={{ scale: 0.94 }}
                disabled={streaming || !input.trim()}
                aria-label={t("genie.send")}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#C8431B] text-white transition-colors hover:bg-[#A83513] disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
              </motion.button>
            </div>
            <p className="mt-1.5 text-center text-[10px] text-[#787B80]">
              {t("genie.voiceNote")}
            </p>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
