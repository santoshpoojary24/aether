"use client";

import { create } from "zustand";
import {
  ArtifactItem,
  Attachment,
  BillingStatus,
  ChatMessage,
  Conversation,
  McpApprovalMode,
  McpServerConfig,
  GeminiKeyMode,
  McpToolDefinition,
  ModelConfig,
  ModelProbeFailure,
  AIProvider,
  Project,
  ProviderStatusSummary,
  WritingStyleId,
} from "@/types/chat";
import { createClient } from "@/lib/supabase/client";

const GUEST_STORAGE_KEY = "aether-guest-workspace-v1";

interface GuestSnapshot {
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
  projects: Project[];
  mcpServers: McpServerConfig[];
  customMemory: string;
  writingStyle: WritingStyleId;
  customStylePrompt: string;
  mcpApprovalMode: McpApprovalMode;
}

function saveGuestState(state: ChatState) {
  if (typeof window === "undefined" || state.incognito || state.userEmail) return;
  try {
    const snap: GuestSnapshot = {
      conversations: state.conversations.slice(0, 50),
      messagesByConv: state.messagesByConv,
      projects: state.projects,
      mcpServers: state.mcpServers.map((s) => ({ ...s, authToken: undefined })),
      customMemory: state.customMemory,
      writingStyle: state.writingStyle,
      customStylePrompt: state.customStylePrompt,
      mcpApprovalMode: state.mcpApprovalMode,
    };
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Quota exceeded or restricted storage
  }
}

function loadGuestState(): Partial<GuestSnapshot> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<GuestSnapshot>;
  } catch {
    return null;
  }
}

interface ChatState {
  theme: "light" | "dark";
  sidebarOpen: boolean;
  incognito: boolean;
  selectedModel: string;
  availableModels: Array<ModelConfig & { latencyMs?: number }>;
  failedModels: ModelProbeFailure[];
  providerStatuses: Partial<Record<AIProvider, ProviderStatusSummary>>;
  geminiSurface: GeminiKeyMode;
  modelsLoading: boolean;
  enableThinking: boolean;
  enableWebSearch: boolean;
  enableMcpTools: boolean;
  mcpApprovalMode: McpApprovalMode;
  approvedToolsByConv: Record<string, string[]>;
  writingStyle: WritingStyleId;
  customStylePrompt: string;
  customMemory: string;

  projects: Project[];
  activeProjectId: string | null;

  mcpServers: McpServerConfig[];
  billingStatus: BillingStatus | null;

  conversations: Conversation[];
  activeConversationId: string | null;
  messagesByConv: Record<string, ChatMessage[]>;
  selectedBranchByParent: Record<string, string>;

  artifactsByIdentifier: Record<string, ArtifactItem[]>;
  activeArtifactId: string | null;
  activeArtifactVersion: number | null;
  artifactPanelOpen: boolean;

  pendingAttachments: Attachment[];
  isStreaming: boolean;
  userEmail: string | null;
  userFullName: string;
  userAvatarUrl: string | null;

  setTheme: (theme: "light" | "dark") => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setIncognito: (val: boolean) => void;
  setSelectedModel: (id: string) => void;
  loadAvailableModels: (forceRefresh?: boolean) => Promise<void>;
  setEnableThinking: (val: boolean) => void;
  setEnableWebSearch: (val: boolean) => void;
  setEnableMcpTools: (val: boolean) => void;
  setMcpApprovalMode: (mode: McpApprovalMode) => void;
  approveToolForConv: (convId: string, toolName: string) => void;
  setWritingStyle: (style: WritingStyleId, customPrompt?: string) => void;
  setCustomMemory: (memory: string) => void;
  setUserEmail: (email: string | null) => void;
  setUserFullName: (name: string) => void;

  setActiveProjectId: (id: string | null) => void;
  addProject: (project: Project) => void;
  setProjects: (projects: Project[]) => void;

  setMcpServers: (servers: McpServerConfig[]) => void;
  addMcpServer: (server: McpServerConfig) => void;
  toggleMcpServer: (id: string, isEnabled: boolean) => void;
  removeMcpServer: (id: string) => void;
  updateMcpServerTools: (id: string, tools: McpToolDefinition[], syncedAt: string) => void;
  loadMcpServers: () => Promise<void>;
  loadBillingStatus: () => Promise<void>;

  createConversation: (projectId?: string | null) => string;
  setActiveConversationId: (id: string | null) => void;
  updateConversationTitle: (id: string, title: string) => void;
  togglePinConversation: (id: string) => void;
  archiveConversation: (id: string) => void;
  moveConversationToProject: (id: string, projectId: string | null) => void;
  deleteConversation: (id: string) => void;

