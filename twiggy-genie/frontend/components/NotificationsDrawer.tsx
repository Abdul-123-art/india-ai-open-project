import { useEffect } from "react";
import { Bell, CheckCheck, X } from "lucide-react";

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkRead: (id?: string) => Promise<void>;
}

export function NotificationsDrawer({
  open,
  onClose,
  notifications,
  onMarkRead,
}: NotificationsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141517]/40 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        className="flex h-full w-full max-w-md flex-col border-l border-[#E3E2DC] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#E3E2DC] px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#C8431B]" />
            <h2 className="text-base font-semibold text-[#141517]">Notifications</h2>
            {unreadCount > 0 && (
              <span className="rounded-md bg-[#FDF0EB] px-2 py-0.5 font-mono text-xs font-medium text-[#C8431B]">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => onMarkRead()}
                className="inline-flex items-center gap-1 rounded-md border border-[#E3E2DC] px-2.5 py-1 text-xs font-medium text-[#5A5D62] hover:text-[#141517]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="rounded-lg p-1.5 text-[#5A5D62] hover:bg-[#EFEFEA] hover:text-[#141517]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="clean-scroll flex-1 overflow-y-auto p-4">
          {notifications.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#5A5D62]">
              No notifications yet. Order updates and availability alerts for your saved favourites will appear here.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-lg border p-3.5 text-xs ${
                    n.read
                      ? "border-[#E3E2DC] bg-white"
                      : "border-[#C8431B]/40 bg-[#FDF0EB]/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[#141517]">{n.title}</p>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(n.id)}
                        className="shrink-0 text-[11px] font-medium text-[#C8431B] hover:underline"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="mt-1 leading-relaxed text-[#5A5D62]">{n.message}</p>
                  <p className="mt-2 font-mono text-[11px] text-[#787B80] tabular-nums">
                    {n.category} · {new Date(n.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
