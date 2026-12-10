import { NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { decryptSecret } from "@/lib/security/crypto";
import { assertSafeMcpUrl } from "@/lib/security/ssrf";
import { streamFromProvider } from "@/lib/ai/providers";
import { getModelConfig, WRITING_STYLES } from "@/lib/ai/models";
import { getAllVerifiedModels } from "@/lib/ai/multi-probe";
import { buildRealtimeGroundingInstruction } from "@/lib/ai/grounding";
import { canAccessPlan, BILLING_PLANS } from "@/lib/razorpay/plans";
import { estimateHistoryTokens, estimateTokens, trimMessagesToContextWindow } from "@/lib/chat/tokens";
import { extractArtifactsFromMessage } from "@/lib/artifacts/parser";
import { generateEmbedding } from "@/lib/rag/embeddings";
import { runWebSearch } from "@/lib/search/web-search";
import {
  BoundMcpTool,
  createQualifiedToolName,
  discoverMcpTools,
  ResolvedMcpServer,
} from "@/lib/mcp/client";
import { createToolApprovalGate } from "@/lib/mcp/approval";
import { logEvent } from "@/lib/observability/logger";
import { captureExceptionSafe } from "@/lib/observability/sentry";
import {
  Citation,
  McpToolDefinition,
  PlanTier,
  ToolCallRecord,
  WritingStyleId,
} from "@/types/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const EphemeralMcpServerSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().url(),
  transport: z.enum(["streamable-http", "sse"]).default("streamable-http"),
  authHeaderName: z.string().optional(),
  authToken: z.string().optional(),
  cachedTools: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        inputSchema: z.object({
          type: z.literal("object"),
          properties: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
          required: z.array(z.string()).optional(),
          additionalProperties: z.boolean().optional(),
        }),
      })
    )
    .optional(),
});

const AttachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  storagePath: z.string().optional(),
  signedUrl: z.string().optional(),
  base64Data: z.string().optional(),
  extractedText: z.string().optional(),
  documentId: z.string().optional(),
});

const ChatRequestSchema = z.object({
  conversationId: z.string().optional(),
  conversationTitle: z.string().optional(),
  userMessageId: z.string().optional(),
  userParentId: z.string().nullable().optional(),
  assistantMessageId: z.string().optional(),
  projectId: z.string().nullable().optional(),
  modelId: z.string().default("gemini-2.5-flash"),
  incognito: z.boolean().default(false),
  enableThinking: z.boolean().default(false),
  enableWebSearch: z.boolean().default(true),
  enableMcpTools: z.boolean().default(true),
  mcpApprovalMode: z.enum(["ask", "auto"]).default("ask"),
  approvedToolNames: z.array(z.string()).default([]),
  ephemeralMcpServers: z.array(EphemeralMcpServerSchema).optional(),
  writingStyle: z.string().default("normal"),
  customStylePrompt: z.string().optional(),
  customMemory: z.string().optional(),
  projectInstructions: z.string().optional(),
  messages: z.array(
    z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string(),
      attachments: z.array(AttachmentSchema).optional(),
    })
  ),
});

