"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePi } from "@/components/PiProvider";
import MonteCarloSimulator from "@/components/MonteCarloSimulator";
import PitchDossierModal from "@/components/PitchDossierModal";

export type FeatureContribution = {
  feature: string;
  value: string;
  impact_pts: number;
  direction: "positive" | "negative" | "neutral";
};

export type NearbyPlace = {
  name: string;
  kind: string;
  role: "competitor" | "demand_anchor";
  distance_m: number;
  latitude: number;
  longitude: number;
};

export type SiteAnalysisResult = {
  site_id?: number | null;
  is_public?: boolean;
  city: string;
  country: string;
  business_type: string;
  business_label: string;
  label: string;
  latitude: number;
  longitude: number;
  spatial_metrics: {
    competitor_count: number;
    nearest_competitor_m: number;
    demand_anchor_count: number;
    transit_count: number;
    rain_probability_avg: number;
    temp_max_c: number;
    nearby_places: NearbyPlace[];
  };
  ml_scoring: {
    viability_score: number;
    saturation_pct: number;
    break_even_months: number;
    cluster_label: string;
    rmse: number;
    r2: number;
    drift_psi: number;
    feature_contributions: FeatureContribution[];
    guardrail_status: "CLEAR" | "CAUTION" | "HUMAN_CHECK";
    guardrail_notes: string[];
  };
  benchmarks: Array<{
    slug: string;
    title: string;
    content: string;
    cosine_sim?: number;
    rrf_score?: number;
  }>;
  rag_precision: number;
  faithfulness: number;
  strategy: {
    executive_verdict?: string;
    positioning_wedge?: string;
    action_checklist?: string[];
    cited_benchmarks?: string[];
  };
  planner_model: string;
  node_trace: Array<{
    node: string;
    status: string;
    duration_ms: number;
    summary: string;
  }>;
  n8n_workflow?: Record<string, unknown>;
};

export type CandidateSlotEntry = {
  slot: number;
  result: SiteAnalysisResult;
};

