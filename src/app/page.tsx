"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  GraduationCap,
  Library,
  Loader2,
  ShoppingBag,
  Sparkles,
  Store,
  UserCheck,
  Workflow,
  Zap,
} from "lucide-react";
import AuditResults, { AuditResponse } from "@/components/AuditResults";
import { usePi } from "@/components/PiProvider";

type TaskDef = {
  id: string;
  label: string;
  description: string;
  base_minutes: number;
};

type RoleDef = {
  label: string;
  short: string;
  tasks: TaskDef[];
};

type PresetDef = {
  id: string;
  label: string;
  role: string;
  selected_tasks: string[];
  volume_tier: string;
  tools_used: string[];
  custom_note: string;
};

type PresetsPayload = {
  ok: boolean;
  roles: Record<string, RoleDef>;
  tools: string[];
  presets: PresetDef[];
};

const ROLE_ICONS: Record<string, typeof ShoppingBag> = {
  whatsapp_seller: ShoppingBag,
  freelancer: Briefcase,
  creator: Clapperboard,
  student: GraduationCap,
  local_ops: Store,
};

const VOLUME_OPTIONS = [
  { id: "low_5_15", label: "5–15 / day" },
  { id: "medium_15_50", label: "15–50 / day" },
  { id: "high_50_plus", label: "50+ / day" },
];

