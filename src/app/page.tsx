"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Workflow,
  ShieldCheck,
  Sparkles,
  FileJson2,
  Server,
  Database,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

type HealthResponse = {
  status: string;
  app: string;
  backend: string;
  database: {
    configured: boolean;
    connected: boolean;
    detail: string;
  };
};

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/py/health")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<HealthResponse>;
      })
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Backend offline");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen flex flex-col justify-between px-4 py-10 sm:px-6 lg:px-8 max-w-4xl mx-auto">
      <header className="flex items-center justify-between border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
            <Workflow className="w-5 h-5" />
          </div>
          <span className="font-semibold tracking-tight text-lg text-white">
            FlowLens AI
          </span>
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
          MCP-First • Live Setup
        </span>
      </header>

      <section className="my-12 text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900 border border-slate-700/80 text-xs text-slate-300">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>Built for Pi Next • Next.js + FastAPI + MCP on Vercel</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
          Welcome to{" "}
          <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">
            FlowLens AI
          </span>
        </h1>

        <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
          Turn messy daily routines into safe, ready-to-run automation
          blueprints in 3 taps. Spot manual bottlenecks, enforce human-in-the-loop
          safety gates, and export AI prompts, sheet schemas, and workflow JSON.
        </p>

        <div className="max-w-lg mx-auto rounded-2xl bg-slate-900/80 border border-slate-800 p-4 text-left space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-400 uppercase tracking-wider font-semibold">
            <span>System Connection Status</span>
            <span>Vercel Stack</span>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-slate-200">
              <Server className="w-4 h-4 text-sky-400" />
              Python FastAPI Backend
            </span>
            {loading ? (
              <span className="text-slate-400 text-xs">Checking...</span>
            ) : health ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" /> Online
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-400 text-xs font-medium">
                <AlertCircle className="w-4 h-4" /> {error ?? "Local Next.js only"}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-slate-200">
              <Database className="w-4 h-4 text-violet-400" />
              PostgreSQL (Neon Free DB)
            </span>
            {loading ? (
              <span className="text-slate-400 text-xs">Checking...</span>
            ) : health?.database.connected ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" /> Connected
              </span>
            ) : health?.database.configured ? (
              <span className="text-rose-400 text-xs">Connection Error</span>
            ) : (
              <span className="text-slate-400 text-xs">Pending DB Link</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 text-left">
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 space-y-2">
            <Workflow className="w-5 h-5 text-amber-400" />
            <h2 className="font-semibold text-white">3-Tap Bottleneck Audit</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Zero typing required on mobile—pick your role, painful tasks, and
              daily volume to calculate hours saved.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 space-y-2">
            <ShieldCheck className="w-5 h-5 text-sky-400" />
            <h2 className="font-semibold text-white">Safety Gate Classifier</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Separates safe full-automation steps from high-risk actions that
              always require human approval.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 space-y-2">
            <FileJson2 className="w-5 h-5 text-emerald-400" />
            <h2 className="font-semibold text-white">Blueprints &amp; MCP Tools</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Generates ready-to-use AI prompts, table schemas, and n8n-ready
              JSON backed by typed MCP tools.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <span>FlowLens AI • Pi Next Hackathon 2026</span>
        <Link href="/privacy" className="hover:text-slate-300 underline">
          Privacy Policy
        </Link>
      </footer>
    </main>
  );
}
