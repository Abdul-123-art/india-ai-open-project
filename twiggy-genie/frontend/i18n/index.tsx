import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import en from "./locales/en.json";
import te from "./locales/te.json";
import hi from "./locales/hi.json";
import ta from "./locales/ta.json";
import ur from "./locales/ur.json";
import ml from "./locales/ml.json";

export type SupportedLang = "en" | "te" | "hi" | "ta" | "ur" | "ml";

export interface LanguageMeta {
  code: SupportedLang;
  nativeLabel: string;
  englishLabel: string;
  speechLocale: string;
  rtl: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: "en", nativeLabel: "English", englishLabel: "English", speechLocale: "en-IN", rtl: false },
  { code: "te", nativeLabel: "తెలుగు", englishLabel: "Telugu", speechLocale: "te-IN", rtl: false },
  { code: "hi", nativeLabel: "हिन्दी", englishLabel: "Hindi", speechLocale: "hi-IN", rtl: false },
  { code: "ta", nativeLabel: "தமிழ்", englishLabel: "Tamil", speechLocale: "ta-IN", rtl: false },
  { code: "ur", nativeLabel: "اردو", englishLabel: "Urdu", speechLocale: "ur-IN", rtl: true },
  { code: "ml", nativeLabel: "മലയാളം", englishLabel: "Malayalam", speechLocale: "ml-IN", rtl: false },
];

const DICTIONARIES: Record<SupportedLang, Record<string, string>> = {
  en,
  te,
  hi,
  ta,
  ur,
  ml,
};

export type ThemeMode = "light" | "dark" | "system";
export type FontSizeMode = "sm" | "md" | "lg";

interface I18nContextValue {
  lang: SupportedLang;
  setLang: (lang: SupportedLang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  langMeta: LanguageMeta;
  isRtl: boolean;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  fontSize: FontSizeMode;
  setFontSize: (size: FontSizeMode) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readPref<T extends string>(key: string, fallback: T, allowed: T[]): T {
  try {
    const val = window.localStorage.getItem(key) as T | null;
    return val && allowed.includes(val) ? val : fallback;
  } catch {
    return fallback;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<SupportedLang>(() =>
    readPref<SupportedLang>("twiggy_ui_lang", "en", ["en", "te", "hi", "ta", "ur", "ml"])
  );
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    readPref<ThemeMode>("twiggy_ui_theme", "light", ["light", "dark", "system"])
  );
  const [fontSize, setFontSizeState] = useState<FontSizeMode>(() =>
    readPref<FontSizeMode>("twiggy_ui_font_size", "md", ["sm", "md", "lg"])
  );

  const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === lang) ?? SUPPORTED_LANGUAGES[0];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = langMeta.rtl ? "rtl" : "ltr";
    try {
      window.localStorage.setItem("twiggy_ui_lang", lang);
    } catch {
      // ignore storage errors
    }
  }, [lang, langMeta.rtl]);

  useEffect(() => {
    const applyTheme = () => {
      const resolved =
        theme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : theme;
      document.documentElement.dataset.theme = resolved;
    };
    applyTheme();
    try {
      window.localStorage.setItem("twiggy_ui_theme", theme);
    } catch {
      // ignore
    }
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", applyTheme);
    return () => mq.removeEventListener("change", applyTheme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.fontSize = fontSize;
    try {
      window.localStorage.setItem("twiggy_ui_font_size", fontSize);
    } catch {
      // ignore
    }
  }, [fontSize]);

  const t = (key: string, vars?: Record<string, string | number>) => {
    let text = DICTIONARIES[lang]?.[key] ?? DICTIONARIES.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return text;
  };

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang: setLangState,
        t,
        langMeta,
        isRtl: langMeta.rtl,
        theme,
        setTheme: setThemeState,
        fontSize,
        setFontSize: setFontSizeState,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
