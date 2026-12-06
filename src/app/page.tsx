"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import TripResults, { type TripResult } from "@/components/TripResults";
import { usePi } from "@/components/PiProvider";

type ShowcaseCity = {
  id: string;
  label: string;
  city: string;
  country: string;
  days: number;
  interests: string[];
  subtitle: string;
  badge: string;
};

const FALLBACK_SHOWCASE: ShowcaseCity[] = [
  {
    id: "jaipur-heritage",
    label: "Jaipur in 3D",
    city: "Jaipur",
    country: "India",
    days: 2,
    interests: ["Culture & Landmarks", "Food & Cafes", "Hidden Gems"],
    subtitle: "Pink City forts, stepwells & bazaar chai route",
    badge: "Heritage Flow",
  },
  {
    id: "tokyo-skyline",
    label: "Tokyo Skyline",
    city: "Tokyo",
    country: "Japan",
    days: 2,
    interests: ["Nightlife & Streets", "Food & Cafes", "Nature & Views"],
    subtitle: "Shrines, neon alleys & rooftop observation flow",
    badge: "Urban Lens",
  },
  {
    id: "dubai-creek",
    label: "Dubai Creek & Frame",
    city: "Dubai",
    country: "UAE",
    days: 2,
    interests: ["Culture & Landmarks", "Nature & Views", "Nightlife & Streets"],
    subtitle: "Old creek abra boats, souks & modern skyline",
    badge: "Contrast Tour",
  },
  {
    id: "paris-seine",
    label: "Paris Left Bank",
    city: "Paris",
    country: "France",
    days: 2,
    interests: ["Museums & Art", "Food & Cafes", "Culture & Landmarks"],
    subtitle: "Riverside museums, bookshops & cafe terraces",
    badge: "Art Walk",
  },
];

const FALLBACK_INTERESTS = [
  "Culture & Landmarks",
  "Food & Cafes",
  "Nature & Views",
  "Museums & Art",
  "Nightlife & Streets",
  "Hidden Gems",
];

