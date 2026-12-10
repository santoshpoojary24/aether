import "server-only";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { GeminiKeyMode, GeminiSurface, ModelConfig, ModelProbeFailure } from "@/types/chat";
import { createGeminiClient } from "./gemini-client";
import { detectGeminiKeyMode, getGeminiApiKey } from "./gemini-config";
import { buildGeminiTools, buildRealtimeGroundingInstruction } from "./grounding";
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
  __aetherModelProbeCache?: { snapshot: VerifiedModelsSnapshot; expiresAt: number };
};

export function fingerprintKey(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

function readPreflightSnapshot(apiKey: string): VerifiedModelsSnapshot | null {
  try {
    if (!fs.existsSync(PREFLIGHT_FILE)) return null;
    const raw = fs.readFileSync(PREFLIGHT_FILE, "utf-8");
    const parsed = JSON.parse(raw) as VerifiedModelsSnapshot;
    if (parsed.keyFingerprint !== fingerprintKey(apiKey)) return null;
    const ageMs = Date.now() - new Date(parsed.verifiedAt).getTime();
    if (ageMs > 60 * 60 * 1000) return null; // Valid for 1 hour from startup preflight
    return parsed;
  } catch {
    return null;
  }
}

function writePreflightSnapshot(snapshot: VerifiedModelsSnapshot) {
  try {
    fs.writeFileSync(PREFLIGHT_FILE, JSON.stringify(snapshot, null, 2), "utf-8");
  } catch {
    // Read-only filesystem in serverless environments (e.g. Vercel) — safe to ignore
  }
}

async function listAiStudioCandidateIds(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      headers: { "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(8000),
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
      // Exclude non-chat specialized endpoints (image-only, tts, robotics, embedding, computer-use)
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
        systemInstruction: buildRealtimeGroundingInstruction(),
        tools: buildGeminiTools({ enableGoogleSearch: true }),
        maxOutputTokens: 4,
        abortSignal: AbortSignal.timeout(10_000),
      },
    });
    return { ok: true, latencyMs: Date.now() - started, status: 200 };
  } catch (err) {
    // Retry probe without googleSearch tool in case a specialized model doesn't support search grounding
    const errMsg = (err as Error)?.message || String(err);
    if (/400|tool|search/i.test(errMsg)) {
      try {
        await sdk.client.models.generateContent({
          model: modelId,
          contents: "ok",
          config: {
            maxOutputTokens: 4,
            abortSignal: AbortSignal.timeout(10_000),
          },
        });
        return { ok: true, latencyMs: Date.now() - started, status: 200 };
      } catch (retryErr) {
        const retryMsg = (retryErr as Error)?.message || "Unavailable";
        const status = (retryErr as { status?: number })?.status;
        return {
          ok: false,
          latencyMs: Date.now() - started,
          status,
          reason: status ? `HTTP ${status}: ${retryMsg.slice(0, 180)}` : retryMsg.slice(0, 180),
        };
      }
    }
    const status = (err as { status?: number })?.status;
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
  const uniqueIds = Array.from(new Set(candidateIds)).slice(0, 12);
  const availableModelIds: string[] = [];
  const failedModels: ModelProbeFailure[] = [];
  const latenciesMs: Record<string, number> = {};

  // Probe in batches of 4 to avoid tripping Express Mode RPM limits
  for (let i = 0; i < uniqueIds.length; i += 4) {
    const batch = uniqueIds.slice(i, i + 4);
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
 * Discovers and live-verifies available Gemini models across BOTH Google AI Studio
 * and Vertex AI Express Mode, caching the winning surface and working model IDs.
 */
export async function getVerifiedGeminiModels(
  forceRefresh = false
): Promise<{
  snapshot: VerifiedModelsSnapshot;
  models: Array<ModelConfig & { configured: boolean; latencyMs?: number }>;
}> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      snapshot: {
        keyFingerprint: "none",
        surface: "missing",
        verifiedAt: new Date().toISOString(),
        availableModelIds: [],
        failedModels: [
          {
            id: "all",
            reason: "GOOGLE_GENERATIVE_AI_API_KEY is not configured in .env.local",
          },
        ],
        latenciesMs: {},
      },
      models: [],
    };
  }

  const fp = fingerprintKey(apiKey);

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

  // 2. Check startup preflight file (.aether-verified-models.json)
  if (!forceRefresh) {
    const preflight = readPreflightSnapshot(apiKey);
    if (preflight && preflight.availableModelIds.length > 0) {
      globalProbeState.__aetherModelProbeCache = {
        snapshot: preflight,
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

  // 3. Live Dual-Surface Probe: try preferred surface first, fall back to alternate surface if 0 models respond
  const preferred: GeminiSurface =
    detectGeminiKeyMode(apiKey) === "vertex-express" ? "vertex-express" : "ai-studio";
  const alternate: GeminiSurface = preferred === "vertex-express" ? "ai-studio" : "vertex-express";

  const catalogIds = MODEL_CATALOG.filter((m) => m.provider === "google").map((m) => m.id);
  const buildCandidatesFor = async (surface: GeminiSurface) => {
    if (surface === "ai-studio") {
      const listed = await listAiStudioCandidateIds(apiKey);
      // Prioritize curated models that also appear in listed, then other listed chat models
      const prioritized = catalogIds.filter((id) => listed.length === 0 || listed.includes(id));
      const extras = listed.filter((id) => !prioritized.includes(id)).slice(0, 6);
      return [...prioritized, ...extras];
    }
    return catalogIds;
  };

  let chosenSurface: GeminiSurface = preferred;
  let probeRes = await probeSurface(preferred, await buildCandidatesFor(preferred), apiKey);

  if (probeRes.availableModelIds.length === 0) {
    const altRes = await probeSurface(alternate, await buildCandidatesFor(alternate), apiKey);
    if (altRes.availableModelIds.length > 0) {
      chosenSurface = alternate;
      probeRes = altRes;
    } else {
      // Combine diagnostic failures from both surfaces so the user sees exact reason
      probeRes = {
        availableModelIds: [],
        latenciesMs: {},
        failedModels: [
          ...probeRes.failedModels.map((f) => ({ ...f, reason: `[${preferred}] ${f.reason}` })),
          ...altRes.failedModels.slice(0, 3).map((f) => ({ ...f, reason: `[${alternate}] ${f.reason}` })),
        ],
      };
    }
  }

  const snapshot: VerifiedModelsSnapshot = {
    keyFingerprint: fp,
    surface: probeRes.availableModelIds.length > 0 ? chosenSurface : preferred,
    verifiedAt: new Date().toISOString(),
    availableModelIds: probeRes.availableModelIds,
    failedModels: probeRes.failedModels,
    latenciesMs: probeRes.latenciesMs,
  };

  globalProbeState.__aetherModelProbeCache = {
    snapshot,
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

export async function getVerifiedSurface(): Promise<GeminiSurface> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return "ai-studio";
  const fp = fingerprintKey(apiKey);

  if (
    globalProbeState.__aetherModelProbeCache &&
    globalProbeState.__aetherModelProbeCache.snapshot.keyFingerprint === fp &&
    globalProbeState.__aetherModelProbeCache.snapshot.availableModelIds.length > 0
  ) {
    const s = globalProbeState.__aetherModelProbeCache.snapshot.surface;
    if (s === "ai-studio" || s === "vertex-express") return s;
  }

  const preflight = readPreflightSnapshot(apiKey);
  if (
    preflight &&
    preflight.availableModelIds.length > 0 &&
    (preflight.surface === "ai-studio" || preflight.surface === "vertex-express")
  ) {
    return preflight.surface;
  }

  return detectGeminiKeyMode(apiKey) === "vertex-express" ? "vertex-express" : "ai-studio";
}
