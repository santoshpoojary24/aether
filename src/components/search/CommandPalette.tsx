"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, MessageSquare, Plus, Plug, CreditCard, Box, BarChart3, User, Settings, X } from "lucide-react";
import { useChatStore } from "@/store/useChatStore";

interface SearchResult {
  conversationId: string;
  title: string;
  snippet: string;
}

export function CommandPalette({
  open,
  onClose,
  onOpenMcp,
  onOpenBilling,
  onOpen3DStudio,
  onNavigateAnalytics,
}: {
  open: boolean;
  onClose: () => void;
  onOpenMcp: () => void;
  onOpenBilling: () => void;
  onOpen3DStudio: () => void;
  onNavigateAnalytics: () => void;
}) {
  const store = useChatStore();
  const [query, setQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setRemoteResults([]);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setRemoteResults([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query.trim())}`)
        .then((r) => r.json())
        .then((d) => setRemoteResults(d.results ?? []))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const localMatches = store.conversations
    .filter((c) => !c.isArchived && (!q || c.title.toLowerCase().includes(q)))
    .slice(0, 6);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] p-4 bg-black/45 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-3xl glass-elevated shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-black/10 dark:border-white/10">
          <Search className="w-4 h-4 text-aurora shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, messages, or run a command..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {/* Quick Actions */}
          <div>
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
              Quick Actions
            </div>
            <div className="grid grid-cols-2 gap-1 px-1">
              <button
                onClick={() => {
                  store.setActiveConversationId(null);
                  onClose();
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <Plus className="w-3.5 h-3.5 text-aurora" /> New Chat
              </button>
              <button
                onClick={() => {
                  onClose();
                  onOpen3DStudio();
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <Box className="w-3.5 h-3.5 text-aurora" /> Interactive 3D Studio
              </button>
              <button
                onClick={() => {
                  onClose();
                  onOpenMcp();
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <Plug className="w-3.5 h-3.5 text-aurora" /> MCP Servers
              </button>
              <button
                onClick={() => {
                  onClose();
                  onOpenBilling();
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <CreditCard className="w-3.5 h-3.5 text-aurora" /> Plan & Billing
              </button>
              <button
                onClick={() => {
                  onClose();
                  onNavigateAnalytics();
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <BarChart3 className="w-3.5 h-3.5 text-aurora" /> Usage Analytics (₹)
              </button>
              <Link
                href="/profile"
                onClick={onClose}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <User className="w-3.5 h-3.5 text-aurora" /> Profile
              </Link>
              <Link
                href="/settings"
                onClick={onClose}
                className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs"
              >
                <Settings className="w-3.5 h-3.5 text-aurora" /> Settings
              </Link>
            </div>
          </div>

          {/* Full-Text Server Search Results */}
          {remoteResults.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                Full-Text Message Matches
              </div>
              {remoteResults.map((r) => (
                <button
                  key={r.conversationId}
                  onClick={() => {
                    store.setActiveConversationId(r.conversationId);
                    onClose();
                  }}
                  className="w-full flex flex-col px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left"
                >
                  <span className="text-xs font-medium">{r.title}</span>
                  <span className="text-[11px] text-[#475569] truncate">{r.snippet}</span>
                </button>
              ))}
            </div>
          )}

          {/* Local / Recent Chats */}
          {localMatches.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                Conversations
              </div>
              {localMatches.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    store.setActiveConversationId(c.id);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs text-left"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                  <span className="truncate">{c.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