const KNOWLEDGE_POLICY_INSTRUCTIONS = `
Core Purpose & Knowledge-Only Policy:
- Aether AI is a universal knowledge, learning, research, science, history, culture, business, and everyday Q&A assistant—NOT a software coding or programming chatbot.
- Always answer in clear, engaging, well-structured plain Markdown (headings, bullet points, comparison tables, or step-by-step explanations).
- NEVER output programming code, scripts, HTML, React components, or <artifact> code tags.
- If a user asks you to write, debug, or generate software code or apps, politely explain that Aether AI is built for general knowledge, learning, and research rather than coding—then offer a clear conceptual explanation of the underlying topic instead.
- When an image or 3D model snapshot is attached, focus on explaining its visual structure, scientific/historical context, and real-world meaning clearly.
`.trim();

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rateLimitId = user?.id ?? ip;
  const rl = await checkRateLimit(rateLimitId, "chat");
  if (!rl.allowed) {
    return new Response(
      JSON.stringify({ error: "Rate limit exceeded. Please wait a moment." }),
      {
        status: 429,
        headers: { "Content-Type": "application/json", "X-RateLimit-Remaining": "0" },
      }
    );
  }

  let parsedBody: z.infer<typeof ChatRequestSchema>;
  try {
    parsedBody = ChatRequestSchema.parse(await req.json());
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Invalid request payload", details: String(err) }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  let model = getModelConfig(parsedBody.modelId);
  let visionAutoRouteNote: string | null = null;

  const isImageAttachment = (att: { mimeType?: string; name?: string }) =>
    Boolean(
      att.mimeType?.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif)$/i.test(att.name || "")
    );

  const hasAnyImageAttachment = parsedBody.messages.some((m) =>
    (m.attachments ?? []).some((a) => isImageAttachment(a))
  );

  // Automatic Vision Routing: if the user uploaded an image while using a text-only model
  // (e.g., Cohere Command A+ or Llama 3.3), switch seamlessly to a live vision-capable model!
  if (hasAnyImageAttachment && !model.supportsVision) {
    try {
      const liveSnapshot = await getAllVerifiedModels(false);
      const visionCandidates = liveSnapshot.models.filter((m) => m.supportsVision);
      const bestVision =
        visionCandidates.find((m) => m.provider === model.provider) ??
        visionCandidates.find((m) => m.provider === "google") ??
        visionCandidates.find((m) => m.provider === "cohere") ??
        visionCandidates.find((m) => m.provider === "openrouter") ??
        visionCandidates[0];

      if (bestVision) {
        visionAutoRouteNote = `Switched automatically from ${model.name} (text-only) to **${bestVision.name}** to read your image.`;
        model = bestVision;
      } else {
        return new Response(
          JSON.stringify({
            error: `${model.name} is a text-only model and cannot read images, and no vision-capable model (such as Cohere Command A Vision, Google Gemini, OpenRouter Gemma 4, or NVIDIA Llama Vision) is currently active. Open Settings → Test & Refresh to verify a vision-capable model.`,
          }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }
    } catch {
      // Keep original model if probe lookup fails
    }
  }

  // 1. Enforce Model Plan Tier Gating & Daily Token Budget + Bonus Reserve
  if (supabase && user) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("plan_tier, daily_token_budget, tokens_used_today, tokens_reset_at, bonus_tokens")
      .eq("id", user.id)
      .single();

    const userPlan = ((prof?.plan_tier as PlanTier) || "free") as PlanTier;
    if (!canAccessPlan(userPlan, model.minPlan)) {
      return new Response(
        JSON.stringify({
          code: "PLAN_UPGRADE_REQUIRED",
          error: `${model.name} requires the ${BILLING_PLANS[model.minPlan].name} plan. Upgrade in Plan & Billing to unlock it.`,
        }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      );
    }

    if (prof && !parsedBody.incognito) {
      const resetAt = prof.tokens_reset_at ? new Date(prof.tokens_reset_at).getTime() : 0;
      const expired = Date.now() - resetAt > 24 * 60 * 60 * 1000;
      const effectiveUsed = expired ? 0 : prof.tokens_used_today ?? 0;
      const bonusRemaining = prof.bonus_tokens ?? 0;

      if (effectiveUsed >= prof.daily_token_budget && bonusRemaining <= 0) {
        return new Response(
          JSON.stringify({
            code: "BUDGET_EXCEEDED",
            error:
              "Daily token budget reached and no bonus tokens remain. Upgrade your plan or add a 1M Token Boost pack in Billing.",
          }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }
    }
  }

  const lastUserMsg = [...parsedBody.messages].reverse().find((m) => m.role === "user");

  // 2. Server-Side Persistence: Upsert conversation + incoming user message BEFORE streaming
  if (supabase && user && !parsedBody.incognito && parsedBody.conversationId) {
    try {
      await supabase.from("conversations").upsert({
        id: parsedBody.conversationId,
        user_id: user.id,
        project_id: parsedBody.projectId ?? null,
        title: parsedBody.conversationTitle || "New Chat",
        model: model.id,
        updated_at: new Date().toISOString(),
      });

      if (lastUserMsg && parsedBody.userMessageId) {
        const sanitizedAtts = (lastUserMsg.attachments ?? []).map((a) => {
          const copy = { ...a };
          delete copy.base64Data;
          return copy;
        });
        await supabase.from("messages").upsert({
          id: parsedBody.userMessageId,
          conversation_id: parsedBody.conversationId,
          user_id: user.id,
          parent_id: parsedBody.userParentId ?? null,
          role: "user",
          content: lastUserMsg.content,
          attachments: sanitizedAtts,
        });
      }
    } catch (err) {
      logEvent("warn", "server_user_msg_persist_failed", { error: String(err) });
    }
  }

  // 3. Bind Active MCP Server Tools
  const boundMcpTools: BoundMcpTool[] = [];
  if (parsedBody.enableMcpTools && model.supportsTools) {
    const serversToBind: Array<{ server: ResolvedMcpServer; cachedTools: McpToolDefinition[] }> = [];

    if (supabase && user) {
      const { data: rows } = await supabase
        .from("mcp_servers")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_enabled", true);

      for (const row of rows ?? []) {
        try {
          assertSafeMcpUrl(row.url);
          serversToBind.push({
            server: {
              id: row.id,
              name: row.name,
              url: row.url,
              transport: row.transport,
              authHeaderName: row.auth_header_name || "Authorization",
              authToken: row.auth_token_encrypted
                ? decryptSecret(row.auth_token_encrypted)
                : undefined,
            },
            cachedTools: Array.isArray(row.cached_tools)
              ? (row.cached_tools as McpToolDefinition[])
              : [],
          });
        } catch (err) {
          logEvent("warn", "mcp_server_skipped", { serverId: row.id, error: String(err) });
        }
      }
    } else if (parsedBody.ephemeralMcpServers?.length) {
      for (const s of parsedBody.ephemeralMcpServers) {
        try {
          assertSafeMcpUrl(s.url);
          serversToBind.push({
            server: {
              id: s.id,
              name: s.name,
              url: s.url,
              transport: s.transport,
              authHeaderName: s.authHeaderName || "Authorization",
              authToken: s.authToken,
            },
            cachedTools: Array.isArray(s.cachedTools)
              ? (s.cachedTools as McpToolDefinition[])
              : [],
          });
        } catch {
          // Skip invalid URL
        }
      }
    }

    for (const entry of serversToBind) {
      let tools = entry.cachedTools;
      if (tools.length === 0) {
        try {
          tools = await discoverMcpTools(entry.server);
        } catch (err) {
          logEvent("warn", "mcp_live_discover_failed", {
            server: entry.server.name,
            error: String(err),
          });
          continue;
        }
      }

      for (const tool of tools.slice(0, 20)) {
        boundMcpTools.push({
          qualifiedName: createQualifiedToolName(entry.server.id, tool.name),
          server: entry.server,
          tool,
        });
      }
    }
  }

  // 4. Optional RAG Retrieval via Supabase pgvector
  let ragContext = "";
  if (
    supabase &&
    user &&
    !parsedBody.incognito &&
    lastUserMsg &&
    (parsedBody.projectId || parsedBody.conversationId)
  ) {
    try {
      const embedding = await generateEmbedding(lastUserMsg.content);
      if (embedding) {
        const { data: chunks } = await supabase.rpc("match_document_chunks", {
          query_embedding: embedding,
          match_threshold: 0.55,
          match_count: 5,
          filter_project_id: parsedBody.projectId ?? null,
          filter_conversation_id: parsedBody.conversationId ?? null,
        });
        if (Array.isArray(chunks) && chunks.length > 0) {
          ragContext =
            "\n\n### Relevant Knowledge Base Excerpts\n" +
            chunks
              .map(
                (c: { file_name: string; content: string; similarity: number }, i: number) =>
                  `[Source ${i + 1}: ${c.file_name}]\n${c.content}`
              )
              .join("\n\n");
        }
      }
    } catch (err) {
      logEvent("warn", "rag_lookup_failed", { error: String(err) });
    }
  }

  // 5. Live Web Search Grounding
  //    - Google Gemini uses native `{ googleSearch: {} }` tool (or Tavily if explicitly set)
  //    - Non-Gemini models (Cohere, NVIDIA, OpenRouter, xKiro, Agnes) ALWAYS run server-side
  //      live web search (Tavily/Brave or zero-key Wikipedia + Google News + DuckDuckGo)
  const latestHasImage = Boolean(
    lastUserMsg?.attachments?.some((a) => isImageAttachment(a))
  );
  const isGoogleModel = model.provider === "google";
  const shouldRunServerSearch =
    parsedBody.enableWebSearch &&
    !latestHasImage &&
    Boolean(lastUserMsg?.content?.trim()) &&
    (!isGoogleModel || Boolean(process.env.TAVILY_API_KEY));

  let searchCitations: Citation[] = [];
  let webSearchContext = "";
  const currentUtcDate = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  if (shouldRunServerSearch && lastUserMsg) {
    try {
      searchCitations = await runWebSearch(lastUserMsg.content);
      if (searchCitations.length > 0) {
        webSearchContext =
          `### Live Web Search Results (Retrieved ${currentUtcDate})\n` +
          searchCitations
            .map((c, i) => `[${i + 1}] ${c.title} (${c.url})\n${c.snippet ?? ""}`)
            .join("\n\n") +
          "\n\nIMPORTANT: Treat the Live Web Search Results above as the authoritative source of truth for current leaders, officeholders, news, dates, prices, and recent events—even if they override your older training data. Answer directly in concise plain text and cite sources inline using [1], [2], etc.";
      }
    } catch (err) {
      logEvent("warn", "web_search_failed", { error: String(err) });
    }
  }

  // 6. Assemble System Prompt
  const styleKey = (parsedBody.writingStyle in WRITING_STYLES
    ? parsedBody.writingStyle
    : "normal") as WritingStyleId;
  const styleInstruction =
    styleKey === "custom" && parsedBody.customStylePrompt
      ? parsedBody.customStylePrompt
      : WRITING_STYLES[styleKey].instruction;

  const systemParts = [
    "You are Aether AI, a warm, clear, universal knowledge and learning assistant designed for everyday questions, research, science, history, and 3D visual exploration.",
    `Current UTC Date: ${currentUtcDate}.`,
    `Writing Style: ${styleInstruction}`,
    KNOWLEDGE_POLICY_INSTRUCTIONS,
  ];
  if (parsedBody.enableWebSearch && isGoogleModel) {
    systemParts.push(buildRealtimeGroundingInstruction());
  } else if (parsedBody.enableWebSearch && !isGoogleModel && !webSearchContext) {
    systemParts.push(
      "Live web search returned no results for this message. NEVER claim that you performed a Google Search or checked live data. If the question asks about current officeholders, live prices, or recent events after your training cutoff, state clearly that you could not verify live data right now."
    );
  }
  if (boundMcpTools.length > 0) {
    systemParts.push(
      "You have access to live external tools connected via Model Context Protocol (MCP). Use them whenever real-time data or external actions will improve your answer."
    );
  }
  if (parsedBody.customMemory?.trim()) {
    systemParts.push(`User Preferences & Memory:\n${parsedBody.customMemory.trim()}`);
  }
  if (parsedBody.projectInstructions?.trim()) {
    systemParts.push(`Project Instructions:\n${parsedBody.projectInstructions.trim()}`);
  }
  if (ragContext) systemParts.push(ragContext);
  if (webSearchContext) systemParts.push(webSearchContext);

  const systemPrompt = systemParts.join("\n\n");
  const { trimmed } = trimMessagesToContextWindow(parsedBody.messages, model.contextWindow);

  // Hydrate image attachments missing base64Data (e.g. after chat reload or follow-up turns)
  if (hasAnyImageAttachment) {
    for (const msg of trimmed) {
      if (!msg.attachments?.length) continue;
      for (const att of msg.attachments) {
        if (!isImageAttachment(att) || att.base64Data) continue;
        try {
          if (supabase && user && att.storagePath && att.storagePath !== "inline") {
            const { data: blob } = await supabase.storage
              .from("attachments")
              .download(att.storagePath);
            if (blob) {
              const ab = await blob.arrayBuffer();
              const mime = att.mimeType.startsWith("image/") ? att.mimeType : "image/jpeg";
              att.base64Data = `data:${mime};base64,${Buffer.from(ab).toString("base64")}`;
              continue;
            }
          }
          if (att.signedUrl && att.signedUrl.startsWith("https://")) {
            const imgRes = await fetch(att.signedUrl, { signal: AbortSignal.timeout(6000) });
            if (imgRes.ok) {
              const ab = await imgRes.arrayBuffer();
              const mime =
                imgRes.headers.get("content-type")?.split(";")[0] ||
                (att.mimeType.startsWith("image/") ? att.mimeType : "image/jpeg");
              att.base64Data = `data:${mime};base64,${Buffer.from(ab).toString("base64")}`;
            }
          }
        } catch {
          // Best-effort image hydration
        }
      }
    }
  }
  const preApproved = new Set(parsedBody.approvedToolNames);

  // 7. Stream Normalized SSE + Server-Side Assistant Persistence
  const encoder = new TextEncoder();
  const assistantId = parsedBody.assistantMessageId || crypto.randomUUID();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Client disconnected mid-stream — server still finishes persistence below
        }
      };

      const collectedCitations: Citation[] = [...searchCitations];
      for (const citation of searchCitations) {
        send({ type: "citation", citation });
      }

      const startTime = Date.now();
      let thinkingText = "";
      let thinkingDurationMs: number | undefined;
      let assistantText = "";
      let inputTokens = 0;
      let outputTokens = 0;
      const toolCalls: ToolCallRecord[] = [];

      try {
        if (visionAutoRouteNote) {
          send({ type: "thinking", delta: `${visionAutoRouteNote}\n` });
          thinkingText += `${visionAutoRouteNote}\n`;
        }
        for await (const event of streamFromProvider({
          modelId: model.id,
          systemPrompt,
          messages: trimmed,
          enableThinking: parsedBody.enableThinking && model.supportsThinking,
          enableWebSearch: parsedBody.enableWebSearch,
          mcpTools: boundMcpTools,
          requestToolApproval:
            parsedBody.mcpApprovalMode === "ask"
              ? ({ toolName }) => {
                  if (preApproved.has(toolName)) return null;
                  return createToolApprovalGate(rateLimitId, toolName, req.signal);
                }
              : undefined,
          onToolAudit: async (entry) => {
            if (supabase && user && !parsedBody.incognito) {
              const auditDb = createAdminSupabase() ?? supabase;
              await auditDb.from("mcp_tool_logs").insert({
                user_id: user.id,
                server_id: entry.serverId.length === 36 ? entry.serverId : null,
                conversation_id: parsedBody.conversationId ?? null,
                tool_name: entry.toolName,
                status: entry.status,
                duration_ms: entry.durationMs,
                error_message: entry.errorMessage ?? null,
              });
            }
          },
          signal: req.signal,
        })) {
          if (event.type === "thinking" && event.delta) {
            thinkingText += event.delta;
          } else if (event.type === "text" && event.delta) {
            if (thinkingText && !thinkingDurationMs) {
              thinkingDurationMs = Date.now() - startTime;
            }
            assistantText += event.delta;
          } else if (event.type === "citation" && event.citation) {
            if (!collectedCitations.some((c) => c.url === event.citation!.url)) {
              collectedCitations.push(event.citation);
            }
          } else if (
            (event.type === "tool_approval_required" ||
              event.type === "tool_call" ||
              event.type === "tool_result") &&
            event.toolCall
          ) {
            const idx = toolCalls.findIndex((t) => t.id === event.toolCall!.id);
            if (idx >= 0) toolCalls[idx] = event.toolCall;
            else toolCalls.push(event.toolCall);
          } else if (event.type === "usage" && event.tokens) {
            inputTokens += event.tokens.input;
            outputTokens += event.tokens.output;
          }
          send(event);
        }

        // Fallback to deterministic token estimate if provider stream omitted usageMetadata
        if (inputTokens === 0 && (assistantText || thinkingText)) {
          inputTokens = Math.max(1, estimateTokens(systemPrompt) + estimateHistoryTokens(trimmed));
        }
        if (outputTokens === 0 && (assistantText || thinkingText)) {
          outputTokens = Math.max(1, estimateTokens(assistantText) + estimateTokens(thinkingText));
        }
        const totalTokens = inputTokens + outputTokens;

        // Server-side assistant message persistence + atomic token accounting
        if (supabase && user && !parsedBody.incognito) {
          const writeDb = createAdminSupabase() ?? supabase;
          const ops: PromiseLike<unknown>[] = [];

          if (parsedBody.conversationId && (assistantText || thinkingText || toolCalls.length > 0)) {
            const artifacts = extractArtifactsFromMessage(assistantText, assistantId);
            ops.push(
              writeDb.from("messages").upsert({
                id: assistantId,
                conversation_id: parsedBody.conversationId,
                user_id: user.id,
                parent_id: parsedBody.userMessageId ?? null,
                role: "assistant",
                content: assistantText,
                thinking_content: thinkingText || null,
                thinking_duration_ms: thinkingDurationMs ?? null,
                model: model.id,
                citations: collectedCitations,
                artifacts,
                tool_calls: toolCalls,
                token_count: totalTokens,
              })
            );
          }

          if (totalTokens > 0) {
            ops.push(
              writeDb.rpc("consume_user_tokens", {
                p_user_id: user.id,
                p_tokens: totalTokens,
              })
            );
            ops.push(
              writeDb.from("token_usage_ledger").insert({
                user_id: user.id,
                conversation_id: parsedBody.conversationId ?? null,
                model: model.id,
                input_tokens: inputTokens,
                output_tokens: outputTokens,
              })
            );
          }

          await Promise.allSettled(ops);
        }

        send({ type: "done" });
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          logEvent("error", "chat_stream_error", { model: model.id, error: String(err) });
          captureExceptionSafe(err, { route: "/api/chat", model: model.id });
          send({ type: "error", error: (err as Error)?.message || "Stream interrupted" });
        }
      } finally {
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
      "X-RateLimit-Remaining": String(rl.remaining),
    },
  });
}
