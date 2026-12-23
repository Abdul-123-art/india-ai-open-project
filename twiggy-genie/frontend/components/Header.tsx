import { Bell, Globe, LogOut, Settings, ShoppingBag } from "lucide-react";
import { SUPPORTED_LANGUAGES, useI18n, type SupportedLang } from "../i18n/index.tsx";

export type AppTab = "chat" | "discover" | "plan" | "orders" | "groups" | "eval";

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  onSignInClick: () => void;
  onOpenSettings: () => void;
  onOpenNotifications: () => void;
  onSignOut: () => void;
  onLanguageChange: (lang: SupportedLang) => void;
  unreadNotifications: number;
  isAuthenticated: boolean;
}

const NAV_ITEMS: Array<{ id: AppTab; key: string }> = [
  { id: "chat", key: "nav.chat" },
  { id: "discover", key: "nav.discover" },
  { id: "plan", key: "nav.plan" },
  { id: "orders", key: "nav.orders" },
  { id: "groups", key: "nav.groups" },
  { id: "eval", key: "nav.eval" },
];

export function Header({
  activeTab,
  onTabChange,
  cartCount,
  cartTotal,
  onOpenCart,
  onSignInClick,
  onOpenSettings,
  onOpenNotifications,
  onSignOut,
  onLanguageChange,
  unreadNotifications,
  isAuthenticated,
}: HeaderProps) {
  const { lang, setLang, t } = useI18n();

  const handleLangSelect = (next: SupportedLang) => {
    setLang(next);
    onLanguageChange(next);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E3E2DC] bg-[#F6F6F3]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-8">
        {/* Zone 1: Single-line wordmark */}
        <button
          type="button"
          onClick={() => onTabChange("chat")}
          className="font-display whitespace-nowrap shrink-0 text-xl font-semibold tracking-tight text-[#141517] transition-opacity hover:opacity-80"
        >
          {t("appName")}
        </button>

        {/* Zone 2: 6 concise single-line nav links */}
        {isAuthenticated && (
          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-5 text-sm font-medium transition-colors ${
                    active
                      ? "border-[#C8431B] text-[#141517]"
                      : "border-transparent text-[#5A5D62] hover:border-[#D4D3CC] hover:text-[#141517]"
                  }`}
                >
                  {t(item.key)}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Language selector + utility controls + primary action */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden items-center gap-1 rounded-lg border border-[#E3E2DC] bg-white px-2 py-1 sm:flex">
            <Globe className="h-3.5 w-3.5 text-[#5A5D62]" />
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => handleLangSelect(e.target.value as SupportedLang)}
              className="bg-transparent text-xs font-medium text-[#141517] focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          {isAuthenticated && (
            <>
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label={t("nav.notifications")}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E3E2DC] bg-white text-[#5A5D62] transition-colors hover:text-[#141517]"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C8431B] px-1 font-mono text-[10px] font-semibold text-white">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label={t("nav.settings")}
                title={t("nav.settings")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E3E2DC] bg-white text-[#5A5D62] transition-colors hover:text-[#141517]"
              >
                <Settings className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onSignOut}
                aria-label={t("chat.signOut")}
                title={t("chat.signOut")}
                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#E3E2DC] bg-white px-2.5 text-xs font-medium text-[#5A5D62] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#991B1B]"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="hidden xl:inline">{t("chat.signOut")}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={isAuthenticated ? onOpenCart : onSignInClick}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#C8431B] px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#A83513] tabular-nums"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>
              {isAuthenticated
                ? cartCount > 0
                  ? `${t("nav.cart")} · ${cartCount} · ₹${cartTotal}`
                  : t("nav.cart")
                : t("nav.signIn")}
            </span>
          </button>
        </div>
      </div>

      {/* Compact mobile/tablet navigation row */}
      {isAuthenticated && (
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1 overflow-x-auto border-t border-[#E3E2DC] px-3 py-1.5 lg:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#141517] text-white"
                    : "text-[#5A5D62] hover:bg-[#EFEFEA] hover:text-[#141517]"
                }`}
              >
                {t(item.key)}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
