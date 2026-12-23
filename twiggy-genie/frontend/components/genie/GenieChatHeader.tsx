import { motion } from "framer-motion";
import {
  Minus,
  RotateCcw,
  ShoppingBag,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useI18n, type SupportedLang } from "../../i18n/index.tsx";
import { GenieMascotIcon } from "./FloatingGenieButton.tsx";
import { GenieLanguageSelector } from "./GenieLanguageSelector.tsx";

interface GenieChatHeaderProps {
  cartCount: number;
  cartOpen: boolean;
  autoRead: boolean;
  onToggleCart: () => void;
  onToggleAutoRead: () => void;
  onLanguageChange: (lang: SupportedLang) => void;
  onResetChat: () => void;
  onMinimize: () => void;
  onClose: () => void;
}

export function GenieChatHeader({
  cartCount,
  cartOpen,
  autoRead,
  onToggleCart,
  onToggleAutoRead,
  onLanguageChange,
  onResetChat,
  onMinimize,
  onClose,
}: GenieChatHeaderProps) {
  const { t } = useI18n();

  return (
    <div className="flex items-center justify-between gap-2 border-b border-[#E3E2DC] bg-[#FAFAF8]/95 px-3.5 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <motion.div
          animate={{ y: [0, -2, 0] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#D94F23] to-[#9E2F0E] text-white shadow-sm"
        >
          <GenieMascotIcon className="h-5 w-5" />
          <span
            title={t("genie.online")}
            className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#FAFAF8] bg-[#16A34A]"
          />
        </motion.div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-sm font-semibold text-[#141517]">
              {t("genie.title")}
            </h2>
          </div>
          <p className="truncate text-[11px] text-[#5A5D62]">
            {t("genie.subtitle")}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <GenieLanguageSelector onSelect={onLanguageChange} />

        <button
          type="button"
          onClick={onToggleCart}
          aria-label={t("genie.cartPreview")}
          title={t("genie.cartPreview")}
          className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
            cartOpen
              ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
              : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          {cartCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#C8431B] px-0.5 font-mono text-[9px] font-semibold text-white tabular-nums">
              {cartCount > 9 ? "9+" : cartCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleAutoRead}
          aria-label={autoRead ? "Mute auto-read" : "Auto-read replies"}
          title={autoRead ? "Mute auto-read" : "Auto-read replies"}
          className={`hidden h-7 w-7 items-center justify-center rounded-lg border transition-colors sm:inline-flex ${
            autoRead
              ? "border-[#C8431B] bg-[#FDF0EB] text-[#C8431B]"
              : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
          }`}
        >
          {autoRead ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onResetChat}
          aria-label={t("genie.reset")}
          title={t("genie.reset")}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E3E2DC] bg-white text-[#5A5D62] transition-colors hover:text-[#141517]"
        >
          <RotateCcw className="h-3 w-3" />
        </button>

        <button
          type="button"
          onClick={onMinimize}
          aria-label={t("genie.minimize")}
          title={t("genie.minimize")}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E3E2DC] bg-white text-[#5A5D62] transition-colors hover:text-[#141517]"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label={t("genie.close")}
          title={t("genie.close")}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E3E2DC] bg-white text-[#5A5D62] transition-colors hover:bg-[#FEF2F2] hover:text-[#991B1B]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
