import "server-only";
import { Attachment, StreamEvent } from "@/types/chat";
import { BoundMcpTool, invokeMcpTool } from "@/lib/mcp/client";
import { ApprovalDecision } from "@/lib/mcp/approval";
import { buildGeminiEndpointForSurface, detectGeminiKeyMode, getGeminiApiKey } from "./gemini-config";
import { getVerifiedSurface } from "./gemini-probe";
import { getModelConfig } from "./models";

export interface ProviderMessage {
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
}

export interface ToolAuditCallback {
  (entry: {
    serverId: string;
    toolName: string;
    status: "completed" | "error";
    durationMs: number;
    errorMessage?: string;
  }): Promise<void> | void;
}

export interface ToolApprovalHook {
  (params: {
    callId: string;
    serverName: string;
    toolName: string;
    args: Record<string, unknown>;
  }): { approvalId: string; decisionPromise: Promise<ApprovalDecision> } | null;
}

export interface StreamOptions {
  modelId: string;
  systemPrompt: string;
  messages: ProviderMessage[];
  enableThinking: boolean;
  enableWebSearch: boolean;
  mcpTools?: BoundMcpTool[];
  requestToolApproval?: ToolApprovalHook;
  onToolAudit?: ToolAuditCallback;
  signal: AbortSignal;
}

const MAX_TOOL_ROUNDS = 5;

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

export function getConfiguredProviders() {
  const apiKey = getGeminiApiKey();
  return {
    google: Boolean(apiKey),
    geminiKeyMode: detectGeminiKeyMode(apiKey),
  };
}

function sanitizeSchemaForGemini(schema: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const rawType = typeof schema.type === "string" ? schema.type.toUpperCase() : "OBJECT";
  out.type = rawType;

  if (typeof schema.description === "string") {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum)) {
    out.enum = schema.enum;
  }
  if (rawType === "OBJECT") {
    const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    const mappedProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(props)) {
      if (v && typeof v === "object") {
        mappedProps[k] = sanitizeSchemaForGemini(v);
      }
    }
    out.properties = mappedProps;
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = schema.required;
    }
  } else if (rawType === "ARRAY" && schema.items && typeof schema.items === "object") {
    out.items = sanitizeSchemaForGemini(schema.items as Record<string, unknown>);
  }
  return out;
}

async function* executeToolWithApproval(
  bound: BoundMcpTool | undefined,
  callId: string,
  fallbackName: string,
  args: Record<string, unknown>,
  sessionApproved: Set<string>,
  requestToolApproval?: ToolApprovalHook,
  onToolAudit?: ToolAuditCallback
): AsyncGenerator<
  StreamEvent,
  { output: string; isError: boolean; durationMs: number; serverName: string; toolName: string }
> {
  const serverName = bound?.server.name ?? "MCP";
  const toolName = bound?.tool.name ?? fallbackName;

  if (!bound) {
    const output = `Tool "${fallbackName}" is not registered on any active MCP server.`;
    yield {
      type: "tool_result",
      toolCall: { id: callId, serverName, toolName, args, result: output, status: "error", durationMs: 0 },
    };
    return { output, isError: true, durationMs: 0, serverName, toolName };
  }

  if (requestToolApproval && !sessionApproved.has(toolName)) {
    const gate = requestToolApproval({ callId, serverName, toolName, args });
    if (gate) {
      yield {
        type: "tool_approval_required",
        toolCall: {
          id: callId,
          approvalId: gate.approvalId,
          serverName,
          toolName,
          args,
          status: "awaiting_approval",
        },
      };

      const decision = await gate.decisionPromise;
      if (decision === "deny") {
        const deniedMsg = `User denied execution of MCP tool "${toolName}". Proceed without calling this tool.`;
        yield {
          type: "tool_result",
          toolCall: {
            id: callId,
            approvalId: gate.approvalId,
            serverName,
            toolName,
            args,
            result: deniedMsg,
            status: "denied",
            durationMs: 0,
          },
        };
        return { output: deniedMsg, isError: true, durationMs: 0, serverName, toolName };
      }
      if (decision === "allow_chat") {
        sessionApproved.add(toolName);
      }
    }
  }

  yield {
    type: "tool_call",
    toolCall: { id: callId, serverName, toolName, args, status: "running" },
  };

  const res = await invokeMcpTool(bound.server, bound.tool.name, args);
  await onToolAudit?.({
    serverId: bound.server.id,
    toolName: bound.tool.name,
    status: res.isError ? "error" : "completed",
    durationMs: res.durationMs,
    errorMessage: res.isError ? res.output.slice(0, 500) : undefined,
  });

  yield {
    type: "tool_result",
    toolCall: {
      id: callId,
      serverName,
      toolName,
      args,
      result: res.output,
      status: res.isError ? "error" : "completed",
      durationMs: res.durationMs,
    },
  };

  return {
    output: res.output,
    isError: res.isError,
    durationMs: res.durationMs,
    serverName,
    toolName,
  };
}

