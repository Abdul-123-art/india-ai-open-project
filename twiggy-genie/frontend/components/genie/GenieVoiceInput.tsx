import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Mic, MicOff } from "lucide-react";
import { SUPPORTED_LANGUAGES, useI18n } from "../../i18n/index.tsx";

interface GenieVoiceInputProps {
  voiceLocale: string;
  onVoiceLocaleChange: (locale: string) => void;
  disabled?: boolean;
  onTranscript: (text: string) => void;
  onStatus?: (msg: string) => void;
  onListeningChange?: (listening: boolean) => void;
}

type SpeechRecInstance = {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: () => void;
  start: () => void;
  stop: () => void;
};

export function GenieVoiceWaveform({ active, color = "bg-[#C8431B]" }: { active: boolean; color?: string }) {
  return (
    <span className="inline-flex h-4 items-center gap-0.5" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <motion.span
          key={i}
          animate={
            active
              ? { scaleY: [0.35, 1.15, 0.45, 0.95, 0.35] }
              : { scaleY: 0.35 }
          }
          transition={
            active
              ? {
                  duration: 0.75 + i * 0.06,
                  repeat: Infinity,
                  delay: i * 0.08,
                  ease: "easeInOut",
                }
              : { duration: 0.15 }
          }
          style={{ transformOrigin: "center" }}
          className={`h-3.5 w-[2.5px] rounded-full ${color}`}
        />
      ))}
    </span>
  );
}

export function GenieVoiceInput({
  voiceLocale,
  onVoiceLocaleChange,
  disabled,
  onTranscript,
  onStatus,
  onListeningChange,
}: GenieVoiceInputProps) {
  const { t } = useI18n();
  const [listening, setListening] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const recRef = useRef<SpeechRecInstance | null>(null);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
    };
  }, []);

  const updateListening = (next: boolean) => {
    setListening(next);
    onListeningChange?.(next);
  };

  const toggle = () => {
    if (disabled) return;
    if (listening && recRef.current) {
      recRef.current.stop();
      recRef.current = null;
      updateListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      onStatus?.("Voice input is not supported in this browser.");
      return;
    }

    const rec = new Recognition();
    rec.lang = voiceLocale || "en-IN";
    rec.interimResults = false;
    recRef.current = rec;
    updateListening(true);

    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      if (transcript.trim()) {
        onTranscript(transcript.trim());
      }
    };
    rec.onerror = () => {
      recRef.current = null;
      updateListening(false);
      onStatus?.("Could not capture audio. Please try again.");
    };
    rec.onend = () => {
      recRef.current = null;
      updateListening(false);
    };

    try {
      rec.start();
    } catch {
      recRef.current = null;
      updateListening(false);
    }
  };

  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.speechLocale === voiceLocale) ?? SUPPORTED_LANGUAGES[0];

  return (
    <div className="relative flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-label={listening ? t("chat.voiceStop") : t("chat.voiceStart")}
        title={listening ? t("genie.listening") : t("chat.voiceStart")}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
          listening
            ? "border-[#C8431B] bg-[#C8431B] text-white"
            : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
        }`}
      >
        {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
      </button>

      <button
        type="button"
        onClick={() => setShowLangMenu((v) => !v)}
        aria-label={t("genie.voiceLang")}
        title={`${t("genie.voiceLang")}: ${currentLang.nativeLabel}`}
        className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E3E2DC] bg-white px-1.5 font-mono text-[10px] font-semibold uppercase text-[#5A5D62] hover:text-[#141517]"
      >
        {currentLang.code}
      </button>

      {showLangMenu && (
        <div className="absolute bottom-12 left-0 z-20 min-w-[140px] rounded-xl border border-[#E3E2DC] bg-white p-1.5 shadow-lg">
          <p className="px-2 py-1 text-[10px] font-medium text-[#787B80]">
            {t("genie.voiceLang")}
          </p>
          {SUPPORTED_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => {
                onVoiceLocaleChange(l.speechLocale);
                setShowLangMenu(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                l.speechLocale === voiceLocale
                  ? "bg-[#FDF0EB] font-medium text-[#C8431B]"
                  : "text-[#141517] hover:bg-[#EFEFEA]"
              }`}
            >
              <span>{l.nativeLabel}</span>
              <span className="font-mono text-[10px] uppercase text-[#787B80]">{l.code}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
