import "server-only";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { GeminiKeyMode, GeminiSurface, ModelConfig, ModelProbeFailure } from "@/types/chat";
import { createGeminiClient } from "./gemini-client";
import { detectGeminiKeyMode, getAllGeminiApiKeys } from "./gemini-config";
import { getModelConfig, MODEL_CATALOG } from "./models";

export interface VerifiedModelsSnapshot {
  keyFingerprint: string;
  surface: GeminiKeyMode;
  verifiedAt: string;
  availableModelIds: string[];
  failedModels: ModelProbeFailure[];
  latenciesMs: Record<string, number>;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PREFLIGHT_FILE = process.env.VERCEL
  ? path.join("/tmp", ".aether-verified-models.json")
  : path.join(process.cwd(), ".aether-verified-models.json");

const globalProbeState = globalThis as unknown as {
  __aetherModelProbeCache?: {
    snapshot: VerifiedModelsSnapshot;
    activeApiKey: string;
    expiresAt: number;
  };
};

export function fingerprintKey(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

function fingerprintAllKeys(keys: string[]): string {
  return crypto
    .createHash("sha256")
    .update(keys.join("|") + `|${process.env.GEMINI_SURFACE ?? ""}`)
    .digest("hex")
    .slice(0, 12);
}

function readPreflightSnapshot(keys: string[]): VerifiedModelsSnapshot | null {
  try {
    if (!fs.existsSync(PREFLIGHT_FILE)) return null;
    const raw = fs.readFileSync(PREFLIGHT_FILE, "utf-8");
    const parsed = JSON.parse(raw) as VerifiedModelsSnapshot;
    const matchesAny =
      parsed.keyFingerprint === fingerprintAllKeys(keys) ||
      keys.some((k) => parsed.keyFingerprint === fingerprintKey(k));
    if (!matchesAny) return null;
    const ageMs = Date.now() - new Date(parsed.verifiedAt).getTime();
    if (ageMs > 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePreflightSnapshot(snapshot: VerifiedModelsSnapshot) {
  try {
    fs.writeFileSync(PREFLIGHT_FILE, JSON.stringify(snapshot, null, 2), "utf-8");
  } catch {
    // Read-only filesystem in serverless environments — safe to ignore
  }
}

async function listAiStudioCandidateIds(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      headers: { "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const rawModels = Array.isArray(data.models) ? data.models : [];
    const ids: string[] = [];

    for (const m of rawModels) {
      const name = String(m.name || "").replace(/^models\//, "");
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? (m.supportedGenerationMethods as string[])
        : [];
      if (!name.startsWith("gemini-")) continue;
      if (!methods.includes("generateContent")) continue;
      if (/(embedding|imagen|veo|tts|audio-only|robotics|aqa|bisoci|vision-only)/i.test(name)) {
        continue;
      }
      ids.push(name);
    }
    return ids;
  } catch {
    return [];
  }
}

function extractErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const rec = err as { status?: unknown; code?: unknown };
    if (typeof rec.status === "number") return rec.status;
    if (typeof rec.code === "number") return rec.code;
  }
  const msg = String((err as Error)?.message ?? err ?? "");
  const m = msg.match(/\b(400|401|403|404|429|500|503)\b/);
  return m ? Number(m[1]) : undefined;
}

/**
 * Lightweight, fast availability check for a single Gemini model via `@google/genai`.
 * Deliberately omits googleSearch/thinkingBudget during the probe so valid models
 * never false-fail or time out; real chat turns still enable Google Search grounding.
 */
async function probeSingleModel(
  modelId: string,
  apiKey: string,
  surface: GeminiSurface
): Promise<{ ok: boolean; latencyMs: number; status?: number; reason?: string }> {
  const started = Date.now();
  const sdk = createGeminiClient(apiKey, surface);
  if (!sdk) {
    return { ok: false, latencyMs: 0, reason: "Missing API key" };
  }

  try {
    await sdk.client.models.generateContent({
      model: modelId,
      contents: "ok",
      config: {
        maxOutputTokens: 8,
        abortSignal: AbortSignal.timeout(8_000),
      },
    });
    return { ok: true, latencyMs: Date.now() - started, status: 200 };
  } catch (err) {
    const errMsg = (err as Error)?.message || String(err);
    const status = extractErrorStatus(err);
    return {
      ok: false,
      latencyMs: Date.now() - started,
      status,
      reason: status ? `HTTP ${status}: ${errMsg.slice(0, 180)}` : errMsg.slice(0, 180),
    };
  }
}

async function probeSurface(
  surface: GeminiSurface,
  candidateIds: string[],
  apiKey: string
): Promise<{
  availableModelIds: string[];
  failedModels: ModelProbeFailure[];
  latenciesMs: Record<string, number>;
}> {
  const uniqueIds = Array.from(new Set(candidateIds)).slice(0, 10);
  const availableModelIds: string[] = [];
  const failedModels: ModelProbeFailure[] = [];
  const latenciesMs: Record<string, number> = {};

  if (uniqueIds.length === 0) {
    return { availableModelIds, failedModels, latenciesMs };
  }

  // Test the first model alone first — fail fast on 401/403 (e.g., disabled API or wrong surface)
  const [firstId, ...restIds] = uniqueIds;
  const firstRes = await probeSingleModel(firstId, apiKey, surface);
  if (firstRes.ok) {
    availableModelIds.push(firstId);
    latenciesMs[firstId] = firstRes.latencyMs;
  } else {
    failedModels.push({
      id: firstId,
      status: firstRes.status,
      reason: firstRes.reason || "Unavailable",
    });
    if (firstRes.status === 401 || firstRes.status === 403) {
      return { availableModelIds, failedModels, latenciesMs };
    }
  }

  // Probe remaining models in batches of 4
  for (let i = 0; i < restIds.length; i += 4) {
    const batch = restIds.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(async (id) => ({ id, res: await probeSingleModel(id, apiKey, surface) }))
    );

    for (const { id, res } of results) {
      if (res.ok) {
        availableModelIds.push(id);
        latenciesMs[id] = res.latencyMs;
      } else {
        failedModels.push({
          id,
          status: res.status,
          reason: res.reason || "Unavailable",
        });
      }
    }
  }

  return { availableModelIds, failedModels, latenciesMs };
}

/**
 * Discovers and live-verifies available Gemini models across ALL configured Gemini keys
 * (GEMINI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY, GOOGLE_API_KEY) and BOTH surfaces
 * (Vertex AI Express Mode & Google AI Studio), caching the winning key + surface.
 */
export async function getVerifiedGeminiModels(
  forceRefresh = false
): Promise<{
  snapshot: VerifiedModelsSnapshot;
  models: Array<ModelConfig & { configured: boolean; latencyMs?: number }>;
}> {
  const allKeys = getAllGeminiApiKeys();
  if (allKeys.length === 0) {
    return {
      snapshot: {
        keyFingerprint: "none",
        surface: "missing",
        verifiedAt: new Date().toISOString(),
        availableModelIds: [],
        failedModels: [
          {
            id: "all",
            reason: "GEMINI_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY is not configured.",
          },
        ],
        latenciesMs: {},
      },
      models: [],
    };
  }

  const fp = fingerprintAllKeys(allKeys);

  // 1. Check in-memory TTL cache
  if (
    !forceRefresh &&
    globalProbeState.__aetherModelProbeCache &&
    globalProbeState.__aetherModelProbeCache.expiresAt > Date.now() &&
    globalProbeState.__aetherModelProbeCache.snapshot.keyFingerprint === fp
  ) {
    const snap = globalProbeState.__aetherModelProbeCache.snapshot;
    return {
      snapshot: snap,
      models: snap.availableModelIds.map((id) => ({
        ...getModelConfig(id),
        configured: true,
        latencyMs: snap.latenciesMs[id],
      })),
    };
  }

  // 2. Check startup preflight file
  if (!forceRefresh) {
    const preflight = readPreflightSnapshot(allKeys);
    if (preflight && preflight.availableModelIds.length > 0) {
      const matchedKey =
        allKeys.find((k) => fingerprintKey(k) === preflight.keyFingerprint) ?? allKeys[0];
      globalProbeState.__aetherModelProbeCache = {
        snapshot: { ...preflight, keyFingerprint: fp },
        activeApiKey: matchedKey,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return {
        snapshot: preflight,
        models: preflight.availableModelIds.map((id) => ({
          ...getModelConfig(id),
          configured: true,
          latencyMs: preflight.latenciesMs[id],
        })),
      };
    }
  }

  // 3. Live Dual-Surface Probe across every configured Gemini key until one succeeds
  const catalogIds = MODEL_CATALOG.filter((m) => m.provider === "google").map((m) => m.id);
  const buildCandidatesFor = async (surface: GeminiSurface, apiKey: string) => {
    if (surface === "ai-studio") {
      const listed = await listAiStudioCandidateIds(apiKey);
      const prioritized = catalogIds.filter((id) => listed.length === 0 || listed.includes(id));
      const extras = listed.filter((id) => !prioritized.includes(id)).slice(0, 4);
      return [...prioritized, ...extras];
    }
    return catalogIds;
  };

  let winningKey = allKeys[0];
  let chosenSurface: GeminiSurface =
    detectGeminiKeyMode(allKeys[0]) === "vertex-express" ? "vertex-express" : "ai-studio";
  let availableModelIds: string[] = [];
  let latenciesMs: Record<string, number> = {};
  const allFailures: ModelProbeFailure[] = [];

  for (const apiKey of allKeys) {
    const preferred: GeminiSurface =
      detectGeminiKeyMode(apiKey) === "vertex-express" ? "vertex-express" : "ai-studio";
    const alternate: GeminiSurface =
      preferred === "vertex-express" ? "ai-studio" : "vertex-express";

    const prefRes = await probeSurface(preferred, await buildCandidatesFor(preferred, apiKey), apiKey);
    if (prefRes.availableModelIds.length > 0) {
      winningKey = apiKey;
      chosenSurface = preferred;
      availableModelIds = prefRes.availableModelIds;
      latenciesMs = prefRes.latenciesMs;
      break;
    }

    const altRes = await probeSurface(alternate, await buildCandidatesFor(alternate, apiKey), apiKey);
    if (altRes.availableModelIds.length > 0) {
      winningKey = apiKey;
      chosenSurface = alternate;
      availableModelIds = altRes.availableModelIds;
      latenciesMs = altRes.latenciesMs;
      break;
    }

    allFailures.push(
      ...prefRes.failedModels.slice(0, 2).map((f) => ({
        ...f,
        reason: `[${preferred}] ${f.reason}`,
      })),
      ...altRes.failedModels.slice(0, 2).map((f) => ({
        ...f,
        reason: `[${alternate}] ${f.reason}`,
      }))
    );
  }

  const snapshot: VerifiedModelsSnapshot = {
    keyFingerprint: fp,
    surface: chosenSurface,
    verifiedAt: new Date().toISOString(),
    availableModelIds,
    failedModels: availableModelIds.length > 0 ? [] : allFailures,
    latenciesMs,
  };

  globalProbeState.__aetherModelProbeCache = {
    snapshot,
    activeApiKey: winningKey,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  writePreflightSnapshot(snapshot);

  return {
    snapshot,
    models: snapshot.availableModelIds.map((id) => ({
      ...getModelConfig(id),
      configured: true,
      latencyMs: snapshot.latenciesMs[id],
    })),
  };
}

/**
 * Returns the verified working Gemini API key + surface (automatically picks the
 * working key if both GEMINI_API_KEY and GOOGLE_GENERATIVE_AI_API_KEY are set).
 */
export async function getVerifiedGeminiConnection(): Promise<{
  apiKey: string | null;
  surface: GeminiSurface;
}> {
  const allKeys = getAllGeminiApiKeys();
  if (allKeys.length === 0) {
    return { apiKey: null, surface: "ai-studio" };
  }
  const fp = fingerprintAllKeys(allKeys);

  if (
    globalProbeState.__aetherModelProbeCache &&
    globalProbeState.__aetherModelProbeCache.snapshot.keyFingerprint === fp &&
    globalProbeState.__aetherModelProbeCache.snapshot.availableModelIds.length > 0
  ) {
    const s = globalProbeState.__aetherModelProbeCache.snapshot.surface;
    return {
      apiKey: globalProbeState.__aetherModelProbeCache.activeApiKey,
      surface: s === "vertex-express" ? "vertex-express" : "ai-studio",
    };
  }

  const preflight = readPreflightSnapshot(allKeys);
  if (
    preflight &&
    preflight.availableModelIds.length > 0 &&
    (preflight.surface === "ai-studio" || preflight.surface === "vertex-express")
  ) {
    const matchedKey =
      allKeys.find((k) => fingerprintKey(k) === preflight.keyFingerprint) ?? allKeys[0];
    return { apiKey: matchedKey, surface: preflight.surface };
  }

  const defaultKey = allKeys[0];
  return {
    apiKey: defaultKey,
    surface: detectGeminiKeyMode(defaultKey) === "vertex-express" ? "vertex-express" : "ai-studio",
  };
}

export async function getVerifiedSurface(): Promise<GeminiSurface> {
  const conn = await getVerifiedGeminiConnection();
  return conn.surface;
}
