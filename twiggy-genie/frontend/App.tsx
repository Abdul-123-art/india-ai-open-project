import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { MotionConfig } from "framer-motion";
import type {
  CartSummary,
  ChatMessage,
  GeniePageContext,
  Order,
  OrderConfirmation,
  UserProfile,
} from "../config/types.ts";
import {
  api,
  setAuthToken,
  subscribeOrderStream,
  type UserSettingsClient,
} from "./lib/api.ts";
import { logOutFirebase } from "./lib/firebase.ts";
import { useI18n, type SupportedLang } from "./i18n/index.tsx";
import { Header, type AppTab } from "./components/Header.tsx";
import { AuthView } from "./components/AuthView.tsx";
import { ChatPanel } from "./components/ChatPanel.tsx";
import { CartDrawer } from "./components/CartDrawer.tsx";
import { ProfileModal } from "./components/ProfileModal.tsx";
import { SettingsModal } from "./components/SettingsModal.tsx";
import {
  NotificationsDrawer,
  type NotificationItem,
} from "./components/NotificationsDrawer.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { FloatingGenieButton } from "./components/genie/FloatingGenieButton.tsx";
import { GenieChatWindow } from "./components/genie/GenieChatWindow.tsx";

const CatalogView = lazy(() =>
  import("./components/CatalogView.tsx").then((m) => ({ default: m.CatalogView }))
);
const PlanAnalyticsView = lazy(() =>
  import("./components/PlanAnalyticsView.tsx").then((m) => ({ default: m.PlanAnalyticsView }))
);
const OrdersView = lazy(() =>
  import("./components/OrdersView.tsx").then((m) => ({ default: m.OrdersView }))
);
const GroupOrderView = lazy(() =>
  import("./components/GroupOrderView.tsx").then((m) => ({ default: m.GroupOrderView }))
);
const EvalLabView = lazy(() =>
  import("./components/EvalLabView.tsx").then((m) => ({ default: m.EvalLabView }))
);

