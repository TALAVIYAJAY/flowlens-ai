"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type LibrarySiteItem = {
  id: number;
  city: string;
  country: string;
  business_type: string;
  label: string;
  viability_score: number;
  saturation_pct: number;
  break_even_months: number;
  cluster_label: string;
  upvotes: number;
  analysis_data?: {
    strategy?: { executive_verdict?: string };
  };
};

export default function CommunitySitesPage() {
  const [items, setItems] = useState<LibrarySiteItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LibrarySiteItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [upvotingId, setUpvotingId] = useState<number | null>(null);

  const loadLibrary = async (q = "") => {
    setLoading(true);
    try {
      const [libRes, lbRes] = await Promise.all([
        fetch(`/api/py/library?q=${encodeURIComponent(q)}&limit=18`).then((r) => r.json()),
        fetch("/api/py/demand-leaderboard?limit=4").then((r) => r.json()),
      ]);
      if (libRes?.ok) setItems(libRes.items || []);
      if (lbRes?.ok) setLeaderboard(lbRes.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLibrary("");
  }, []);

  const handleUpvote = async (siteId: number) => {
    setUpvotingId(siteId);
    try {
      const res = await fetch(`/api/py/sites/${siteId}/upvote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (json?.ok) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === siteId ? { ...item, upvotes: json.upvotes ?? item.upvotes + 1 } : item
          )
        );
      }
    } finally {
      setUpvotingId(null);
    }
  };

  return (
    <main className="min-h-screen bg-[#060b16] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#060b16]/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/icon.png"
              alt="FlowLens UrbanTwin"
              className="h-9 w-9 rounded-xl border border-slate-800 object-cover"
            />
            <div>
              <div className="text-sm font-bold text-white">FlowLens UrbanTwin</div>
              <div className="text-[11px] text-slate-400">Community Site Feasibility Library</div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <Link
              href="/"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-200 hover:border-slate-700"
            >
              Map Studio
            </Link>
            <Link
              href="/studio"
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              3D Space Twin
            </Link>
            <Link
              href="/mlops"
              className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-sky-300 hover:bg-sky-500/20"
            >
              24/7 Watchdog &amp; MLOps
            </Link>
            <Link
              href="/library"
              className="rounded-xl bg-emerald-400 px-3 py-2 font-bold text-slate-950"
            >
              Community Sites
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {leaderboard.length > 0 && (
          <section className="rounded-3xl border border-amber-500/35 bg-gradient-to-r from-amber-950/30 via-slate-900/90 to-emerald-950/25 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
                Top Pioneer Demand Leaderboard
              </h2>
              <span className="text-[11px] text-slate-400">
                Most-requested Pi business spots
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {leaderboard.map((spot, idx) => (
                <div
                  key={spot.id}
                  className="rounded-2xl border border-slate-800 bg-slate-950/90 p-3 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-black text-amber-300">#{idx + 1}</span>
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {spot.viability_score}/100
                    </span>
                  </div>
                  <div className="text-xs font-bold text-white truncate">{spot.label}</div>
                  <div className="text-[11px] text-slate-400">
                    {spot.city} · {spot.upvotes || 0} demand vote{(spot.upvotes || 0) === 1 ? "" : "s"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Community Business Feasibility Dossiers
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Verified neighborhood analyses scored with NumPy Ridge ML + Hybrid pgvector RAG.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadLibrary(query);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city or business..."
              className="w-56 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-sky-300"
            >
              Search
            </button>
          </form>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            Loading site dossiers...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            No matching site dossiers found.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-300">
                      Score {item.viability_score}/100
                    </span>
                    <span className="text-slate-400">{item.cluster_label}</span>
                  </div>
                  <h2 className="text-base font-bold text-white">{item.label}</h2>
                  <div className="text-xs text-sky-400">
                    {item.city}, {item.country} · Sat {item.saturation_pct}% · {item.break_even_months} mo BE
                  </div>
                  {item.analysis_data?.strategy?.executive_verdict && (
                    <p className="text-xs text-slate-300 line-clamp-3">
                      {item.analysis_data.strategy.executive_verdict}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    disabled={upvotingId === item.id}
                    onClick={() => void handleUpvote(item.id)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
                  >
                    Upvote ({item.upvotes})
                  </button>
                  <Link
                    href={`/?load_site=${item.id}`}
                    className="rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                  >
                    Inspect on Map →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
