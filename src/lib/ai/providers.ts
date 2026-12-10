import "server-only";
import {
  Type,
  type Content,
  type FunctionDeclaration,
  type GenerateContentConfig,
  type Part,
  type Schema,
} from "@google/genai";
import { Attachment, GeminiSurface, OpenAICompatProvider, StreamEvent } from "@/types/chat";
import { BoundMcpTool, invokeMcpTool } from "@/lib/mcp/client";
import { ApprovalDecision } from "@/lib/mcp/approval";
import { createGeminiClient } from "./gemini-client";
import { detectGeminiKeyMode, getGeminiApiKey } from "./gemini-config";
import { getVerifiedGeminiConnection } from "./gemini-probe";
import {
  buildGeminiTools,
  buildRealtimeGroundingInstruction,
  extractCitationsFromResponse,
} from "./grounding";
import { getModelConfig, parseModelId } from "./models";
import {
  getAllProviderKeyStatus,
  getProviderApiKey,
  OPENAI_COMPAT_PROVIDERS,
} from "./provider-registry";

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
  const keys = getAllProviderKeyStatus();
  return {
    ...keys,
    geminiKeyMode: detectGeminiKeyMode(getGeminiApiKey()),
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

/**
 * Unified OpenAI-compatible SSE streaming handler for Cohere, NVIDIA NIM,
 * OpenRouter, xKiro, and Agnes AI.
 */
async function* streamFromOpenAICompatible(
  provider: OpenAICompatProvider,
  apiModelId: string,
  opts: StreamOptions
): AsyncGenerator<StreamEvent> {
  const def = OPENAI_COMPAT_PROVIDERS[provider];
  const apiKey = getProviderApiKey(provider);
  if (!apiKey) {
    yield {
      type: "error",
      error: `${def.label} API key is missing in .env.local (${def.envVars[0]}).`,
    };
    return;
  }

  const model = getModelConfig(opts.modelId);
  const effectiveTools = model.supportsTools ? opts.mcpTools ?? [] : [];
  const toolMap = new Map(effectiveTools.map((t) => [t.qualifiedName, t]));
  const sessionApproved = new Set<string>();

  type OaiMessage = Record<string, unknown>;
  const oaiMessages: OaiMessage[] = [
    { role: "system", content: opts.systemPrompt },
  ];

  for (const m of opts.messages) {
    if (m.role === "assistant") {
      oaiMessages.push({ role: "assistant", content: m.content });
      continue;
    }

    const imageParts: Array<{ type: "image_url"; image_url: { url: string } }> = [];
    const textChunks: string[] = [];

    if (m.attachments?.length) {
      for (const att of m.attachments) {
        const isImageAtt =
          att.mimeType.startsWith("image/") ||
          /\.(png|jpe?g|webp|gif)$/i.test(att.name || "");
        if (isImageAtt && (att.base64Data || att.signedUrl)) {
          if (model.supportsVision) {
            const urlVal = att.base64Data
              ? att.base64Data.startsWith("data:")
                ? att.base64Data
                : `data:${att.mimeType || "image/jpeg"};base64,${att.base64Data}`
              : att.signedUrl!;
            imageParts.push({ type: "image_url", image_url: { url: urlVal } });
          }
        } else if (att.extractedText) {
          textChunks.push(`[Attached file: ${att.name}]\n${att.extractedText.slice(0, 18000)}`);
        }
      }
    }
    if (m.content) textChunks.push(m.content);
    const combinedText = textChunks.join("\n\n") || (imageParts.length > 0 ? "Describe and explain what is shown in this image clearly." : "Analyze the attached content.");

    if (imageParts.length > 0) {
      oaiMessages.push({
        role: "user",
        content: [{ type: "text", text: combinedText }, ...imageParts],
      });
    } else {
      oaiMessages.push({ role: "user", content: combinedText });
    }
  }

  const openAiTools = Array.from(toolMap.values()).map((b) => ({
    type: "function",
    function: {
      name: b.qualifiedName,
      description: `[${b.server.name}] ${b.tool.description}`.slice(0, 512),
      parameters: b.tool.inputSchema,
    },
  }));

  const endpointUrl = `${def.baseUrl.replace(/\/$/, "")}/chat/completions`;
  let allowToolsThisRun = openAiTools.length > 0;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const buildPayload = (withTools: boolean): Record<string, unknown> => ({
      model: apiModelId,
      messages: oaiMessages,
      temperature: 0.7,
      stream: true,
      ...(withTools && openAiTools.length > 0 ? { tools: openAiTools } : {}),
    });

    let res = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(def.extraHeaders ?? {}),
      },
      body: JSON.stringify(buildPayload(allowToolsThisRun)),
      signal: opts.signal,
    });

    // Retry gracefully without tool definitions if an open model rejects `tools`
    if (!res.ok && res.status === 400 && allowToolsThisRun) {
      allowToolsThisRun = false;
      res = await fetch(endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          ...(def.extraHeaders ?? {}),
        },
        body: JSON.stringify(buildPayload(false)),
        signal: opts.signal,
      });
    }

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      let msg = errText.slice(0, 300);
      try {
        const parsed = JSON.parse(errText);
        msg = parsed?.error?.message || parsed?.message || msg;
      } catch {
        // keep snippet
      }
      yield {
        type: "error",
        error: `${def.label} error (${res.status}): ${msg}`,
      };
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let roundAssistantText = "";
    let roundUsage: { input: number; output: number } | null = null;
    const toolAcc = new Map<
      number,
      { id: string; name: string; argumentsStr: string }
    >();

    try {
      while (true) {
        if (opts.signal.aborted) return;
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          try {
            const parsed = JSON.parse(payload);
            const choice = parsed.choices?.[0];
            const delta = choice?.delta ?? {};

            // Handle reasoning/thinking tokens (DeepSeek R1, Nemotron, OpenRouter, Agnes, xKiro)
            const reasoning =
              typeof delta.reasoning_content === "string"
                ? delta.reasoning_content
                : typeof delta.reasoning === "string"
                ? delta.reasoning
                : "";
            if (reasoning && opts.enableThinking) {
              yield { type: "thinking", delta: reasoning };
            }

            if (typeof delta.content === "string" && delta.content.length > 0) {
              roundAssistantText += delta.content;
              yield { type: "text", delta: delta.content };
            }

            if (Array.isArray(delta.tool_calls)) {
              for (const tc of delta.tool_calls) {
                const idx = typeof tc.index === "number" ? tc.index : 0;
                const existing = toolAcc.get(idx) ?? {
                  id: tc.id || crypto.randomUUID(),
                  name: "",
                  argumentsStr: "",
                };
                if (tc.id) existing.id = tc.id;
                if (tc.function?.name) existing.name += tc.function.name;
                if (tc.function?.arguments) existing.argumentsStr += tc.function.arguments;
                toolAcc.set(idx, existing);
              }
            }

            if (parsed.usage) {
              roundUsage = {
                input: parsed.usage.prompt_tokens ?? 0,
                output: parsed.usage.completion_tokens ?? 0,
              };
            }
          } catch {
            // Skip malformed SSE keepalive frames
          }
        }
      }
    } catch (streamErr) {
      if ((streamErr as Error)?.name === "AbortError" || opts.signal.aborted) {
        return;
      }
      yield {
        type: "error",
        error: `${def.label} stream interrupted: ${(streamErr as Error)?.message || String(streamErr)}`,
      };
      return;
    }

    if (roundUsage) {
      yield { type: "usage", tokens: roundUsage };
    }

    const pendingCalls = Array.from(toolAcc.values()).filter((t) => t.name.length > 0);
    if (pendingCalls.length === 0) return;

    oaiMessages.push({
      role: "assistant",
      content: roundAssistantText || null,
      tool_calls: pendingCalls.map((c) => ({
        id: c.id,
        type: "function",
        function: { name: c.name, arguments: c.argumentsStr || "{}" },
      })),
    });

    for (const call of pendingCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = call.argumentsStr ? JSON.parse(call.argumentsStr) : {};
      } catch {
        parsedArgs = {};
      }

      const exec = yield* executeToolWithApproval(
        toolMap.get(call.name),
        call.id,
        call.name,
        parsedArgs,
        sessionApproved,
        opts.requestToolApproval,
        opts.onToolAudit
      );

      oaiMessages.push({
        role: "tool",
        tool_call_id: call.id,
        content: exec.output,
      });
    }
  }
}

