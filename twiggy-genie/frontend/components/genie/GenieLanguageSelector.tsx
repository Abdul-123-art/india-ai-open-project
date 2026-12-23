import { Globe } from "lucide-react";
import { SUPPORTED_LANGUAGES, useI18n, type SupportedLang } from "../../i18n/index.tsx";

interface GenieLanguageSelectorProps {
  onSelect: (lang: SupportedLang) => void;
  compact?: boolean;
}

export function GenieLanguageSelector({ onSelect, compact = true }: GenieLanguageSelectorProps) {
  const { lang, setLang } = useI18n();

  const handleChange = (next: SupportedLang) => {
    setLang(next);
    onSelect(next);
  };

  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2DC] bg-white px-2 py-1">
      <Globe className="h-3.5 w-3.5 shrink-0 text-[#5A5D62]" />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => handleChange(e.target.value as SupportedLang)}
        className={`bg-transparent text-xs font-medium text-[#141517] focus:outline-none ${
          compact ? "max-w-[78px]" : ""
        }`}
      >
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.nativeLabel}
          </option>
        ))}
      </select>
    </div>
  );
}
