import type { NextRequest } from "next/server";

/**
 * Resolves the canonical public origin across Vercel Production, Preview URLs,
 * reverse proxies (x-forwarded-host), and local development.
 */
export function getAppOrigin(req?: NextRequest): string {
  if (req) {
    const forwardedHost = req.headers.get("x-forwarded-host");
    const forwardedProto = req.headers.get("x-forwarded-proto") || "https";
    if (forwardedHost && !forwardedHost.includes("localhost")) {
      return `${forwardedProto}://${forwardedHost}`;
    }

    const originHeader = req.headers.get("origin");
    if (originHeader) {
      return originHeader.replace(/\/$/, "");
    }

    try {
      const reqOrigin = new URL(req.url).origin;
      if (reqOrigin && reqOrigin !== "null") return reqOrigin;
    } catch {
      // Fall through to env vars
    }
  }

  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) return `https://${vercelProd.replace(/^https?:\/\//, "")}`;

  const vercelPreview = process.env.VERCEL_URL?.trim();
  if (vercelPreview) return `https://${vercelPreview.replace(/^https?:\/\//, "")}`;

  return "http://localhost:3000";
}