export async function* streamFromProvider(
  opts: StreamOptions
): AsyncGenerator<StreamEvent> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    yield {
      type: "error",
      error:
        "GOOGLE_GENERATIVE_AI_API_KEY is missing in .env.local. Add your Google AI Studio (AIza...) or Vertex AI Express (AQ....) key.",
    };
    return;
  }

  const model = getModelConfig(opts.modelId);
  const effectiveTools = model.supportsTools ? opts.mcpTools ?? [] : [];
  const toolMap = new Map(effectiveTools.map((t) => [t.qualifiedName, t]));
  const sessionApproved = new Set<string>();

  const contents: Record<string, unknown>[] = opts.messages.map((m) => {
    const parts: Record<string, unknown>[] = [];
    if (m.attachments?.length) {
      for (const att of m.attachments) {
        if (att.base64Data && att.mimeType.startsWith("image/")) {
          const cleanB64 = att.base64Data.includes(",")
            ? att.base64Data.split(",")[1]
            : att.base64Data;
          parts.push({ inlineData: { mimeType: att.mimeType, data: cleanB64 } });
        } else if (att.extractedText) {
          parts.push({
            text: `[Attached file: ${att.name}]\n${att.extractedText.slice(0, 18000)}`,
          });
        }
      }
    }
    if (m.content) parts.push({ text: m.content });
    if (parts.length === 0) parts.push({ text: "Analyze the attached content." });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });

  const toolsPayload: Record<string, unknown>[] = [];
  if (toolMap.size > 0) {
    toolsPayload.push({
      functionDeclarations: Array.from(toolMap.values()).map((b) => ({
        name: b.qualifiedName,
        description: `[${b.server.name}] ${b.tool.description}`.slice(0, 512),
        parameters: sanitizeSchemaForGemini(
          b.tool.inputSchema as unknown as Record<string, unknown>
        ),
      })),
    });
  } else if (opts.enableWebSearch && !process.env.TAVILY_API_KEY) {
    toolsPayload.push({ googleSearch: {} });
  }

  let activeSurface = await getVerifiedSurface();
  let target = buildGeminiEndpointForSurface(model.id, "streamGenerateContent", apiKey, activeSurface);

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const buildBody = (withThinking: boolean): Record<string, unknown> => ({
      systemInstruction: { parts: [{ text: opts.systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.7,
        ...(withThinking && model.supportsThinking
          ? { thinkingConfig: { includeThoughts: true, thinkingBudget: 4096 } }
          : {}),
      },
      ...(toolsPayload.length > 0 ? { tools: toolsPayload } : {}),
    });

    let res = await fetch(target.url, {
      method: "POST",
      headers: target.headers,
      body: JSON.stringify(buildBody(opts.enableThinking)),
      signal: opts.signal,
    });

    // Automatic surface failover (e.g. if an AQ. key belongs to AI Studio instead of Vertex Express)
    if (!res.ok && (res.status === 401 || res.status === 403 || res.status === 404)) {
      const altSurface = activeSurface === "vertex-express" ? "ai-studio" : "vertex-express";
      const altTarget = buildGeminiEndpointForSurface(
        model.id,
        "streamGenerateContent",
        apiKey,
        altSurface
      );
      const altRes = await fetch(altTarget.url, {
        method: "POST",
        headers: altTarget.headers,
        body: JSON.stringify(buildBody(opts.enableThinking)),
        signal: opts.signal,
      });
      if (altRes.ok) {
        activeSurface = altSurface;
        target = altTarget;
        res = altRes;
      }
    }

    // Graceful retry without thinkingConfig if model rejects thinkingConfig
    if (!res.ok && res.status === 400 && opts.enableThinking) {
      res = await fetch(target.url, {
        method: "POST",
        headers: target.headers,
        body: JSON.stringify(buildBody(false)),
        signal: opts.signal,
      });
    }

    if (!res.ok || !res.body) {
      const errText = await res.text();
      yield {
        type: "error",
        error: `Gemini (${target.mode}) error (${res.status}): ${errText.slice(0, 320)}`,
      };
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const pendingCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [];
    let roundUsage: { input: number; output: number } | null = null;
    const modelPartsThisRound: Record<string, unknown>[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") continue;

        try {
          const parsed = JSON.parse(dataStr);
          const candidate = parsed.candidates?.[0];
          const parts = candidate?.content?.parts ?? [];

          for (const part of parts) {
            if (part.thought && part.text) {
              yield { type: "thinking", delta: part.text };
            } else if (part.text) {
              modelPartsThisRound.push({ text: part.text });
              yield { type: "text", delta: part.text };
            } else if (part.functionCall?.name) {
              const callId = crypto.randomUUID();
              const fnArgs = (part.functionCall.args ?? {}) as Record<string, unknown>;
              pendingCalls.push({ id: callId, name: part.functionCall.name, args: fnArgs });
              modelPartsThisRound.push({ functionCall: part.functionCall });
            }
          }

          const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
          for (const c of chunks) {
            if (c.web?.uri) {
              yield {
                type: "citation",
                citation: {
                  title: c.web.title || c.web.uri,
                  url: c.web.uri,
                  source: safeHostname(c.web.uri),
                },
              };
            }
          }

          if (parsed.usageMetadata) {
            roundUsage = {
              input: parsed.usageMetadata.promptTokenCount ?? 0,
              output: parsed.usageMetadata.candidatesTokenCount ?? 0,
            };
          }
        } catch {
          // Skip partial SSE frames
        }
      }
    }

    if (roundUsage) {
      yield { type: "usage", tokens: roundUsage };
    }
    if (pendingCalls.length === 0) return;

    contents.push({ role: "model", parts: modelPartsThisRound });
    const responseParts: Record<string, unknown>[] = [];

    for (const call of pendingCalls) {
      const exec = yield* executeToolWithApproval(
        toolMap.get(call.name),
        call.id,
        call.name,
        call.args,
        sessionApproved,
        opts.requestToolApproval,
        opts.onToolAudit
      );
      responseParts.push({
        functionResponse: {
          name: call.name,
          response: { output: exec.output, isError: exec.isError },
        },
      });
    }

    contents.push({ role: "user", parts: responseParts });
  }
}
