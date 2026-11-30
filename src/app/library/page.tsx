"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, Clock, ExternalLink, Library, Search, UserCheck } from "lucide-react";
import { usePi } from "@/components/PiProvider";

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

const ROLE_FILTERS = [
  { id: "all", label: "All" },
  { id: "whatsapp_seller", label: "Seller" },
  { id: "freelancer", label: "Freelancer" },
  { id: "creator", label: "Creator" },
  { id: "student", label: "Student" },
  { id: "local_ops", label: "Local Ops" },
];

export default function LibraryPage() {
  const { user, connecting, connectPi } = usePi();
  const [items, setItems] = useState<BlueprintCard[]>([]);
  const [roleFilter, setRoleFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [voteNotice, setVoteNotice] = useState<string | null>(null);

  const loadBlueprints = useCallback(async (role: string, q: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ role, query: q, limit: "12" });
      const res = await fetch(`/api/py/library?${params.toString()}`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.blueprints)) {
        setItems(data.blueprints);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBlueprints(roleFilter, query);
  }, [roleFilter, loadBlueprints]);

  const handleUpvote = async (auditId: number) => {
    setVoteNotice(null);
    const res = await fetch(`/api/py/audits/${auditId}/upvote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user?.id ?? null }),
    });
    const json = await res.json();
    if (json.already_voted) {
      setVoteNotice("You already upvoted this blueprint.");
      return;
    }
    if (json.ok) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === auditId ? { ...item, upvotes: json.upvotes } : item
        )
      );
    }
  };

  return (
    <main className="min-h-screen max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-amber-400 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to 3-Tap Auditor
        </Link>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Library className="w-4 h-4 text-amber-400" />
            Community Blueprints
          </span>
          <button
            type="button"
            disabled={connecting}
            onClick={() => void connectPi()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>{user ? `@${user.username}` : "Connect Pi"}</span>
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <h1 className="text-2xl font-bold text-white">
          Community Automation Library
        </h1>
        <p className="text-sm text-slate-400">
          Browse verified workflow blueprints, upvote helpful templates, or load
          any blueprint straight into your workspace.
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {ROLE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setRoleFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                roleFilter === f.id
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadBlueprints(roleFilter, query);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search blueprints (e.g. WhatsApp, student, freelancer)..."
              className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
          >
            Search
          </button>
        </form>

        {voteNotice && (
          <p className="text-xs text-amber-300">{voteNotice}</p>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-slate-400">Loading blueprints...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 text-center space-y-3">
          <p className="text-sm text-slate-300">
            No blueprints matched that filter.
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
              className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>@{item.author_username}</span>
                  <span>Readiness: {item.readiness_score}/100</span>
                </div>
                <h2 className="font-semibold text-white">{item.title}</h2>
                <div className="flex items-center gap-3 text-xs text-emerald-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {item.hours_saved_weekly}h/wk saved
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => void handleUpvote(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-amber-400" />
                  <span>{item.upvotes}</span>
                </button>
                <Link
                  href={`/?load_audit=${item.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300"
                >
                  <span>Load Blueprint</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