export default function SiteAnalysisPanel({
  activeEntry,
  allEntries,
  onSelectSlot,
}: {
  activeEntry: CandidateSlotEntry;
  allEntries: CandidateSlotEntry[];
  onSelectSlot: (slot: number) => void;
}) {
  const { user, sdkLoaded, payForProPack } = usePi();
  const site = activeEntry.result;
  const ml = site.ml_scoring;
  const sp = site.spatial_metrics;

  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(Boolean(site.is_public));
  const [monitoring, setMonitoring] = useState(false);
  const [monitorMsg, setMonitorMsg] = useState<string | null>(null);
  const [piMsg, setPiMsg] = useState<string | null>(null);
  const [proUnlocked, setProUnlocked] = useState(false);
  const [showPitch, setShowPitch] = useState(false);
  const [demandCount, setDemandCount] = useState<number>(0);
  const [demanding, setDemanding] = useState(false);

  const handleDemandVote = async () => {
    if (!site.site_id) {
      setPiMsg("Analyze with live DB persistence to vote demand on this street.");
      return;
    }
    setDemanding(true);
    try {
      if (!published) {
        await fetch(`/api/py/sites/${site.site_id}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: user?.id ?? null }),
        });
        setPublished(true);
      }
      const res = await fetch(`/api/py/sites/${site.site_id}/upvote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user?.id ?? null }),
      });
      const json = await res.json();
      if (json?.ok) {
        const nextVotes = Number(json.upvotes ?? demandCount + 1);
        setDemandCount(nextVotes);
        setPiMsg(`Recorded! ${nextVotes} Pioneer demand vote(s) for ${site.label}.`);
      }
    } finally {
      setDemanding(false);
    }
  };

  const handlePublish = async () => {
    if (!site.site_id) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/py/sites/${site.site_id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user?.id ?? null }),
      });
      if (res.ok) setPublished(true);
    } finally {
      setPublishing(false);
    }
  };

  const handleActivateWatchdog = async () => {
    if (!site.site_id) {
      setMonitorMsg("Run live database persistence to save Watchdog monitors.");
      return;
    }
    setMonitoring(true);
    setMonitorMsg(null);
    try {
      const res = await fetch("/api/py/monitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          site_id: site.site_id,
          user_id: user?.id ?? null,
          last_competitor_count: sp.competitor_count,
          last_score: ml.viability_score,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setMonitorMsg("24/7 Watchdog Activated! Tracking nearby competitors & weather shifts.");
      } else {
        setMonitorMsg("Could not register monitor.");
      }
    } finally {
      setMonitoring(false);
    }
  };

  const handleDownloadN8n = () => {
    const payload = site.n8n_workflow || {};
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `urbantwin-${site.city.toLowerCase()}-${site.business_type}.n8n.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadReport = () => {
    const md = [
      `# FlowLens UrbanTwin — Site Feasibility Dossier`,
      ``,
      `- **Target Site:** ${site.label} (${site.city}, ${site.country})`,
      `- **Coordinates:** ${site.latitude.toFixed(4)}, ${site.longitude.toFixed(4)}`,
      `- **Business Concept:** ${site.business_label}`,
      `- **ML Viability Score:** **${ml.viability_score}/100** (${ml.cluster_label})`,
      `- **Saturation:** ${ml.saturation_pct}% (${sp.competitor_count} competitors within 1.2km)`,
      `- **Estimated Break-Even:** ${ml.break_even_months} months`,
      `- **Ridge Model Metrics:** R² ${ml.r2} · RMSE ${ml.rmse} · PSI ${ml.drift_psi}`,
      `- **RAG Grounding:** ${Math.round(site.faithfulness * 100)}% (Precision ${site.rag_precision})`,
      ``,
      `## Strategy & Positioning`,
      `${site.strategy.executive_verdict || ""}`,
      ``,
      `Generated by FlowLens UrbanTwin (https://flowlens-urbantwin.vercel.app)`,
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `urbantwin-dossier-${site.city.toLowerCase().replace(/\s+/g, "-")}-${site.business_type}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const badgeClass =
    ml.guardrail_status === "CAUTION"
      ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";

  return (
    <div className="space-y-5">
      {/* Multi-Spot Comparison Matrix when 2+ spots pinned */}
      {allEntries.length > 1 && (
        <div className="rounded-2xl border border-indigo-500/35 bg-slate-900/90 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-indigo-300">
              Side-by-Side Site Comparison Matrix ({allEntries.length}/3 Spots)
            </span>
            <span className="text-slate-400">Click row to inspect full ML trace</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {allEntries.map((entry) => {
              const isBest =
                entry.result.ml_scoring.viability_score ===
                Math.max(...allEntries.map((e) => e.result.ml_scoring.viability_score));
              const isSelected = entry.slot === activeEntry.slot;
              return (
                <button
                  key={entry.slot}
                  type="button"
                  onClick={() => onSelectSlot(entry.slot)}
                  className={`rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? "border-emerald-400 bg-emerald-500/10"
                      : "border-slate-800 bg-slate-950 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Pin P{entry.slot}</span>
                    {isBest && (
                      <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                        WINNER
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-lg font-extrabold text-emerald-300">
                    {entry.result.ml_scoring.viability_score}/100
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Sat {entry.result.ml_scoring.saturation_pct}% · {entry.result.ml_scoring.break_even_months} mo BE
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main ML & Spatial Scorecard */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-300">
                Pin P{activeEntry.slot} · {site.business_label}
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${badgeClass}`}>
                {ml.guardrail_status}
              </span>
            </div>
            <h2 className="mt-2 text-xl sm:text-2xl font-bold text-white">{site.label}</h2>
            <p className="text-xs text-slate-400">
              {site.city}, {site.country} · {site.latitude.toFixed(4)}, {site.longitude.toFixed(4)}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/35 bg-slate-950 px-4 py-2.5 text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">ML Viability</div>
            <div className="text-2xl font-black text-emerald-400">{ml.viability_score}/100</div>
            <div className="text-[10px] text-sky-300">{ml.cluster_label}</div>
          </div>
        </div>

        {/* 4 Quant Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase text-slate-400">Saturation</div>
            <div className="text-base font-bold text-amber-300">{ml.saturation_pct}%</div>
            <div className="text-[10px] text-slate-500">{sp.competitor_count} rivals (1.2km)</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase text-slate-400">Est. Break-Even</div>
            <div className="text-base font-bold text-white">{ml.break_even_months} mo</div>
            <div className="text-[10px] text-slate-500">{sp.demand_anchor_count} demand anchors</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase text-slate-400">Ridge Model</div>
            <div className="text-base font-bold text-sky-300">R² {ml.r2}</div>
            <div className="text-[10px] text-slate-500">RMSE {ml.rmse} · PSI {ml.drift_psi}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase text-slate-400">RAG Grounding</div>
            <div className="text-base font-bold text-emerald-300">
              {Math.round(site.faithfulness * 100)}%
            </div>
            <div className="text-[10px] text-slate-500">Precision {site.rag_precision}</div>
          </div>
        </div>

        {/* ML Feature Attribution Bars */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 space-y-2.5">
          <div className="text-xs font-bold text-slate-200">
            NumPy Ridge Feature Attribution (Why This Score?)
          </div>
          <div className="space-y-2">
            {ml.feature_contributions.map((fc) => {
              const barPct = Math.min(100, Math.abs(fc.impact_pts) * 4.5);
              return (
                <div key={fc.feature} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">
                      {fc.feature} <span className="text-slate-500">({fc.value})</span>
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        fc.impact_pts > 0
                          ? "text-emerald-400"
                          : fc.impact_pts < 0
                          ? "text-amber-400"
                          : "text-slate-400"
                      }`}
                    >
                      {fc.impact_pts > 0 ? `+${fc.impact_pts}` : fc.impact_pts} pts
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        fc.impact_pts >= 0 ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                      style={{ width: `${Math.max(8, barPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* LangGraph Strategy + Hybrid RAG Evidence */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-sky-300">
              LangGraph Critic-Verified Launch Strategy
            </span>
            <span className="font-mono text-[11px] text-slate-400">{site.planner_model}</span>
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">{site.strategy.executive_verdict}</p>
          <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <span className="font-bold">Differentiation Wedge:</span> {site.strategy.positioning_wedge}
          </p>
          <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
            {(site.strategy.action_checklist || []).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
          <div className="pt-1 space-y-1">
            {ml.guardrail_notes.map((note) => (
              <div key={note} className="text-[11px] text-amber-300/90">
                • {note}
              </div>
            ))}
          </div>
        </div>

        {/* Hybrid pgvector + BM25 Benchmark Citations */}
        {site.benchmarks?.length > 0 && (
          <div className="rounded-2xl border border-slate-800 bg-slate-950/85 p-4 space-y-2">
            <div className="text-xs font-bold text-violet-300">
              Hybrid Neon pgvector + BM25 Benchmark Citations (RRF)
            </div>
            <div className="space-y-2">
              {site.benchmarks.map((b) => (
                <div key={b.slug} className="rounded-xl border border-slate-800 bg-slate-900/75 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{b.title}</span>
                    <span className="font-mono text-[10px] text-violet-300">
                      cos {b.cosine_sim ?? 0.8} · rrf {b.rrf_score ?? 0.03}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{b.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LangGraph Node Telemetry Trace */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-1.5">
          <div className="text-xs font-bold text-slate-300">
            LangGraph Cyclic Execution Trace ({site.node_trace.length} steps)
          </div>
          {site.node_trace.map((step, idx) => (
            <div
              key={`${step.node}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-3 py-1.5 text-[11px]"
            >
              <span className="font-mono font-semibold text-emerald-300">{step.node}</span>
              <span className="text-slate-300">{step.summary}</span>
              <span className="font-mono text-slate-400">{step.duration_ms}ms</span>
            </div>
          ))}
        </div>

        {/* Monte Carlo 1,000-Trial Risk Simulator */}
        <MonteCarloSimulator
          businessType={site.business_type}
          viabilityScore={ml.viability_score}
          saturationPct={ml.saturation_pct}
          rainProbAvg={sp.rain_probability_avg ?? 15}
        />

        {/* Action Toolbar: 3D Twin + Watchdog + Demand + Pitch PDF + Report + n8n + Publish + Pi Checkout */}
        <div className="flex flex-wrap gap-2 pt-1">
          <Link
            href={`/studio?city=${encodeURIComponent(site.city)}&business=${encodeURIComponent(site.business_type)}&score=${ml.viability_score}&saturation=${ml.saturation_pct}&label=${encodeURIComponent(site.label)}`}
            className="rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-3.5 py-2 text-xs font-bold text-slate-950 shadow hover:brightness-110"
          >
            Design 3D Space Twin →
          </Link>
          <button
            type="button"
            disabled={demanding}
            onClick={() => void handleDemandVote()}
            className="rounded-xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
          >
            {demanding
              ? "Voting..."
              : demandCount > 0
              ? `Demand Pi Here (${demandCount})`
              : "Demand This Here (Pi)"}
          </button>
          <button
            type="button"
            onClick={() => setShowPitch(true)}
            className="rounded-xl border border-purple-500/45 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-200 hover:bg-purple-500/25"
          >
            Investor Pitch PDF
          </button>
          <button
            type="button"
            disabled={monitoring}
            onClick={() => void handleActivateWatchdog()}
            className="rounded-xl bg-sky-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
          >
            {monitoring ? "Activating..." : "Activate 24/7 Watchdog"}
          </button>
          <button
            type="button"
            onClick={handleDownloadReport}
            className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
          >
            Download Report (.md)
          </button>
          <button
            type="button"
            onClick={handleDownloadN8n}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
          >
            Export n8n JSON
          </button>
          <button
            type="button"
            disabled={publishing || published || !site.site_id}
            onClick={() => void handlePublish()}
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            {published ? "Published" : publishing ? "Publishing..." : "Publish to Library"}
          </button>
          <button
            type="button"
            disabled={proUnlocked}
            onClick={() =>
              void payForProPack(
                site.site_id || 1,
                () => setProUnlocked(true),
                (msg) => setPiMsg(msg)
              )
            }
            className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
          >
            {proUnlocked
              ? "Pro Bot Pack Unlocked (Pi)"
              : sdkLoaded
              ? process.env.NEXT_PUBLIC_PI_SANDBOX === "false"
                ? "Unlock Pro Pack (0.05 Pi)"
                : "Unlock Pro Pack (0.05 Test-Pi)"
              : "Pro Pack (0.05 Pi in Pi Browser)"}
          </button>
        </div>

        {monitorMsg && (
          <div className="rounded-xl border border-sky-500/35 bg-sky-950/30 px-3.5 py-2 text-xs text-sky-200">
            {monitorMsg}
          </div>
        )}
        {piMsg && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 px-3.5 py-2 text-xs text-amber-200">
            {piMsg}
          </div>
        )}
      </div>

      {showPitch && <PitchDossierModal site={site} onClose={() => setShowPitch(false)} />}
    </div>
  );
}
