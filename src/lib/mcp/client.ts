import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { assertSafeMcpUrl } from "@/lib/security/ssrf";
import { McpToolDefinition, McpToolSchema, McpTransport } from "@/types/chat";

export interface ResolvedMcpServer {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  authHeaderName?: string;
  authToken?: string;
}

export interface BoundMcpTool {
  qualifiedName: string;
  server: ResolvedMcpServer;
  tool: McpToolDefinition;
}

const MCP_TIMEOUT_MS = 25_000;

function buildHeaders(server: ResolvedMcpServer): Record<string, string> {
  const headers: Record<string, string> = {};
  if (server.authToken?.trim()) {
    const headerName = server.authHeaderName?.trim() || "Authorization";
    const value =
      headerName.toLowerCase() === "authorization" &&
      !/^(Bearer|Basic|Token)\s+/i.test(server.authToken.trim())
        ? `Bearer ${server.authToken.trim()}`
        : server.authToken.trim();
    headers[headerName] = value;
  }
  return headers;
}

async function connectMcpClient(server: ResolvedMcpServer): Promise<Client> {
  const safeUrl = assertSafeMcpUrl(server.url);
  const headers = buildHeaders(server);

  const client = new Client({
    name: "aether-ai",
    version: "1.0.0",
  });

  if (server.transport === "sse") {
    const sseTransport = new SSEClientTransport(safeUrl, {
      requestInit: { headers },
    });
    await client.connect(sseTransport);
    return client;
  }

  // Modern Streamable HTTP first, with automatic fallback to legacy HTTP+SSE
  try {
    const httpTransport = new StreamableHTTPClientTransport(safeUrl, {
      requestInit: { headers },
    });
    await client.connect(httpTransport);
    return client;
  } catch {
    const fallbackClient = new Client({
      name: "aether-ai",
      version: "1.0.0",
    });
    const sseTransport = new SSEClientTransport(safeUrl, {
      requestInit: { headers },
    });
    await fallbackClient.connect(sseTransport);
    return fallbackClient;
  }
}

function normalizeSchema(raw: unknown): McpToolSchema {
  if (!raw || typeof raw !== "object") {
    return { type: "object", properties: {} };
  }
  const obj = raw as Record<string, unknown>;
  return {
    type: "object",
    properties:
      obj.properties && typeof obj.properties === "object"
        ? (obj.properties as Record<string, Record<string, unknown>>)
        : {},
    required: Array.isArray(obj.required)
      ? obj.required.filter((x): x is string => typeof x === "string")
      : undefined,
  };
}

function sanitizeIdentifier(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 48);
}

export function createQualifiedToolName(serverId: string, toolName: string): string {
  const prefix = sanitizeIdentifier(serverId.slice(0, 8));
  const cleanTool = sanitizeIdentifier(toolName);
  return `mcp_${prefix}__${cleanTool}`.slice(0, 64);
}

export async function discoverMcpTools(
  server: ResolvedMcpServer
): Promise<McpToolDefinition[]> {
  let client: Client | null = null;
  try {
    client = await Promise.race([
      connectMcpClient(server),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MCP connection timed out")), MCP_TIMEOUT_MS)
      ),
    ]);

    const response = await client.listTools();
    return (response.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description || `Tool ${t.name} from ${server.name}`,
      inputSchema: normalizeSchema(t.inputSchema),
    }));
  } finally {
    if (client) {
      await client.close().catch(() => {});
    }
  }
}

export async function invokeMcpTool(
  server: ResolvedMcpServer,
  toolName: string,
  args: Record<string, unknown>
): Promise<{ output: string; isError: boolean; durationMs: number }> {
  const started = Date.now();
  let client: Client | null = null;

  try {
    client = await connectMcpClient(server);
    const result = await Promise.race([
      client.callTool({ name: toolName, arguments: args }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MCP tool execution timed out (25s)")), MCP_TIMEOUT_MS)
      ),
    ]);

    const contentBlocks = Array.isArray(result.content) ? result.content : [];
    const textParts: string[] = [];

    for (const block of contentBlocks) {
      if (block && typeof block === "object") {
        const b = block as Record<string, unknown>;
        if (b.type === "text" && typeof b.text === "string") {
          textParts.push(b.text);
        } else if (b.type === "resource" && b.resource && typeof b.resource === "object") {
          textParts.push(JSON.stringify(b.resource));
        } else {
          textParts.push(JSON.stringify(b));
        }
      }
    }

    const output =
      textParts.join("\n").trim() ||
      JSON.stringify(result.structuredContent ?? result);

    return {
      output: output.slice(0, 20_000),
      isError: Boolean(result.isError),
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      output: `Tool execution failed: ${(err as Error)?.message || "Unknown MCP error"}`,
      isError: true,
      durationMs: Date.now() - started,
    };
  } finally {
    if (client) {
      await client.close().catch(() => {});
    }
  }
}