  upsertMessage: (convId: string, msg: ChatMessage) => void;
  selectBranch: (parentKey: string, childId: string) => void;

  registerArtifacts: (items: ArtifactItem[]) => void;
  saveEditedArtifactVersion: (identifier: string, newContent: string) => void;
  openArtifact: (identifier: string, version?: number) => void;
  closeArtifactPanel: () => void;

  addPendingAttachment: (att: Attachment) => void;
  removePendingAttachment: (id: string) => void;
  clearPendingAttachments: () => void;
  setIsStreaming: (val: boolean) => void;

  hydrateFromSupabase: () => Promise<() => void>;
  signOut: () => Promise<void>;
}

export const useChatStore = create<ChatState>((set, get) => ({
  theme: "light",
  sidebarOpen: true,
  incognito: false,
  selectedModel: "gemini-3-flash-preview",
  availableModels: [],
  failedModels: [],
  providerStatuses: {},
  geminiSurface: "missing",
  modelsLoading: true,
  enableThinking: true,
  enableWebSearch: true,
  enableMcpTools: true,
  mcpApprovalMode: "ask",
  approvedToolsByConv: {},
  writingStyle: "normal",
  customStylePrompt: "",
  customMemory: "",

  projects: [],
  activeProjectId: null,

  mcpServers: [],
  billingStatus: null,

  conversations: [],
  activeConversationId: null,
  messagesByConv: {},
  selectedBranchByParent: {},

  artifactsByIdentifier: {},
  activeArtifactId: null,
  activeArtifactVersion: null,
  artifactPanelOpen: false,

  pendingAttachments: [],
  isStreaming: false,
  userEmail: null,
  userFullName: "",
  userAvatarUrl: null,

  setTheme: (theme) => {
    set({ theme });
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", theme === "dark");
      localStorage.setItem("aether-theme", theme);
    }
  },
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setIncognito: (incognito) =>
    set({ incognito, activeConversationId: null, artifactPanelOpen: false }),
  setSelectedModel: (selectedModel) => set({ selectedModel }),

  loadAvailableModels: async (forceRefresh = false) => {
    set({ modelsLoading: true });
    try {
      const url = forceRefresh ? "/api/models?refresh=true" : "/api/models";
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      const liveModels = Array.isArray(data.models)
        ? (data.models as Array<ModelConfig & { latencyMs?: number }>)
        : [];
      const current = get().selectedModel;
      const nextSelected =
        liveModels.length > 0 && !liveModels.some((m) => m.id === current)
          ? liveModels[0].id
          : current;

      set({
        availableModels: liveModels,
        failedModels: Array.isArray(data.failedModels) ? data.failedModels : [],
        providerStatuses: (data.providerStatuses && typeof data.providerStatuses === "object") ? data.providerStatuses : {},
        geminiSurface: (data.geminiKeyMode as GeminiKeyMode) ?? "missing",
        selectedModel: nextSelected,
      });
    } finally {
      set({ modelsLoading: false });
    }
  },
  setEnableThinking: (enableThinking) => set({ enableThinking }),
  setEnableWebSearch: (enableWebSearch) => set({ enableWebSearch }),
  setEnableMcpTools: (enableMcpTools) => set({ enableMcpTools }),
  setMcpApprovalMode: (mcpApprovalMode) => {
    set({ mcpApprovalMode });
    saveGuestState(get());
  },
  approveToolForConv: (convId, toolName) =>
    set((s) => {
      const existing = s.approvedToolsByConv[convId] ?? [];
      if (existing.includes(toolName)) return s;
      return {
        approvedToolsByConv: {
          ...s.approvedToolsByConv,
          [convId]: [...existing, toolName],
        },
      };
    }),
  setWritingStyle: (writingStyle, customPrompt) => {
    set((s) => ({
      writingStyle,
      customStylePrompt: customPrompt ?? s.customStylePrompt,
    }));
    saveGuestState(get());
  },
  setCustomMemory: (customMemory) => {
    set({ customMemory });
    saveGuestState(get());
  },
  setUserEmail: (userEmail) => set({ userEmail }),
  setUserFullName: (userFullName) => set({ userFullName }),

  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
  addProject: (project) => {
    set((s) => ({ projects: [project, ...s.projects] }));
    saveGuestState(get());
  },
  setProjects: (projects) => set({ projects }),

  setMcpServers: (mcpServers) => set({ mcpServers }),
  addMcpServer: (server) => {
    set((s) => ({ mcpServers: [server, ...s.mcpServers] }));
    saveGuestState(get());
  },
  toggleMcpServer: (id, isEnabled) => {
    set((s) => ({
      mcpServers: s.mcpServers.map((srv) => (srv.id === id ? { ...srv, isEnabled } : srv)),
    }));
    saveGuestState(get());
  },
  removeMcpServer: (id) => {
    set((s) => ({ mcpServers: s.mcpServers.filter((srv) => srv.id !== id) }));
    saveGuestState(get());
  },
  updateMcpServerTools: (id, tools, syncedAt) => {
    set((s) => ({
      mcpServers: s.mcpServers.map((srv) =>
        srv.id === id ? { ...srv, cachedTools: tools, lastSyncedAt: syncedAt } : srv
      ),
    }));
    saveGuestState(get());
  },

  loadMcpServers: async () => {
    try {
      const res = await fetch("/api/mcp/servers");
      if (!res.ok) return;
      const data = await res.json();
      if (data.authenticated && Array.isArray(data.servers)) {
        set({ mcpServers: data.servers });
      }
    } catch {
      // Local fallback
    }
  },

  loadBillingStatus: async () => {
    try {
      const res = await fetch("/api/billing/status");
      if (!res.ok) return;
      const status: BillingStatus = await res.json();
      set({ billingStatus: status });
    } catch {
      // Ignore
    }
  },

  createConversation: (projectId = null) => {
    const id = crypto.randomUUID();
    const { selectedModel, incognito } = get();
    const conv: Conversation = {
      id,
      projectId,
      title: incognito ? "Incognito Chat" : "New Chat",
      model: selectedModel,
      isPinned: false,
      isArchived: false,
      updatedAt: new Date().toISOString(),
    };
    set((s) => ({
      conversations: incognito ? s.conversations : [conv, ...s.conversations],
      activeConversationId: id,
      messagesByConv: { ...s.messagesByConv, [id]: [] },
    }));
    saveGuestState(get());
    return id;
  },

  setActiveConversationId: (id) => set({ activeConversationId: id }),

  updateConversationTitle: (id, title) => {
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c
      ),
    }));
    saveGuestState(get());
    if (!get().incognito) {
      const supabase = createClient();
      if (supabase) {
        supabase
          .from("conversations")
          .update({ title, updated_at: new Date().toISOString() })
          .eq("id", id)
          .then(() => {});
      }
    }
  },

  togglePinConversation: (id) => {
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    const nextPinned = !target.isPinned;
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, isPinned: nextPinned } : c
      ),
    }));
    saveGuestState(get());
    const supabase = createClient();
    if (supabase) {
      supabase.from("conversations").update({ is_pinned: nextPinned }).eq("id", id).then(() => {});
    }
  },

  archiveConversation: (id) => {
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, isArchived: true } : c
      ),
      activeConversationId: s.activeConversationId === id ? null : s.activeConversationId,
    }));
    saveGuestState(get());
    const supabase = createClient();
    if (supabase) {
      supabase.from("conversations").update({ is_archived: true }).eq("id", id).then(() => {});
    }
  },

  moveConversationToProject: (id, projectId) => {
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, projectId } : c
      ),
    }));
    saveGuestState(get());
    const supabase = createClient();
    if (supabase) {
      supabase.from("conversations").update({ project_id: projectId }).eq("id", id).then(() => {});
    }
  },

  deleteConversation: (id) => {
    set((s) => {
      const nextMap = { ...s.messagesByConv };
      delete nextMap[id];
      return {
        conversations: s.conversations.filter((c) => c.id !== id),
        messagesByConv: nextMap,
        activeConversationId: s.activeConversationId === id ? null : s.activeConversationId,
      };
    });
    saveGuestState(get());
    const supabase = createClient();
    if (supabase) {
      supabase.from("conversations").delete().eq("id", id).then(() => {});
    }
  },

  upsertMessage: (convId, msg) => {
    set((s) => {
      const existing = s.messagesByConv[convId] ?? [];
      const idx = existing.findIndex((m) => m.id === msg.id);
      const updated =
        idx >= 0 ? existing.map((m, i) => (i === idx ? msg : m)) : [...existing, msg];

      const parentKey = msg.parentId ?? "root";
      return {
        messagesByConv: { ...s.messagesByConv, [convId]: updated },
        selectedBranchByParent: {
          ...s.selectedBranchByParent,
          [parentKey]: msg.id,
        },
      };
    });
    saveGuestState(get());
  },

  selectBranch: (parentKey, childId) =>
    set((s) => ({
      selectedBranchByParent: { ...s.selectedBranchByParent, [parentKey]: childId },
    })),

  registerArtifacts: (items) =>
    set((s) => {
      if (!items.length) return s;
      const next = { ...s.artifactsByIdentifier };
      for (const item of items) {
        const versions = next[item.identifier] ?? [];
        const existsIdx = versions.findIndex((v) => v.id === item.id);
        if (existsIdx >= 0) {
          versions[existsIdx] = item;
        } else {
          versions.push({ ...item, version: versions.length + 1 });
        }
        next[item.identifier] = [...versions];
      }
      const latest = items[items.length - 1];
      const latestVersions = next[latest.identifier];
      return {
        artifactsByIdentifier: next,
        activeArtifactId: latest.identifier,
        activeArtifactVersion: latestVersions[latestVersions.length - 1].version,
        artifactPanelOpen: true,
      };
    }),

  saveEditedArtifactVersion: (identifier, newContent) =>
    set((s) => {
      const versions = s.artifactsByIdentifier[identifier];
      if (!versions?.length) return s;
      const latest = versions[versions.length - 1];
      const nextVersion = latest.version + 1;
      const edited: ArtifactItem = {
        ...latest,
        id: `${identifier}-edit-${Date.now()}`,
        content: newContent,
        version: nextVersion,
        createdAt: new Date().toISOString(),
      };
      return {
        artifactsByIdentifier: {
          ...s.artifactsByIdentifier,
          [identifier]: [...versions, edited],
        },
        activeArtifactId: identifier,
        activeArtifactVersion: nextVersion,
      };
    }),

  openArtifact: (identifier, version) =>
    set((s) => {
      const list = s.artifactsByIdentifier[identifier];
      if (!list?.length) return s;
      return {
        activeArtifactId: identifier,
        activeArtifactVersion: version ?? list[list.length - 1].version,
        artifactPanelOpen: true,
      };
    }),

  closeArtifactPanel: () => set({ artifactPanelOpen: false }),

  addPendingAttachment: (att) =>
    set((s) => ({ pendingAttachments: [...s.pendingAttachments, att] })),
  removePendingAttachment: (id) =>
    set((s) => ({
      pendingAttachments: s.pendingAttachments.filter((a) => a.id !== id),
    })),
  clearPendingAttachments: () => set({ pendingAttachments: [] }),
  setIsStreaming: (isStreaming) => set({ isStreaming }),

  hydrateFromSupabase: async () => {
    await Promise.all([get().loadAvailableModels(false), get().loadBillingStatus(), get().loadMcpServers()]);

    const supabase = createClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;

    // Guest localStorage hydration when unauthenticated
    if (!supabase || !user) {
      const guest = loadGuestState();
      if (guest) {
        set((s) => ({
          conversations: guest.conversations ?? s.conversations,
          messagesByConv: guest.messagesByConv ?? s.messagesByConv,
          projects: guest.projects ?? s.projects,
          mcpServers: guest.mcpServers ?? s.mcpServers,
          customMemory: guest.customMemory ?? s.customMemory,
          writingStyle: guest.writingStyle ?? s.writingStyle,
          customStylePrompt: guest.customStylePrompt ?? s.customStylePrompt,
          mcpApprovalMode: guest.mcpApprovalMode ?? s.mcpApprovalMode,
        }));
      }
      return () => {};
    }

    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const metaAvatar =
      (typeof meta.avatar_url === "string" && meta.avatar_url) ||
      (typeof meta.picture === "string" && meta.picture) ||
      null;
    const metaName =
      (typeof meta.full_name === "string" && meta.full_name) ||
      (typeof meta.name === "string" && meta.name) ||
      "";
    set({
      userEmail: user.email ?? null,
      userFullName: metaName,
      userAvatarUrl: metaAvatar,
    });

    const [profileRes, projRes, convRes, msgRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      supabase.from("projects").select("*").order("updated_at", { ascending: false }),
      supabase.from("conversations").select("*").order("updated_at", { ascending: false }),
      supabase.from("messages").select("*").order("created_at", { ascending: true }),
    ]);

    if (profileRes.data) {
      set({
        userFullName: profileRes.data.full_name || metaName,
        userAvatarUrl: profileRes.data.avatar_url || metaAvatar,
        customMemory: profileRes.data.custom_memory || "",
        writingStyle: (profileRes.data.writing_style as WritingStyleId) || "normal",
        customStylePrompt: profileRes.data.custom_style_prompt || "",
      });
    }

    if (projRes.data) {
      set({
        projects: projRes.data.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description || "",
          systemInstructions: p.system_instructions || "",
          color: p.color || "#4F46E5",
          updatedAt: p.updated_at,
        })),
      });
    }

    if (convRes.data) {
      const grouped: Record<string, ChatMessage[]> = {};
      for (const m of msgRes.data ?? []) {
        const list = grouped[m.conversation_id] ?? [];
        list.push({
          id: m.id,
          conversationId: m.conversation_id,
          parentId: m.parent_id,
          role: m.role,
          content: m.content,
          thinkingContent: m.thinking_content ?? undefined,
          thinkingDurationMs: m.thinking_duration_ms ?? undefined,
          model: m.model ?? undefined,
          attachments: m.attachments ?? [],
          citations: m.citations ?? [],
          artifacts: m.artifacts ?? [],
          toolCalls: m.tool_calls ?? [],
          tokenCount: m.token_count ?? 0,
          createdAt: m.created_at,
        });
        grouped[m.conversation_id] = list;
      }

      const restoredArtifacts: Record<string, ArtifactItem[]> = {};
      for (const msgs of Object.values(grouped)) {
        for (const m of msgs) {
          for (const art of m.artifacts ?? []) {
            const list = restoredArtifacts[art.identifier] ?? [];
            list.push(art);
            restoredArtifacts[art.identifier] = list;
          }
        }
      }

      set({
        conversations: convRes.data.map((c) => ({
          id: c.id,
          projectId: c.project_id,
          title: c.title,
          model: c.model,
          isPinned: c.is_pinned,
          isArchived: c.is_archived,
          updatedAt: c.updated_at,
        })),
        messagesByConv: grouped,
        artifactsByIdentifier: restoredArtifacts,
      });
    }

    // Supabase Realtime multi-tab / multi-device sync (StrictMode-safe unique channel ID)
    const channelName = `aether-sync-${user.id}-${crypto.randomUUID()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations", filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (payload.eventType === "DELETE" && payload.old?.id) {
            set((s) => ({
              conversations: s.conversations.filter((c) => c.id !== payload.old.id),
            }));
          } else if (payload.new && typeof payload.new === "object" && "id" in payload.new) {
            const row = payload.new as Record<string, unknown>;
            const mapped: Conversation = {
              id: String(row.id),
              projectId: (row.project_id as string | null) ?? null,
              title: String(row.title || "New Chat"),
              model: String(row.model || "gemini-2.5-flash"),
              isPinned: Boolean(row.is_pinned),
              isArchived: Boolean(row.is_archived),
              updatedAt: String(row.updated_at || new Date().toISOString()),
            };
            set((s) => {
              const exists = s.conversations.some((c) => c.id === mapped.id);
              return {
                conversations: exists
                  ? s.conversations.map((c) => (c.id === mapped.id ? mapped : c))
                  : [mapped, ...s.conversations],
              };
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (!payload.new || typeof payload.new !== "object") return;
          const m = payload.new as Record<string, unknown>;
          const convId = String(m.conversation_id || "");
          const msgId = String(m.id || "");
          if (!convId || !msgId) return;
          const existing = get().messagesByConv[convId] ?? [];
          if (existing.some((x) => x.id === msgId)) return;
          get().upsertMessage(convId, {
            id: msgId,
            conversationId: convId,
            parentId: (m.parent_id as string | null) ?? null,
            role: (m.role as ChatMessage["role"]) || "assistant",
            content: String(m.content || ""),
            thinkingContent: (m.thinking_content as string | undefined) ?? undefined,
            thinkingDurationMs: (m.thinking_duration_ms as number | undefined) ?? undefined,
            model: (m.model as string | undefined) ?? undefined,
            citations: (m.citations as ChatMessage["citations"]) ?? [],
            artifacts: (m.artifacts as ChatMessage["artifacts"]) ?? [],
            toolCalls: (m.tool_calls as ChatMessage["toolCalls"]) ?? [],
            createdAt: String(m.created_at || new Date().toISOString()),
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },

  signOut: async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    set({
      userEmail: null,
      userFullName: "",
      userAvatarUrl: null,
      conversations: [],
      messagesByConv: {},
      projects: [],
      mcpServers: [],
      activeConversationId: null,
      billingStatus: null,
    });
  },
}));
