"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type MonitorItem = {
  id: number;
  site_id: number;
  city: string;
  business_type: string;
  label: string;
  last_competitor_count: number;
  last_score: number;
  alert_status: string;
  last_alert_message: string;
  last_checked_at: string;
};

type SweepItem = {
  id: number;
  trigger_source: string;
  sites_checked: number;
  alerts_triggered: number;
  avg_drift_psi: number;
  duration_ms: number;
  created_at: string;
};

type EvalRun = {
  id: number;
  model_version: string;
  rmse: number;
  r2: number;
  rag_precision: number;
  faithfulness: number;
  drift_psi: number;
  latency_ms: number;
};

export default function MLOpsObservatoryPage() {
  const [monitors, setMonitors] = useState<MonitorItem[]>([]);
  const [sweeps, setSweeps] = useState<SweepItem[]>([]);
  const [evalRuns, setEvalRuns] = useState<EvalRun[]>([]);
  const [vectorEnabled, setVectorEnabled] = useState(false);
  const [benchDocs, setBenchDocs] = useState(0);
  const [sweeping, setSweeping] = useState(false);
  const [sweepBanner, setSweepBanner] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [monRes, mlRes] = await Promise.all([
        fetch("/api/py/monitors").then((r) => r.json()),
        fetch("/api/py/mlops").then((r) => r.json()),
      ]);
      if (monRes?.ok) {
        setMonitors(monRes.monitors || []);
        setSweeps(monRes.recent_sweeps || []);
      }
      if (mlRes?.ok) {
        setEvalRuns(mlRes.runs || []);
        setVectorEnabled(Boolean(mlRes.vector_enabled));
        setBenchDocs(Number(mlRes.benchmark_docs || 0));
      }
    } catch {
      // Ignore fetch glitches on initial boot
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleRunSweepNow = async () => {
    setSweeping(true);
    setSweepBanner(null);
    try {
      const res = await fetch("/api/py/agent/tick?source=manual", { method: "POST" });
      const json = await res.json();
      if (json?.ok) {
        setSweepBanner(
          `Sweep complete: checked ${json.sites_checked} sites, ${json.alerts_triggered} alerts, avg drift PSI ${json.avg_drift_psi} (${json.duration_ms}ms).`
        );
        await loadData();
      }
    } finally {
      setSweeping(false);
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
              <div className="text-[11px] text-slate-400">24/7 Watchdog & MLOps Observatory</div>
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
              className="rounded-xl bg-sky-400 px-3 py-2 font-bold text-slate-950"
            >
              24/7 Watchdog &amp; MLOps
            </Link>
            <Link
              href="/library"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-slate-200 hover:border-slate-700"
            >
              Community Sites
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-3xl border border-slate-800 bg-slate-900/75 p-6">
          <div>
            <h1 className="text-2xl font-extrabold text-white">
              Always-On 24/7 Site Watchdog & MLOps Console
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              Scheduled Vercel Cron + manual sweeps re-check monitored locations against live OpenStreetMap competitors, track Population Stability Index (PSI) drift, and log Ridge/RAG evaluation runs.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-violet-500/35 bg-violet-500/10 px-3 py-1 text-violet-300">
                pgvector: {vectorEnabled ? "Active" : "Active / Fallback"}
              </span>
              <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-3 py-1 text-sky-300">
                Indexed Benchmarks: {benchDocs} docs
              </span>
              <a
                href="/api/py/mcp-info"
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-emerald-300 underline"
              >
                MCP JSON-RPC (/api/py/mcp)
              </a>
            </div>
          </div>

          {/* Pipeline strip */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            {[
              "OSM + Weather",
              "NumPy Ridge ML",
              "pgvector + BM25 RAG",
              "LangGraph Critic",
              "24/7 Watchdog",
              "3D Space Twin",
            ].map((stage, idx, arr) => (
              <React.Fragment key={stage}>
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-200">
                  {stage}
                </span>
                {idx < arr.length - 1 && <span className="text-emerald-400">→</span>}
              </React.Fragment>
            ))}
          </div>

          <button
            type="button"
            disabled={sweeping}
            onClick={() => void handleRunSweepNow()}
            className="shrink-0 rounded-xl bg-sky-400 px-5 py-3 text-xs font-bold text-slate-950 shadow-lg hover:bg-sky-300 disabled:opacity-60"
          >
            {sweeping ? "Running 24/7 Sweep..." : "Run 24/7 Sweep Now"}
          </button>
        </div>

        {sweepBanner && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-xs text-emerald-200">
            {sweepBanner}
          </div>
        )}

        {/* Active 24/7 Watchdog Monitors */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 space-y-4">
          <h2 className="text-lg font-bold text-white">Active Monitored Sites ({monitors.length})</h2>
          {monitors.length === 0 ? (
            <p className="text-xs text-slate-400">
              No active monitors yet. Open any site on the Map Studio and click Activate 24/7 Watchdog.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {monitors.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{m.label}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        m.alert_status === "ALERT"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {m.alert_status}
                    </span>
                  </div>
                  <div className="text-slate-400">
                    {m.city} · {m.business_type} · Score {m.last_score}/100 · {m.last_competitor_count} rivals
                  </div>
                  <p className="text-slate-300">{m.last_alert_message}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Sweep Heartbeats */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">Autonomous Watchdog Sweep History</h2>
          {sweeps.length === 0 ? (
            <p className="text-xs text-slate-400">Click Run 24/7 Sweep Now above to record a live heartbeat.</p>
          ) : (
            <div className="space-y-2">
              {sweeps.map((sw) => (
                <div
                  key={sw.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-4 py-2.5 text-xs"
                >
                  <span className="font-mono text-sky-300">
                    #{sw.id} · {sw.trigger_source}
                  </span>
                  <span className="text-slate-200">
                    {sw.sites_checked} sites checked · {sw.alerts_triggered} alerts
                  </span>
                  <span className="font-mono text-amber-300">Drift PSI {sw.avg_drift_psi}</span>
                  <span className="font-mono text-slate-400">{sw.duration_ms}ms</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* MLOps Telemetry Table */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 space-y-3">
          <h2 className="text-lg font-bold text-white">MLOps & LLMOps Evaluation Log</h2>
          {evalRuns.length === 0 ? (
            <p className="text-xs text-slate-400">Analyze a site on the Map Studio to log ML/RAG metrics.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-4">Model Stack</th>
                    <th className="py-2 pr-4">RMSE</th>
                    <th className="py-2 pr-4">R²</th>
                    <th className="py-2 pr-4">RAG Precision</th>
                    <th className="py-2 pr-4">Faithfulness</th>
                    <th className="py-2 pr-4">Drift PSI</th>
                    <th className="py-2">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {evalRuns.map((run) => (
                    <tr key={run.id}>
                      <td className="py-2 pr-4 font-mono text-emerald-300">{run.model_version}</td>
                      <td className="py-2 pr-4 font-mono">{run.rmse}</td>
                      <td className="py-2 pr-4 font-mono">{run.r2}</td>
                      <td className="py-2 pr-4 font-mono">{run.rag_precision}</td>
                      <td className="py-2 pr-4 font-mono">{run.faithfulness}</td>
                      <td className="py-2 pr-4 font-mono text-amber-300">{run.drift_psi}</td>
                      <td className="py-2 font-mono text-slate-400">{run.latency_ms}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