export async function* streamFromProvider(
  opts: StreamOptions
): AsyncGenerator<StreamEvent> {
  const { provider, apiModelId } = parseModelId(opts.modelId);

  if (provider !== "google") {
    yield* streamFromOpenAICompatible(provider, apiModelId, opts);
    return;
  }

  const geminiConn = await getVerifiedGeminiConnection();
  const apiKey = geminiConn.apiKey;
  if (!apiKey) {
    yield {
      type: "error",
      error:
        "GEMINI_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY is missing in .env.local. Add your Google AI Studio (AIza...) or Vertex AI Express (AQ....) key.",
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
        const isImageAtt =
          att.mimeType.startsWith("image/") ||
          /\.(png|jpe?g|webp|gif)$/i.test(att.name || "");
        if (att.base64Data && isImageAtt) {
          const cleanB64 = att.base64Data.includes(",")
            ? att.base64Data.split(",")[1]
            : att.base64Data;
          const mime = att.mimeType.startsWith("image/") ? att.mimeType : "image/jpeg";
          parts.push({ inlineData: { mimeType: mime, data: cleanB64 } });
        } else if (att.extractedText) {
          parts.push({
            text: `[Attached file: ${att.name}]\n${att.extractedText.slice(0, 18000)}`,
          });
        }
      }
    }
    if (m.content) parts.push({ text: m.content });
    if (parts.length === 0) parts.push({ text: "Analyze the attached content." });
    else if (!m.content && parts.every((p) => "inlineData" in p)) parts.push({ text: "Describe and explain what is shown in this image clearly." });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });

  const functionDeclarations: FunctionDeclaration[] = Array.from(toolMap.values()).map((b) => ({
    name: b.qualifiedName,
    description: `[${b.server.name}] ${b.tool.description}`.slice(0, 512),
    parameters: sanitizeSchemaForGemini(
      b.tool.inputSchema as unknown as Record<string, unknown>
    ),
  }));

  const effectiveSystemInstruction =
    enableGoogleSearch && !opts.systemPrompt.includes("Grounding with Google Search is enabled")
      ? `${opts.systemPrompt}\n\n${buildRealtimeGroundingInstruction()}`
      : opts.systemPrompt;

  let activeSurface: GeminiSurface = geminiConn.surface;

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
        model: apiModelId,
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
        if (useThinking) {
          try {
            useThinking = false;
            responseStream = await openStream(activeSurface, false, useSearch);
          } catch {
            // Try next fallback
          }
        }
        if (!responseStream && useSearch) {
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