function HomePlannerInner() {
  const searchParams = useSearchParams();
  const { user, sdkLoaded, connecting, connectPi } = usePi();

  const [showcaseCities, setShowcaseCities] = useState<ShowcaseCity[]>(FALLBACK_SHOWCASE);
  const [interestOptions, setInterestOptions] = useState<string[]>(FALLBACK_INTERESTS);

  const [destination, setDestination] = useState("Jaipur");
  const [days, setDays] = useState(2);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([
    "Culture & Landmarks",
    "Food & Cafes",
  ]);
  const [pace, setPace] = useState("balanced");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recoveryHint, setRecoveryHint] = useState<string | null>(null);
  const [trip, setTrip] = useState<TripResult | null>(null);

  // Load presets + optional ?load_trip=ID from community library
  useEffect(() => {
    fetch("/api/py/presets")
      .then((res) => res.json())
      .then((data) => {
        if (data?.showcase_cities?.length) setShowcaseCities(data.showcase_cities);
        if (data?.interests?.length) setInterestOptions(data.interests);
      })
      .catch(() => {});

    const loadId = searchParams.get("load_trip");
    if (loadId) {
      setLoading(true);
      fetch(`/api/py/trips/${loadId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data?.ok && data?.trip?.trip_data) {
            const loaded: TripResult = {
              trip_id: data.trip.id,
              is_public: data.trip.is_public,
              ...data.trip.trip_data,
            };
            setTrip(loaded);
            setDestination(loaded.city);
            setDays(loaded.days);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      // Load starter Jaipur route immediately so first-time visitors see live 3D buildings right away
      fetch("/api/py/library?limit=1")
        .then((res) => res.json())
        .then((data) => {
          const first = data?.items?.[0];
          if (first?.trip_data) {
            setTrip({
              trip_id: first.id,
              is_public: true,
              ...first.trip_data,
            });
          }
        })
        .catch(() => {});
    }
  }, [searchParams]);

  const toggleInterest = (interest: string) => {
    setSelectedInterests((prev) => {
      if (prev.includes(interest)) {
        return prev.length > 1 ? prev.filter((item) => item !== interest) : prev;
      }
      return prev.length >= 4 ? [...prev.slice(1), interest] : [...prev, interest];
    });
  };

  const runExplore = async (opts?: {
    city?: string;
    tripDays?: number;
    interests?: string[];
  }) => {
    const targetCity = (opts?.city ?? destination).trim();
    const targetDays = opts?.tripDays ?? days;
    const targetInterests = opts?.interests ?? selectedInterests;

    if (!targetCity) {
      setErrorMsg("Enter a destination city to generate a 3D city flow.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setRecoveryHint(null);
    try {
      const res = await fetch("/api/py/explore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: targetCity,
          days: targetDays,
          interests: targetInterests,
          pace,
          user_id: user?.id ?? null,
          publish: false,
        }),
      });
      const rawText = await res.text();
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        setErrorMsg("The planner timed out on first request — click Explore City in 3D again (city data is cached).");
        return;
      }
      if (!res.ok || !json.ok) {
        setErrorMsg(
          String(json?.message || json?.detail || "Could not build 3D city route.")
        );
        if (json?.recovery_hint) setRecoveryHint(String(json.recovery_hint));
        return;
      }
      setTrip(json as unknown as TripResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error during MCP planning.");
    } finally {
      setLoading(false);
    }
  };

  const handlePresetClick = (preset: ShowcaseCity) => {
    setDestination(preset.city);
    setDays(preset.days);
    setSelectedInterests(preset.interests);
    void runExplore({
      city: preset.city,
      tripDays: preset.days,
      interests: preset.interests,
    });
  };

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060b16]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-sky-500 text-sm font-black text-slate-950">
              FL
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">FlowLens AI</div>
              <div className="text-[11px] text-slate-400">3D Visual Travel Lens · MCP</div>
            </div>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3 text-xs font-medium">
            <Link
              href="/library"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-200 transition hover:border-slate-700"
            >
              3D Community Routes
            </Link>
            <Link
              href="/privacy"
              className="hidden sm:inline-flex rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-400 hover:text-slate-200"
            >
              Privacy
            </Link>
            <button
              type="button"
              disabled={connecting}
              onClick={() => void connectPi()}
              className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 font-semibold text-amber-300 transition hover:bg-amber-500/25"
            >
              {user
                ? `@${user.username}`
                : sdkLoaded
                ? connecting
                  ? "Connecting..."
                  : "Connect Pi"
                : "Testnet Preview"}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        {/* Hero & Zero-Friction Destination Form */}
        <section className="rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-900/90 to-slate-950/95 p-5 sm:p-8 shadow-2xl space-y-6">
          <div className="max-w-3xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <span>Autonomous Gemini + MCP Travel Architect</span>
              <span>·</span>
              <span>Live 3D Map + Real Photos</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              See any city&apos;s flow in <span className="text-emerald-400">interactive 3D</span>{" "}
              before you go.
            </h1>
            <p className="text-sm text-slate-300">
              Type a city or tap a showcase route. FlowLens runs real MCP tools for Open-Meteo geocoding & weather, Wikipedia photos, OpenStreetMap POIs, and deterministic spatial guardrails—then flies you stop-by-stop across 3D buildings.
            </p>
          </div>

          {/* 1-Tap Showcase City Chips */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              1-Tap 3D Showcase Flows
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {showcaseCities.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={loading}
                  onClick={() => handlePresetClick(preset)}
                  className="group rounded-2xl border border-slate-800 bg-slate-950/85 p-3.5 text-left transition hover:border-emerald-400/60 hover:bg-slate-900 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white group-hover:text-emerald-300">
                      {preset.label}
                    </span>
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                      {preset.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 line-clamp-2">{preset.subtitle}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Custom City Explorer Form */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 sm:p-5 space-y-4">
            <div className="grid gap-3 md:grid-cols-12">
              <div className="md:col-span-6">
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Destination City
                </label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g., Jaipur, Agra, Kyoto, Barcelona, Singapore..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Trip Length
                </label>
                <select
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  {[1, 2, 3, 4, 5].map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? "Day" : "Days"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Travel Pace
                </label>
                <select
                  value={pace}
                  onChange={(e) => setPace(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="relaxed">Relaxed Flow</option>
                  <option value="balanced">Balanced Highlights</option>
                  <option value="packed">Full Explorer</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Lens Interests:</span>
                {interestOptions.map((item) => {
                  const active = selectedInterests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleInterest(item)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
                          : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void runExplore()}
                className="shrink-0 rounded-xl bg-gradient-to-r from-emerald-400 to-sky-400 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-60"
              >
                {loading ? "Running MCP Agents..." : "Explore City in 3D"}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
              <div className="font-semibold">{errorMsg}</div>
              {recoveryHint && <div className="mt-1 text-xs text-rose-300">{recoveryHint}</div>}
            </div>
          )}
        </section>

        {/* Active 3D Trip Results */}
        {loading && !trip && (
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-300">
            Resolving live city coordinates, Wikipedia photography, and Open-Meteo weather via MCP...
          </div>
        )}

        {trip && <TripResults trip={trip} />}
      </main>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060b16] p-8 text-center text-sm text-slate-400">
          Loading FlowLens 3D City Explorer...
        </div>
      }
    >
      <HomePlannerInner />
    </Suspense>
  );
}
