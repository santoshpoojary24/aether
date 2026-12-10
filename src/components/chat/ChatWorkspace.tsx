"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  PanelLeft,
  Sun,
  Moon,
  EyeOff,
  FolderKanban,
  Settings,
  Paperclip,
  Mic,
  Globe,
  Brain,
  ArrowUp,
  Square,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCcw,
  Trash2,
  X,
  ExternalLink,
  LogIn,
  FileText,
  Plug,
  CreditCard,
  Search,
  Share2,
  Download,
  Camera,
  Box,
  Pin,
  Archive,
  BarChart3,
  Check,
} from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { getModelConfig, PROVIDER_DISPLAY_NAMES } from "@/lib/ai/models";
import { resolveActiveThread } from "@/lib/chat/tree";
import { estimateHistoryTokens } from "@/lib/chat/tokens";
import { extractArtifactsFromMessage } from "@/lib/artifacts/parser";
import {
  downloadTextFile,
  exportConversationPdf,
  formatConversationMarkdown,
} from "@/lib/chat/export";
import { fetchWithRetry } from "@/lib/resilience/retry";
import { ChatMessage, Citation, ToolCallRecord } from "@/types/chat";
import { AetherMark } from "@/components/ui/AetherMark";
import { ThinkingBlock } from "@/components/chat/ThinkingBlock";
import { ToolCallCard } from "@/components/chat/ToolCallCard";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import { ArtifactPanel } from "@/components/artifacts/ArtifactPanel";
import { LiveVoiceModal } from "@/components/voice/LiveVoiceModal";
import { ProjectsModal } from "@/components/projects/ProjectsModal";
import { McpModal } from "@/components/mcp/McpModal";
import { BillingModal } from "@/components/billing/BillingModal";
import { CommandPalette } from "@/components/search/CommandPalette";
import { CameraCaptureModal } from "@/components/chat/CameraCaptureModal";
import { Model3DStudioModal } from "@/components/three/Model3DStudioModal";
import type { BuiltIn3DPreset } from "@/components/three/Model3DViewer";


function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(
  file: File
): Promise<{ file: File; dataUrl?: string; heicUnsupported?: boolean }> {
  const isHeic = /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/i.test(file.type);
  const isImg =
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name);
  if (!isImg) return { file };

  if (file.type === "image/gif") {
    const dataUrl = await fileToDataUrl(file).catch(() => undefined);
    return { file, dataUrl };
  }

  try {
    const rawDataUrl = await fileToDataUrl(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Browser could not decode image"));
      el.src = rawDataUrl;
    });

    const maxDim = 1536;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { file, dataUrl: rawDataUrl };
    ctx.drawImage(img, 0, 0, width, height);

    const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.84);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.84)
    );
    if (!blob) return { file, dataUrl: compressedDataUrl };

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return {
      file: new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }),
      dataUrl: compressedDataUrl,
    };
  } catch {
    if (isHeic) {
      return { file, heicUnsupported: true };
    }
    const fallbackUrl = await fileToDataUrl(file).catch(() => undefined);
    return { file, dataUrl: fallbackUrl };
  }
}

