import "server-only";
import crypto from "crypto";
import {
  AIProvider,
  GeminiKeyMode,
  ModelConfig,
  ModelProbeFailure,
  OpenAICompatProvider,
  ProviderStatusSummary,
} from "@/types/chat";
import { getVerifiedGeminiModels } from "./gemini-probe";
import { getModelConfig, qualifyModelId } from "./models";
import {
  ALL_PROVIDERS,
  getProviderApiKey,
  OPENAI_COMPAT_PROVIDERS,
  OpenAICompatProviderDef,
  PROVIDER_LABELS,
} from "./provider-registry";

export interface MultiProviderProbeSnapshot {
  keyFingerprint: string;
  verifiedAt: string;
  geminiSurface: GeminiKeyMode;
  models: Array<ModelConfig & { configured: boolean; latencyMs?: number }>;
  failedModels: ModelProbeFailure[];
  providerStatuses: Record<AIProvider, ProviderStatusSummary>;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const EXCLUDED_MODEL_RX =
  /(embed|rerank|whisper|tts|transcribe|audio|imagen|image-|video|veo|parse|guard|pii|moderation|flux|stable-diffusion|dall-e)/i;

const globalMultiProbe = globalThis as unknown as {
  __aetherMultiProbeCache?: { snapshot: MultiProviderProbeSnapshot; expiresAt: number };
};

function computeCombinedFingerprint(): string {
  const hash = crypto.createHash("sha256");
  for (const p of ALL_PROVIDERS) {
    hash.update(`${p}:${getProviderApiKey(p) ?? ""}|`);
  }
  hash.update(`surface:${process.env.GEMINI_SURFACE ?? ""}`);
  return hash.digest("hex").slice(0, 16);
}

async function discoverOpenAICompatCandidates(
  def: OpenAICompatProviderDef,
  apiKey: string
): Promise<{ candidates: string[]; authError?: { status: number; reason: string } }> {
  // For OpenRouter, check /auth/key quickly so an invalid key fails fast
  if (def.authCheckUrl) {
    try {
      const keyRes = await fetch(def.authCheckUrl, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(def.extraHeaders ?? {}),
        },
        signal: AbortSignal.timeout(6000),
      });
      if (keyRes.status === 401 || keyRes.status === 403) {
        const errText = await keyRes.text().catch(() => "");
        return {
          candidates: [],
          authError: {
            status: keyRes.status,
            reason: `HTTP ${keyRes.status}: ${errText.slice(0, 180) || "Invalid API key"}`,
          },
        };
      }
    } catch {
      // Continue to model discovery/probe
    }
  }

  const listedIds: string[] = [];
  try {
    const res = await fetch(def.modelsUrl, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(def.extraHeaders ?? {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) {
      const errText = await res.text().catch(() => "");
      return {
        candidates: [],
        authError: {
          status: res.status,
          reason: `HTTP ${res.status}: ${errText.slice(0, 180) || "Unauthorized API key"}`,
        },
      };
    }
    if (res.ok) {
      const json = await res.json();
      const rawList = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.models)
        ? json.models
        : [];
      for (const item of rawList) {
        const id = String(item?.id || item?.name || "").trim();
        if (!id || EXCLUDED_MODEL_RX.test(id)) continue;
        listedIds.push(id);
      }
    }
  } catch {
    // Fall back to priorityModels
  }

  // Prioritize known good chat models that exist in the catalog, then append discovered models
  const listedSet = new Set(listedIds);
  const prioritized =
    listedIds.length > 0
      ? def.priorityModels.filter(
          (id) =>
            listedSet.has(id) ||
            id === "openrouter/free" ||
            id === "command-a-vision-07-2025"
        )
      : [...def.priorityModels];

  // For OpenRouter, prefer `:free` discovered models next so zero-credit keys still surface working models
  const extras =
    def.id === "openrouter"
      ? [
          ...listedIds.filter((id) => id.endsWith(":free") && !prioritized.includes(id)),
          ...listedIds.filter((id) => !id.endsWith(":free") && !prioritized.includes(id)),
        ]
      : listedIds.filter((id) => !prioritized.includes(id));

  const merged = Array.from(new Set([...prioritized, ...extras])).slice(0, def.maxProbes);
  return { candidates: merged.length > 0 ? merged : def.priorityModels.slice(0, def.maxProbes) };
}

