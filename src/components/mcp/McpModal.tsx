"use client";

import { useEffect, useState } from "react";
import {
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Wrench,
} from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { McpServerConfig, McpTransport } from "@/types/chat";

export function McpModal({
  open,
  onClose,
  onOpenBilling,
}: {
  open: boolean;
  onClose: () => void;
  onOpenBilling: () => void;
}) {
  const {
    mcpServers,
    addMcpServer,
    toggleMcpServer,
    removeMcpServer,
    updateMcpServerTools,
  } = useChatStore();

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [transport, setTransport] = useState<McpTransport>("streamable-http");
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [authToken, setAuthToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string; upgrade?: boolean } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    setSubmitting(true);
    setNotice(null);

    try {
      const res = await fetch("/api/mcp/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          url: url.trim(),
          transport,
          authHeaderName: authHeaderName.trim() || "Authorization",
          authToken: authToken.trim() || undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setNotice({
          type: "err",
          text: data.error || "Could not connect MCP server.",
          upgrade: data.code === "PLAN_LIMIT_REACHED",
        });
        return;
      }

      if (data.server) {
        addMcpServer(data.server as McpServerConfig);
        setName("");
        setUrl("");
        setAuthToken("");
        setNotice({
          type: data.warning ? "err" : "ok",
          text:
            data.warning ||
            `Connected "${data.server.name}" and discovered ${data.server.cachedTools?.length ?? 0} tool(s).`,
        });
      }
    } catch {
      setNotice({ type: "err", text: "Network error while saving MCP server." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (srv: McpServerConfig) => {
    const next = !srv.isEnabled;
    toggleMcpServer(srv.id, next);
    await fetch("/api/mcp/servers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: srv.id, isEnabled: next }),
    }).catch(() => {});
  };

  const handleDelete = async (id: string) => {
    removeMcpServer(id);
    await fetch(`/api/mcp/servers?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => {});
  };

  const handleSyncTools = async (srv: McpServerConfig) => {
    setSyncingId(srv.id);
    setNotice(null);
    try {
      const res = await fetch("/api/mcp/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: srv.id,
          name: srv.name,
          url: srv.url,
          transport: srv.transport,
          authHeaderName: srv.authHeaderName,
          authToken: srv.authToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Tool discovery failed." });
        return;
      }
      updateMcpServerTools(srv.id, data.tools ?? [], data.lastSyncedAt);
      setNotice({
        type: "ok",
        text: `Synced ${data.tools?.length ?? 0} tool(s) from ${srv.name}.`,
      });
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[86vh] overflow-y-auto rounded-3xl glass-elevated p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold tracking-tight text-2xl flex items-center gap-2">
              <Plug className="w-5 h-5 text-aurora" /> MCP Servers & Tools
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              Connect remote Model Context Protocol servers (Streamable HTTP or legacy SSE). Auth tokens are AES-256-GCM encrypted at rest.
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleAdd}
          className="space-y-3 p-4 rounded-2xl border border-black/10 dark:border-white/10"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Server name (e.g., GitHub, Linear, Postgres)"
              className="px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
              required
            />
            <select
              value={transport}
              onChange={(e) => setTransport(e.target.value as McpTransport)}
              className="px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            >
              <option value="streamable-http">Streamable HTTP (2026 Standard)</option>
              <option value="sse">Legacy HTTP + SSE</option>
            </select>
          </div>

          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://mcp.example.com/mcp"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={authHeaderName}
              onChange={(e) => setAuthHeaderName(e.target.value)}
              placeholder="Header (Authorization)"
              className="px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-xs outline-none focus:border-aurora"
            />
            <input
              type="password"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="Optional Bearer token / API key"
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-xs outline-none focus:border-aurora"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-aurora hover:bg-aurora-hover disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            {submitting ? "Connecting & Discovering..." : "Connect MCP Server"}
          </button>
        </form>

        {notice && (
          <div
            className={`flex items-center justify-between gap-3 text-xs px-3.5 py-2.5 rounded-xl ${
              notice.type === "ok"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 text-red-700 dark:text-red-300"
            }`}
          >
            <span className="flex items-center gap-2">
              {notice.type === "ok" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              {notice.text}
            </span>
            {notice.upgrade && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBilling();
                }}
                className="shrink-0 px-3 py-1 rounded-lg bg-aurora text-white font-medium"
              >
                Upgrade Plan
              </button>
            )}
          </div>
        )}

        <div className="space-y-3">
          {mcpServers.length === 0 ? (
            <p className="text-sm text-[#475569] dark:text-[#94A3B8] text-center py-6">
              No MCP servers connected yet. Add any Streamable HTTP or SSE MCP server above to give Google Gemini live tool calling.
            </p>
          ) : (
            mcpServers.map((srv) => (
              <div
                key={srv.id}
                className="p-4 rounded-2xl border border-black/10 dark:border-white/10 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{srv.name}</span>
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[#475569] dark:text-[#94A3B8]">
                        {srv.transport}
                      </span>
                      {srv.hasAuthToken && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          Auth Locked
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate mt-0.5">
                      {srv.url}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggle(srv)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        srv.isEnabled
                          ? "bg-aurora/15 text-aurora"
                          : "bg-black/5 dark:bg-white/10 text-[#475569]"
                      }`}
                    >
                      {srv.isEnabled ? "Enabled" : "Paused"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSyncTools(srv)}
                      disabled={syncingId === srv.id}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                      title="Discover tools"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${syncingId === srv.id ? "animate-spin text-aurora" : ""}`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(srv.id)}
                      className="p-1.5 rounded-lg hover:text-red-500"
                      title="Remove server"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {srv.cachedTools.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {srv.cachedTools.map((tool) => (
                      <span
                        key={tool.name}
                        title={tool.description}
                        className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]"
                      >
                        <Wrench className="w-3 h-3 text-aurora" />
                        {tool.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
