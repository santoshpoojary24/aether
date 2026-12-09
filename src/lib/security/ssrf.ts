import "server-only";

const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^::1$/,
  /^fc/i,
  /^fd/i,
  /^fe80:/i,
];

/**
 * Prevents Server-Side Request Forgery (SSRF) when connecting to user-configured
 * remote MCP servers. Allows localhost only in non-production development mode.
 */
export function assertSafeMcpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid MCP server URL");
  }

  const isProd = process.env.NODE_ENV === "production";
  const host = parsed.hostname.toLowerCase();

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("MCP URL must use https:// or http://");
  }

  const isLocalhost = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (isProd) {
    if (parsed.protocol !== "https:") {
      throw new Error("Production MCP servers must use HTTPS");
    }
    if (isLocalhost || PRIVATE_IP_PATTERNS.some((p) => p.test(host))) {
      throw new Error("Private or internal network addresses are blocked");
    }
  } else if (!isLocalhost && PRIVATE_IP_PATTERNS.some((p) => p.test(host))) {
    throw new Error("Private metadata or LAN addresses are blocked");
  }

  if (host === "metadata.google.internal" || host === "169.254.169.254") {
    throw new Error("Cloud metadata endpoints are blocked");
  }

  return parsed;
}
