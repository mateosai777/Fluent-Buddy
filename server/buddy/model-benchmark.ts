import {
  createGeminiClient,
  isSupportedChatModel,
  normalizeGeminiModel,
  sanitizeModelConfig,
  withTimeout
} from "./model-quota";
import {
  DEFAULT_GROQ_CHAT_MODEL,
  DEFAULT_GROQ_FAST_MODEL,
  generateGroqChatCompletion,
  normalizeGroqModel,
  resolveGroqApiKey
} from "./groq.service";

export interface ModelBenchmarkEntry {
  provider: "groq" | "gemini";
  model: string;
  status: "ok" | "rate_limited" | "timeout" | "error";
  latencyMs: number | null;
  error?: string;
}

export interface ModelBenchmarkReport {
  testedAt: number;
  ttlMs: number;
  results: ModelBenchmarkEntry[];
  fastestOverall: {
    provider: "groq" | "gemini";
    model: string;
    latencyMs: number;
  } | null;
  fastestGeminiModel: string | null;
  fastestGroqModel: string | null;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PROBE_TIMEOUT_MS = 7000;

const reportCache = new Map<string, ModelBenchmarkReport>();
const inFlightProbes = new Map<string, Promise<ModelBenchmarkReport>>();

function makeFingerprint(geminiApiKey: string, groqApiKey: string): string {
  const gTag = geminiApiKey ? geminiApiKey.trim().slice(-8) : "nogem";
  const qTag = groqApiKey ? groqApiKey.trim().slice(-8) : "nogrq";
  return `${gTag}|${qTag}`;
}

function classifyProbeError(err: any): {
  status: "rate_limited" | "timeout" | "error";
  error: string;
} {
  const raw = String(err?.message || err || "Unknown error").slice(0, 140);
  const lower = raw.toLowerCase();
  if (
    err?.status === 429 ||
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted")
  ) {
    return { status: "rate_limited", error: "Limit zapytań (429)" };
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return { status: "timeout", error: "Przekroczono czas odpowiedzi" };
  }
  if (lower.includes("503") || lower.includes("high demand") || lower.includes("overloaded") || lower.includes("unavailable")) {
    return { status: "error", error: "Model przeciążony (503)" };
  }
  return { status: "error", error: raw };
}

async function probeGeminiModel(apiKey: string, model: string): Promise<ModelBenchmarkEntry> {
  const startedAt = Date.now();
  try {
    const ai = createGeminiClient(apiKey);
    const res = await withTimeout(
      ai.models.generateContent({
        model,
        contents: "Reply with OK only.",
        config: sanitizeModelConfig(model, {
          temperature: 0,
          maxOutputTokens: 8
        })
      }),
      PROBE_TIMEOUT_MS,
      `benchmark ${model}`
    );
    const latencyMs = Date.now() - startedAt;
    if (!res?.text?.trim()) {
      return {
        provider: "gemini",
        model,
        status: "error",
        latencyMs,
        error: "Pusta odpowiedź"
      };
    }
    return {
      provider: "gemini",
      model,
      status: "ok",
      latencyMs
    };
  } catch (err: any) {
    const classified = classifyProbeError(err);
    return {
      provider: "gemini",
      model,
      status: classified.status,
      latencyMs: Date.now() - startedAt,
      error: classified.error
    };
  }
}

async function probeGroqModel(apiKey: string, model: string): Promise<ModelBenchmarkEntry> {
  const startedAt = Date.now();
  try {
    const res = await generateGroqChatCompletion({
      apiKey,
      primaryModel: model,
      fallbackModel: model,
      systemPrompt: "Reply with OK only.",
      messages: [{ role: "user", content: "OK?" }],
      temperature: 0,
      maxTokens: 8,
      timeoutMs: PROBE_TIMEOUT_MS
    });
    const latencyMs = Date.now() - startedAt;
    if (!res?.text?.trim()) {
      return {
        provider: "groq",
        model,
        status: "error",
        latencyMs,
        error: "Pusta odpowiedź"
      };
    }
    return {
      provider: "groq",
      model,
      status: "ok",
      latencyMs
    };
  } catch (err: any) {
    const classified = classifyProbeError(err);
    return {
      provider: "groq",
      model,
      status: classified.status,
      latencyMs: Date.now() - startedAt,
      error: classified.error
    };
  }
}

function buildReport(results: ModelBenchmarkEntry[]): ModelBenchmarkReport {
  const sorted = [...results].sort((a, b) => {
    const aOk = a.status === "ok" && typeof a.latencyMs === "number";
    const bOk = b.status === "ok" && typeof b.latencyMs === "number";
    if (aOk && !bOk) return -1;
    if (!aOk && bOk) return 1;
    return (a.latencyMs ?? 999999) - (b.latencyMs ?? 999999);
  });

  const okList = sorted.filter(
    (e): e is ModelBenchmarkEntry & { latencyMs: number } =>
      e.status === "ok" && typeof e.latencyMs === "number"
  );
  const fastest = okList[0] || null;
  const fastestGemini = okList.find(e => e.provider === "gemini") || null;
  const fastestGroq = okList.find(e => e.provider === "groq") || null;

  return {
    testedAt: Date.now(),
    ttlMs: CACHE_TTL_MS,
    results: sorted,
    fastestOverall: fastest
      ? {
          provider: fastest.provider,
          model: fastest.model,
          latencyMs: fastest.latencyMs
        }
      : null,
    fastestGeminiModel: fastestGemini?.model || null,
    fastestGroqModel: fastestGroq?.model || null
  };
}

export function getCachedBenchmark(
  geminiApiKey?: string,
  groqApiKey?: string
): ModelBenchmarkReport | null {
  const cleanGemini = (geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
  const cleanGroq = resolveGroqApiKey(groqApiKey);
  const fp = makeFingerprint(cleanGemini, cleanGroq);
  const cached = reportCache.get(fp);
  if (!cached) return null;
  if (Date.now() - cached.testedAt > cached.ttlMs) {
    return null;
  }
  return cached;
}

export async function benchmarkAvailableModels(params: {
  geminiApiKey?: string;
  groqApiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  groqModel?: string;
  force?: boolean;
}): Promise<ModelBenchmarkReport> {
  const cleanGemini = (params.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
  const cleanGroq = resolveGroqApiKey(params.groqApiKey);
  const fp = makeFingerprint(cleanGemini, cleanGroq);

  if (!params.force) {
    const cached = getCachedBenchmark(cleanGemini, cleanGroq);
    if (cached) return cached;
  }

  const existingFlight = inFlightProbes.get(fp);
  if (existingFlight) return existingFlight;

  const probePromise = (async () => {
    const tasks: Promise<ModelBenchmarkEntry>[] = [];

    if (cleanGemini) {
      const geminiSet = new Set<string>([
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3.8-flash",
        "gemini-4-hydrogen"
      ]);
      if (params.primaryModel) {
        const norm = normalizeGeminiModel(params.primaryModel, "gemini-3.5-flash-lite");
        if (isSupportedChatModel(norm)) geminiSet.add(norm);
      }
      if (params.fallbackModel) {
        const norm = normalizeGeminiModel(params.fallbackModel, "gemini-3.1-flash-lite");
        if (isSupportedChatModel(norm)) geminiSet.add(norm);
      }
      for (const model of Array.from(geminiSet).slice(0, 5)) {
        tasks.push(probeGeminiModel(cleanGemini, model));
      }
    }

    if (cleanGroq) {
      const groqSet = new Set<string>([
        DEFAULT_GROQ_FAST_MODEL,
        DEFAULT_GROQ_CHAT_MODEL
      ]);
      if (params.groqModel) {
        groqSet.add(normalizeGroqModel(params.groqModel, DEFAULT_GROQ_CHAT_MODEL));
      }
      for (const model of Array.from(groqSet).slice(0, 3)) {
        tasks.push(probeGroqModel(cleanGroq, model));
      }
    }

    if (tasks.length === 0) {
      const empty = buildReport([]);
      reportCache.set(fp, empty);
      return empty;
    }

    const results = await Promise.all(tasks);
    const report = buildReport(results);
    reportCache.set(fp, report);
    console.log(
      `[ModelBenchmark] Fastest=${report.fastestOverall ? `${report.fastestOverall.provider}:${report.fastestOverall.model} (${report.fastestOverall.latencyMs}ms)` : "none"} | tested=${report.results.length}`
    );
    return report;
  })().finally(() => {
    inFlightProbes.delete(fp);
  });

  inFlightProbes.set(fp, probePromise);
  return probePromise;
}

export function scheduleBackgroundBenchmarkIfStale(params: {
  geminiApiKey?: string;
  groqApiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  groqModel?: string;
}): void {
  const cached = getCachedBenchmark(params.geminiApiKey, params.groqApiKey);
  if (cached) return;
  void benchmarkAvailableModels({ ...params, force: false }).catch(() => {
    // Non-blocking background check
  });
}

export function getFastestAutoRouting(
  geminiApiKey?: string,
  groqApiKey?: string
): {
  preferredProvider: "groq" | "gemini" | null;
  fastestGroqModel: string | null;
  fastestGeminiModel: string | null;
  fastestLatencyMs: number | null;
} {
  const cached = getCachedBenchmark(geminiApiKey, groqApiKey);
  if (!cached || !cached.fastestOverall) {
    return {
      preferredProvider: null,
      fastestGroqModel: null,
      fastestGeminiModel: null,
      fastestLatencyMs: null
    };
  }
  return {
    preferredProvider: cached.fastestOverall.provider,
    fastestGroqModel: cached.fastestGroqModel,
    fastestGeminiModel: cached.fastestGeminiModel,
    fastestLatencyMs: cached.fastestOverall.latencyMs
  };
}

export function getRankedGeminiModels(
  geminiApiKey: string,
  fallbackOrdered: string[]
): string[] {
  const cleanGemini = (geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
  const gTag = cleanGemini ? cleanGemini.slice(-8) : "nogem";
  let cached: ModelBenchmarkReport | null = null;
  for (const [fp, report] of reportCache.entries()) {
    if (!fp.startsWith(`${gTag}|`)) continue;
    if (Date.now() - report.testedAt > report.ttlMs) continue;
    if (!cached || report.testedAt > cached.testedAt) {
      cached = report;
    }
  }
  if (!cached) {
    return Array.from(new Set(fallbackOrdered.filter(Boolean)));
  }
  const okRanked = cached.results
    .filter(r => r.provider === "gemini" && r.status === "ok")
    .map(r => r.model);
  return Array.from(new Set([...okRanked, ...fallbackOrdered.filter(Boolean)]));
}
