"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Download,
  FileJson2,
  Globe,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  Terminal,
} from "lucide-react";
import { usePi } from "@/components/PiProvider";

export type RiskLevel = "AUTO_FULL" | "AI_ASSIST_REVIEW" | "HUMAN_GATE";

export type ClassifiedStep = {
  step_id: string;
  title: string;
  description: string;
  risk_level: RiskLevel;
  guardrail_reason: string;
  estimated_daily_minutes: number;
  estimated_weekly_hours_saved: number;
  recommended_action: string;
};

export type StepPromptItem = {
  step_id: string;
  step_title: string;
  risk_level: RiskLevel;
  prompt_text: string;
};

export type TraceStep = {
  step: number;
  tool: string;
  status: string;
  duration_ms: number;
  detail: string;
};

export type AuditResponse = {
  ok: boolean;
  audit_id: number | null;
  db_saved: boolean;
  is_pro_unlocked?: boolean;
  is_public?: boolean;
  audit: {
    workflow_title: string;
    role: string;
    volume_tier: string;
    tools_used: string[];
    readiness_score: number;
    total_manual_hours_weekly: number;
    hours_saved_weekly: number;
    counts: {
      auto_full: number;
      ai_assist: number;
      human_gate: number;
    };
    executive_summary: string;
    quick_win: string;
    sample_messy_input: string;
    classified_steps: ClassifiedStep[];
    sheet_columns: string[];
    step_prompts: StepPromptItem[];
  };
  pro_pack: {
    n8n_workflow_json: Record<string, unknown>;
    markdown_sop: string;
  };
  agent_trace: TraceStep[];
};

const RISK_STYLE: Record<
  RiskLevel,
  { badge: string; border: string; label: string; dot: string }
> = {
  AUTO_FULL: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    border: "border-emerald-500/25",
    label: "Auto-Run Safe",
    dot: "bg-emerald-400",
  },
  AI_ASSIST_REVIEW: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    border: "border-amber-500/25",
    label: "AI Draft + Review",
    dot: "bg-amber-400",
  },
  HUMAN_GATE: {
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    border: "border-rose-500/30",
    label: "Human-Only Gate",
    dot: "bg-rose-400",
  },
};

