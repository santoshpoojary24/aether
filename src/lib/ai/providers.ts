import "server-only";
import {
  Type,
  type Content,
  type FunctionDeclaration,
  type GenerateContentConfig,
  type Part,
  type Schema,
} from "@google/genai";
import { Attachment, GeminiSurface, StreamEvent } from "@/types/chat";
import { BoundMcpTool, invokeMcpTool } from "@/lib/mcp/client";
import { ApprovalDecision } from "@/lib/mcp/approval";
import { createGeminiClient } from "./gemini-client";
import { detectGeminiKeyMode, getGeminiApiKey } from "./gemini-config";
import { getVerifiedSurface } from "./gemini-probe";
import {
  buildGeminiTools,
  buildRealtimeGroundingInstruction,
  extractCitationsFromResponse,
} from "./grounding";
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
  enableWebSearch?: boolean;
  mcpTools?: BoundMcpTool[];
  requestToolApproval?: ToolApprovalHook;
  onToolAudit?: ToolAuditCallback;
  signal: AbortSignal;
}

const MAX_TOOL_ROUNDS = 5;

export function getConfiguredProviders() {
  const apiKey = getGeminiApiKey();
  return {
    google: Boolean(apiKey),
    geminiKeyMode: detectGeminiKeyMode(apiKey),
  };
}

function toGeminiSchemaType(raw: unknown): Type {
  const upper = typeof raw === "string" ? raw.toUpperCase() : "OBJECT";
  switch (upper) {
    case "STRING":
      return Type.STRING;
    case "NUMBER":
      return Type.NUMBER;
    case "INTEGER":
      return Type.INTEGER;
    case "BOOLEAN":
      return Type.BOOLEAN;
    case "ARRAY":
      return Type.ARRAY;
    case "OBJECT":
    default:
      return Type.OBJECT;
  }
}

function sanitizeSchemaForGemini(schema: Record<string, unknown>): Schema {
  const type = toGeminiSchemaType(schema.type);
  const out: Schema = { type };

  if (typeof schema.description === "string") {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum)) {
    out.enum = schema.enum.map((v) => String(v));
  }
  if (type === Type.OBJECT) {
    const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    const mappedProps: Record<string, Schema> = {};
    for (const [k, v] of Object.entries(props)) {
      if (v && typeof v === "object") {
        mappedProps[k] = sanitizeSchemaForGemini(v);
      }
    }
    out.properties = mappedProps;
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = schema.required.map((r) => String(r));
    }
  } else if (type === Type.ARRAY && schema.items && typeof schema.items === "object") {
    out.items = sanitizeSchemaForGemini(schema.items as Record<string, unknown>);
  }
  return out;
}

function getErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const record = err as { status?: unknown; code?: unknown };
    if (typeof record.status === "number") return record.status;
    if (typeof record.code === "number") return record.code;
  }
  const msg = String((err as Error)?.message ?? err ?? "");
  const m = msg.match(/\b(400|401|403|404|429|500|503)\b/);
  return m ? Number(m[1]) : undefined;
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
  const enableGoogleSearch = opts.enableWebSearch ?? true;
  const effectiveTools = model.supportsTools ? opts.mcpTools ?? [] : [];
  const toolMap = new Map(effectiveTools.map((t) => [t.qualifiedName, t]));
  const sessionApproved = new Set<string>();

  const contents: Content[] = opts.messages.map((m) => {
    const parts: Part[] = [];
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

  const functionDeclarations: FunctionDeclaration[] = Array.from(toolMap.values()).map((b) => ({
    name: b.qualifiedName,
    description: `[${b.server.name}] ${b.tool.description}`.slice(0, 512),
    parameters: sanitizeSchemaForGemini(
      b.tool.inputSchema as unknown as Record<string, unknown>
    ),
  }));

  // Ensure the real-time Google Search instruction is always present when grounding is active
  const effectiveSystemInstruction =
    enableGoogleSearch && !opts.systemPrompt.includes("Grounding with Google Search is enabled")
      ? `${opts.systemPrompt}\n\n${buildRealtimeGroundingInstruction()}`
      : opts.systemPrompt;

  let activeSurface: GeminiSurface = await getVerifiedSurface();

  const buildConfig = (configOpts: {
    withThinking: boolean;
    withGoogleSearch: boolean;
  }): GenerateContentConfig => {
    const tools = buildGeminiTools({
      enableGoogleSearch: configOpts.withGoogleSearch,
      functionDeclarations,
    });

    return {
      systemInstruction: effectiveSystemInstruction,
      temperature: 0.7,
      abortSignal: opts.signal,
      ...(configOpts.withThinking && model.supportsThinking
        ? { thinkingConfig: { includeThoughts: true, thinkingBudget: 4096 } }
        : {}),
      ...(tools.length > 0 ? { tools } : {}),
    };
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const sdk = createGeminiClient(apiKey, activeSurface);
    if (!sdk) {
      yield { type: "error", error: "Failed to initialize @google/genai client." };
      return;
    }

    const openStream = async (
      surface: GeminiSurface,
      withThinking: boolean,
      withGoogleSearch: boolean
    ) => {
      const targetSdk = createGeminiClient(apiKey, surface)!;
      return targetSdk.client.models.generateContentStream({
        model: model.id,
        contents,
        config: buildConfig({ withThinking, withGoogleSearch }),
      });
    };

    let responseStream: Awaited<ReturnType<typeof openStream>> | undefined;
    let useThinking = opts.enableThinking;
    let useSearch = enableGoogleSearch;

    try {
      responseStream = await openStream(activeSurface, useThinking, useSearch);
    } catch (err) {
      const status = getErrorStatus(err);

      // 1. Automatic surface failover (e.g., if an AQ. key belongs to AI Studio instead of Vertex Express)
      if (status === 401 || status === 403 || status === 404) {
        const altSurface: GeminiSurface =
          activeSurface === "vertex-express" ? "ai-studio" : "vertex-express";
        try {
          responseStream = await openStream(altSurface, useThinking, useSearch);
          activeSurface = altSurface;
        } catch (altErr) {
          yield {
            type: "error",
            error: `Gemini (${activeSurface}) error: ${(altErr as Error)?.message || String(altErr)}`,
          };
          return;
        }
      } else if (status === 400) {
        // 2. Graceful fallback if model rejects thinkingConfig or combining functionDeclarations + googleSearch
        if (useThinking) {
          try {
            useThinking = false;
            responseStream = await openStream(activeSurface, false, useSearch);
          } catch {
            // Try next fallback
          }
        }
        if (!responseStream && useSearch && functionDeclarations.length > 0) {
          try {
            useSearch = false;
            responseStream = await openStream(activeSurface, useThinking, false);
          } catch {
            // Fall through to error check below
          }
        }
        if (!responseStream) {
          yield {
            type: "error",
            error: `Gemini (${activeSurface}) error: ${(err as Error)?.message || String(err)}`,
          };
          return;
        }
      } else {
        yield {
          type: "error",
          error: `Gemini (${activeSurface}) error: ${(err as Error)?.message || String(err)}`,
        };
        return;
      }
    }

    if (!responseStream) {
      yield {
        type: "error",
        error: `Gemini (${activeSurface}) error: Unable to open response stream.`,
      };
      return;
    }

    const pendingCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [];
    const seenCitationUrls = new Set<string>();
    let roundUsage: { input: number; output: number } | null = null;
    const modelPartsThisRound: Part[] = [];

    try {
      for await (const chunk of responseStream) {
        if (opts.signal.aborted) return;

        const candidate = chunk.candidates?.[0];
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

        // Safely extract source citations from groundingMetadata.groundingChunks
        const groundedCitations = extractCitationsFromResponse(chunk);
        for (const citation of groundedCitations) {
          if (!seenCitationUrls.has(citation.url)) {
            seenCitationUrls.add(citation.url);
            yield { type: "citation", citation };
          }
        }

        if (chunk.usageMetadata) {
          roundUsage = {
            input: chunk.usageMetadata.promptTokenCount ?? 0,
            output: chunk.usageMetadata.candidatesTokenCount ?? 0,
          };
        }
      }
    } catch (streamErr) {
      if ((streamErr as Error)?.name === "AbortError" || opts.signal.aborted) {
        return;
      }
      yield {
        type: "error",
        error: `Gemini (${activeSurface}) stream interrupted: ${(streamErr as Error)?.message || String(streamErr)}`,
      };
      return;
    }

    if (roundUsage) {
      yield { type: "usage", tokens: roundUsage };
    }
    if (pendingCalls.length === 0) return;

    contents.push({ role: "model", parts: modelPartsThisRound });
    const responseParts: Part[] = [];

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
