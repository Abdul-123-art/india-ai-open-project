import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { KNOWN_ALLERGENS, SUPPORTED_CITIES } from "../../config/constants.ts";
import type { CartSummary, DietType, UserProfile } from "../../config/types.ts";
import { api } from "../lib/api.ts";

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  onSaved: (user: UserProfile, cart: CartSummary) => void;
}

export function ProfileModal({ open, onClose, user, onSaved }: ProfileModalProps) {
  const [name, setName] = useState(user.name);
  const [address, setAddress] = useState(user.address);
  const [city, setCity] = useState(user.city);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [budget, setBudget] = useState(user.budget);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setName(user.name);
      setAddress(user.address);
      setCity(user.city);
      setDiet(user.diet);
      setBudget(user.budget);
      setAllergens(user.allergens);
      setError("");
    }
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api.updateProfile({
        name,
        address,
        city,
        diet,
        budget,
        allergens,
      });
      onSaved(res.user, res.cart);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141517]/40 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit dietary profile"
        className="w-full max-w-lg rounded-xl border border-[#E3E2DC] bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#141517]">Edit Profile & Guardrails</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile editor"
            className="rounded p-1 text-[#5A5D62] hover:bg-[#EFEFEA]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
              >
                {SUPPORTED_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
              Delivery Address
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                Dietary Preference
              </label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType)}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="non_veg">Non-Vegetarian</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                Default Budget (INR, max ₹2,000)
              </label>
              <input
                type="number"
                min={100}
                max={2000}
                step={50}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#5A5D62]">
              Allergens
            </label>
            <div className="flex flex-wrap gap-1.5">
              {KNOWN_ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                      active
                        ? "border-[#991B1B] bg-[#FEF2F2] text-[#991B1B]"
                        : "border-[#E3E2DC] bg-white text-[#5A5D62]"
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    <span>{a.replace("_", " ")}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E3E2DC] px-4 py-2 text-sm font-medium text-[#5A5D62]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#C8431B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
            >
              {busy ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
