"use client";

import { useState } from "react";
import {
  Wrench,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Ban,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { ToolCallRecord } from "@/types/chat";

export function ToolCallCard({
  call,
  onApproveDecision,
}: {
  call: ToolCallRecord;
  onApproveDecision?: (
    approvalId: string,
    toolName: string,
    decision: "allow_once" | "allow_chat" | "deny"
  ) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(
    call.status === "awaiting_approval" || call.status === "error"
  );
  const [submitting, setSubmitting] = useState(false);

  const handleDecision = async (decision: "allow_once" | "allow_chat" | "deny") => {
    if (!call.approvalId || !onApproveDecision || submitting) return;
    setSubmitting(true);
    try {
      await onApproveDecision(call.approvalId, call.toolName, decision);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`mb-2.5 rounded-2xl border overflow-hidden transition-all duration-300 ease-smooth ${
        call.status === "awaiting_approval"
          ? "border-aurora/50 bg-aurora/[0.06]"
          : "border-black/10 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03]"
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-3.5 py-2 text-xs hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors text-left"
      >
        {call.status === "awaiting_approval" ? (
          <ShieldAlert className="w-3.5 h-3.5 text-aurora animate-pulse shrink-0" />
        ) : call.status === "running" ? (
          <Loader2 className="w-3.5 h-3.5 text-aurora animate-spin shrink-0" />
        ) : call.status === "denied" ? (
          <Ban className="w-3.5 h-3.5 text-amber-500 shrink-0" />
        ) : call.status === "error" ? (
          <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        )}

        <Wrench className="w-3 h-3 text-[#475569] dark:text-[#94A3B8] shrink-0" />
        <span className="font-mono font-medium truncate">{call.toolName}</span>
        <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/10 text-[10px] text-[#475569] dark:text-[#94A3B8] shrink-0">
          {call.serverName}
        </span>

        {call.status === "awaiting_approval" && (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-aurora ml-auto mr-1">
            Approval required
          </span>
        )}
        {typeof call.durationMs === "number" && call.status !== "awaiting_approval" && (
          <span className="text-[10px] font-mono text-[#64748B] ml-auto mr-1">
            {call.durationMs}ms
          </span>
        )}
        <span
          className={
            typeof call.durationMs === "number" || call.status === "awaiting_approval"
              ? ""
              : "ml-auto"
          }
        >
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </span>
      </button>

      {call.status === "awaiting_approval" && call.approvalId && (
        <div className="px-3.5 py-2.5 border-t border-aurora/20 flex flex-wrap items-center gap-2 bg-aurora/[0.04]">
          <span className="text-xs text-[#475569] dark:text-[#CBD5E1] mr-auto">
            Allow <strong>{call.serverName}</strong> to run <code>{call.toolName}</code>?
          </span>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDecision("allow_once")}
            className="px-3 py-1 rounded-lg bg-aurora hover:bg-aurora-hover text-white text-xs font-medium disabled:opacity-50"
          >
            Allow once
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDecision("allow_chat")}
            className="px-3 py-1 rounded-lg border border-aurora text-aurora hover:bg-aurora/10 text-xs font-medium disabled:opacity-50"
          >
            Allow for this chat
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDecision("deny")}
            className="px-3 py-1 rounded-lg border border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10 text-xs font-medium disabled:opacity-50"
          >
            Deny
          </button>
        </div>
      )}

      {expanded && (
        <div className="px-3.5 py-2.5 border-t border-black/5 dark:border-white/5 space-y-2 text-[11px] font-mono">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#475569] mb-1">
              Arguments
            </div>
            <pre className="p-2 rounded-xl bg-black/5 dark:bg-black/30 overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(call.args ?? {}, null, 2)}
            </pre>
          </div>

          {call.result && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#475569] mb-1">
                Response
              </div>
              <pre className="p-2 rounded-xl bg-black/5 dark:bg-black/30 overflow-x-auto max-h-48 whitespace-pre-wrap">
                {call.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
