import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useI18n } from "../../i18n/index.tsx";

interface FloatingGenieButtonProps {
  isOpen: boolean;
  onClick: () => void;
  badgeCount?: number;
  hasAttention?: boolean;
  showTooltip?: boolean;
}

export function GenieMascotIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Stylized warm brass/terracotta genie lamp + sparkle emblem */}
      <path
        d="M8 21.5C8 16.806 12.03 13 17 13H21.5C24.5 13 27 14.8 28.5 17.5C29.4 19.1 30.8 19.4 31.5 18.8C32 18.4 32.5 19.2 31.6 20.6C30.4 22.5 28.3 23.6 25.8 23.6H23.5C22.4 25.5 20.3 26.8 17.8 26.8H13.5C10.5 26.8 8 24.4 8 21.5Z"
        fill="currentColor"
        fillOpacity="0.95"
      />
      <path
        d="M8.6 19.5H6.2C4.8 19.5 4 20.6 4.4 21.9C4.7 23 5.8 23.7 7.1 23.7H8.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12.5 29.2H22.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M17.5 13V10.6C17.5 8.8 19.4 8 20.6 6.7C21.2 6 21.2 4.8 20.4 4"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M27.5 6L28.4 8.2L30.6 9.1L28.4 10L27.5 12.2L26.6 10L24.4 9.1L26.6 8.2L27.5 6Z"
        fill="currentColor"
      />
      <circle cx="13.5" cy="7.2" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function FloatingGenieButton({
  isOpen,
  onClick,
  badgeCount = 0,
  hasAttention = false,
  showTooltip = true,
}: FloatingGenieButtonProps) {
  const { t, isRtl } = useI18n();
  const [hovered, setHovered] = useState(false);
  const [introVisible, setIntroVisible] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem("twiggy_genie_tooltip_seen") === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!showTooltip || isOpen || dismissed) {
      setIntroVisible(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setIntroVisible(true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [showTooltip, isOpen, dismissed]);

  const dismissTooltip = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setIntroVisible(false);
    setDismissed(true);
    try {
      window.sessionStorage.setItem("twiggy_genie_tooltip_seen", "1");
    } catch {
      // ignore storage errors
    }
  };

  const tooltipShown = !isOpen && (introVisible || hovered);

  return (
    <div
      className={`fixed bottom-5 z-40 flex flex-col items-end gap-2.5 sm:bottom-6 ${
        isRtl ? "left-4 sm:left-6 items-start" : "right-4 sm:right-6 items-end"
      }`}
    >
      <AnimatePresence>
        {tooltipShown && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            role="tooltip"
            className="genie-glass flex max-w-[260px] items-start gap-2 rounded-xl border border-[#E3E2DC] px-3.5 py-2.5 text-xs leading-snug text-[#141517] shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                dismissTooltip();
                onClick();
              }}
              className="text-left font-medium hover:text-[#C8431B]"
            >
              {t("genie.tooltip")}
            </button>
            {introVisible && (
              <button
                type="button"
                aria-label={t("genie.close")}
                onClick={dismissTooltip}
                className="mt-0.5 shrink-0 rounded p-0.5 text-[#787B80] hover:bg-[#EFEFEA] hover:text-[#141517]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        animate={isOpen ? { y: 0 } : { y: [0, -5, 0] }}
        transition={
          isOpen
            ? { duration: 0.18 }
            : { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
        }
        className="relative"
      >
        {/* Subtle ambient glow ring */}
        {!isOpen && (
          <motion.span
            aria-hidden="true"
            animate={{ scale: [1, 1.18, 1], opacity: [0.32, 0.08, 0.32] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
            className="pointer-events-none absolute inset-0 rounded-full bg-[#C8431B]"
          />
        )}

        <motion.button
          type="button"
          onClick={() => {
            dismissTooltip();
            onClick();
          }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.94 }}
          aria-label={isOpen ? t("genie.close") : t("genie.title")}
          aria-expanded={isOpen}
          className={`relative flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition-colors sm:h-[60px] sm:w-[60px] ${
            isOpen
              ? "bg-[#141517] text-white hover:bg-[#23262b]"
              : "bg-gradient-to-br from-[#D94F23] via-[#C8431B] to-[#9E2F0E] text-white hover:from-[#C8431B] hover:to-[#8C280B]"
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            {isOpen ? (
              <motion.span
                key="close"
                initial={{ rotate: -60, opacity: 0, scale: 0.7 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 60, opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.16 }}
              >
                <X className="h-6 w-6" />
              </motion.span>
            ) : (
              <motion.span
                key="mascot"
                initial={{ rotate: 20, opacity: 0, scale: 0.7 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: -20, opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.16 }}
              >
                <GenieMascotIcon className="h-8 w-8" />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>

        {/* Live notification badge when there is cart/alert attention */}
        <AnimatePresence>
          {!isOpen && (badgeCount > 0 || hasAttention) && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 22 }}
              className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-[#F6F6F3] bg-[#141517] px-1 font-mono text-[10px] font-semibold text-white tabular-nums"
            >
              {badgeCount > 0 ? (badgeCount > 9 ? "9+" : badgeCount) : "!"}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
