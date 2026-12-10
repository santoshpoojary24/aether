#!/usr/bin/env node
/**
 * Aether AI — Live Multi-Provider API Key & Model Preflight Tester
 * Tests Google Gemini, Cohere, NVIDIA NIM, OpenRouter, xKiro, and Agnes AI.
 * Only models that pass live inference are cached & surfaced.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const CACHE_FILE = path.join(ROOT, ".aether-verified-models.json");

function loadEnvLocal() {
  for (const fname of [".env.local", ".env"]) {
    const full = path.join(ROOT, fname);
    if (!fs.existsSync(full)) continue;
    const lines = fs.readFileSync(full, "utf-8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 1) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const GEMINI_CATALOG = [
  "gemini-3-flash-preview",
  "gemini-3.1-pro-preview",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-pro",
];

const COMPAT_PROVIDERS = [
  {
    id: "cohere",
    label: "Cohere",
    envVars: ["COHERE_KEY", "COHERE_API_KEY", "CO_API_KEY"],
    baseUrl: "https://api.cohere.ai/compatibility/v1",
    modelsUrl: "https://api.cohere.com/v1/models?endpoint=chat&page_size=50",
    priorityModels: [
      "command-a-vision-07-2025",
      "command-a-plus-05-2026",
      "command-a-03-2025",
      "command-r-plus-08-2024",
      "command-r-08-2024",
    ],
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    envVars: ["NVIDIA_KEY", "NVIDIA_API_KEY"],
    baseUrl: "https://integrate.api.nvidia.com/v1",
    modelsUrl: "https://integrate.api.nvidia.com/v1/models",
    priorityModels: [
      "meta/llama-3.2-90b-vision-instruct",
      "meta/llama-3.2-11b-vision-instruct",
      "meta/llama-3.3-70b-instruct",
      "deepseek-ai/deepseek-r1",
      "qwen/qwen2.5-coder-32b-instruct",
      "nvidia/llama-3.1-nemotron-70b-instruct",
      "meta/llama-3.1-8b-instruct",
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    envVars: ["OPENROUTER_KEY", "OPENROUTER_API_KEY"],
    baseUrl: "https://openrouter.ai/api/v1",
    modelsUrl: "https://openrouter.ai/api/v1/models",
    extraHeaders: { "HTTP-Referer": "https://aetherrrai.vercel.app", "X-Title": "Aether AI" },
    priorityModels: [
      "openrouter/free",
      "google/gemma-4-31b:free",
      "nvidia/nemotron-3-ultra:free",
      "openai/gpt-4o-mini",
    ],
  },
  {
    id: "xkiro",
    label: "xKiro",
    envVars: ["XKIRO_KEY", "XKIRO_API_KEY"],
    baseUrl: "https://api.xkiro.com/v1",
    modelsUrl: "https://api.xkiro.com/v1/models",
    priorityModels: [
      "openai/gpt-5.6-sol",
      "anthropic/claude-opus-5.5",
      "anthropic/claude-sonnet-4.6",
      "openai/gpt-5.6-terra",
      "openai/gpt-4o",
    ],
  },
  {
    id: "agnes",
    label: "Agnes AI",
    envVars: ["AGNES_KEY", "AGNES_API_KEY"],
    baseUrl: "https://apihub.agnes-ai.com/v1",
    modelsUrl: "https://apihub.agnes-ai.com/v1/models",
    priorityModels: ["agnes-3.0-flash", "agnes-2.5-flash", "agnes-2.5-pro", "agnes-2.0-flash"],
  },
];

function getEnv(names) {
  for (const n of names) {
    const v = (process.env[n] || "").trim();
    if (v) return v;
  }
  return "";
}

async function probeOpenAI(def, modelId, apiKey) {
  const started = Date.now();
  try {
    const res = await fetch(`${def.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(def.extraHeaders || {}),
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 4,
        stream: false,
      }),
    });
    const ms = Date.now() - started;
    if (res.ok) return { ok: true, ms, status: res.status };
    const txt = await res.text().catch(() => "");
    return { ok: false, ms, status: res.status, reason: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
  } catch (err) {
    return { ok: false, ms: Date.now() - started, reason: err?.message || "Timeout" };
  }
}

async function probeGeminiSurface(surface, apiKey) {
  const available = [];
  const failed = [];
  const latenciesMs = {};

  for (const id of GEMINI_CATALOG) {
    const started = Date.now();
    const url =
      surface === "vertex-express"
        ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(id)}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(id)}:generateContent`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "ok" }] }],
          generationConfig: { maxOutputTokens: 4 },
        }),
      });
      const ms = Date.now() - started;
      if (res.ok) {
        available.push(id);
        latenciesMs[id] = ms;
      } else {
        const txt = await res.text().catch(() => "");
        failed.push({ id, status: res.status, reason: `HTTP ${res.status}: ${txt.slice(0, 120)}` });
        if ((res.status === 401 || res.status === 403) && available.length === 0) break;
      }
    } catch (err) {
      failed.push({ id, reason: err?.message || "Timeout" });
    }
  }
  return { available, failed, latenciesMs };
}

async function main() {
  if (process.env.SKIP_MODEL_PREFLIGHT === "1" || process.env.VERCEL === "1") {
    return;
  }
  loadEnvLocal();

  console.log("\n========================================================");
  console.log("  Aether AI — Multi-Provider Live API Key & Model Test");
  console.log("========================================================");

  let totalWorking = 0;

  // 1. Test Google Gemini
  const geminiKey = getEnv(["GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"]);
  if (geminiKey) {
    const preferred =
      process.env.GEMINI_SURFACE === "ai-studio"
        ? "ai-studio"
        : geminiKey.startsWith("AQ.")
        ? "vertex-express"
        : "ai-studio";
    const alt = preferred === "vertex-express" ? "ai-studio" : "vertex-express";

    let surface = preferred;
    let res = await probeGeminiSurface(preferred, geminiKey);
    if (res.available.length === 0) {
      const altRes = await probeGeminiSurface(alt, geminiKey);
      if (altRes.available.length > 0) {
        surface = alt;
        res = altRes;
      }
    }

    if (res.available.length > 0) {
      console.log(`  [PASS] Google Gemini (${surface}): ${res.available.length} working`);
      for (const m of res.available) console.log(`         - ${m} (${res.latenciesMs[m]}ms)`);
      totalWorking += res.available.length;
      const fp = crypto.createHash("sha256").update(geminiKey).digest("hex").slice(0, 12);
      fs.writeFileSync(
        CACHE_FILE,
        JSON.stringify(
          {
            keyFingerprint: fp,
            surface,
            verifiedAt: new Date().toISOString(),
            availableModelIds: res.available,
            failedModels: res.failed,
            latenciesMs: res.latenciesMs,
          },
          null,
          2
        ),
        "utf-8"
      );
    } else {
      console.log(`  [FAIL] Google Gemini: ${res.failed[0]?.reason || "No working models"}`);
    }
  } else {
    console.log("  [SKIP] Google Gemini: no key in .env.local");
  }

  // 2. Test Cohere, NVIDIA, OpenRouter, xKiro, Agnes AI
  for (const def of COMPAT_PROVIDERS) {
    const key = getEnv(def.envVars);
    if (!key) {
      console.log(`  [SKIP] ${def.label}: no key in .env.local (${def.envVars[0]})`);
      continue;
    }

    const working = [];
    let firstError = "";
    for (const m of def.priorityModels) {
      const r = await probeOpenAI(def, m, key);
      if (r.ok) {
        working.push({ id: m, ms: r.ms });
      } else {
        if (!firstError) firstError = r.reason;
        if (r.status === 401 || r.status === 403) break;
      }
    }

    if (working.length > 0) {
      console.log(`  [PASS] ${def.label}: ${working.length} working`);
      for (const w of working) console.log(`         - ${def.id}:${w.id} (${w.ms}ms)`);
      totalWorking += working.length;
    } else {
      console.log(`  [FAIL] ${def.label}: ${firstError || "No models responded"}`);
    }
  }

  console.log(`--------------------------------------------------------`);
  console.log(`  Total live-verified working models: ${totalWorking}`);
  console.log(`========================================================\n`);
}

main().catch((err) => {
  console.error("[Preflight Error]", err);
});
