import { motion } from "framer-motion";

interface GenieTypingIndicatorProps {
  label?: string;
}

export function GenieTypingIndicator({ label }: GenieTypingIndicatorProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.18 }}
      className="flex items-center gap-2.5 rounded-xl border border-[#E3E2DC] bg-[#FAFAF8] px-3.5 py-2.5 text-xs text-[#5A5D62]"
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-1" aria-hidden="true">
        {[0, 1, 2].map((idx) => (
          <motion.span
            key={idx}
            animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
            transition={{
              duration: 0.85,
              repeat: Infinity,
              delay: idx * 0.15,
              ease: "easeInOut",
            }}
            className="h-1.5 w-1.5 rounded-full bg-[#C8431B]"
          />
        ))}
      </span>
      <span className="truncate">{label || "Thinking..."}</span>
    </motion.div>
  );
}
