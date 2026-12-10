#!/usr/bin/env node
/**
 * Aether AI — Pre-Start Gemini Model Preflight Tester
 * Runs automatically before `npm run dev` / `npm start` (and via `npm run test:models`).
 * Tests BOTH Google AI Studio (generativelanguage.googleapis.com) and Vertex AI Express Mode
 * (aiplatform.googleapis.com) so AQ. and AIza keys both work reliably, then writes
 * `.aether-verified-models.json` so the website displays ONLY live, working Gemini models.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const CACHE_FILE = path.join(ROOT, ".aether-verified-models.json");

const CURATED_MODELS = [
  "gemini-3-flash-preview",
  "gemini-3.1-pro-preview",
  "gemini-3.1-flash-lite",
  "gemini-3-pro-preview",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-pro",
];

function loadEnvFiles() {
  for (const fname of [".env.local", ".env"]) {
    const full = path.join(ROOT, fname);
    if (!fs.existsSync(full)) continue;
    const lines = fs.readFileSync(full, "utf-8").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

function endpointFor(modelId, surface) {
  if (surface === "vertex-express") {
    const project = (process.env.GOOGLE_CLOUD_PROJECT || "").trim();
    const location = (process.env.GOOGLE_CLOUD_LOCATION || "global").trim();
    return project
      ? `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(modelId)}:generateContent`
      : `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(modelId)}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
}

async function listAiStudioModels(apiKey) {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      headers: { "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const ids = [];
    for (const m of data.models || []) {
      const id = String(m.name || "").replace(/^models\//, "");
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (!id.startsWith("gemini-") || !methods.includes("generateContent")) continue;
      if (/(embedding|imagen|veo|tts|audio-only|robotics|aqa|vision-only)/i.test(id)) continue;
      ids.push(id);
    }
    return ids;
  } catch {
    return [];
  }
}

async function probeModel(modelId, apiKey, surface) {
  const started = Date.now();
  try {
    const res = await fetch(endpointFor(modelId, surface), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "ok" }] }],
        tools: [{ googleSearch: {} }],
        generationConfig: { maxOutputTokens: 4 },
      }),
    });
    const latencyMs = Date.now() - started;
    if (res.ok) return { ok: true, status: res.status, latencyMs };

    const raw = await res.text().catch(() => "");
    let msg = raw.slice(0, 140);
    try {
      msg = JSON.parse(raw)?.error?.message || msg;
    } catch {}
    return { ok: false, status: res.status, latencyMs, reason: `HTTP ${res.status}: ${msg}` };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      reason: err?.message || "Network error",
    };
  }
}

async function probeSurface(surface, apiKey) {
  let candidates = [...CURATED_MODELS];
  if (surface === "ai-studio") {
    const listed = await listAiStudioModels(apiKey);
    if (listed.length > 0) {
      const prioritized = CURATED_MODELS.filter((id) => listed.includes(id));
      const extras = listed.filter((id) => !prioritized.includes(id)).slice(0, 6);
      candidates = [...prioritized, ...extras];
    }
  }

  const unique = Array.from(new Set(candidates)).slice(0, 12);
  const availableModelIds = [];
  const failedModels = [];
  const latenciesMs = {};

  for (let i = 0; i < unique.length; i += 4) {
    const batch = unique.slice(i, i + 4);
    const settled = await Promise.all(
      batch.map(async (id) => ({ id, res: await probeModel(id, apiKey, surface) }))
    );
    for (const { id, res } of settled) {
      if (res.ok) {
        availableModelIds.push(id);
        latenciesMs[id] = res.latencyMs;
      } else {
        failedModels.push({ id, status: res.status, reason: res.reason });
      }
    }
  }
  return { availableModelIds, failedModels, latenciesMs };
}

async function main() {
  if (process.env.SKIP_MODEL_PREFLIGHT === "1" || process.env.VERCEL === "1") {
    console.log("[Aether Preflight] Skipped (SKIP_MODEL_PREFLIGHT=1).");
    return;
  }

  loadEnvFiles();
  const apiKey = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ""
  ).trim();

  console.log("\n========================================================");
  console.log("  Aether AI — Live Gemini Model Preflight Check");
  console.log("========================================================");

  if (!apiKey) {
    console.log("  [WARN] GOOGLE_GENERATIVE_AI_API_KEY not found in .env.local.");
    console.log("         Add your key to .env.local and run `npm run test:models`.\n");
    return;
  }

  const preferred =
    process.env.GEMINI_SURFACE === "ai-studio"
      ? "ai-studio"
      : process.env.GEMINI_SURFACE === "vertex-express" || apiKey.startsWith("AQ.")
      ? "vertex-express"
      : "ai-studio";
  const alternate = preferred === "vertex-express" ? "ai-studio" : "vertex-express";

  console.log(`  Key prefix : ${apiKey.slice(0, 4)}***`);
  console.log(`  Probing    : ${preferred} (with automatic fallback to ${alternate})...\n`);

  let chosen = preferred;
  let result = await probeSurface(preferred, apiKey);

  if (result.availableModelIds.length === 0) {
    console.log(`  [INFO] 0 models responded on ${preferred}. Trying ${alternate}...`);
    const altResult = await probeSurface(alternate, apiKey);
    if (altResult.availableModelIds.length > 0) {
      chosen = alternate;
      result = altResult;
    } else {
      result.failedModels = [
        ...result.failedModels.map((f) => ({ ...f, reason: `[${preferred}] ${f.reason}` })),
        ...altResult.failedModels.slice(0, 3).map((f) => ({ ...f, reason: `[${alternate}] ${f.reason}` })),
      ];
    }
  }

  const fingerprint = crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
  const snapshot = {
    keyFingerprint: fingerprint,
    surface: chosen,
    verifiedAt: new Date().toISOString(),
    availableModelIds: result.availableModelIds,
    failedModels: result.failedModels,
    latenciesMs: result.latenciesMs,
  };
  fs.writeFileSync(CACHE_FILE, JSON.stringify(snapshot, null, 2), "utf-8");

  if (result.availableModelIds.length > 0) {
    console.log(`  ACTIVE SURFACE : ${chosen.toUpperCase()}`);
    console.log(`  LIVE MODELS (${result.availableModelIds.length}):`);
    for (const id of result.availableModelIds) {
      console.log(`    [PASS] ${id.padEnd(28)} (${result.latenciesMs[id]}ms)`);
    }
    if (result.failedModels.length > 0) {
      console.log(`\n  HIDDEN / UNAVAILABLE (${result.failedModels.length}):`);
      for (const f of result.failedModels) {
        console.log(`    [SKIP] ${f.id.padEnd(28)} ${f.reason}`);
      }
    }
    console.log("\n  Saved .aether-verified-models.json — UI will display ONLY live models.\n");
    return;
  }

  console.error("\n  [FAIL] 0 Gemini models are working with your current API key!");
  console.error("  Diagnostic errors returned by Google:");
  for (const f of result.failedModels.slice(0, 6)) {
    console.error(`    - ${f.id}: ${f.reason}`);
  }
  console.error("\n  Fix your key in .env.local (or verify billing/API enablement in Google Cloud / AI Studio).");
  console.error("  To bypass preflight temporarily, run with SKIP_MODEL_PREFLIGHT=1.\n");
  process.exit(1);
}

main();
