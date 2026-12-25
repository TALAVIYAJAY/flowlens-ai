"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import SiteAnalysisPanel, {
  type CandidateSlotEntry,
  type SiteAnalysisResult,
} from "@/components/SiteAnalysisPanel";
import UrbanMap from "@/components/UrbanMap";
import { usePi } from "@/components/PiProvider";

type ShowcaseCity = {
  id: string;
  label: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  business_type: string;
  subtitle: string;
  badge: string;
};

type BusinessOption = { id: string; label: string };

const FALLBACK_SHOWCASE: ShowcaseCity[] = [
  {
    id: "jaipur-cscheme",
    label: "Jaipur (C-Scheme)",
    city: "Jaipur",
    country: "India",
    latitude: 26.9065,
    longitude: 75.8025,
    business_type: "cafe",
    subtitle: "High-footfall college, office & boutique boulevard",
    badge: "Cafe Spot",
  },
  {
    id: "bengaluru-indiranagar",
    label: "Bengaluru (100ft Rd)",
    city: "Bengaluru",
    country: "India",
    latitude: 12.9784,
    longitude: 77.6408,
    business_type: "ev_station",
    subtitle: "Dense tech-commuter & arterial EV corridor",
    badge: "EV Hub",
  },
  {
    id: "austin-downtown",
    label: "Austin (Congress Ave)",
    city: "Austin",
    country: "United States",
    latitude: 30.2672,
    longitude: -97.7431,
    business_type: "gym",
    subtitle: "Mixed residential towers & tech office core",
    badge: "Fitness",
  },
  {
    id: "dubai-bay",
    label: "Dubai (Business Bay)",
    city: "Dubai",
    country: "UAE",
    latitude: 25.1865,
    longitude: 55.2747,
    business_type: "retail_shop",
    subtitle: "Metro-linked commercial towers & retail plaza",
    badge: "Pi Shop",
  },
];

const FALLBACK_BUSINESSES: BusinessOption[] = [
  { id: "cafe", label: "Specialty Cafe & Bakery" },
  { id: "ev_station", label: "EV Fast-Charging Hub" },
  { id: "gym", label: "Boutique Fitness Studio" },
  { id: "pharmacy", label: "Neighborhood Pharmacy" },
  { id: "retail_shop", label: "Pi Merchant Retail Outlet" },
];

