import { motion } from "framer-motion";
import {
  Flame,
  Leaf,
  Package,
  Search,
  ShoppingBag,
  Shuffle,
  Star,
  Wallet,
} from "lucide-react";
import { useI18n } from "../../i18n/index.tsx";

export interface QuickActionDef {
  id: string;
  labelKey: string;
  promptKey: string;
  action: "prompt" | "open_cart";
  icon: typeof Search;
}

const QUICK_ACTIONS: QuickActionDef[] = [
  { id: "find", labelKey: "genie.qa.findFood", promptKey: "genie.qp.findFood", action: "prompt", icon: Search },
  { id: "veg", labelKey: "genie.qa.veg", promptKey: "genie.qp.veg", action: "prompt", icon: Leaf },
  { id: "nonveg", labelKey: "genie.qa.nonVeg", promptKey: "genie.qp.nonVeg", action: "prompt", icon: Flame },
  { id: "budget", labelKey: "genie.qa.budget", promptKey: "genie.qp.budget", action: "prompt", icon: Wallet },
  { id: "popular", labelKey: "genie.qa.popular", promptKey: "genie.qp.popular", action: "prompt", icon: Star },
  { id: "cart", labelKey: "genie.qa.cart", promptKey: "genie.qp.cart", action: "open_cart", icon: ShoppingBag },
  { id: "track", labelKey: "genie.qa.track", promptKey: "genie.qp.track", action: "prompt", icon: Package },
  { id: "surprise", labelKey: "genie.qa.surprise", promptKey: "genie.qp.surprise", action: "prompt", icon: Shuffle },
];

interface GenieQuickActionsProps {
  onSendPrompt: (prompt: string) => void;
  onOpenCartPreview: () => void;
  disabled?: boolean;
  compact?: boolean;
}

export function GenieQuickActions({
  onSendPrompt,
  onOpenCartPreview,
  disabled,
  compact = false,
}: GenieQuickActionsProps) {
  const { t } = useI18n();

  return (
    <div
      className={
        compact
          ? "flex items-center gap-1.5 overflow-x-auto pb-1 clean-scroll"
          : "grid grid-cols-2 gap-2"
      }
    >
      {QUICK_ACTIONS.map((item, idx) => {
        const Icon = item.icon;
        return (
          <motion.button
            key={item.id}
            type="button"
            disabled={disabled}
            initial={compact ? false : { opacity: 0, y: 6 }}
            animate={compact ? undefined : { opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: idx * 0.025 }}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              if (item.action === "open_cart") {
                onOpenCartPreview();
                onSendPrompt(t(item.promptKey));
              } else {
                onSendPrompt(t(item.promptKey));
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2DC] bg-white text-left text-xs font-medium text-[#141517] transition-colors hover:border-[#C8431B]/50 hover:bg-[#FDF0EB]/50 disabled:opacity-50 ${
              compact
                ? "shrink-0 whitespace-nowrap px-2.5 py-1.5"
                : "px-3 py-2.5"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 text-[#C8431B]" />
            <span className="truncate">{t(item.labelKey)}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
