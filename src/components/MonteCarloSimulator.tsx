"use client";

import React, { useMemo, useState } from "react";

export type MonteCarloProps = {
  businessType: string;
  viabilityScore: number;
  saturationPct: number;
  rainProbAvg: number;
};

type SimSummary = {
  months: number[];
  p10: number[];
  p50: number[];
  p90: number[];
  profitProb12: number;
  median12Net: number;
  expectedPaybackMo: number | null;
  topDriver: string;
};

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function defaultParamsFor(businessType: string) {
  if (businessType === "ev_station") return { rent: 2200, ticket: 18, daily: 42, opex: 4800, capex: 55000 };
  if (businessType === "gym") return { rent: 3600, ticket: 48, daily: 14, opex: 6200, capex: 48000 };
  if (businessType === "pharmacy") return { rent: 2800, ticket: 24, daily: 55, opex: 7500, capex: 42000 };
  if (businessType === "retail_shop") return { rent: 2900, ticket: 32, daily: 32, opex: 5200, capex: 36000 };
  return { rent: 2400, ticket: 9, daily: 115, opex: 4900, capex: 32000 };
}

function runMonteCarlo(
  rent: number,
  ticket: number,
  dailyCustomers: number,
  opex: number,
  capex: number,
  viabilityScore: number,
  saturationPct: number,
  rainProbAvg: number
): SimSummary {
  const TRIALS = 1000;
  const MONTHS = 12;
  const rng = mulberry32(Math.round(viabilityScore * 100 + saturationPct * 13 + rent));
  const demandBias = 0.72 + (viabilityScore / 100) * 0.56;
  const satDrag = Math.max(0.68, 1 - saturationPct / 240);
  const rainVol = Math.min(0.28, 0.08 + (rainProbAvg / 100) * 0.22);

  const byMonth: number[][] = Array.from({ length: MONTHS }, () => []);
  let profitableCount = 0;
  let paybackSum = 0;
  let paybackHits = 0;

  for (let t = 0; t < TRIALS; t++) {
    let cumCash = -capex * 0.35; // Working-capital ramp slice
    let hitPayback = false;
    for (let m = 0; m < MONTHS; m++) {
      // Box-Muller normal sample
      const u1 = Math.max(1e-6, rng());
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const shock = Math.max(0.45, 1 + z * rainVol);
      const ramp = Math.min(1, 0.58 + m * 0.06);
      const monthlyRev = dailyCustomers * 29 * ticket * demandBias * satDrag * ramp * shock;
      const monthlyCost = rent + opex + monthlyRev * 0.31; // COGS ~31%
      cumCash += monthlyRev - monthlyCost;
      byMonth[m].push(cumCash);
      if (!hitPayback && cumCash >= 0) {
        hitPayback = true;
        paybackSum += m + 1;
        paybackHits += 1;
      }
    }
    if (cumCash >= 0) profitableCount += 1;
  }

  const pct = (arr: number[], q: number) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
  const p10: number[] = [];
  const p50: number[] = [];
  const p90: number[] = [];
  for (let m = 0; m < MONTHS; m++) {
    byMonth[m].sort((a, b) => a - b);
    p10.push(Math.round(pct(byMonth[m], 0.1)));
    p50.push(Math.round(pct(byMonth[m], 0.5)));
    p90.push(Math.round(pct(byMonth[m], 0.9)));
  }

  // Sensitivity ratios
  const revBase = dailyCustomers * 29 * ticket * demandBias * satDrag;
  const ticketElasticity = revBase * 0.69 * 0.1;
  const rentElasticity = rent * 0.1;
  const opexElasticity = opex * 0.1;
  const topDriver =
    ticketElasticity >= rentElasticity && ticketElasticity >= opexElasticity
      ? `Demand / Ticket (${(ticketElasticity / Math.max(1, rentElasticity)).toFixed(1)}× rent impact)`
      : rentElasticity >= opexElasticity
      ? `Monthly Rent (${(rentElasticity / Math.max(1, opexElasticity)).toFixed(1)}× opex impact)`
      : `Operating Cost (${(opexElasticity / Math.max(1, rentElasticity)).toFixed(1)}× rent impact)`;

  return {
    months: Array.from({ length: MONTHS }, (_, i) => i + 1),
    p10,
    p50,
    p90,
    profitProb12: Math.round((profitableCount / TRIALS) * 100),
    median12Net: p50[MONTHS - 1],
    expectedPaybackMo: paybackHits > 0 ? Math.round(paybackSum / paybackHits) : null,
    topDriver,
  };
}