export default function App() {
  const { setLang, setTheme, setFontSize } = useI18n();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettingsClient | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("chat");
  const [authPreferredTab, setAuthPreferredTab] = useState<"login" | "register" | "eval">("eval");
  const [initialGroupCode, setInitialGroupCode] = useState<string>("");

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [cartOpen, setCartOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [genieOpen, setGenieOpen] = useState(false);
  const [targetRestaurantId, setTargetRestaurantId] = useState<string | null>(null);
  const [discoverContext, setDiscoverContext] = useState<{
    subTab?: string;
    restaurantId?: string;
    restaurantName?: string;
  }>({});
  const [externalPreview, setExternalPreview] = useState<OrderConfirmation | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [datasetMeta, setDatasetMeta] = useState<{
    restaurants: number;
    dishes: number;
    sampleIntents: number;
  }>();

  useEffect(() => {
    api
      .health()
      .then((h) => setDatasetMeta(h.dataset))
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const groupParam = params.get("group");
    if (groupParam) {
      setInitialGroupCode(groupParam);
    }
  }, []);

  const showToast = (text: string, tone: "ok" | "error" = "ok") => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const refreshNotifications = async () => {
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore background notification errors
    }
  };

  const upsertOrder = (prev: Order[], next: Order): Order[] => {
    const idx = prev.findIndex((o) => o.orderId === next.orderId);
    if (idx === -1) return [next, ...prev];
    return prev.map((o) => (o.orderId === next.orderId ? next : o));
  };

  // Subscribe to real-time SSE order lifecycle updates when signed in
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeOrderStream((updatedOrder) => {
      setOrders((prev) => upsertOrder(prev, updatedOrder));
      refreshNotifications();
      showToast(
        `Order ${updatedOrder.orderId} updated: ${updatedOrder.status.replace(/_/g, " ")}`,
        "ok"
      );
    });
    return unsubscribe;
  }, [user?.id]);

  const handleAuthenticated = async (token: string, profile: UserProfile) => {
    setAuthToken(token);
    setUser(profile);
    setActiveTab(initialGroupCode ? "groups" : "chat");

    try {
      const [cartRes, orderRes, profRes, settingsRes, notifRes] = await Promise.all([
        api.getCart(),
        api.listOrders(),
        api.getProfile(),
        api.getSettings().catch(() => null),
        api.getNotifications().catch(() => null),
      ]);
      setCart(cartRes.cart);
      setOrders(orderRes.orders);
      setMessages(
        profRes.chatHistory.map((h, i) => ({
          id: `hist_${i}_${h.timestamp}`,
          role: h.role,
          text: h.text,
          timestamp: h.timestamp,
        }))
      );
      if (settingsRes?.settings) {
        setSettings(settingsRes.settings);
        setLang(settingsRes.settings.language);
        setTheme(settingsRes.settings.theme);
        setFontSize(settingsRes.settings.fontSize);
      }
      if (notifRes) {
        setNotifications(notifRes.notifications);
        setUnreadCount(notifRes.unreadCount);
      }
    } catch {
      // safe empty defaults on first login
    }
  };

  const handleSignOut = () => {
    logOutFirebase().catch(() => {});
    setAuthToken(null);
    setUser(null);
    setSettings(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
    setNotifications([]);
    setUnreadCount(0);
    setCartOpen(false);
    setProfileOpen(false);
    setSettingsOpen(false);
    setNotificationsOpen(false);
    setGenieOpen(false);
    setTargetRestaurantId(null);
    setDiscoverContext({});
    setExternalPreview(null);
    showToast("Signed out successfully.", "ok");
  };

  const handleLanguageChange = (nextLang: SupportedLang) => {
    if (!user) return;
    api
      .updateSettings({ language: nextLang })
      .then((res) => setSettings(res.settings))
      .catch(() => {});
  };

  const handleAddDish = async (dishId: string, replaceExisting = false) => {
    try {
      const res = await api.addToCart(dishId, 1, replaceExisting);
      setCart(res.cart);
      showToast(`Added to cart · Total ₹${res.cart.total}`, "ok");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add dish.";
      if (msg.includes("replaceExistingCart") && !replaceExisting) {
        const res = await api.addToCart(dishId, 1, true);
        setCart(res.cart);
        showToast(`Replaced cart with new restaurant · Total ₹${res.cart.total}`, "ok");
        return;
      }
      showToast(msg, "error");
    }
  };

  const handleMarkNotificationsRead = async (id?: string) => {
    try {
      await api.markNotificationsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (!id || n.id === id ? { ...n, read: true } : n))
      );
      setUnreadCount((prev) => (id ? Math.max(0, prev - 1) : 0));
    } catch {
      // ignore
    }
  };

  const geniePageContext: GeniePageContext = useMemo(() => {
    if (!user) return { page: "auth" };
    if (cartOpen) return { page: "cart" };
    if (activeTab === "discover") {
      return {
        page: "discover",
        subTab: discoverContext.subTab,
        restaurantId: discoverContext.restaurantId,
        restaurantName: discoverContext.restaurantName,
      };
    }
    if (activeTab === "orders" && orders.length > 0) {
      return {
        page: "orders",
        orderId: orders[0].orderId,
        orderStatus: orders[0].status,
      };
    }
    return { page: activeTab };
  }, [user, cartOpen, activeTab, discoverContext, orders]);

  return (
    <ErrorBoundary>
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#F6F6F3] pb-20 text-[#141517] sm:pb-8">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        cartCount={cart?.itemCount ?? 0}
        cartTotal={cart?.total ?? 0}
        onOpenCart={() => {
          if (user) setCartOpen(true);
        }}
        onSignInClick={() => {
          setAuthPreferredTab("login");
          document.getElementById("auth-panel")?.scrollIntoView({ behavior: "smooth" });
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenNotifications={() => {
          refreshNotifications();
          setNotificationsOpen(true);
        }}
        onSignOut={handleSignOut}
        onLanguageChange={handleLanguageChange}
        unreadNotifications={unreadCount}
        isAuthenticated={Boolean(user)}
      />

      <main>
        {!user ? (
          <AuthView
            onAuthenticated={handleAuthenticated}
            datasetMeta={datasetMeta}
            preferredTab={authPreferredTab}
          />
        ) : activeTab === "chat" ? (
          <ChatPanel
            user={user}
            settings={settings}
            cart={cart}
            messages={messages}
            setMessages={setMessages}
            onCartUpdate={setCart}
            onOpenCart={() => setCartOpen(true)}
            onEditProfile={() => setProfileOpen(true)}
            onAddQuickDish={async (dishId) => handleAddDish(dishId)}
            onSignOut={handleSignOut}
          />
        ) : (
          <Suspense
            fallback={
              <div className="mx-auto max-w-[1380px] px-5 py-16 text-center text-sm text-[#5A5D62]">
                Loading view...
              </div>
            }
          >
            {activeTab === "discover" ? (
              <CatalogView
                user={user}
                onAddDish={handleAddDish}
                externalRestaurantId={targetRestaurantId}
                onClearExternalRestaurant={() => setTargetRestaurantId(null)}
                onContextChange={setDiscoverContext}
              />
            ) : activeTab === "plan" ? (
              <PlanAnalyticsView user={user} onAddDish={async (dishId) => handleAddDish(dishId)} />
            ) : activeTab === "orders" ? (
              <OrdersView
                orders={orders}
                onOrdersChange={setOrders}
                onReorderPreview={(preview, nextCart, skippedCount) => {
                  setCart(nextCart);
                  setExternalPreview(preview);
                  setCartOpen(true);
                  if (skippedCount > 0) {
                    showToast(`Reorder ready (${skippedCount} unavailable/unsafe item skipped).`, "ok");
                  }
                }}
              />
            ) : activeTab === "groups" ? (
              <GroupOrderView
                user={user}
                initialJoinCode={initialGroupCode}
                onStartPreview={(preview, nextCart) => {
                  setCart(nextCart);
                  setExternalPreview(preview);
                  setCartOpen(true);
                }}
              />
            ) : (
              <EvalLabView />
            )}
          </Suspense>
        )}
      </main>

      {user && (
        <>
          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            user={user}
            cart={cart}
            onCartUpdate={setCart}
            externalPreview={externalPreview}
            onClearExternalPreview={() => setExternalPreview(null)}
            onEditProfile={() => setProfileOpen(true)}
            onOrderPlaced={(order, nextCart) => {
              setOrders((prev) => upsertOrder(prev, order));
              setCart(nextCart);
              setActiveTab("orders");
              refreshNotifications();
              showToast(`Order ${order.orderId} placed successfully.`, "ok");
            }}
          />

          <ProfileModal
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            user={user}
            onSaved={(updatedUser, updatedCart) => {
              setUser(updatedUser);
              setCart(updatedCart);
              showToast("Profile and safety rules updated.", "ok");
            }}
          />

          {settings && (
            <SettingsModal
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              user={user}
              settings={settings}
              onSettingsSaved={(next) => {
                setSettings(next);
                showToast("Settings saved.", "ok");
              }}
              onMemoryUpdated={(nextUser) => setUser(nextUser)}
            />
          )}

          <NotificationsDrawer
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            notifications={notifications}
            onMarkRead={handleMarkNotificationsRead}
          />

          <GenieChatWindow
            open={genieOpen}
            onClose={() => setGenieOpen(false)}
            onMinimize={() => setGenieOpen(false)}
            user={user}
            settings={settings}
            cart={cart}
            messages={messages}
            setMessages={setMessages}
            pageContext={geniePageContext}
            onCartUpdate={setCart}
            onAddDish={async (dishId) => handleAddDish(dishId)}
            onViewDetails={(restId) => {
              setTargetRestaurantId(restId);
              setActiveTab("discover");
            }}
            onOpenFullCart={(preview) => {
              if (preview) setExternalPreview(preview);
              setGenieOpen(false);
              setCartOpen(true);
            }}
            onOrderPlaced={(order, nextCart) => {
              setOrders((prev) => upsertOrder(prev, order));
              setCart(nextCart);
              setActiveTab("orders");
              refreshNotifications();
            }}
            onLanguageChange={handleLanguageChange}
            onToast={showToast}
          />
        </>
      )}

      {/* Signature Floating Genie Assistant Button — visible across the entire website */}
      <FloatingGenieButton
        isOpen={Boolean(user && genieOpen)}
        badgeCount={user ? unreadCount : 0}
        hasAttention={Boolean(user && cart && cart.itemCount > 0 && !cart.withinUserBudget)}
        showTooltip={!cartOpen && !notificationsOpen && !settingsOpen && !profileOpen}
        onClick={() => {
          if (!user) {
            setAuthPreferredTab("login");
            document.getElementById("auth-panel")?.scrollIntoView({ behavior: "smooth" });
            showToast("Sign in or use Quick Start to chat with Twiggy Genie.", "ok");
            return;
          }
          setGenieOpen((prev) => !prev);
        }}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-24 right-4 z-[60] max-w-sm rounded-lg border px-4 py-2.5 text-sm shadow-lg sm:bottom-6 sm:right-24 ${
            toast.tone === "error"
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#E3E2DC] bg-[#141517] text-white"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
    </MotionConfig>
    </ErrorBoundary>
  );
}
