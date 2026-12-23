import { useEffect, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { KNOWN_ALLERGENS, SUPPORTED_CITIES } from "../../config/constants.ts";
import type { DietType, UserProfile } from "../../config/types.ts";
import { api, setAuthToken } from "../lib/api.ts";
import { signInWithGoogle } from "../lib/firebase.ts";
import { useI18n } from "../i18n/index.tsx";
import { HeroScene3D } from "./HeroScene3D.tsx";

interface AuthViewProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
  datasetMeta?: { restaurants: number; dishes: number; sampleIntents: number };
  preferredTab?: "login" | "register" | "eval";
}

type AuthMode = "login" | "register" | "eval";

export function AuthView({ onAuthenticated, datasetMeta, preferredTab }: AuthViewProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<AuthMode>(preferredTab ?? "eval");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (preferredTab) {
      setMode(preferredTab);
      setError("");
    }
  }, [preferredTab]);

  // Shared fields
  const [email, setEmail] = useState("diner@twiggy.app");
  const [password, setPassword] = useState("TwiggyDemo#2026");
  const [name, setName] = useState("Arjun Rao");
  const [address, setAddress] = useState("22 Indiranagar 100ft Road");
  const [city, setCity] = useState("Chennai");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState(500);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setBusy(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      setAuthToken(idToken);
      const prof = await api.getProfile();
      onAuthenticated(idToken, prof.user);
    } catch (err) {
      setAuthToken(null);
      setError(
        err instanceof Error ? err.message : "Google Sign-In could not be completed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") {
        const res = await api.login(email, password);
        onAuthenticated(res.token, res.user);
      } else if (mode === "register") {
        const res = await api.register({
          name,
          email,
          password,
          address,
          city,
          diet,
          allergens,
          budget,
        });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await api.issueEvalToken({
          diet,
          allergens,
          city,
          budget,
          name: name.trim() || "Eval Diner",
          address: address.trim() || `10 Central Road, ${city}`,
        });
        onAuthenticated(res.token, res.profile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1380px] px-5 py-8 sm:px-8 lg:py-12">
      <div className="grid items-stretch gap-8 lg:grid-cols-12">
        {/* Left editorial hero column */}
        <section className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#E3E2DC] bg-white lg:col-span-7">
          <div className="relative h-72 w-full sm:h-96 lg:h-[400px]">
            <HeroScene3D className="h-full w-full" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141517]/82 via-transparent to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 p-6 sm:p-8">
              <h1 className="font-display max-w-xl text-3xl font-semibold leading-tight tracking-tight text-white [text-wrap:balance] sm:text-4xl">
                {t("auth.heroTitle")}
              </h1>
            </div>
          </div>

          <div className="grid gap-6 p-6 sm:grid-cols-3 sm:p-8">
            <div>
              <p className="font-mono text-2xl font-medium text-[#141517] tabular-nums">
                {datasetMeta?.restaurants ?? 120}
              </p>
              <p className="mt-1 text-sm text-[#5A5D62]">
                Restaurants across 8 Indian cities with live availability checks.
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-medium text-[#141517] tabular-nums">
                {datasetMeta?.dishes ?? 3000}
              </p>
              <p className="mt-1 text-sm text-[#5A5D62]">
                Dishes tagged with diet, spice level, prep time, and allergens.
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-medium text-[#141517] tabular-nums">
                8 tools
              </p>
              <p className="mt-1 text-sm text-[#5A5D62]">
                Remote Streamable HTTP MCP server with two-step order confirmation.
              </p>
            </div>
          </div>
        </section>

        {/* Right authentication / profile panel */}
        <section
          id="auth-panel"
          className="flex flex-col justify-center rounded-xl border border-[#E3E2DC] bg-white p-6 sm:p-8 lg:col-span-5"
        >
          <div className="mb-5">
            <h2 className="text-xl font-semibold text-[#141517]">
              {t("auth.panelTitle")}
            </h2>
            <p className="mt-1 text-sm text-[#5A5D62]">
              {t("auth.panelSubtitle")}
            </p>
          </div>

          <div className="mb-6 grid grid-cols-3 gap-1 rounded-lg bg-[#EFEFEA] p-1">
            {(
              [
                { id: "eval", label: t("auth.quickStart") },
                { id: "login", label: t("auth.signIn") },
                { id: "register", label: t("auth.register") },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError("");
                }}
                className={`rounded-md px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === tab.id
                    ? "bg-white text-[#141517] shadow-sm"
                    : "text-[#5A5D62] hover:text-[#141517]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "login" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2.5 text-sm text-[#141517]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2.5 text-sm text-[#141517]"
                  />
                  <p className="mt-1.5 text-xs text-[#787B80]">
                    Seeded demo account is pre-filled above (Ananya Iyer, Chennai, Veg, Peanut allergy).
                  </p>
                </div>
              </>
            )}

            {mode !== "login" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                      Display name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                      City
                    </label>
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

                {mode === "register" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                    Delivery address
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                      Dietary preference
                    </label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as DietType)}
                      className="w-full rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] px-3 py-2 text-sm text-[#141517]"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain (No Onion/Garlic/Root)</option>
                      <option value="non_veg">Non-Vegetarian</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#5A5D62]">
                      Default budget (INR, max ₹2,000)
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
                    Declared allergens (blocked server-side)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            active
                              ? "border-[#991B1B] bg-[#FEF2F2] text-[#991B1B]"
                              : "border-[#E3E2DC] bg-white text-[#5A5D62] hover:text-[#141517]"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                          <span>{a.replace("_", " ")}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && (
              <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C8431B] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#A83513] disabled:opacity-60"
            >
              <span>
                {busy
                  ? "Connecting..."
                  : mode === "login"
                  ? t("auth.signIn")
                  : mode === "register"
                  ? t("auth.submitRegister")
                  : t("auth.submitEval")}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            {mode === "eval" && (
              <p className="text-center text-xs text-[#787B80]">
                Uses <span className="font-mono">POST /api/eval/token</span> to mint a scoped Bearer token.
              </p>
            )}

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#E3E2DC]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-2 text-[#787B80]">or</span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E3E2DC] bg-white px-4 py-2.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#FAFAF8] disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>{t("auth.google")}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
