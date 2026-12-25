"use client";

import React from "react";
import type { SiteAnalysisResult } from "@/components/SiteAnalysisPanel";

export default function PitchDossierModal({
  site,
  onClose,
}: {
  site: SiteAnalysisResult;
  onClose: () => void;
}) {
  const ml = site.ml_scoring;
  const sp = site.spatial_metrics;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur print:static print:bg-white print:p-0">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-700 bg-white p-6 text-slate-900 shadow-2xl print:max-h-none print:rounded-none print:border-0 print:shadow-none sm:p-8 space-y-5">
        {/* Top bar hidden on print */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4 print:hidden">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Investor &amp; Landlord Pitch Dossier
            </div>
            <div className="text-sm text-slate-500">
              Ready to print or save directly as PDF
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </div>

        {/* Slide 1: Cover & Executive Verdict */}
        <div className="rounded-2xl bg-slate-950 p-6 text-white space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400">
            FlowLens UrbanTwin · Executive Site Pitch
          </div>
          <h1 className="text-2xl font-extrabold">{site.label}</h1>
          <p className="text-xs text-slate-300">
            {site.city}, {site.country} · {site.business_label} · ({site.latitude.toFixed(4)},{" "}
            {site.longitude.toFixed(4)})
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 pt-2">
            <div className="rounded-xl bg-slate-900 p-3">
              <div className="text-[10px] uppercase text-slate-400">ML Viability</div>
              <div className="text-xl font-black text-emerald-400">{ml.viability_score}/100</div>
            </div>
            <div className="rounded-xl bg-slate-900 p-3">
              <div className="text-[10px] uppercase text-slate-400">Saturation</div>
              <div className="text-xl font-black text-amber-300">{ml.saturation_pct}%</div>
            </div>
            <div className="rounded-xl bg-slate-900 p-3">
              <div className="text-[10px] uppercase text-slate-400">Break-Even</div>
              <div className="text-xl font-black text-white">{ml.break_even_months} mo</div>
            </div>
            <div className="rounded-xl bg-slate-900 p-3">
              <div className="text-[10px] uppercase text-slate-400">Cluster</div>
              <div className="text-xs font-bold text-sky-300 mt-1">{ml.cluster_label}</div>
            </div>
          </div>
        </div>

        {/* Slide 2: Quantitative ML Evidence */}
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
            1. Spatial ML Scoring &amp; Feature Attribution (R² {ml.r2} · RMSE {ml.rmse})
          </h2>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs">
            {ml.feature_contributions.map((fc) => (
              <div
                key={fc.feature}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 border border-slate-200"
              >
                <span className="font-semibold text-slate-700">
                  {fc.feature} <span className="text-slate-400">({fc.value})</span>
                </span>
                <span
                  className={`font-bold ${
                    fc.impact_pts >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {fc.impact_pts >= 0 ? "+" : ""}
                  {fc.impact_pts} pts
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Slide 3: Strategy & Positioning */}
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
            2. LangGraph Critic-Verified Launch Strategy
          </h2>
          <p className="text-xs leading-relaxed text-slate-700">
            {site.strategy.executive_verdict || "Viable urban candidate backed by live spatial signals."}
          </p>
          {site.strategy.positioning_wedge && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <strong>Differentiation Wedge: </strong>
              {site.strategy.positioning_wedge}
            </div>
          )}
          <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
            {(site.strategy.action_checklist || []).map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ul>
        </section>

        {/* Slide 4: Benchmarks & Spatial Context */}
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
            3. Live Spatial Catchment &amp; Hybrid pgvector Benchmarks
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border border-slate-200 p-2.5">
              <div className="text-slate-500">Competitors (1.2km)</div>
              <div className="font-bold">{sp.competitor_count}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <div className="text-slate-500">Nearest Rival</div>
              <div className="font-bold">{sp.nearest_competitor_m} m</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <div className="text-slate-500">Demand Anchors</div>
              <div className="font-bold">{sp.demand_anchor_count}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <div className="text-slate-500">Transit Stops</div>
              <div className="font-bold">{sp.transit_count}</div>
            </div>
          </div>
          <div className="space-y-1.5 text-[11px]">
            {site.benchmarks.slice(0, 3).map((b) => (
              <div key={b.slug} className="rounded-lg bg-slate-50 p-2.5 border border-slate-200">
                <div className="font-bold text-slate-800">{b.title}</div>
                <div className="text-slate-600">{b.content}</div>
              </div>
            ))}
          </div>
        </section>

        <footer className="border-t border-slate-200 pt-3 text-[10px] text-slate-500 flex justify-between">
          <span>FlowLens UrbanTwin · https://flowlens-urbantwin.vercel.app</span>
          <span>Pi Browser: https://flowlensai5604.pinet.com</span>
        </footer>
      </div>
    </div>
  );
}