export function ChatWorkspace() {
  const router = useRouter();
  const store = useChatStore();

  const [input, setInput] = useState("");
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [studio3dOpen, setStudio3dOpen] = useState(false);
  const [default3dPreset, setDefault3dPreset] = useState<BuiltIn3DPreset>("crystal");

  const [billingBanner, setBillingBanner] = useState<string | null>(null);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem("aether-theme") as "light" | "dark" | null;
    if (savedTheme) store.setTheme(savedTheme);
    if (window.innerWidth < 768) store.setSidebarOpen(false);

    let cleanupRealtime = () => {};
    store.hydrateFromSupabase().then((unsub) => {
      cleanupRealtime = unsub;
    });

    const params = new URLSearchParams(window.location.search);
    const billingParam = params.get("billing");
    if (billingParam === "success") {
      setBillingBanner("Payment verified! Syncing your upgraded Razorpay plan & token budget...");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (billingParam === "canceled") {
      setBillingBanner("Razorpay checkout was canceled — your current plan is unchanged.");
      window.history.replaceState({}, "", window.location.pathname);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      cleanupRealtime();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allConvMessages = useMemo(
    () => (store.activeConversationId ? store.messagesByConv[store.activeConversationId] ?? [] : []),
    [store.activeConversationId, store.messagesByConv]
  );

  const { thread, branches } = useMemo(
    () => resolveActiveThread(allConvMessages, store.selectedBranchByParent),
    [allConvMessages, store.selectedBranchByParent]
  );

  const activeConversation = store.conversations.find((c) => c.id === store.activeConversationId);
  const activeModel = getModelConfig(store.selectedModel);
  const activeProject = store.projects.find((p) => p.id === store.activeProjectId);
  const usedTokens = useMemo(() => estimateHistoryTokens(thread), [thread]);
  const contextPct = Math.min(100, Math.round((usedTokens / activeModel.contextWindow) * 100));

  const visibleConversations = useMemo(() => {
    return store.conversations
      .filter((c) => !c.isArchived && (!store.activeProjectId || c.projectId === store.activeProjectId))
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)));
  }, [store.conversations, store.activeProjectId]);

  useEffect(() => {
    const savedPreset = localStorage.getItem("aether-3d-preset") as BuiltIn3DPreset | null;
    if (savedPreset && ["crystal", "solar", "dna", "atom"].includes(savedPreset)) {
      setDefault3dPreset(savedPreset);
    }
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [thread.length, store.isStreaming]);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploadingFile(true);
    setUploadError(null);
    try {
      for (const rawFile of Array.from(files)) {
        const prepared = await compressImageIfNeeded(rawFile);
        if (prepared.heicUnsupported) {
          setUploadError(
            `${rawFile.name} is an iPhone HEIC photo that this browser cannot decode directly. Please use JPEG/PNG or the Camera button.`
          );
          continue;
        }

        const file = prepared.file;
        const form = new FormData();
        form.append("file", file);
        if (store.activeProjectId) form.append("projectId", store.activeProjectId);
        if (store.activeConversationId) form.append("conversationId", store.activeConversationId);
        form.append("incognito", String(store.incognito));

        try {
          const res = await fetch("/api/upload", { method: "POST", body: form });
          if (res.ok) {
            const att = await res.json();
            store.addPendingAttachment({
              ...att,
              base64Data: att.base64Data || prepared.dataUrl,
            });
            continue;
          }
          // Fallback: if server upload fails for an image, attach compressed local base64 directly
          if (prepared.dataUrl && file.type.startsWith("image/")) {
            store.addPendingAttachment({
              id: crypto.randomUUID(),
              name: file.name,
              mimeType: file.type,
              sizeBytes: file.size,
              base64Data: prepared.dataUrl,
            });
            continue;
          }
          const err = await res.json().catch(() => ({}));
          setUploadError(err.error || `Failed to upload ${file.name}`);
        } catch {
          if (prepared.dataUrl && file.type.startsWith("image/")) {
            store.addPendingAttachment({
              id: crypto.randomUUID(),
              name: file.name,
              mimeType: file.type,
              sizeBytes: file.size,
              base64Data: prepared.dataUrl,
            });
          } else {
            setUploadError(`Network error while uploading ${file.name}.`);
          }
        }
      }
    } catch {
      setUploadError("Network error while uploading file.");
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleApproveTool = async (
    approvalId: string,
    toolName: string,
    decision: "allow_once" | "allow_chat" | "deny"
  ) => {
    if (decision === "allow_chat" && store.activeConversationId) {
      store.approveToolForConv(store.activeConversationId, toolName);
    }
    await fetch("/api/mcp/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalId, decision }),
    });
  };

  const runCompletion = async (
    convId: string,
    userMsg: ChatMessage,
    historyUpToUser: ChatMessage[]
  ) => {
    store.setIsStreaming(true);
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const assistantId = crypto.randomUUID();
    const startTime = Date.now();
    let thinkingText = "";
    let thinkingDoneMs: number | undefined;
    let bodyText = "";
    const citations: Citation[] = [];
    const toolCalls: ToolCallRecord[] = [];
    setUpgradeNotice(null);

    const initialAssistant: ChatMessage = {
      id: assistantId,
      conversationId: convId,
      parentId: userMsg.id,
      role: "assistant",
      content: "",
      model: store.selectedModel,
      createdAt: new Date().toISOString(),
    };
    store.upsertMessage(convId, initialAssistant);

    const convTitle =
      store.conversations.find((c) => c.id === convId)?.title || "New Chat";

    try {
      const res = await fetchWithRetry("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortRef.current.signal,
        body: JSON.stringify({
          conversationId: convId,
          conversationTitle: convTitle,
          userMessageId: userMsg.id,
          userParentId: userMsg.parentId,
          assistantMessageId: assistantId,
          projectId: store.activeProjectId,
          modelId: store.selectedModel,
          incognito: store.incognito,
          enableThinking: store.enableThinking,
          enableWebSearch: store.enableWebSearch,
          enableMcpTools: store.enableMcpTools,
          mcpApprovalMode: store.mcpApprovalMode,
          approvedToolNames: store.approvedToolsByConv[convId] ?? [],
          ephemeralMcpServers: !store.userEmail
            ? store.mcpServers.filter((s) => s.isEnabled)
            : undefined,
          writingStyle: store.writingStyle,
          customStylePrompt: store.customStylePrompt,
          customMemory: store.customMemory,
          projectInstructions: activeProject?.systemInstructions,
          messages: historyUpToUser.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments,
          })),
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        if (
          res.status === 402 ||
          errJson.code === "BUDGET_EXCEEDED" ||
          errJson.code === "PLAN_UPGRADE_REQUIRED"
        ) {
          setUpgradeNotice(errJson.error || "Upgrade required to continue.");
        }
        throw new Error(errJson.error || `API request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (!raw) continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === "thinking" && evt.delta) {
              thinkingText += evt.delta;
            } else if (evt.type === "text" && evt.delta) {
              if (thinkingText && !thinkingDoneMs) {
                thinkingDoneMs = Date.now() - startTime;
              }
              bodyText += evt.delta;
            } else if (evt.type === "citation" && evt.citation) {
              if (!citations.some((c) => c.url === evt.citation.url)) {
                citations.push(evt.citation);
              }
            } else if (
              (evt.type === "tool_approval_required" ||
                evt.type === "tool_call" ||
                evt.type === "tool_result") &&
              evt.toolCall
            ) {
              const incoming = evt.toolCall as ToolCallRecord;
              const existingIdx = toolCalls.findIndex((t) => t.id === incoming.id);
              if (existingIdx >= 0) toolCalls[existingIdx] = incoming;
              else toolCalls.push(incoming);
            } else if (evt.type === "error") {
              bodyText += `\n\n> **Error:** ${evt.error}`;
            }

            store.upsertMessage(convId, {
              ...initialAssistant,
              content: bodyText,
              thinkingContent: thinkingText || undefined,
              thinkingDurationMs: thinkingDoneMs,
              citations: [...citations],
              toolCalls: [...toolCalls],
            });
          } catch {
            // Skip malformed SSE line
          }
        }
      }

      const existingAll = Object.values(useChatStore.getState().artifactsByIdentifier).flat();
      const extracted = extractArtifactsFromMessage(bodyText, assistantId, existingAll);
      if (extracted.length > 0) {
        store.registerArtifacts(extracted);
      }

      store.upsertMessage(convId, {
        ...initialAssistant,
        content: bodyText,
        thinkingContent: thinkingText || undefined,
        thinkingDurationMs: thinkingDoneMs,
        citations,
        artifacts: extracted,
        toolCalls: [...toolCalls],
      });
      store.loadBillingStatus();
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        store.upsertMessage(convId, {
          ...initialAssistant,
          content:
            bodyText ||
            `> **Error:** ${(err as Error)?.message || "Check your server .env.local API keys."}`,
        });
      }
    } finally {
      store.setIsStreaming(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!input.trim() && store.pendingAttachments.length === 0) || store.isStreaming) return;

    const convId = store.activeConversationId ?? store.createConversation(store.activeProjectId);
    const parentId = thread.length > 0 ? thread[thread.length - 1].id : null;
    const isFirstTurn = thread.length === 0;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: convId,
      parentId,
      role: "user",
      content: input.trim(),
      attachments: [...store.pendingAttachments],
      createdAt: new Date().toISOString(),
    };

    setInput("");
    store.clearPendingAttachments();
    store.upsertMessage(convId, userMsg);

    if (isFirstTurn && !store.incognito) {
      fetch("/api/title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: userMsg.content }),
      })
        .then((r) => r.json())
        .then((d) => d.title && store.updateConversationTitle(convId, d.title))
        .catch(() => {});
    }

    await runCompletion(convId, userMsg, [...thread, userMsg]);
  };

  const handleSaveEditBranch = async (originalMsg: ChatMessage) => {
    if (!editDraft.trim() || !store.activeConversationId) return;
    const convId = store.activeConversationId;
    const idx = thread.findIndex((m) => m.id === originalMsg.id);
    const prefix = idx > 0 ? thread.slice(0, idx) : [];

    const forkedUserMsg: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: convId,
      parentId: originalMsg.parentId,
      role: "user",
      content: editDraft.trim(),
      attachments: originalMsg.attachments,
      createdAt: new Date().toISOString(),
    };

    setEditingMsgId(null);
    store.upsertMessage(convId, forkedUserMsg);
    await runCompletion(convId, forkedUserMsg, [...prefix, forkedUserMsg]);
  };

  const handleRegenerate = async (assistantMsg: ChatMessage) => {
    if (!store.activeConversationId || !assistantMsg.parentId || store.isStreaming) return;
    const idx = thread.findIndex((m) => m.id === assistantMsg.id);
    const prefix = idx > 0 ? thread.slice(0, idx) : [];
    const parentUser = prefix[prefix.length - 1];
    if (!parentUser) return;
    await runCompletion(store.activeConversationId, parentUser, prefix);
  };

  const handleShareChat = async () => {
    if (thread.length === 0) return;
    setShareNotice(null);
    const res = await fetch("/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: store.activeConversationId ?? undefined,
        title: activeConversation?.title || "Shared Aether Chat",
        model: store.selectedModel,
        messages: thread.map((m) => ({
          role: m.role,
          content: m.content,
          thinkingContent: m.thinkingContent,
          model: m.model,
          createdAt: m.createdAt,
        })),
      }),
    });
    const data = await res.json();
    if (res.ok && data.url) {
      await navigator.clipboard.writeText(data.url).catch(() => {});
      setShareNotice(`Public link copied: ${data.url}`);
    } else {
      setShareNotice(data.error || "Sign in with Supabase to create share links.");
    }
    setTimeout(() => setShareNotice(null), 4500);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop">
      {/* Mobile Slide-Over Backdrop */}
      {store.sidebarOpen && (
        <div
          onClick={() => store.setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm md:hidden"
        />
      )}

      {/* Responsive Collapsible Sidebar (Slide-Over Drawer on Mobile, Inline on Desktop) */}
      <aside
        className={`fixed md:relative inset-y-0 left-0 z-40 shrink-0 overflow-hidden transition-all duration-300 ease-smooth border-r border-black/10 dark:border-white/10 glass-elevated md:glass-panel flex flex-col ${
          store.sidebarOpen
            ? "w-72 translate-x-0"
            : "w-72 -translate-x-full md:w-0 md:translate-x-0 md:border-r-0"
        }`}
      >
        <div className="p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AetherMark size={22} />
            <span className="font-display font-semibold tracking-tight text-lg tracking-tight">Aether</span>
          </div>
          <button
            onClick={store.toggleSidebar}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            title="Collapse sidebar"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 space-y-1.5">
          <button
            onClick={() => store.setActiveConversationId(null)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white font-medium text-sm shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" /> New chat
          </button>

          <button
            onClick={() => setPaletteOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm transition-colors"
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#475569]" /> Search
            </span>
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[#475569]">
              ⌘K
            </kbd>
          </button>

          <button
            onClick={() => setProjectsOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm transition-colors"
          >
            <span className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-[#475569]" /> Projects
            </span>
            <span className="text-xs text-[#475569]">{store.projects.length}</span>
          </button>

          <button
            onClick={() => setMcpOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm transition-colors"
          >
            <span className="flex items-center gap-2">
              <Plug className="w-4 h-4 text-[#475569]" /> MCP Tools
            </span>
            <span className="text-xs text-[#475569]">
              {store.mcpServers.filter((s) => s.isEnabled).length}
            </span>
          </button>
        </div>

        {activeProject && (
          <div className="mx-3 mt-2 px-3 py-1.5 rounded-xl bg-aurora/10 border border-aurora/30 flex items-center justify-between text-xs">
            <span className="truncate font-medium text-aurora">{activeProject.name}</span>
            <button onClick={() => store.setActiveProjectId(null)}>
              <X className="w-3.5 h-3.5 text-aurora" />
            </button>
          </div>
        )}

        {/* Recent Conversations with Pin / Rename / Archive / Delete */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
            Recents
          </div>
          {visibleConversations.map((conv) => (
            <div
              key={conv.id}
              className={`group flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl text-sm cursor-pointer transition-colors ${
                store.activeConversationId === conv.id
                  ? "bg-black/[0.07] dark:bg-white/10 font-medium"
                  : "hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
              }`}
              onClick={() => {
                store.setActiveConversationId(conv.id);
                if (window.innerWidth < 768) store.setSidebarOpen(false);
              }}
            >
              {renamingConvId === conv.id ? (
                <div
                  className="flex items-center gap-1 flex-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && renameDraft.trim()) {
                        store.updateConversationTitle(conv.id, renameDraft.trim());
                        setRenamingConvId(null);
                      } else if (e.key === "Escape") {
                        setRenamingConvId(null);
                      }
                    }}
                    className="w-full px-1.5 py-0.5 rounded bg-white dark:bg-midnight-900 text-xs outline-none"
                  />
                  <button
                    onClick={() => {
                      if (renameDraft.trim()) {
                        store.updateConversationTitle(conv.id, renameDraft.trim());
                      }
                      setRenamingConvId(null);
                    }}
                    className="p-0.5 text-aurora"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 min-w-0">
                    {conv.isPinned && <Pin className="w-3 h-3 text-aurora shrink-0" />}
                    <span className="truncate">{conv.title}</span>
                  </div>
                  <div
                    className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => store.togglePinConversation(conv.id)}
                      className="p-1 rounded hover:text-aurora"
                      title={conv.isPinned ? "Unpin" : "Pin chat"}
                    >
                      <Pin className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => {
                        setRenamingConvId(conv.id);
                        setRenameDraft(conv.title);
                      }}
                      className="p-1 rounded hover:text-aurora"
                      title="Rename"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => store.archiveConversation(conv.id)}
                      className="p-1 rounded hover:text-amber-500"
                      title="Archive"
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => store.deleteConversation(conv.id)}
                      className="p-1 rounded hover:text-red-500"
                      title="Delete"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        {/* Bottom Controls */}
        <div className="p-3 border-t border-black/10 dark:border-white/10 space-y-1">
          <Link
            href="/analytics"
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm"
          >
            <BarChart3 className="w-4 h-4 text-[#475569]" /> Usage Analytics
          </Link>

          <button
            onClick={() => setBillingOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm"
          >
            <span className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-aurora" /> Plan & Billing
            </span>
            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-aurora/15 text-aurora font-semibold">
              {store.billingStatus?.planTier ?? "free"}
            </span>
          </button>

          <Link
            href="/settings"
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-sm"
          >
            <Settings className="w-4 h-4 text-[#475569]" /> Settings
          </Link>

          <div className="flex items-center justify-between gap-2 px-2 pt-1">
            {store.userEmail ? (
              <Link
                href="/profile"
                className="flex items-center gap-2 min-w-0 text-left hover:text-aurora transition-colors"
                title={`Open Profile (${store.userEmail})`}
              >
                {store.userAvatarUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={store.userAvatarUrl}
                    alt={store.userFullName || store.userEmail}
                    className="w-6 h-6 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/15"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#4F46E5] to-[#06B6D4] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    {(store.userFullName || store.userEmail).slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="text-xs font-medium truncate">
                  {store.userFullName || store.userEmail}
                </span>
              </Link>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-[#475569] dark:text-[#94A3B8] hover:text-aurora font-medium"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" /> Sign in
                </Link>
                <span className="text-[#94A3B8]">·</span>
                <Link
                  href="/signup"
                  className="text-aurora hover:underline font-medium"
                >
                  Sign up
                </Link>
              </div>
            )}
            <button
              onClick={() => store.setTheme(store.theme === "dark" ? "light" : "dark")}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              title="Toggle theme"
            >
              {store.theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Chat + Artifacts Split Container */}
      <main className="flex-1 flex min-w-0 h-full">
        <div className="flex-1 flex flex-col min-w-0 h-full relative">
          {/* Top Glass Header */}
          <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-black/5 dark:border-white/5">
            <div className="flex items-center gap-2 min-w-0">
              {!store.sidebarOpen && (
                <button
                  onClick={store.toggleSidebar}
                  className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                  title="Open sidebar"
                >
                  <PanelLeft className="w-4 h-4" />
                </button>
              )}

              <select
                aria-label="Select AI Model"
                value={store.selectedModel}
                disabled={store.modelsLoading || store.availableModels.length === 0}
                onChange={(e) => store.setSelectedModel(e.target.value)}
                className="px-3 py-1.5 rounded-xl glass-panel text-sm font-medium outline-none cursor-pointer max-w-[230px] sm:max-w-none disabled:opacity-60"
              >
                {store.modelsLoading ? (
                  <option value={store.selectedModel} className="bg-white dark:bg-midnight-900">
                    Testing AI API keys...
                  </option>
                ) : store.availableModels.length === 0 ? (
                  <option value="" className="bg-white dark:bg-midnight-900">
                    No working AI models found
                  </option>
                ) : (
                  Array.from(new Set(store.availableModels.map((m) => m.provider))).map((prov) => (
                    <optgroup
                      key={prov}
                      label={PROVIDER_DISPLAY_NAMES[prov] || prov}
                      className="bg-white dark:bg-midnight-900"
                    >
                      {store.availableModels
                        .filter((m) => m.provider === prov)
                        .map((m) => (
                          <option
                            key={m.id}
                            value={m.id}
                            className="bg-white dark:bg-midnight-900"
                          >
                            {m.name}{m.supportsVision ? " · Vision" : ""}{m.latencyMs ? ` (${m.latencyMs}ms)` : ""}
                          </option>
                        ))}
                    </optgroup>
                  ))
                )}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStudio3dOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-medium glass-panel hover:border-aurora/60 transition-all"
                title="Open Interactive 3D Model Studio (.glb, .gltf, .obj, .stl)"
              >
                <Box className="w-3.5 h-3.5 text-aurora" />
                <span className="hidden sm:inline">3D Studio</span>
              </button>

              {store.activeConversationId && store.projects.length > 0 && (
                <select
                  aria-label="Move chat to project"
                  value={activeConversation?.projectId ?? ""}
                  onChange={(e) =>
                    store.moveConversationToProject(
                      store.activeConversationId!,
                      e.target.value || null
                    )
                  }
                  className="hidden md:block px-2.5 py-1.5 rounded-xl glass-panel text-xs outline-none cursor-pointer max-w-[130px]"
                  title="Assign chat to Project"
                >
                  <option value="" className="bg-white dark:bg-midnight-900">No Project</option>
                  {store.projects.map((p) => (
                    <option key={p.id} value={p.id} className="bg-white dark:bg-midnight-900">
                      {p.name}
                    </option>
                  ))}
                </select>
              )}

              {thread.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleShareChat}
                    className="p-2 rounded-xl glass-panel hover:border-aurora/50"
                    title="Create public share link"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setExportMenuOpen((v) => !v)}
                      className="p-2 rounded-xl glass-panel hover:border-aurora/50"
                      title="Export conversation"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {exportMenuOpen && (
                      <div className="absolute right-0 mt-1.5 w-44 rounded-2xl glass-elevated shadow-xl p-1.5 z-30 text-xs">
                        <button
                          onClick={() => {
                            const title = activeConversation?.title || "aether-chat";
                            downloadTextFile(
                              `${title.slice(0, 40)}.md`,
                              formatConversationMarkdown(title, thread),
                              "text/markdown"
                            );
                            setExportMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          Export Markdown (.md)
                        </button>
                        <button
                          onClick={() => {
                            const title = activeConversation?.title || "aether-chat";
                            downloadTextFile(
                              `${title.slice(0, 40)}.json`,
                              JSON.stringify({ title, messages: thread }, null, 2),
                              "application/json"
                            );
                            setExportMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          Export JSON (.json)
                        </button>
                        <button
                          onClick={() => {
                            exportConversationPdf(activeConversation?.title || "Aether Chat", thread);
                            setExportMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          Print / Save as PDF
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => store.setIncognito(!store.incognito)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                  store.incognito
                    ? "bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/40"
                    : "glass-panel hover:bg-black/5 dark:hover:bg-white/5"
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{store.incognito ? "Incognito On" : "Incognito"}</span>
              </button>
            </div>
          </header>

          {/* Status Banners */}
          {!store.modelsLoading && store.availableModels.length === 0 && (
            <div className="px-4 py-2 flex flex-wrap items-center justify-center gap-3 text-xs bg-red-500/10 border-b border-red-500/25 text-red-700 dark:text-red-300">
              <span>
                No live AI models available.{" "}
                {store.failedModels[0]?.reason
                  ? store.failedModels[0].reason.slice(0, 120)
                  : "Check GOOGLE_GENERATIVE_AI_API_KEY in .env.local."}
              </span>
              <Link
                href="/settings"
                className="px-2.5 py-0.5 rounded-lg bg-aurora text-white font-medium"
              >
                Open Settings & Retest
              </Link>
            </div>
          )}
          {store.incognito && (
            <div className="px-4 py-2 text-center text-xs bg-violet-500/[0.12] border-b border-violet-500/20 text-violet-800 dark:text-violet-200 backdrop-blur-md">
              Incognito mode active — messages and files are never stored in Supabase or local history.
            </div>
          )}

          {billingBanner && (
            <div className="px-4 py-2 flex items-center justify-center gap-3 text-xs bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-800 dark:text-emerald-200">
              <span>{billingBanner}</span>
              <button onClick={() => setBillingBanner(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {shareNotice && (
            <div className="px-4 py-2 text-center text-xs bg-aurora/15 border-b border-aurora/25 text-aurora">
              {shareNotice}
            </div>
          )}

          {upgradeNotice && (
            <div className="px-4 py-2 flex items-center justify-center gap-3 text-xs bg-amber-500/15 border-b border-amber-500/25 text-amber-900 dark:text-amber-200">
              <span>{upgradeNotice}</span>
              <button
                onClick={() => setBillingOpen(true)}
                className="px-2.5 py-0.5 rounded-lg bg-aurora text-white font-medium"
              >
                Open Plan & Billing
              </button>
            </div>
          )}

          {/* Message Stream */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6">
            {thread.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center max-w-2xl mx-auto text-center space-y-5">
                <AetherMark size={44} />
                <h1 className="font-display font-semibold tracking-tight text-3xl sm:text-4xl">
                  {activeProject
                    ? `Exploring ${activeProject.name}`
                    : "What would you like to learn today?"}
                </h1>
                <p className="text-sm text-[#475569] dark:text-[#94A3B8] max-w-lg leading-relaxed">
                  Your universal knowledge companion — backed by live web search, verified AI models, document understanding, voice &amp; camera vision, and an interactive 3D Model Studio.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full pt-2">
                  {[
                    "Explain how quantum entanglement works in simple everyday terms",
                    "What are the biggest renewable energy breakthroughs in 2026?",
                    "Give me a clear timeline of the Vijayanagara Empire and its legacy",
                    "Compare how electric vehicles and hydrogen fuel cells work",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInput(prompt)}
                      className="p-3.5 rounded-2xl glass-panel hover:border-aurora/50 hover:-translate-y-0.5 text-left text-xs leading-relaxed transition-all"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setStudio3dOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-panel hover:border-aurora/60 text-xs font-medium text-aurora transition-all"
                >
                  <Box className="w-3.5 h-3.5" /> Open Interactive 3D Studio (.GLB / .OBJ / .STL)
                </button>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6 pb-8">
                {thread.map((msg) => {
                  const branch = branches[msg.id];
                  const parentKey = msg.parentId ?? "root";
                  const isUser = msg.role === "user";

                  return (
                    <div
                      key={msg.id}
                      className={`group flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      {isUser ? (
                        <div className="max-w-[85%] rounded-3xl px-4 py-3 bg-[#E6EEF9] dark:bg-[#172136] text-[15px]">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2.5">
                              {msg.attachments.map((att) => {
                                const imgSrc = att.base64Data || att.signedUrl;
                                const isImg =
                                  att.mimeType.startsWith("image/") ||
                                  /\.(png|jpe?g|webp|gif)$/i.test(att.name || "");
                                return isImg && imgSrc ? (
                                  <div
                                    key={att.id}
                                    className="overflow-hidden rounded-2xl border border-black/10 dark:border-white/15 bg-black/5"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={imgSrc}
                                      alt={att.name}
                                      className="max-h-48 max-w-[240px] object-cover block"
                                    />
                                  </div>
                                ) : (
                                  <div
                                    key={att.id}
                                    className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-aurora shrink-0" />
                                    <span className="max-w-[160px] truncate">{att.name}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {editingMsgId === msg.id ? (
                            <div className="space-y-2 min-w-[280px]">
                              <textarea
                                value={editDraft}
                                onChange={(e) => setEditDraft(e.target.value)}
                                rows={3}
                                className="w-full p-2 rounded-xl bg-white dark:bg-midnight-900 text-sm outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  onClick={() => setEditingMsgId(null)}
                                  className="px-3 py-1 rounded-lg text-xs hover:bg-black/5"
                                >
                                  Cancel
                                </button>
                                <button
                                  onClick={() => handleSaveEditBranch(msg)}
                                  className="px-3 py-1 rounded-lg text-xs bg-aurora text-white"
                                >
                                  Save & Fork Branch
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                          )}
                        </div>
                      ) : (
                        <div className="w-full flex gap-3.5">
                          <div className="pt-1 shrink-0">
                            <AetherMark
                              size={20}
                              spinning={
                                store.isStreaming && msg.id === thread[thread.length - 1]?.id
                              }
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            {msg.thinkingContent && (
                              <ThinkingBlock
                                content={msg.thinkingContent}
                                durationMs={msg.thinkingDurationMs}
                                isStreaming={
                                  store.isStreaming &&
                                  msg.id === thread[thread.length - 1]?.id &&
                                  !msg.content
                                }
                              />
                            )}

                            {msg.toolCalls && msg.toolCalls.length > 0 && (
                              <div className="mb-2">
                                {msg.toolCalls.map((call) => (
                                  <ToolCallCard
                                    key={call.id}
                                    call={call}
                                    onApproveDecision={handleApproveTool}
                                  />
                                ))}
                              </div>
                            )}

                            <MarkdownRenderer
                              content={msg.content}
                              artifacts={msg.artifacts}
                              onOpenArtifact={(id, v) => store.openArtifact(id, v)}
                            />

                            {msg.citations && msg.citations.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {msg.citations.map((cit, i) => (
                                  <a
                                    key={cit.url}
                                    href={cit.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full glass-panel hover:border-aurora/50 transition-colors"
                                  >
                                    <span className="font-semibold text-aurora">[{i + 1}]</span>
                                    <span className="max-w-[160px] truncate">{cit.source || cit.title}</span>
                                    <ExternalLink className="w-3 h-3 opacity-60" />
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Message Action Bar + Branch Switcher */}
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8] opacity-80 group-hover:opacity-100 transition-opacity">
                        {branch && branch.siblings.length > 1 && (
                          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-black/5 dark:bg-white/10">
                            <button
                              disabled={branch.activeIndex === 0}
                              onClick={() =>
                                store.selectBranch(
                                  parentKey,
                                  branch.siblings[branch.activeIndex - 1].id
                                )
                              }
                              className="disabled:opacity-30"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono">
                              {branch.activeIndex + 1} / {branch.siblings.length}
                            </span>
                            <button
                              disabled={branch.activeIndex === branch.siblings.length - 1}
                              onClick={() =>
                                store.selectBranch(
                                  parentKey,
                                  branch.siblings[branch.activeIndex + 1].id
                                )
                              }
                              className="disabled:opacity-30"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {isUser ? (
                          <button
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditDraft(msg.content);
                            }}
                            className="inline-flex items-center gap-1 hover:text-aurora"
                            title="Edit and fork branch"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                        ) : (
                          <button
                            onClick={() => handleRegenerate(msg)}
                            className="inline-flex items-center gap-1 hover:text-aurora"
                            title="Regenerate as new branch"
                          >
                            <RotateCcw className="w-3 h-3" /> Retry
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Floating Glassmorphic Composer */}
          <div className="px-4 pb-5 pt-2">
            <form
              onSubmit={handleSend}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length) {
                  handleFileUpload(e.dataTransfer.files);
                }
              }}
              className="max-w-3xl mx-auto rounded-3xl glass-elevated shadow-lg p-3 transition-all focus-within:ring-2 focus-within:ring-aurora/30"
            >
              {uploadError && (
                <div className="mb-2 px-3 py-1.5 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 text-xs flex items-center justify-between">
                  <span>{uploadError}</span>
                  <button type="button" onClick={() => setUploadError(null)}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {store.pendingAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pb-2.5 px-1">
                  {store.pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-black/5 dark:bg-white/10 text-xs"
                    >
                      {att.base64Data && att.mimeType.startsWith("image/") ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={att.base64Data}
                          alt={att.name}
                          className="w-7 h-7 rounded-lg object-cover border border-black/10 dark:border-white/15 shrink-0"
                        />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-aurora shrink-0" />
                      )}
                      <span className="max-w-[160px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => store.removePendingAttachment(att.id)}
                      >
                        <X className="w-3.5 h-3.5 opacity-60 hover:opacity-100" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const pastedFiles = e.clipboardData?.files;
                  if (pastedFiles && pastedFiles.length > 0) {
                    e.preventDefault();
                    handleFileUpload(pastedFiles);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                rows={2}
                placeholder="Ask Aether AI anything..."
                className="w-full resize-none bg-transparent px-2 py-1 text-[15px] outline-none placeholder:text-[#64748B]"
              />

              <div className="flex items-center justify-between pt-2 px-1">
                <div className="flex items-center gap-1 flex-wrap">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.docx,.xlsx,.csv,.txt,.md"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingFile}
                    className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#475569] dark:text-[#94A3B8]"
                    title="Upload images, PDFs, Word docs, or spreadsheets"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#475569] dark:text-[#94A3B8]"
                    title="Capture photo with camera"
                  >
                    <Camera className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => store.setEnableThinking(!store.enableThinking)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                      store.enableThinking
                        ? "bg-aurora/15 text-aurora"
                        : "hover:bg-black/5 dark:hover:bg-white/10 text-[#475569]"
                    }`}
                    title="Extended Thinking"
                  >
                    <Brain className="w-3.5 h-3.5" /> Thinking
                  </button>

                  <button
                    type="button"
                    onClick={() => store.setEnableWebSearch(!store.enableWebSearch)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                      store.enableWebSearch
                        ? "bg-aurora/15 text-aurora"
                        : "hover:bg-black/5 dark:hover:bg-white/10 text-[#475569]"
                    }`}
                    title="Live Web Search"
                  >
                    <Globe className="w-3.5 h-3.5" /> Search
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      store.mcpServers.length === 0
                        ? setMcpOpen(true)
                        : store.setEnableMcpTools(!store.enableMcpTools)
                    }
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                      store.enableMcpTools && store.mcpServers.some((s) => s.isEnabled)
                        ? "bg-aurora/15 text-aurora"
                        : "hover:bg-black/5 dark:hover:bg-white/10 text-[#475569]"
                    }`}
                    title="Toggle MCP Tool Calling"
                  >
                    <Plug className="w-3.5 h-3.5" /> MCP
                  </button>

                  <span
                    className="hidden lg:inline-block ml-1.5 text-[11px] font-mono text-[#64748B]"
                    title="Estimated Context Window Usage"
                  >
                    ~{usedTokens.toLocaleString()} tok ({contextPct}%)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVoiceOpen(true)}
                    className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#475569] dark:text-[#94A3B8]"
                    title="Live Voice & Camera Mode"
                  >
                    <Mic className="w-4 h-4" />
                  </button>

                  {store.isStreaming ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="p-2 rounded-xl bg-black dark:bg-white text-white dark:text-black"
                      title="Stop generating"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={(!input.trim() && store.pendingAttachments.length === 0) || store.availableModels.length === 0}
                      className="p-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 disabled:opacity-40 text-white shadow-sm transition-all"
                      title="Send message"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* Split-Screen Interactive Artifacts Panel */}
        <ArtifactPanel onRequestRefine={(prefill) => setInput(prefill)} />
      </main>

      {/* Modals */}
      <LiveVoiceModal
        open={voiceOpen}
        modelId={store.selectedModel}
        onClose={() => setVoiceOpen(false)}
      />
      <CameraCaptureModal
        open={cameraOpen}
        onCapture={(att) => store.addPendingAttachment(att)}
        onClose={() => setCameraOpen(false)}
      />
      <ProjectsModal open={projectsOpen} onClose={() => setProjectsOpen(false)} />
      <McpModal
        open={mcpOpen}
        onClose={() => setMcpOpen(false)}
        onOpenBilling={() => setBillingOpen(true)}
      />
      <BillingModal open={billingOpen} onClose={() => setBillingOpen(false)} />
      <Model3DStudioModal
        open={studio3dOpen}
        defaultPreset={default3dPreset}
        onClose={() => setStudio3dOpen(false)}
        onAttachSnapshot={(att, suggestedPrompt) => {
          store.addPendingAttachment(att);
          setInput(suggestedPrompt);
        }}
      />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenMcp={() => setMcpOpen(true)}
        onOpenBilling={() => setBillingOpen(true)}
        onOpen3DStudio={() => setStudio3dOpen(true)}
        onNavigateAnalytics={() => router.push("/analytics")}
      />
    </div>
  );
}
