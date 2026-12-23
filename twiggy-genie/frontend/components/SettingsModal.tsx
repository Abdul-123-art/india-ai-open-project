import { useEffect, useState } from "react";
import { Bell, Globe, Mic, ShieldCheck, Trash2, X, Plus } from "lucide-react";
import { SUPPORTED_LANGUAGES, useI18n, type FontSizeMode, type SupportedLang, type ThemeMode } from "../i18n/index.tsx";
import { api, type UserSettingsClient } from "../lib/api.ts";
import type { UserProfile } from "../../config/types.ts";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  settings: UserSettingsClient;
  onSettingsSaved: (next: UserSettingsClient) => void;
  onMemoryUpdated: (nextUser: UserProfile) => void;
}

type SettingsTab = "appearance" | "voice" | "notifications" | "memory";

const OCCASIONS = [
  { id: "family_dinner", label: "Family Dinner" },
  { id: "birthday_treat", label: "Birthday Treat" },
  { id: "weekend_brunch", label: "Weekend Brunch" },
  { id: "office_team", label: "Office / Team Meal" },
  { id: "festive_feast", label: "Festive Feast" },
  { id: "rainy_tea_time", label: "Tea-Time Gathering" },
];

export function SettingsModal({
  open,
  onClose,
  user,
  settings,
  onSettingsSaved,
  onMemoryUpdated,
}: SettingsModalProps) {
  const { t, setLang, setTheme, setFontSize } = useI18n();
  const [tab, setTab] = useState<SettingsTab>("appearance");
  const [draft, setDraft] = useState<UserSettingsClient>(settings);
  const [memoryEntry, setMemoryEntry] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setError("");
      setSavedMsg("");
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async () => {
    setBusy(true);
    setError("");
    setSavedMsg("");
    try {
      const res = await api.updateSettings({
        language: draft.language,
        autoDetectLanguage: draft.autoDetectLanguage,
        theme: draft.theme,
        fontSize: draft.fontSize,
        personalizationEnabled: draft.personalizationEnabled,
        voiceInputEnabled: draft.voiceInputEnabled,
        voiceOutputEnabled: draft.voiceOutputEnabled,
        voiceAutoRead: draft.voiceAutoRead,
        voiceSpeed: draft.voiceSpeed,
        voiceLang: draft.voiceLang,
        notifyOrders: draft.notifyOrders,
        notifyAvailability: draft.notifyAvailability,
        notifyGroups: draft.notifyGroups,
        selectedOccasions: draft.selectedOccasions,
      });
      setLang(res.settings.language);
      setTheme(res.settings.theme);
      setFontSize(res.settings.fontSize);
      onSettingsSaved(res.settings);
      setSavedMsg("Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  };

  const toggleOccasion = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      selectedOccasions: prev.selectedOccasions.includes(id)
        ? prev.selectedOccasions.filter((o) => o !== id)
        : [...prev.selectedOccasions, id],
    }));
  };

  const handleAddMemory = async () => {
    const trimmed = memoryEntry.trim();
    if (trimmed.length < 2) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.addMemory(trimmed);
      onMemoryUpdated(res.user);
      setMemoryEntry("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add memory note.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMemory = async (idx: number) => {
    setBusy(true);
    setError("");
    try {
      const res = await api.deleteMemoryItem(idx);
      onMemoryUpdated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete memory note.");
    } finally {
      setBusy(false);
    }
  };

  const handleClearMemory = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api.clearMemory();
      onMemoryUpdated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear memory.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141517]/45 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("settings.title")}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E3E2DC] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#E3E2DC] px-6 py-4">
          <h2 className="text-lg font-semibold text-[#141517]">{t("settings.title")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("settings.close")}
            className="rounded-lg p-1.5 text-[#5A5D62] hover:bg-[#EFEFEA] hover:text-[#141517]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sub-navigation */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#E3E2DC] bg-[#FAFAF8] px-4 py-2">
          {(
            [
              { id: "appearance", label: "Language & Display", icon: Globe },
              { id: "voice", label: "Voice", icon: Mic },
              { id: "notifications", label: "Alerts & Occasions", icon: Bell },
              { id: "memory", label: "Memory & Privacy", icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-white text-[#141517] shadow-sm border border-[#E3E2DC]"
                    : "text-[#5A5D62] hover:text-[#141517]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="clean-scroll flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              {error}
            </p>
          )}
          {savedMsg && (
            <p className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-xs font-medium text-[#166534]">
              {savedMsg}
            </p>
          )}

          {tab === "appearance" && (
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-xs font-medium text-[#5A5D62]">Interface & assistant language</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SUPPORTED_LANGUAGES.map((l) => {
                    const active = draft.language === l.code;
                    return (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setDraft((p) => ({
                            ...p,
                            language: l.code as SupportedLang,
                            voiceLang: l.speechLocale,
                          }));
                        }}
                        className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? "border-[#C8431B] bg-[#FDF0EB] text-[#141517]"
                            : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
                        }`}
                      >
                        <span className="text-sm font-semibold text-[#141517]">{l.nativeLabel}</span>
                        <span className="text-[11px] text-[#787B80]">{l.englishLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-start justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                <div>
                  <p className="font-medium text-[#141517]">Auto-detect chat language</p>
                  <p className="mt-0.5 text-[#5A5D62]">
                    Automatically mirror Hinglish, Tinglish, Tanglish, or native scripts in replies. Turn off to always reply in your selected language.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.autoDetectLanguage}
                  onChange={(e) => setDraft((p) => ({ ...p, autoDetectLanguage: e.target.checked }))}
                  className="mt-1 h-4 w-4 accent-[#C8431B]"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-medium text-[#5A5D62]">Theme</p>
                  <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#EFEFEA] p-1">
                    {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, theme: mode }))}
                        className={`rounded-md py-1.5 text-xs font-medium capitalize ${
                          draft.theme === mode
                            ? "bg-white text-[#141517] shadow-sm"
                            : "text-[#5A5D62] hover:text-[#141517]"
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-medium text-[#5A5D62]">Font size</p>
                  <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#EFEFEA] p-1">
                    {(
                      [
                        { id: "sm", label: "Small" },
                        { id: "md", label: "Medium" },
                        { id: "lg", label: "Large" },
                      ] as Array<{ id: FontSizeMode; label: string }>
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, fontSize: s.id }))}
                        className={`rounded-md py-1.5 text-xs font-medium ${
                          draft.fontSize === s.id
                            ? "bg-white text-[#141517] shadow-sm"
                            : "text-[#5A5D62] hover:text-[#141517]"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "voice" && (
            <div className="space-y-4">
              <p className="text-xs text-[#5A5D62]">
                Voice input and speech synthesis use your browser&apos;s built-in Web Speech API. Regional script voice availability depends on your browser and operating system.
              </p>

              <label className="flex items-center justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                <div>
                  <p className="font-medium text-[#141517]">Enable voice input (microphone)</p>
                  <p className="mt-0.5 text-[#5A5D62]">Dictate food orders inside the Assistant composer.</p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.voiceInputEnabled}
                  onChange={(e) => setDraft((p) => ({ ...p, voiceInputEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-[#C8431B]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                <div>
                  <p className="font-medium text-[#141517]">Enable voice output (read aloud)</p>
                  <p className="mt-0.5 text-[#5A5D62]">Show Play / Pause / Stop / Replay controls on replies.</p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.voiceOutputEnabled}
                  onChange={(e) => setDraft((p) => ({ ...p, voiceOutputEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-[#C8431B]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                <div>
                  <p className="font-medium text-[#141517]">Auto-read assistant responses</p>
                  <p className="mt-0.5 text-[#5A5D62]">Automatically speak each completed assistant reply.</p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.voiceAutoRead}
                  onChange={(e) => setDraft((p) => ({ ...p, voiceAutoRead: e.target.checked }))}
                  className="h-4 w-4 accent-[#C8431B]"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                    Speech locale
                  </label>
                  <select
                    value={draft.voiceLang}
                    onChange={(e) => setDraft((p) => ({ ...p, voiceLang: e.target.value }))}
                    className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.speechLocale} value={l.speechLocale}>
                        {l.nativeLabel} ({l.speechLocale})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-xs font-medium text-[#5A5D62]">
                    <span>Speaking speed</span>
                    <span className="font-mono tabular-nums">{draft.voiceSpeed.toFixed(1)}×</span>
                  </label>
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.1}
                    value={draft.voiceSpeed}
                    onChange={(e) => setDraft((p) => ({ ...p, voiceSpeed: Number(e.target.value) }))}
                    className="mt-2 w-full accent-[#C8431B]"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === "notifications" && (
            <div className="space-y-5">
              <div className="space-y-3">
                <label className="flex items-center justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                  <div>
                    <p className="font-medium text-[#141517]">Order status updates</p>
                    <p className="mt-0.5 text-[#5A5D62]">Alerts when orders are placed, prepared, delivered, or cancelled.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.notifyOrders}
                    onChange={(e) => setDraft((p) => ({ ...p, notifyOrders: e.target.checked }))}
                    className="h-4 w-4 accent-[#C8431B]"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                  <div>
                    <p className="font-medium text-[#141517]">Saved dish & restaurant availability</p>
                    <p className="mt-0.5 text-[#5A5D62]">Notify when your favourited items reopen or go out of stock.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.notifyAvailability}
                    onChange={(e) => setDraft((p) => ({ ...p, notifyAvailability: e.target.checked }))}
                    className="h-4 w-4 accent-[#C8431B]"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                  <div>
                    <p className="font-medium text-[#141517]">Group ordering activity</p>
                    <p className="mt-0.5 text-[#5A5D62]">Alerts when you create group rooms or receive checkout updates.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.notifyGroups}
                    onChange={(e) => setDraft((p) => ({ ...p, notifyGroups: e.target.checked }))}
                    className="h-4 w-4 accent-[#C8431B]"
                  />
                </label>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-[#5A5D62]">Preferred dining occasions</p>
                <div className="flex flex-wrap gap-2">
                  {OCCASIONS.map((occ) => {
                    const active = draft.selectedOccasions.includes(occ.id);
                    return (
                      <button
                        key={occ.id}
                        type="button"
                        onClick={() => toggleOccasion(occ.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
                            : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
                        }`}
                      >
                        {occ.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === "memory" && (
            <div className="space-y-5">
              <label className="flex items-start justify-between gap-4 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5 text-xs">
                <div>
                  <p className="font-medium text-[#141517]">Enable personalized recommendations & memory</p>
                  <p className="mt-0.5 text-[#5A5D62]">
                    When off, Twiggy Genie ignores past order history, favourites, and memory notes for suggestions (strict diet, allergen, and budget guardrails always remain enforced).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.personalizationEnabled}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, personalizationEnabled: e.target.checked }))
                  }
                  className="mt-1 h-4 w-4 accent-[#C8431B]"
                />
              </label>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-medium text-[#5A5D62]">
                    Saved preference memory ({user.preferenceMemory.length}/12)
                  </p>
                  {user.preferenceMemory.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleClearMemory}
                      className="text-xs font-medium text-[#991B1B] hover:underline"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {user.preferenceMemory.length === 0 ? (
                  <p className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-4 text-center text-xs text-[#787B80]">
                    No saved preference notes yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E3E2DC] rounded-lg border border-[#E3E2DC]">
                    {user.preferenceMemory.map((note, idx) => (
                      <li key={`${note}-${idx}`} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                        <span className="text-[#141517]">{note}</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteMemory(idx)}
                          aria-label="Delete memory note"
                          className="rounded p-1 text-[#787B80] hover:bg-[#FEF2F2] hover:text-[#991B1B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={memoryEntry}
                    onChange={(e) => setMemoryEntry(e.target.value)}
                    placeholder="e.g. Prefer less oil and crispy dosas"
                    className="flex-1 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-xs text-[#141517]"
                  />
                  <button
                    type="button"
                    disabled={busy || memoryEntry.trim().length < 2}
                    onClick={handleAddMemory}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2DC] bg-white px-3 py-2 text-xs font-medium text-[#141517] hover:bg-[#EFEFEA] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3E2DC] bg-[#FAFAF8] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E3E2DC] bg-white px-4 py-2 text-sm font-medium text-[#5A5D62] hover:text-[#141517]"
          >
            {t("settings.close")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSave}
            className="rounded-lg bg-[#C8431B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
          >
            {busy ? "Saving..." : t("settings.save")}
          </button>
        </div>
      </div>
    </div>
  );
}
