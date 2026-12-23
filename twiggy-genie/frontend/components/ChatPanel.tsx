import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Square,
  Volume2,
  VolumeX,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { dietLabel, spiceLabel } from "../../config/constants.ts";
import type {
  CartSummary,
  ChatMessage,
  ToolTraceEvent,
  UserProfile,
} from "../../config/types.ts";
import { api, streamAgentChat, type UserSettingsClient } from "../lib/api.ts";
import { useI18n } from "../i18n/index.tsx";
import { DishImage } from "./DishImage.tsx";

interface ChatPanelProps {
  user: UserProfile;
  settings: UserSettingsClient | null;
  cart: CartSummary | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onCartUpdate: (cart: CartSummary) => void;
  onOpenCart: () => void;
  onEditProfile: () => void;
  onAddQuickDish: (dishId: string) => Promise<void>;
  onSignOut: () => void;
}

const STARTER_PROMPTS = [
  "I want something vegetarian and spicy under ₹300.",
  "Mujhe mild South Indian breakfast chahiye under ₹180.",
  "నాకు ₹250 లోపు స్పైసీ వెజ్ డిష్ చూపించు.",
  "எனக்கு ₹300-க்குள் சுவையான சைவ உணவு வேண்டும்.",
  "Check R007 description and recommend safe dishes for me.",
  "Preview my order and tell me the final amount.",
];