export default function HomePage() {
  const { user, connecting, error: piError, connectPi } = usePi();

  const [catalog, setCatalog] = useState<PresetsPayload | null>(null);
  const [role, setRole] = useState("whatsapp_seller");
  const [selectedTasks, setSelectedTasks] = useState<string[]>([
    "price_stock_faq",
    "order_sheet_entry",
    "refund_complaints",
  ]);
  const [volumeTier, setVolumeTier] = useState("medium_15_50");
  const [toolsUsed, setToolsUsed] = useState<string[]>(["WhatsApp", "Google Sheets"]);
  const [showCustom, setShowCustom] = useState(false);
  const [customNote, setCustomNote] = useState("");
  const [running, setRunning] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResponse | null>(null);

  useEffect(() => {
    fetch("/api/py/presets")
      .then((res) => res.json() as Promise<PresetsPayload>)
      .then((data) => {
        if (data.ok) setCatalog(data);
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const loadId = params.get("load_audit");
    if (loadId) {
      fetch(`/api/py/audits/${encodeURIComponent(loadId)}`)
        .then((res) => res.json())
        .then((json) => {
          if (json.ok && json.record) {
            const rec = json.record;
            if (rec.input_payload) {
              setRole(rec.input_payload.role || "whatsapp_seller");
              setSelectedTasks(rec.input_payload.selected_tasks || []);
              setVolumeTier(rec.input_payload.volume_tier || "medium_15_50");
              setToolsUsed(rec.input_payload.tools_used || []);
            }
            setResult({
              ok: true,
              audit_id: rec.id,
              db_saved: true,
              is_pro_unlocked: rec.is_pro_unlocked,
              is_public: rec.is_public,
              audit: rec.audit_result,
              pro_pack: rec.pro_pack,
              agent_trace: [],
            });
          }
        })
        .catch(() => {});
    }
  }, []);

  const currentRole = catalog?.roles?.[role];

  const handleRoleSwitch = (newRole: string) => {
    setRole(newRole);
    const nextTasks = catalog?.roles?.[newRole]?.tasks ?? [];
    setSelectedTasks(nextTasks.slice(0, 3).map((t) => t.id));
    setAuditError(null);
  };

  const toggleTask = (taskId: string) => {
    setSelectedTasks((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const toggleTool = (tool: string) => {
    setToolsUsed((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  };

  const runAudit = async (override?: {
    role: string;
    selected_tasks: string[];
    volume_tier: string;
    tools_used: string[];
    custom_note: string;
  }) => {
    setRunning(true);
    setAuditError(null);
    const payload = override ?? {
      role,
      selected_tasks: selectedTasks,
      volume_tier: volumeTier,
      tools_used: toolsUsed,
      custom_note: customNote,
    };

    try {
      const res = await fetch("/api/py/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        const errDetail = json?.detail?.error;
        setAuditError(
          errDetail
            ? `${errDetail.message} (${errDetail.recovery_hint})`
            : "Could not complete audit."
        );
      } else {
        setResult(json as AuditResponse);
      }
    } catch (err: unknown) {
      setAuditError(err instanceof Error ? err.message : "Network error");
    } finally {
      setRunning(false);
    }
  };

  const applyPreset = (preset: PresetDef) => {
    setRole(preset.role);
    setSelectedTasks(preset.selected_tasks);
    setVolumeTier(preset.volume_tier);
    setToolsUsed(preset.tools_used);
    setCustomNote(preset.custom_note);
    void runAudit({
      role: preset.role,
      selected_tasks: preset.selected_tasks,
      volume_tier: preset.volume_tier,
      tools_used: preset.tools_used,
      custom_note: preset.custom_note,
    });
  };

  return (
    <main className="min-h-screen flex flex-col justify-between px-4 py-6 sm:px-6 lg:px-8 max-w-5xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
            <Workflow className="w-5 h-5" />
          </div>
          <div>
            <span className="font-semibold tracking-tight text-lg text-white block leading-none">
              FlowLens AI
            </span>
            <span className="text-[11px] text-slate-400">
              MCP-First Workflow Auditor
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/library"
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80"
          >
            <Library className="w-3.5 h-3.5 text-amber-400" />
            <span>Blueprints</span>
          </Link>

          <button
            type="button"
            disabled={connecting}
            onClick={() => void connectPi()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 transition"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>
              {user
                ? `@${user.username}`
                : connecting
                ? "Connecting..."
                : "Connect Pi"}
            </span>
          </button>
        </div>
      </header>

      {piError && (
        <div className="mt-3 rounded-xl bg-slate-900 border border-amber-500/30 px-3.5 py-2 text-xs text-amber-300">
          {piError}
        </div>
      )}

      <div className="my-8 space-y-8 flex-1">
        {/* Hero Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs text-slate-300">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Zero-Typing 3-Tap Audit • Powered by Google Gemini &amp; MCP</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Audit Your Daily Workflow in{" "}
            <span className="text-amber-400">3 Taps</span>
          </h1>
          <p className="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto">
            See which tasks are safe to automate, keep high-risk approvals behind
            human gates, and get ready-to-use prompts, sheet columns, and n8n JSON.
          </p>
        </div>

        {/* 1-Tap Instant Presets */}
        {catalog && (
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              1-Tap Instant Presets
            </div>
            <div className="flex flex-wrap gap-2">
              {catalog.presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-amber-400/40 text-xs text-slate-200 transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 3-Tap Configurator Card */}
        <div className="rounded-3xl bg-slate-900/70 border border-slate-800 p-5 sm:p-6 space-y-6">
          {/* Tap 1: Role */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Tap 1 • Pick Your Role
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {Object.entries(catalog?.roles ?? {}).map(([key, item]) => {
                const Icon = ROLE_ICONS[key] ?? Workflow;
                const active = role === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleRoleSwitch(key)}
                    className={`rounded-2xl p-3 text-left border transition flex flex-col gap-1.5 ${
                      active
                        ? "bg-amber-400/15 border-amber-400 text-white"
                        : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${active ? "text-amber-400" : "text-slate-400"}`}
                    />
                    <span className="text-xs font-semibold leading-snug">
                      {item.label}
                    </span>
                    <span className="text-[11px] text-slate-400 line-clamp-2">
                      {item.short}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tap 2: Painful Tasks */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Tap 2 • Tap Painful Daily Tasks (Pick 2+)
              </span>
              <span className="text-xs text-slate-400">
                {selectedTasks.length} selected
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(currentRole?.tasks ?? []).map((task) => {
                const selected = selectedTasks.includes(task.id);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
                      selected
                        ? "bg-amber-400 text-slate-950 border-amber-300"
                        : "bg-slate-950/80 text-slate-300 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    <span>{task.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tap 3: Volume & Current Tools */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Tap 3A • Daily Volume
              </div>
              <div className="flex flex-wrap gap-2">
                {VOLUME_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVolumeTier(v.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
                      volumeTier === v.id
                        ? "bg-sky-500/20 text-sky-300 border-sky-400"
                        : "bg-slate-950/80 text-slate-300 border-slate-800"
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Tap 3B • Current Tools
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(catalog?.tools ?? ["WhatsApp", "Google Sheets", "Instagram", "Email"]).map(
                  (tool) => {
                    const active = toolsUsed.includes(tool);
                    return (
                      <button
                        key={tool}
                        type="button"
                        onClick={() => toggleTool(tool)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs border transition ${
                          active
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                            : "bg-slate-950/80 text-slate-400 border-slate-800"
                        }`}
                      >
                        {tool}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </div>

          {/* Optional Custom Workflow Note */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowCustom((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
            >
              {showCustom ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>Add custom workflow step (optional)</span>
            </button>
            {showCustom && (
              <textarea
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Example: Check supplier emails, update Excel stock sheet, approve refund requests..."
                className="mt-2 w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-amber-400"
              />
            )}
          </div>

          {auditError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
              {auditError}
            </div>
          )}

          <button
            type="button"
            disabled={running}
            onClick={() => void runAudit()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition"
          >
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Running MCP Agent &amp; Gemini Audit...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Automation Blueprint</span>
              </>
            )}
          </button>
        </div>

        {/* Live Audit Output */}
        {result && <AuditResults data={result} />}
      </div>

      <footer className="border-t border-slate-800/80 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <span>FlowLens AI • Pi Next Hackathon 2026</span>
        <div className="flex items-center gap-4">
          <Link href="/library" className="hover:text-slate-300">
            Community Blueprints
          </Link>
          <Link href="/privacy" className="hover:text-slate-300 underline">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </main>
  );
}