export default function MonteCarloSimulator({
  businessType,
  viabilityScore,
  saturationPct,
  rainProbAvg,
}: MonteCarloProps) {
  const defaults = useMemo(() => defaultParamsFor(businessType), [businessType]);
  const [rent, setRent] = useState(defaults.rent);
  const [ticket, setTicket] = useState(defaults.ticket);
  const [daily, setDaily] = useState(defaults.daily);
  const [opex, setOpex] = useState(defaults.opex);

  const sim = useMemo(
    () =>
      runMonteCarlo(
        rent,
        ticket,
        daily,
        opex,
        defaults.capex,
        viabilityScore,
        saturationPct,
        rainProbAvg
      ),
    [rent, ticket, daily, opex, defaults.capex, viabilityScore, saturationPct, rainProbAvg]
  );

  // SVG chart bounds
  const W = 520;
  const H = 165;
  const PAD = 18;
  const allVals = [...sim.p10, ...sim.p90, 0];
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const range = Math.max(1, maxV - minV);
  const xAt = (i: number) => PAD + (i / (sim.months.length - 1)) * (W - PAD * 2);
  const yAt = (v: number) => H - PAD - ((v - minV) / range) * (H - PAD * 2);
  const linePath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
  const bandPath =
    sim.p90.map((v, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ") +
    " " +
    [...sim.p10]
      .reverse()
      .map((v, i) => `L${xAt(sim.months.length - 1 - i).toFixed(1)},${yAt(v).toFixed(1)}`)
      .join(" ") +
    " Z";

  return (
    <div className="rounded-2xl border border-indigo-500/35 bg-slate-950/90 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white">
            1,000-Trial Monte Carlo Cashflow Simulator
          </h3>
          <p className="text-[11px] text-slate-400">
            Models rain volatility ({rainProbAvg}%), saturation drag ({saturationPct}%), and viability ({viabilityScore}/100) across 12 months.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-extrabold ${
            sim.profitProb12 >= 70
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : sim.profitProb12 >= 45
              ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
              : "border-rose-500/40 bg-rose-500/15 text-rose-300"
          }`}
        >
          {sim.profitProb12}% Profit Prob (12m)
        </span>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-4">
        <label className="space-y-1">
          <div className="flex justify-between text-slate-300">
            <span>Rent/mo</span>
            <span className="font-bold text-white">${rent}</span>
          </div>
          <input
            type="range"
            min={500}
            max={12000}
            step={100}
            value={rent}
            onChange={(e) => setRent(Number(e.target.value))}
            className="w-full accent-indigo-400"
          />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between text-slate-300">
            <span>Avg Ticket</span>
            <span className="font-bold text-white">${ticket}</span>
          </div>
          <input
            type="range"
            min={3}
            max={120}
            step={1}
            value={ticket}
            onChange={(e) => setTicket(Number(e.target.value))}
            className="w-full accent-emerald-400"
          />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between text-slate-300">
            <span>Daily Cust</span>
            <span className="font-bold text-white">{daily}</span>
          </div>
          <input
            type="range"
            min={10}
            max={250}
            step={5}
            value={daily}
            onChange={(e) => setDaily(Number(e.target.value))}
            className="w-full accent-sky-400"
          />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between text-slate-300">
            <span>Staff/OpEx</span>
            <span className="font-bold text-white">${opex}</span>
          </div>
          <input
            type="range"
            min={1000}
            max={18000}
            step={200}
            value={opex}
            onChange={(e) => setOpex(Number(e.target.value))}
            className="w-full accent-amber-400"
          />
        </label>
      </div>

      {/* P10 / P50 / P90 Fan Chart */}
      <div className="rounded-xl border border-slate-800 bg-[#050914] p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
          <line
            x1={PAD}
            y1={yAt(0)}
            x2={W - PAD}
            y2={yAt(0)}
            stroke="#475569"
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <path d={bandPath} fill="rgba(56, 189, 248, 0.16)" />
          <path d={linePath(sim.p90)} fill="none" stroke="#38bdf8" strokeWidth={1.4} strokeDasharray="3 2" />
          <path d={linePath(sim.p50)} fill="none" stroke="#10b981" strokeWidth={2.5} />
          <path d={linePath(sim.p10)} fill="none" stroke="#f59e0b" strokeWidth={1.4} strokeDasharray="3 2" />
          <text x={PAD + 2} y={Math.max(12, yAt(0) - 4)} fill="#94a3b8" fontSize={9}>
            Break-Even ($0)
          </text>
          <text x={W - PAD - 46} y={H - 4} fill="#64748b" fontSize={9}>
            Month 12
          </text>
        </svg>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px]">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
          <div className="text-slate-400">Median 12-Mo Net (P50)</div>
          <div className={`font-bold ${sim.median12Net >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
            ${sim.median12Net.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
          <div className="text-slate-400">Expected Payback</div>
          <div className="font-bold text-white">
            {sim.expectedPaybackMo ? `~${sim.expectedPaybackMo} months` : "> 12 months"}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
          <div className="text-slate-400">Top Sensitivity Driver</div>
          <div className="font-bold text-sky-300">{sim.topDriver}</div>
        </div>
      </div>
    </div>
  );
}