function UrbanTwinHomeInner() {
  const searchParams = useSearchParams();
  const { user, sdkLoaded, connecting, error: piError, connectPi, disconnectPi } = usePi();

  const [showcaseCities, setShowcaseCities] = useState<ShowcaseCity[]>(FALLBACK_SHOWCASE);
  const [businessOptions, setBusinessOptions] = useState<BusinessOption[]>(FALLBACK_BUSINESSES);

  const [city, setCity] = useState("Jaipur");
  const [businessType, setBusinessType] = useState("cafe");
  const [compareSlot, setCompareSlot] = useState<number>(1);
  const [entries, setEntries] = useState<CandidateSlotEntry[]>([]);
  const [activeSlot, setActiveSlot] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [optimizerMsg, setOptimizerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runOptimizeTop3 = async () => {
    setOptimizing(true);
    setOptimizerMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/py/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: city.trim(),
          business_type: businessType,
          user_id: user?.id ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok || !json?.sites?.length) {
        setErrorMsg(String(json?.message || "Could not optimize city grid."));
        return;
      }
      const nextEntries: CandidateSlotEntry[] = json.sites.slice(0, 3).map((s: SiteAnalysisResult & { slot?: number }, i: number) => ({
        slot: s.slot ?? i + 1,
        result: s,
      }));
      setEntries(nextEntries);
      setActiveSlot(1);
      setCompareSlot(1);
      setCity(json.city || city);
      const best = nextEntries[0]?.result;
      setOptimizerMsg(
        `Scanned ${json.evaluated_count} intersections in ${json.city} — pinned Top ${nextEntries.length} hotspots (#1: ${best?.label} at ${best?.ml_scoring.viability_score}/100).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error running spatial optimizer.");
    } finally {
      setOptimizing(false);
    }
  };

  useEffect(() => {
    fetch("/api/py/presets")
      .then((res) => res.json())
      .then((data) => {
        if (data?.showcase_cities?.length) setShowcaseCities(data.showcase_cities);
        if (data?.business_options?.length) setBusinessOptions(data.business_options);
      })
      .catch(() => {});

    const loadId = searchParams.get("load_site");
    if (loadId) {
      setLoading(true);
      fetch(`/api/py/sites/${loadId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data?.ok && data?.site?.analysis_data) {
            const loaded: SiteAnalysisResult = {
              site_id: data.site.id,
              is_public: data.site.is_public,
              ...data.site.analysis_data,
            };
            setEntries([{ slot: 1, result: loaded }]);
            setActiveSlot(1);
            setCity(loaded.city);
            setBusinessType(loaded.business_type);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      fetch("/api/py/library?limit=1")
        .then((res) => res.json())
        .then((data) => {
          const first = data?.items?.[0];
          if (first?.analysis_data) {
            setEntries([
              {
                slot: 1,
                result: { site_id: first.id, is_public: true, ...first.analysis_data },
              },
            ]);
            setActiveSlot(1);
          }
        })
        .catch(() => {});
    }
  }, [searchParams]);

  const runAnalysis = useCallback(
    async (opts: {
      targetCity: string;
      targetBusiness: string;
      lat?: number;
      lng?: number;
      slot: number;
      label?: string;
    }) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/py/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            city: opts.targetCity.trim(),
            business_type: opts.targetBusiness,
            latitude: opts.lat ?? null,
            longitude: opts.lng ?? null,
            label: opts.label || "",
            user_id: user?.id ?? null,
          }),
        });
        const raw = await res.text();
        let json: Record<string, unknown> = {};
        try {
          json = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          setErrorMsg("Server timed out on first cold request — tap once more.");
          return;
        }
        if (!res.ok || !json.ok) {
          setErrorMsg(String(json?.message || json?.detail || "Could not analyze site."));
          return;
        }
        const analyzed = json as unknown as SiteAnalysisResult;
        setEntries((prev) => {
          const filtered = prev.filter((e) => e.slot !== opts.slot);
          return [...filtered, { slot: opts.slot, result: analyzed }].sort((a, b) => a.slot - b.slot);
        });
        setActiveSlot(opts.slot);
        setCity(analyzed.city);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Network error during LangGraph analysis.");
      } finally {
        setLoading(false);
      }
    },
    [user?.id]
  );

  const activeEntry = entries.find((e) => e.slot === activeSlot) || entries[0];

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060b16]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/icon.png"
              alt="FlowLens UrbanTwin"
              className="h-9 w-9 rounded-xl border border-slate-800 object-cover"
            />
            <div>
              <div className="text-sm font-bold tracking-tight text-white">FlowLens UrbanTwin</div>
              <div className="text-[11px] text-slate-400">
                Geo-ML · 3D Twin · pgvector · LangGraph · MCP
              </div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <Link
              href={`/studio?city=${encodeURIComponent(activeEntry?.result.city || city)}&business=${encodeURIComponent(activeEntry?.result.business_type || businessType)}&score=${activeEntry?.result.ml_scoring.viability_score ?? 72}&saturation=${activeEntry?.result.ml_scoring.saturation_pct ?? 28}`}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              3D Space Twin
            </Link>
            <Link
              href="/mlops"
              className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-sky-300 hover:bg-sky-500/20"
            >
              24/7 Watchdog & MLOps
            </Link>
            <Link
              href="/library"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-200 hover:border-slate-700"
            >
              Community Sites
            </Link>
            <Link
              href="/privacy"
              className="hidden sm:inline-flex rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-400 hover:text-slate-200"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="hidden sm:inline-flex rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-400 hover:text-slate-200"
            >
              Terms
            </Link>
            {user ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-semibold text-emerald-300">
                  @{user.username}
                </span>
                <button
                  type="button"
                  onClick={disconnectPi}
                  className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 py-2 font-semibold text-rose-300 hover:bg-rose-500/25"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={() => void connectPi()}
                className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                {sdkLoaded
                  ? connecting
                    ? "Connecting..."
                    : "Connect Pi"
                  : "Instant Workspace"}
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Control Hero: Zero-Paste Site Feasibility Bar */}
        <section className="rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-900/90 to-slate-950/95 p-5 sm:p-7 shadow-2xl space-y-5">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <span>Zero-Paste Map ML</span>
              <span>·</span>
              <span>NumPy Ridge + Hybrid pgvector + LangGraph Critic</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Tap any city street to score <span className="text-emerald-400">business viability</span>{" "}
              with live spatial ML.
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              Pick a city & business model, then click up to 3 candidate intersections directly on the map. UrbanTwin scans live OpenStreetMap competitors & transit anchors, runs Ridge Regression + Hybrid pgvector RAG + LangGraph Critic loops, and tracks 24/7 Watchdog drift alerts.
            </p>
          </div>

          {/* 1-Tap Showcase Hubs */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {showcaseCities.map((sc) => (
              <button
                key={sc.id}
                type="button"
                disabled={loading}
                onClick={() => {
                  setCity(sc.city);
                  setBusinessType(sc.business_type);
                  setCompareSlot(1);
                  setEntries([]);
                  void runAnalysis({
                    targetCity: sc.city,
                    targetBusiness: sc.business_type,
                    lat: sc.latitude,
                    lng: sc.longitude,
                    slot: 1,
                    label: sc.label,
                  });
                }}
                className="group rounded-2xl border border-slate-800 bg-slate-950/90 p-3.5 text-left transition hover:border-emerald-400/60 disabled:opacity-60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white group-hover:text-emerald-300">
                    {sc.label}
                  </span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                    {sc.badge}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400 line-clamp-2">{sc.subtitle}</p>
              </button>
            ))}
          </div>

          {/* City + Business + Pin Slot Controls */}
          <div className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-950/90 p-4 md:grid-cols-12 items-end">
            <div className="md:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-slate-300">Target City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Jaipur, Pune, London, Austin..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-300">Business Type</label>
              <select
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              >
                {businessOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Active Map Pin Slot (Compare 3)
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setCompareSlot(slot)}
                    className={`rounded-xl py-2.5 text-xs font-bold transition ${
                      compareSlot === slot
                        ? "bg-emerald-400 text-slate-950"
                        : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    Pin P{slot}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-2 flex flex-col gap-1.5">
              <button
                type="button"
                disabled={loading || optimizing}
                onClick={() =>
                  void runAnalysis({
                    targetCity: city,
                    targetBusiness: businessType,
                    slot: compareSlot,
                  })
                }
                className="w-full rounded-xl bg-gradient-to-r from-emerald-400 to-sky-400 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-60"
              >
                {loading ? "Scoring..." : "Scan City Center"}
              </button>
              <button
                type="button"
                disabled={loading || optimizing}
                onClick={() => void runOptimizeTop3()}
                className="w-full rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-2 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-60"
              >
                {optimizing ? "Scanning 6 zones..." : "Auto-Find Top 3"}
              </button>
            </div>
          </div>

          {optimizerMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
              {optimizerMsg}
            </div>
          )}

          {piError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
              {piError}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </section>

        {/* Interactive Split: Clickable Urban Map + Live ML/RAG/LangGraph Panel */}
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
            <UrbanMap
              cityName={activeEntry?.result.city || city}
              center={{
                latitude: activeEntry?.result.latitude ?? 26.9065,
                longitude: activeEntry?.result.longitude ?? 75.8025,
              }}
              candidates={entries.map((e) => ({
                slot: e.slot,
                label: e.result.label,
                latitude: e.result.latitude,
                longitude: e.result.longitude,
                score: e.result.ml_scoring.viability_score,
              }))}
              activeSlot={activeSlot}
              nearbyPlaces={activeEntry?.result.spatial_metrics.nearby_places || []}
              onMapClick={(lat, lng) => {
                void runAnalysis({
                  targetCity: activeEntry?.result.city || city,
                  targetBusiness: businessType,
                  lat,
                  lng,
                  slot: compareSlot,
                  label: `${activeEntry?.result.city || city} Spot P${compareSlot}`,
                });
              }}
              onSelectSlot={(slot) => {
                setActiveSlot(slot);
                setCompareSlot(slot);
              }}
            />

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs text-slate-300">
              <span className="font-bold text-emerald-300">Tip:</span> Select{" "}
              <span className="font-semibold text-white">Pin P2</span> or{" "}
              <span className="font-semibold text-white">Pin P3</span> above and click another street on the map to build a 3-site comparison matrix!
            </div>
          </div>

          <div className="lg:col-span-7">
            {loading && !activeEntry && (
              <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-10 text-center text-sm text-slate-300">
                Running OpenStreetMap scan, NumPy Ridge ML, Hybrid pgvector RAG & LangGraph Critic...
              </div>
            )}
            {activeEntry && (
              <SiteAnalysisPanel
                activeEntry={activeEntry}
                allEntries={entries}
                onSelectSlot={(s) => setActiveSlot(s)}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060b16] p-8 text-center text-sm text-slate-400">
          Loading FlowLens UrbanTwin...
        </div>
      }
    >
      <UrbanTwinHomeInner />
    </Suspense>
  );
}