async function probeOpenAICompatModel(
  def: OpenAICompatProviderDef,
  apiModelId: string,
  apiKey: string
): Promise<{ ok: boolean; latencyMs: number; status?: number; reason?: string }> {
  const started = Date.now();
  const url = `${def.baseUrl.replace(/\/$/, "")}/chat/completions`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(def.extraHeaders ?? {}),
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        model: apiModelId,
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 4,
        stream: false,
      }),
    });

    const latencyMs = Date.now() - started;
    if (res.ok) {
      const text = await res.text().catch(() => "");
      // Confirm valid JSON completion response (not an HTML error page)
      try {
        const parsed = JSON.parse(text);
        if (parsed?.error) {
          return {
            ok: false,
            latencyMs,
            status: res.status,
            reason: String(parsed.error?.message || parsed.error).slice(0, 180),
          };
        }
      } catch {
        return { ok: false, latencyMs, status: res.status, reason: "Non-JSON response from API" };
      }
      return { ok: true, latencyMs, status: res.status };
    }

    const errText = await res.text().catch(() => "");
    let msg = errText.slice(0, 180);
    try {
      const parsed = JSON.parse(errText);
      msg = parsed?.error?.message || parsed?.message || parsed?.detail || msg;
    } catch {
      // keep raw snippet
    }
    return {
      ok: false,
      latencyMs,
      status: res.status,
      reason: `HTTP ${res.status}: ${String(msg).slice(0, 180)}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      reason: (err as Error)?.message || "Connection timeout",
    };
  }
}

async function probeOpenAICompatProvider(
  provider: OpenAICompatProvider
): Promise<{
  status: ProviderStatusSummary;
  models: Array<ModelConfig & { configured: boolean; latencyMs?: number }>;
  failedModels: ModelProbeFailure[];
}> {
  const def = OPENAI_COMPAT_PROVIDERS[provider];
  const apiKey = getProviderApiKey(provider);

  if (!apiKey) {
    return {
      status: {
        provider,
        label: def.label,
        configured: false,
        working: false,
        workingCount: 0,
      },
      models: [],
      failedModels: [],
    };
  }

  const discovery = await discoverOpenAICompatCandidates(def, apiKey);
  if (discovery.authError) {
    return {
      status: {
        provider,
        label: def.label,
        configured: true,
        working: false,
        workingCount: 0,
        error: discovery.authError.reason,
      },
      models: [],
      failedModels: [
        {
          id: `${provider}:auth`,
          provider,
          status: discovery.authError.status,
          reason: `[${def.label}] ${discovery.authError.reason}`,
        },
      ],
    };
  }

  const workingModels: Array<ModelConfig & { configured: boolean; latencyMs?: number }> = [];
  const failedModels: ModelProbeFailure[] = [];

  // Probe the first model alone first — if key is 401/403 invalid, fail fast without hammering API
  const [firstCandidate, ...restCandidates] = discovery.candidates;
  if (firstCandidate) {
    const firstRes = await probeOpenAICompatModel(def, firstCandidate, apiKey);
    const qualifiedFirst = qualifyModelId(provider, firstCandidate);
    if (firstRes.ok) {
      workingModels.push({
        ...getModelConfig(qualifiedFirst),
        configured: true,
        latencyMs: firstRes.latencyMs,
      });
    } else {
      failedModels.push({
        id: qualifiedFirst,
        provider,
        status: firstRes.status,
        reason: `[${def.label}] ${firstRes.reason || "Unavailable"}`,
      });
      if (firstRes.status === 401 || firstRes.status === 403) {
        return {
          status: {
            provider,
            label: def.label,
            configured: true,
            working: false,
            workingCount: 0,
            error: firstRes.reason || "Authentication failed",
          },
          models: [],
          failedModels,
        };
      }
    }
  }

  // Probe remaining candidates in batches of 3
  for (let i = 0; i < restCandidates.length; i += 3) {
    const batch = restCandidates.slice(i, i + 3);
    const results = await Promise.all(
      batch.map(async (rawId) => ({
        rawId,
        res: await probeOpenAICompatModel(def, rawId, apiKey),
      }))
    );

    for (const { rawId, res } of results) {
      const qualified = qualifyModelId(provider, rawId);
      if (res.ok) {
        workingModels.push({
          ...getModelConfig(qualified),
          configured: true,
          latencyMs: res.latencyMs,
        });
      } else {
        failedModels.push({
          id: qualified,
          provider,
          status: res.status,
          reason: `[${def.label}] ${res.reason || "Unavailable"}`,
        });
      }
    }
  }

  return {
    status: {
      provider,
      label: def.label,
      configured: true,
      working: workingModels.length > 0,
      workingCount: workingModels.length,
      error: workingModels.length === 0 ? failedModels[0]?.reason : undefined,
    },
    models: workingModels,
    failedModels,
  };
}

/**
 * Tests ALL configured providers concurrently (Google Gemini, Cohere, NVIDIA NIM,
 * OpenRouter, xKiro, Agnes AI) and returns ONLY live-verified working models.
 */
export async function getAllVerifiedModels(
  forceRefresh = false
): Promise<MultiProviderProbeSnapshot> {
  const fp = computeCombinedFingerprint();

  if (
    !forceRefresh &&
    globalMultiProbe.__aetherMultiProbeCache &&
    globalMultiProbe.__aetherMultiProbeCache.expiresAt > Date.now() &&
    globalMultiProbe.__aetherMultiProbeCache.snapshot.keyFingerprint === fp
  ) {
    return globalMultiProbe.__aetherMultiProbeCache.snapshot;
  }

  const compatProviders: OpenAICompatProvider[] = [
    "cohere",
    "nvidia",
    "openrouter",
    "xkiro",
    "agnes",
  ];

  const [geminiResult, ...compatResults] = await Promise.all([
    getVerifiedGeminiModels(forceRefresh),
    ...compatProviders.map((p) => probeOpenAICompatProvider(p)),
  ]);

  const googleConfigured = Boolean(getProviderApiKey("google"));
  const providerStatuses = {} as Record<AIProvider, ProviderStatusSummary>;

  providerStatuses.google = {
    provider: "google",
    label: PROVIDER_LABELS.google,
    configured: googleConfigured,
    working: geminiResult.models.length > 0,
    workingCount: geminiResult.models.length,
    error:
      googleConfigured && geminiResult.models.length === 0
        ? geminiResult.snapshot.failedModels[0]?.reason
        : undefined,
  };

  const models: Array<ModelConfig & { configured: boolean; latencyMs?: number }> = [
    ...geminiResult.models,
  ];
  const failedModels: ModelProbeFailure[] = geminiResult.snapshot.failedModels.map((f) => ({
    ...f,
    provider: "google",
  }));

  for (const res of compatResults) {
    providerStatuses[res.status.provider] = res.status;
    models.push(...res.models);
    failedModels.push(...res.failedModels);
  }

  const snapshot: MultiProviderProbeSnapshot = {
    keyFingerprint: fp,
    verifiedAt: new Date().toISOString(),
    geminiSurface: geminiResult.snapshot.surface,
    models,
    failedModels,
    providerStatuses,
  };

  globalMultiProbe.__aetherMultiProbeCache = {
    snapshot,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return snapshot;
}
