"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type LibraryTripItem = {
  id: number;
  city: string;
  country: string;
  title: string;
  days: number;
  interests: string[];
  readiness_score: number;
  total_distance_km: number;
  upvotes: number;
  author_username?: string;
  trip_data?: {
    overview?: string;
    stops?: Array<{ name: string; photo_url?: string | null }>;
  };
};

export default function CommunityLibraryPage() {
  const [items, setItems] = useState<LibraryTripItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [upvotingId, setUpvotingId] = useState<number | null>(null);

  const loadLibrary = async (q = "") => {
    setLoading(true);
    try {
      const res = await fetch(`/api/py/library?q=${encodeURIComponent(q)}&limit=18`);
      const json = await res.json();
      if (json?.ok) {
        setItems(json.items || []);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLibrary("");
  }, []);

  const handleUpvote = async (tripId: number) => {
    setUpvotingId(tripId);
    try {
      const res = await fetch(`/api/py/trips/${tripId}/upvote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (json?.ok) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === tripId ? { ...item, upvotes: json.upvotes ?? item.upvotes + 1 } : item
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
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-sky-500 text-sm font-black text-slate-950">
              FL
            </div>
            <div>
              <div className="text-sm font-bold text-white">FlowLens AI</div>
              <div className="text-[11px] text-slate-400">3D Community Route Library</div>
            </div>
          </Link>

          <Link
            href="/"
            className="rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
          >
            New 3D Exploration
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Community 3D City Routes
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Browse spatially verified routes and launch any city straight into the interactive 3D map.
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
              placeholder="Search city or landmark..."
              className="w-56 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-sky-300 hover:border-sky-500"
            >
              Search
            </button>
          </form>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            Loading verified 3D city flows...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            No matching public routes yet. Explore a new city and click Publish 3D Route.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const coverPhoto = item.trip_data?.stops?.find((s) => s.photo_url)?.photo_url;
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 shadow-lg"
                >
                  <div>
                    <div className="relative h-40 bg-slate-950">
                      {coverPhoto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverPhoto}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-gradient-to-br from-slate-900 to-sky-950 text-xs font-semibold text-sky-300">
                          {item.city}, {item.country}
                        </div>
                      )}
                      <span className="absolute left-3 top-3 rounded-full bg-slate-950/90 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                        Score {item.readiness_score}/100
                      </span>
                    </div>

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>
                          {item.city}, {item.country}
                        </span>
                        <span>
                          {item.days}d · {item.total_distance_km} km
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-white line-clamp-2">{item.title}</h2>
                      {item.trip_data?.overview && (
                        <p className="text-xs text-slate-400 line-clamp-2">
                          {item.trip_data.overview}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/75 px-4 py-3">
                    <button
                      type="button"
                      disabled={upvotingId === item.id}
                      onClick={() => void handleUpvote(item.id)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
                    >
                      Upvote ({item.upvotes})
                    </button>
                    <Link
                      href={`/?load_trip=${item.id}`}
                      className="rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                    >
                      Fly in 3D →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
