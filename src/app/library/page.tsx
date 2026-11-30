"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Library, Sparkles } from "lucide-react";

type BlueprintCard = {
  id: number;
  role: string;
  title: string;
  readiness_score: number;
  hours_saved_weekly: number;
  upvotes: number;
  author_username: string;
  created_at: string;
};

export default function LibraryPage() {
  const [items, setItems] = useState<BlueprintCard[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/py/library")
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.blueprints)) {
          setItems(data.blueprints);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="min-h-screen max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-amber-400 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to 3-Tap Auditor
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
          <Library className="w-4 h-4 text-amber-400" />
          Community Blueprints
        </span>
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-white">
          Community Automation Library
        </h1>
        <p className="text-sm text-slate-400">
          Public workflow blueprints shared by verified Pioneers. (Pi Auth
          publishing &amp; upvoting coming next!)
        </p>
      </div>

      {loading ? (
        <div className="text-sm text-slate-400">Loading blueprints...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 text-center space-y-3">
          <Sparkles className="w-6 h-6 text-amber-400 mx-auto" />
          <p className="text-sm text-slate-300">
            No public community blueprints published yet.
          </p>
          <Link
            href="/"
            className="inline-block px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs"
          >
            Run a 3-Tap Audit Now
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 space-y-2"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>@{item.author_username}</span>
                <span>Score: {item.readiness_score}/100</span>
              </div>
              <h2 className="font-semibold text-white">{item.title}</h2>
              <div className="flex items-center gap-3 text-xs text-emerald-400">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {item.hours_saved_weekly}h/wk saved
                </span>
                <span className="text-slate-400">▲ {item.upvotes}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
