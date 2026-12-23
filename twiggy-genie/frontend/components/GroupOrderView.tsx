import { useEffect, useState } from "react";
import { Check, Copy, Plus, Users, ArrowRight } from "lucide-react";
import type { CartSummary, GroupCart, OrderConfirmation, UserProfile } from "../../config/types.ts";
import { api } from "../lib/api.ts";
import { useI18n } from "../i18n/index.tsx";

interface GroupOrderViewProps {
  user: UserProfile;
  initialJoinCode?: string;
  onStartPreview: (preview: OrderConfirmation, nextCart: CartSummary) => void;
}

export function GroupOrderView({ user, initialJoinCode, onStartPreview }: GroupOrderViewProps) {
  const { t } = useI18n();
  const [groups, setGroups] = useState<GroupCart[]>([]);
  const [restaurants, setRestaurants] = useState<Array<{ id: string; name: string; city: string }>>([]);
  const [selectedRestId, setSelectedRestId] = useState("");
  const [groupBudget, setGroupBudget] = useState<string>("1200");
  const [joinCode, setJoinCode] = useState(initialJoinCode ?? "");
  const [activeGroup, setActiveGroup] = useState<GroupCart | null>(null);
  const [menuDishes, setMenuDishes] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [participantName, setParticipantName] = useState(user.name);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
      api
        .getGroupCart(initialJoinCode)
        .then((res) => setActiveGroup(res.groupCart))
        .catch(() => {});
    }
  }, [initialJoinCode]);

  useEffect(() => {
    api.listGroupCarts().then((res) => setGroups(res.groupCarts)).catch(() => {});
    api
      .searchRestaurants({ city: user.city, openOnly: true, limit: 20 })
      .then((res) => {
        setRestaurants(res.restaurants.map((r) => ({ id: r.id, name: r.name, city: r.city })));
        if (res.restaurants[0]) setSelectedRestId(res.restaurants[0].id);
      })
      .catch(() => {});
  }, [user.city]);

  useEffect(() => {
    if (!activeGroup) return;
    api
      .getMenu(activeGroup.restaurantId, { availableOnly: true })
      .then((res) =>
        setMenuDishes(res.dishes.map((d) => ({ id: d.id, name: d.name, price: d.price })))
      )
      .catch(() => {});
  }, [activeGroup?.code]);

  const handleCreate = async () => {
    if (!selectedRestId) return;
    setBusy(true);
    setError("");
    try {
      const parsedBudget = Number(groupBudget);
      const res = await api.createGroupCart(
        selectedRestId,
        Number.isFinite(parsedBudget) && parsedBudget >= 100 ? parsedBudget : undefined
      );
      setActiveGroup(res.groupCart);
      setGroups((prev) => [res.groupCart, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group cart.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!activeGroup) return;
    const tokenOrCode = activeGroup.inviteToken || activeGroup.code;
    const url = `${window.location.origin}/?group=${encodeURIComponent(tokenOrCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(`Invite link: ${url}`);
    }
  };

  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.getGroupCart(joinCode.trim());
      setActiveGroup(res.groupCart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Group code not found.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddItem = async (dishId: string) => {
    if (!activeGroup) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.addGroupCartItem(activeGroup.code, dishId, 1, participantName);
      setActiveGroup(res.groupCart);
      setGroups((prev) => prev.map((g) => (g.code === res.groupCart.code ? res.groupCart : g)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add dish.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async () => {
    if (!activeGroup) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.checkoutGroupCart(activeGroup.code);
      onStartPreview(res.preview, res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-5 py-6 sm:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-[#141517] sm:text-3xl">
          Group ordering
        </h1>
        <p className="mt-1 text-sm text-[#5A5D62]">
          Create a shared room code so friends can add safe dishes into one combined order (capped at ₹2,000 total).
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#141517]">Start a new group cart</h2>
            <select
              value={selectedRestId}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="mt-3 w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <div className="mt-3">
              <label className="mb-1 block text-xs text-[#5A5D62]">
                Shared group budget (INR, optional, max ₹2,000)
              </label>
              <input
                type="number"
                min={100}
                max={2000}
                step={50}
                value={groupBudget}
                onChange={(e) => setGroupBudget(e.target.value)}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 font-mono text-sm text-[#141517] tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={busy || !selectedRestId}
              onClick={handleCreate}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#C8431B] py-2 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-50"
            >
              <Users className="h-4 w-4" />
              <span>{t("groups.create")}</span>
            </button>
          </div>

          <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#141517]">Join with room code</h2>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                placeholder="e.g. GRP4A2C"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                className="flex-1 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 font-mono text-sm uppercase text-[#141517]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleJoin}
                className="rounded-lg border border-[#E3E2DC] bg-white px-4 py-2 text-sm font-medium text-[#141517] hover:bg-[#EFEFEA]"
              >
                Join
              </button>
            </div>
          </div>

          {groups.length > 0 && (
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-[#141517]">Your rooms</h2>
              <div className="space-y-2">
                {groups.map((g) => (
                  <button
                    key={g.code}
                    type="button"
                    onClick={() => setActiveGroup(g)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs ${
                      activeGroup?.code === g.code
                        ? "border-[#C8431B] bg-[#FDF0EB]/60"
                        : "border-[#E3E2DC] hover:bg-[#FAFAF8]"
                    }`}
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#141517]">{g.code}</p>
                      <p className="text-[#5A5D62]">{g.restaurantName}</p>
                    </div>
                    <span className="font-mono text-[#141517] tabular-nums">₹{g.total}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-7">
          {!activeGroup ? (
            <div className="rounded-xl border border-[#E3E2DC] bg-white px-6 py-16 text-center text-sm text-[#5A5D62]">
              Create or join a group room to collaborate on a single restaurant order.
            </div>
          ) : (
            <div className="space-y-5 rounded-xl border border-[#E3E2DC] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E3E2DC] pb-4">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#C8431B]">
                    Room code: {activeGroup.code}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-[#141517]">
                    {activeGroup.restaurantName}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5A5D62]">
                    Participants: {activeGroup.participants.join(", ")} · Status: {activeGroup.status}
                  </p>
                  {activeGroup.participantProfiles && activeGroup.participantProfiles.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {activeGroup.participantProfiles.map((p, idx) => (
                        <span
                          key={`${p.userId || p.name}-${idx}`}
                          className="rounded border border-[#E3E2DC] bg-[#FAFAF8] px-2 py-0.5 text-[11px] text-[#5A5D62]"
                        >
                          <strong className="font-medium text-[#141517]">{p.name}</strong>:{" "}
                          {p.diet.replace("_", " ")}
                          {p.allergens.length > 0 ? ` · no ${p.allergens.join(", ")}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-[#787B80]">
                    Each added dish is checked server-side against that participant&apos;s dietary &amp; allergen profile.
                  </p>
                  {activeGroup.items.reduce((s, i) => s + i.quantity, 0) >
                    Math.max(1, activeGroup.participants.length) * 3 && (
                    <p className="mt-1 text-[11px] font-medium text-[#92400E]">
                      Portion tip: {activeGroup.items.reduce((s, i) => s + i.quantity, 0)} items for{" "}
                      {activeGroup.participants.length} participant(s) may be more than needed — consider trimming to avoid food waste.
                    </p>
                  )}
                  {activeGroup.expiresAt && (
                    <p className="mt-0.5 text-[11px] text-[#787B80]">
                      Invite expires {new Date(activeGroup.expiresAt).toLocaleString()}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="font-mono text-lg font-semibold text-[#141517] tabular-nums">
                    ₹{activeGroup.total}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E3E2DC] bg-[#FAFAF8] px-2.5 py-1 text-xs font-medium text-[#141517] hover:bg-[#EFEFEA]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-[#166534]" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? "Copied!" : t("groups.copyInvite")}</span>
                  </button>
                </div>
              </div>

              {activeGroup.groupBudget && (
                <div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                    <div
                      className={`h-full transition-all ${
                        activeGroup.total <= activeGroup.groupBudget ? "bg-[#166534]" : "bg-[#991B1B]"
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((activeGroup.total / activeGroup.groupBudget) * 100))}%`,
                      }}
                    />
                  </div>
                  <p
                    className={`mt-1 text-xs tabular-nums ${
                      activeGroup.total <= activeGroup.groupBudget ? "text-[#5A5D62]" : "font-medium text-[#991B1B]"
                    }`}
                  >
                    {activeGroup.total <= activeGroup.groupBudget
                      ? `Within group budget: ₹${activeGroup.total} / ₹${activeGroup.groupBudget}`
                      : `Over shared budget (₹${activeGroup.total} > ₹${activeGroup.groupBudget})`}
                  </p>
                </div>
              )}

              {activeGroup.items.length > 0 && (
                <>
                  <ul className="divide-y divide-[#E3E2DC] border-b border-[#E3E2DC] pb-3">
                    {activeGroup.items.map((item, idx) => (
                      <li key={`${item.dishId}-${idx}`} className="flex justify-between py-2 text-sm">
                        <span className="text-[#141517]">
                          {item.quantity} × {item.dishName}{" "}
                          <span className="text-xs text-[#787B80]">({item.participantName})</span>
                        </span>
                        <span className="font-mono tabular-nums">₹{item.lineTotal}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-3 text-xs text-[#5A5D62]">
                    {Object.entries(
                      activeGroup.items.reduce<Record<string, number>>((acc, item) => {
                        acc[item.participantName] = (acc[item.participantName] ?? 0) + item.lineTotal;
                        return acc;
                      }, {})
                    ).map(([person, sub]) => (
                      <span key={person} className="rounded-md bg-[#FAFAF8] border border-[#E3E2DC] px-2.5 py-1 font-mono tabular-nums">
                        {person}: ₹{sub}
                      </span>
                    ))}
                  </div>
                </>
              )}

              {activeGroup.status === "OPEN" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                      Adding as participant
                    </label>
                    <input
                      type="text"
                      value={participantName}
                      onChange={(e) => setParticipantName(e.target.value)}
                      className="w-60 rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-1.5 text-sm text-[#141517]"
                    />
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {menuDishes.slice(0, 8).map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E3E2DC] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#141517]">{d.name}</p>
                          <p className="font-mono text-[#787B80] tabular-nums">₹{d.price}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAddItem(d.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-[#E3E2DC] px-2 py-1 font-medium text-[#C8431B] hover:bg-[#FDF0EB]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Add</span>
                        </button>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={busy || activeGroup.items.length === 0}
                    onClick={handleCheckout}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C8431B] py-2.5 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-50"
                  >
                    <span>Checkout Group Order (Preview)</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