export function ChatPanel({
  user,
  settings,
  cart,
  messages,
  setMessages,
  onCartUpdate,
  onOpenCart,
  onEditProfile,
  onAddQuickDish,
  onSignOut,
}: ChatPanelProps) {
  const { t, langMeta } = useI18n();
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [voiceActive, setVoiceActive] = useState(false);
  const [autoRead, setAutoRead] = useState(Boolean(settings?.voiceAutoRead));
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [speechPaused, setSpeechPaused] = useState(false);
  const [contextRecs, setContextRecs] = useState<Awaited<
    ReturnType<typeof api.getContextRecommendations>
  > | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (settings) setAutoRead(settings.voiceAutoRead);
  }, [settings?.voiceAutoRead]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    api
      .getContextRecommendations()
      .then(setContextRecs)
      .catch(() => {});
  }, [user.city, user.diet, user.allergens.join(",")]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, statusNote]);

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
      setStatusNote("Speech playback is not supported in this browser.");
      return;
    }
    stopSpeech();
    const cleaned = text.replace(/[#*_`]/g, "").slice(0, 700);
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = settings?.voiceLang || langMeta.speechLocale || "en-IN";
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

  const toggleVoiceInput = () => {
    if (settings && !settings.voiceInputEnabled) {
      setStatusNote("Voice input is disabled in Settings.");
      return;
    }
    if (voiceActive && recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setVoiceActive(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      setStatusNote("Voice input is not supported in this browser.");
      return;
    }
    const rec = new Recognition();
    rec.lang = settings?.voiceLang || langMeta.speechLocale || "en-IN";
    rec.interimResults = false;
    recognitionRef.current = rec;
    setVoiceActive(true);
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      recognitionRef.current = null;
      setVoiceActive(false);
    };
    rec.onend = () => {
      recognitionRef.current = null;
      setVoiceActive(false);
    };
    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      setVoiceActive(false);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    setInput("");
    setStreaming(true);
    setStatusNote("Connecting to remote MCP server...");

    const userMsg: ChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: "user",
      text,
      timestamp: new Date().toISOString(),
    };
    const assistantId = `msg_a_${Date.now() + 1}`;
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
      await streamAgentChat(text, historyPayload, {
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
                    toolTraces: (m.toolTraces ?? []).map((t) =>
                      t.id === trace.id ? trace : t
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
          if (autoRead) {
            speakMessage(assistantId, payload.text);
          }
        },
        onError: (err) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, text: err, error: true }
                : m
            )
          );
        },
      });
    } finally {
      setStreaming(false);
      setStatusNote("");
    }
  };

  const handleResetChat = async () => {
    await api.clearChatHistory().catch(() => {});
    setMessages([]);
  };

  const toggleTrace = (id: string) => {
    setExpandedTraces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderToolTrace = (trace: ToolTraceEvent) => {
    const isOpen = Boolean(expandedTraces[trace.id]);
    return (
      <div
        key={trace.id}
        className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] text-xs"
      >
        <button
          type="button"
          onClick={() => toggleTrace(trace.id)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#EFEFEA]/70"
        >
          <span className="flex min-w-0 items-center gap-2">
            {trace.status === "running" && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#C8431B]" />
            )}
            {trace.status === "success" && (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
            )}
            {trace.status === "error" && (
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#991B1B]" />
            )}
            <span className="font-mono font-medium text-[#141517] truncate">
              {trace.toolName}
            </span>
            <span className="text-[#787B80]">·</span>
            <span
              className={
                trace.status === "error"
                  ? "text-[#991B1B]"
                  : trace.status === "success"
                  ? "text-[#166534]"
                  : "text-[#5A5D62]"
              }
            >
              {trace.status === "running"
                ? "Running"
                : trace.status === "error"
                ? "Blocked / Error"
                : "Completed"}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2 font-mono text-[#787B80] tabular-nums">
            {trace.durationMs !== undefined && <span>{trace.durationMs}ms</span>}
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </span>
        </button>

        {isOpen && (
          <div className="space-y-2 border-t border-[#E3E2DC] px-3 py-2.5">
            <div>
              <p className="mb-1 text-[11px] font-medium text-[#5A5D62]">Arguments</p>
              <pre className="clean-scroll max-h-28 overflow-auto rounded bg-white p-2 font-mono text-[11px] text-[#141517] border border-[#E3E2DC]">
                {JSON.stringify(trace.args, null, 2)}
              </pre>
            </div>
            {trace.error && (
              <p className="text-[11px] text-[#991B1B]">{trace.error}</p>
            )}
            {trace.result !== undefined && (
              <div>
                <p className="mb-1 text-[11px] font-medium text-[#5A5D62]">
                  MCP Response
                </p>
                <pre className="clean-scroll max-h-48 overflow-auto rounded bg-white p-2 font-mono text-[11px] text-[#141517] border border-[#E3E2DC]">
                  {JSON.stringify(trace.result, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const budgetPct =
    cart && cart.budgetLimit > 0
      ? Math.min(100, Math.round((cart.total / cart.budgetLimit) * 100))
      : 0;

  return (
    <div className="mx-auto grid max-w-[1380px] gap-6 px-5 py-6 sm:px-8 lg:grid-cols-12">
      {/* Main Conversational Column */}
      <section className="flex min-h-[calc(100vh-140px)] flex-col overflow-hidden rounded-xl border border-[#E3E2DC] bg-white lg:col-span-8">
        {/* Chat toolbar */}
        <div className="flex items-center justify-between gap-4 border-b border-[#E3E2DC] px-5 py-3.5">
          <div>
            <h1 className="text-base font-semibold text-[#141517]">
              {t("chat.title")}
            </h1>
            <p className="text-xs text-[#5A5D62]">
              {user.city} · {dietLabel(user.diet)} · Budget ₹{user.budget}
              {user.allergens.length > 0 ? ` · Avoid ${user.allergens.join(", ")}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {speakingMsgId && (
              <>
                <button
                  type="button"
                  onClick={pauseOrResumeSpeech}
                  title={speechPaused ? t("chat.play") : t("chat.pause")}
                  className="rounded-lg border border-[#E3E2DC] px-2 py-1.5 text-xs text-[#141517] hover:bg-[#EFEFEA]"
                >
                  {speechPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={stopSpeech}
                  title={t("chat.stop")}
                  className="rounded-lg border border-[#E3E2DC] px-2 py-1.5 text-xs text-[#991B1B] hover:bg-[#FEF2F2]"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (autoRead) stopSpeech();
                setAutoRead((v) => !v);
              }}
              title={autoRead ? "Mute auto-read" : "Auto-read replies aloud"}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                autoRead
                  ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                  : "border-[#E3E2DC] text-[#5A5D62] hover:text-[#141517]"
              }`}
            >
              {autoRead ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleResetChat}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2DC] px-2.5 py-1.5 text-xs font-medium text-[#5A5D62] transition-colors hover:bg-[#EFEFEA] hover:text-[#141517]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t("chat.reset")}</span>
            </button>
          </div>
        </div>

        {/* Message stream */}
        <div className="clean-scroll flex-1 space-y-5 overflow-y-auto px-5 py-6">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-2xl py-6">
              <h2 className="font-display text-2xl font-semibold text-[#141517] [text-wrap:balance] sm:text-3xl">
                {t("chat.greeting", { name: user.name.split(" ")[0] })}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#5A5D62]">
                {t("chat.subtitle")}
              </p>

              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3.5 py-2.5 text-left text-sm text-[#141517] transition-colors hover:border-[#C8431B]/50 hover:bg-[#FDF0EB]/50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              {contextRecs && contextRecs.dishes.length > 0 && (
                <div className="mt-8 border-t border-[#E3E2DC] pt-6">
                  <div className="mb-3 flex items-baseline justify-between">
                    <h3 className="text-sm font-semibold text-[#141517]">
                      {contextRecs.mealPeriod} picks in {contextRecs.city}
                    </h3>
                    <span className="text-xs text-[#787B80]">{contextRecs.weatherHint}</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {contextRecs.dishes.slice(0, 3).map((dish) => (
                      <div
                        key={dish.id}
                        className="flex flex-col overflow-hidden rounded-lg border border-[#E3E2DC] bg-white"
                      >
                        <DishImage
                          category={dish.imageCategory}
                          alt={dish.name}
                          className="h-28 w-full"
                        />
                        <div className="flex flex-1 flex-col p-3">
                          <p className="text-sm font-medium text-[#141517] line-clamp-1">
                            {dish.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#5A5D62]">
                            {dietLabel(dish.diet)} · {spiceLabel(dish.spiceLevel)}
                          </p>
                          <div className="mt-auto flex items-center justify-between pt-2.5">
                            <span className="font-mono text-sm font-medium text-[#141517] tabular-nums">
                              ₹{dish.price}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAddQuickDish(dish.id)}
                              className="text-xs font-medium text-[#C8431B] hover:underline"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="max-w-[82%] rounded-xl bg-[#141517] px-4 py-2.5 text-sm leading-relaxed text-white">
                    {msg.text}
                  </div>
                ) : (
                  <div className="w-full max-w-[92%] space-y-2.5">
                    {msg.toolTraces && msg.toolTraces.length > 0 && (
                      <div className="space-y-1.5">
                        {msg.toolTraces.map(renderToolTrace)}
                      </div>
                    )}
                    {(msg.text || msg.error) && (
                      <div className="space-y-1.5">
                        <div
                          className={`rounded-xl border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.error
                              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                              : "border-[#E3E2DC] bg-[#FAFAF8] text-[#141517]"
                          }`}
                        >
                          {msg.text}
                        </div>
                        {!msg.error && msg.text && (settings?.voiceOutputEnabled ?? true) && (
                          <div className="flex items-center gap-2 px-1">
                            {speakingMsgId === msg.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={pauseOrResumeSpeech}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C8431B] hover:underline"
                                >
                                  {speechPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                                  <span>{speechPaused ? t("chat.play") : t("chat.pause")}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={stopSpeech}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#991B1B] hover:underline"
                                >
                                  <Square className="h-3 w-3" />
                                  <span>{t("chat.stop")}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => speakMessage(msg.id, msg.text)}
                                  className="inline-flex items-center gap-1 text-[11px] text-[#5A5D62] hover:text-[#141517]"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>{t("chat.replay")}</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => speakMessage(msg.id, msg.text)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#5A5D62] hover:text-[#141517]"
                              >
                                <Volume2 className="h-3 w-3" />
                                <span>{t("chat.play")}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {streaming && statusNote && (
            <div className="flex items-center gap-2 text-xs text-[#5A5D62]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8431B]" />
              <span>{statusNote}</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="border-t border-[#E3E2DC] bg-[#FAFAF8] p-3.5"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={voiceActive ? t("chat.voiceStop") : t("chat.voiceStart")}
              title={voiceActive ? t("chat.voiceStop") : t("chat.voiceStart")}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                voiceActive
                  ? "border-[#C8431B] bg-[#C8431B] text-white"
                  : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
              }`}
            >
              {voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              disabled={streaming}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("chat.placeholder")}
              className="h-10 flex-1 rounded-lg border border-[#E3E2DC] bg-white px-3.5 text-sm text-[#141517] placeholder:text-[#787B80] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#C8431B] px-4 text-sm font-medium text-white transition-colors hover:bg-[#A83513] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">{t("chat.send")}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Right Context & Live Cart Rail */}
      <aside className="space-y-5 lg:col-span-4">
        {/* Profile Summary */}
        <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#141517]">{user.name}</h2>
              <p className="mt-0.5 text-xs text-[#5A5D62]">{user.address}</p>
            </div>
            <button
              type="button"
              onClick={onEditProfile}
              className="inline-flex items-center gap-1 rounded-md border border-[#E3E2DC] px-2.5 py-1 text-xs font-medium text-[#5A5D62] hover:text-[#141517]"
            >
              <Settings2 className="h-3 w-3" />
              <span>Edit</span>
            </button>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E3E2DC] pt-4 text-xs">
            <div>
              <dt className="text-[#787B80]">Diet</dt>
              <dd className="mt-0.5 font-medium text-[#166534]">{dietLabel(user.diet)}</dd>
            </div>
            <div>
              <dt className="text-[#787B80]">Budget Limit</dt>
              <dd className="mt-0.5 font-mono font-medium text-[#141517] tabular-nums">
                ₹{user.budget} (cap ₹2,000)
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[#787B80]">Blocked Allergens</dt>
              <dd className="mt-0.5 font-medium text-[#141517]">
                {user.allergens.length > 0 ? user.allergens.join(", ") : "None declared"}
              </dd>
            </div>
          </dl>

          {user.preferenceMemory.length > 0 && (
            <div className="mt-4 border-t border-[#E3E2DC] pt-4">
              <p className="text-xs font-medium text-[#5A5D62]">Preference memory</p>
              <ul className="mt-1.5 space-y-1 text-xs text-[#5A5D62]">
                {user.preferenceMemory.slice(-4).map((note) => (
                  <li key={note}>· {note}</li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="mt-4 w-full rounded-lg border border-[#E3E2DC] py-1.5 text-xs font-medium text-[#5A5D62] transition-colors hover:bg-[#EFEFEA] hover:text-[#141517]"
          >
            Sign Out
          </button>
        </div>

        {/* Live Cart Snapshot */}
        <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#141517]">Live Cart</h2>
            <span className="font-mono text-xs text-[#5A5D62] tabular-nums">
              {cart?.itemCount ?? 0} items
            </span>
          </div>

          {!cart || cart.items.length === 0 ? (
            <p className="mt-3 text-xs text-[#787B80]">
              Your cart is empty. Ask the assistant to find a dish or browse the Discover tab.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <p className="text-xs font-medium text-[#5A5D62]">{cart.restaurantName}</p>
              <ul className="divide-y divide-[#E3E2DC] border-y border-[#E3E2DC]">
                {cart.items.map((item) => (
                  <li
                    key={item.dishId}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <span className="min-w-0 truncate text-[#141517]">
                      {item.quantity} × {item.dishName}
                    </span>
                    <span className="shrink-0 font-mono font-medium text-[#141517] tabular-nums">
                      ₹{item.lineTotal}
                    </span>
                  </li>
                ))}
              </ul>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#5A5D62]">Server total</span>
                  <span className="font-mono text-sm font-semibold text-[#141517] tabular-nums">
                    ₹{cart.total}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                  <div
                    className={`h-full transition-all ${
                      cart.withinUserBudget ? "bg-[#166534]" : "bg-[#991B1B]"
                    }`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-[#787B80] tabular-nums">
                  {cart.withinUserBudget
                    ? `Within your ₹${cart.budgetLimit} budget · Est. ${cart.etaMinutes ?? 0} min (simulated)`
                    : `Exceeds your ₹${cart.budgetLimit} budget`}
                </p>
              </div>

              <button
                type="button"
                onClick={onOpenCart}
                className="w-full rounded-lg bg-[#C8431B] py-2 text-xs font-medium text-white transition-colors hover:bg-[#A83513]"
              >
                Open Cart & Preview Order
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