export default function AuditResults({ data }: { data: AuditResponse }) {
  const { audit, pro_pack, agent_trace } = data;
  const { user, payForProPack } = usePi();

  const [activeTab, setActiveTab] = useState<"map" | "prompts" | "sandbox" | "export">("map");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sampleText, setSampleText] = useState(audit.sample_messy_input);
  const [extracting, setExtracting] = useState(false);
  const [extractedRow, setExtractedRow] = useState<Record<string, unknown> | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [published, setPublished] = useState(Boolean(data.is_public));
  const [publishing, setPublishing] = useState(false);
  const [proUnlocked, setProUnlocked] = useState(Boolean(data.is_pro_unlocked));
  const [piStatusMsg, setPiStatusMsg] = useState<string | null>(null);

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runLiveSandbox = async () => {
    setExtracting(true);
    setExtractError(null);
    try {
      const res = await fetch("/api/py/sandbox-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sample_text: sampleText,
          sheet_columns: audit.sheet_columns,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setExtractError(json.message || "Extraction failed");
      } else {
        setExtractedRow(json.extracted_row);
      }
    } catch (err: unknown) {
      setExtractError(err instanceof Error ? err.message : "Network error");
    } finally {
      setExtracting(false);
    }
  };

  const handlePublish = async () => {
    if (!data.audit_id) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/py/audits/${data.audit_id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user?.id ?? null }),
      });
      if (res.ok) {
        setPublished(true);
      }
    } finally {
      setPublishing(false);
    }
  };

  const handlePayPro = async () => {
    if (!data.audit_id) return;
    setPiStatusMsg(null);
    await payForProPack(
      data.audit_id,
      () => setProUnlocked(true),
      (msg) => setPiStatusMsg(msg)
    );
  };

  return (
    <section className="space-y-6">
      {/* Top Scorecard */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/30 border border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Audit Complete {data.db_saved ? `• Saved #${data.audit_id}` : ""}</span>
              {data.audit_id && (
                <button
                  type="button"
                  disabled={published || publishing}
                  onClick={handlePublish}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] transition ${
                    published
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  {published
                    ? "Published to Library"
                    : publishing
                    ? "Publishing..."
                    : "Publish to Library"}
                </button>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              {audit.workflow_title}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {audit.executive_summary}
            </p>
          </div>

          <div className="flex gap-3">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-4 py-3 text-center min-w-[100px]">
              <div className="text-2xl font-bold text-amber-400">
                {audit.readiness_score}
                <span className="text-xs text-slate-500 font-normal">/100</span>
              </div>
              <div className="text-[11px] text-slate-400">Readiness</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-4 py-3 text-center min-w-[115px]">
              <div className="text-2xl font-bold text-emerald-400">
                {audit.hours_saved_weekly}h
              </div>
              <div className="text-[11px] text-slate-400">Saved / Week</div>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-amber-500/10 border border-amber-400/20 px-4 py-2.5 text-xs text-amber-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-amber-300">Quick Win Today:</strong>{" "}
            {audit.quick_win}
          </span>
        </div>

        {/* Agent Execution Trace Strip */}
        {agent_trace.length > 0 && (
          <div className="pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-sky-400" />
              MCP Agent Pipeline Trace
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {agent_trace.map((t) => (
                <div
                  key={t.step}
                  className="rounded-lg bg-slate-950/70 border border-slate-800/90 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between text-slate-300 font-medium">
                    <span>
                      {t.step}. {t.tool}
                    </span>
                    <span className="text-emerald-400">{t.duration_ms}ms</span>
                  </div>
                  <p className="text-slate-500 truncate mt-0.5" title={t.detail}>
                    {t.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Output View Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: "map", label: `Safety Map (${audit.classified_steps.length})` },
          { id: "prompts", label: "Copy-Paste Prompts" },
          { id: "sandbox", label: "Sheet Schema & Live Test" },
          { id: "export", label: "n8n JSON & SOP (Pro)" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium transition ${
              activeTab === tab.id
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Color-Coded Safety Gate Map */}
      {activeTab === "map" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              Auto-Run ({audit.counts.auto_full})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              AI Draft + Review ({audit.counts.ai_assist})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
              Human-Only Gate ({audit.counts.human_gate})
            </span>
          </div>

          <div className="space-y-3">
            {audit.classified_steps.map((step, idx) => {
              const style = RISK_STYLE[step.risk_level];
              return (
                <div
                  key={step.step_id}
                  className={`rounded-2xl bg-slate-900/80 border ${style.border} p-4 space-y-2`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                        Step {idx + 1}
                      </span>
                      <h3 className="font-semibold text-white text-sm sm:text-base">
                        {step.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        -{step.estimated_weekly_hours_saved}h/wk
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${style.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                        {style.label}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300">
                    {step.recommended_action}
                  </p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    {step.risk_level === "HUMAN_GATE" ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {step.guardrail_reason}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Copy-Paste Prompts */}
      {activeTab === "prompts" && (
        <div className="space-y-3">
          {audit.step_prompts.map((item) => {
            const style = RISK_STYLE[item.risk_level];
            return (
              <div
                key={item.step_id}
                className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-white">
                      {item.step_title}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${style.badge}`}
                    >
                      {style.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(item.step_id, item.prompt_text)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === item.step_id ? "Copied!" : "Copy Prompt"}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap text-xs text-slate-300 bg-slate-950/90 border border-slate-800 rounded-xl p-3 font-mono leading-relaxed">
                  {item.prompt_text}
                </pre>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Sheet Schema & Live Extraction Sandbox */}
      {activeTab === "sandbox" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Table2 className="w-4 h-4 text-amber-400" />
                Ready-to-Copy Google Sheet / Notion Columns
              </div>
              <button
                type="button"
                onClick={() => copyText("csv_cols", audit.sheet_columns.join(","))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedId === "csv_cols" ? "Copied CSV!" : "Copy CSV Header"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {audit.sheet_columns.map((col) => (
                <span
                  key={col}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-amber-200"
                >
                  {col}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="text-sm font-semibold text-white">
              Try Live Extractor Sandbox (Powered by Gemini AI)
            </div>
            <p className="text-xs text-slate-400">
              Test your new schema right now—paste any messy chat/note or use the generated sample below:
            </p>
            <textarea
              rows={3}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              disabled={extracting}
              onClick={runLiveSandbox}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              {extracting ? "Extracting row..." : "Extract Clean Table Row"}
            </button>

            {extractError && (
              <p className="text-xs text-rose-400">{extractError}</p>
            )}

            {extractedRow && (
              <div className="overflow-x-auto rounded-xl border border-emerald-500/30 bg-slate-950 p-3">
                <pre className="text-xs font-mono text-emerald-300 whitespace-pre-wrap">
                  {JSON.stringify(extractedRow, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Pro Blueprint Export (n8n JSON + Markdown SOP + Pi Payment) */}
      {activeTab === "export" && (
        <div className="space-y-4">
          {!proUnlocked && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
                  <Coins className="w-4 h-4" />
                  Support &amp; Unlock Full Pro Export (0.05 Testnet Pi)
                </div>
                <p className="text-xs text-slate-300">
                  Inside Pi Browser, verify a 0.05 Testnet Pi transaction to mark this blueprint Pro Unlocked in Neon DB.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePayPro}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs"
              >
                Pay 0.05 Testnet Pi
              </button>
            </div>
          )}

          {piStatusMsg && (
            <div className="rounded-xl bg-slate-900 border border-slate-700 px-4 py-2.5 text-xs text-amber-300">
              {piStatusMsg}
            </div>
          )}

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileJson2 className="w-4 h-4 text-emerald-400" />
                n8n-Compatible Workflow JSON
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      "n8n_json",
                      JSON.stringify(pro_pack.n8n_workflow_json, null, 2)
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId === "n8n_json" ? "Copied!" : "Copy JSON"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      "flowlens-n8n-workflow.json",
                      JSON.stringify(pro_pack.n8n_workflow_json, null, 2),
                      "application/json"
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-xs text-emerald-300 border border-emerald-500/30"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .json
                </button>
              </div>
            </div>
            <pre className="max-h-64 overflow-y-auto text-xs font-mono text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-3">
              {JSON.stringify(pro_pack.n8n_workflow_json, null, 2)}
            </pre>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-white">
                Standard Operating Procedure (SOP)
              </span>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    "flowlens-sop.md",
                    pro_pack.markdown_sop,
                    "text/markdown"
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                Download .md
              </button>
            </div>
            <pre className="whitespace-pre-wrap text-xs font-mono text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-3 leading-relaxed">
              {pro_pack.markdown_sop}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
