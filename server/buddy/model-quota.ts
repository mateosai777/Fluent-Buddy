import { GoogleGenAI, ThinkingLevel } from "@google/genai";

/**
 * Shared Gemini model configuration, retired-model migration, JSON parser,
 * timeout wrapper, and per-key quota cooldown registry.
 * Single source of truth used across server.ts, buddy.service.ts,
 * buddy.word-recovery.ts, and buddy.analyst.ts.
 */

export const DEFAULT_PRIMARY_MODEL =
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.1-flash-lite";

export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.1-pro-preview",
  "gemini-4-hydrogen"
];

export const RETIRED_MODEL_MAP: Record<string, string> = {
  "gemini-2.5-flash": "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite": "gemini-3.1-flash-lite",
  "gemini-2.5-pro": "gemini-3.1-flash-lite",
  "gemini-2.0-flash": "gemini-3.1-flash-lite",
  "gemini-2.0-pro": "gemini-3.1-pro-preview",
  "gemini-2.0-flash-thinking": "gemini-3.1-flash-lite",
  "gemini-1.5-flash": "gemini-3.1-flash-lite",
  "gemini-1.5-pro": "gemini-3.1-pro-preview",
  "gemini-pro": "gemini-3.1-flash-lite"
};

export function normalizeGeminiModel(
  model: string | undefined,
  fallback: string = DEFAULT_PRIMARY_MODEL
): string {
  const clean = (model || "").trim().replace(/^models\//, "");
  if (!clean) return fallback;
  if (RETIRED_MODEL_MAP[clean]) return RETIRED_MODEL_MAP[clean];
  if (
    clean.startsWith("gemini-2.5") ||
    clean.startsWith("gemini-2.0") ||
    clean.startsWith("gemini-1.5")
  ) {
    return fallback;
  }
  return clean;
}

/**
 * Filters dynamic models.list() results so only active text/chat Gemini models
 * appear in the user's primary/fallback model selectors.
 */
export function isSupportedChatModel(rawModelName: string): boolean {
  const rawName = (rawModelName || "").trim().replace(/^models\//, "");
  return (
    rawName.startsWith("gemini-") &&
    !rawName.startsWith("gemini-2.5") &&
    !rawName.startsWith("gemini-2.0") &&
    !rawName.startsWith("gemini-1.5") &&
    !rawName.includes("nano-banana") &&
    !rawName.includes("embedding") &&
    !rawName.includes("aqa") &&
    !rawName.includes("vision") &&
    !rawName.includes("imagen") &&
    !rawName.includes("image") &&
    !rawName.includes("tts") &&
    !rawName.includes("live") &&
    !rawName.includes("transcribe") &&
    !rawName.includes("omni") &&
    !rawName.includes("veo")
  );
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}

export function sanitizeModelConfig(model: string, config?: any) {
  if (!config) return undefined;
  if (model.startsWith("gemini-4-")) {
    const {
      temperature,
      topP,
      topK,
      candidateCount,
      maxOutputTokens,
      thinkingConfig,
      ...rest
    } = config;
    return {
      ...rest,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
    };
  }
  if (model.startsWith("gemini-3")) {
    const { thinkingConfig, ...rest } = config;
    return {
      ...rest,
      thinkingConfig: {
        thinkingLevel: model.includes("lite")
          ? ThinkingLevel.MINIMAL
          : ThinkingLevel.LOW
      }
    };
  }
  if (model.startsWith("gemini-2.5-flash")) {
    return {
      ...config,
      thinkingConfig: { thinkingBudget: 0 }
    };
  }
  return config;
}

export function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    const cleaned = (raw || "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timeout after ${Math.round(ms / 1000)}s (${label})`));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const modelCooldownUntil = new Map<string, number>();

const DAILY_QUOTA_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
const SHORT_RATE_LIMIT_COOLDOWN_MS = 60 * 1000; // 60 seconds
const NOT_FOUND_COOLDOWN_MS = 30 * 60 * 1000;   // 30 minutes

function makeKey(apiKey: string, modelName: string): string {
  const tag = (apiKey || "env").trim().slice(-6) || "env";
  return `${tag}:${modelName.trim()}`;
}

export function isDailyQuotaError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  if (!msg) return false;
  return (
    msg.includes("perday") ||
    msg.includes("per day") ||
    msg.includes("generaterequestsperday") ||
    msg.includes("free_tier_requests") ||
    (msg.includes("resource_exhausted") && /retry in \d+h/i.test(msg))
  );
}

export function isRateLimitError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    err?.status === 429 ||
    msg.includes('"code":429') ||
    msg.includes('"code": 429') ||
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota exceeded")
  );
}

export function isModelNotFoundError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    err?.status === 404 ||
    msg.includes("not_found") ||
    msg.includes("model_not_found") ||
    msg.includes("does not exist or you do not have access") ||
    msg.includes("decommissioned") ||
    msg.includes('"code":404') ||
    msg.includes('"code": 404')
  );
}

export function isTransientOverloadError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    err?.status === 503 ||
    msg.includes('"code":503') ||
    msg.includes('"code": 503') ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("timeout after")
  );
}

export function markModelCooldown(apiKey: string, modelName: string, err: any): void {
  const key = makeKey(apiKey, modelName);
  const now = Date.now();

  if (isDailyQuotaError(err)) {
    modelCooldownUntil.set(key, now + DAILY_QUOTA_COOLDOWN_MS);
    return;
  }
  if (isRateLimitError(err)) {
    modelCooldownUntil.set(key, now + SHORT_RATE_LIMIT_COOLDOWN_MS);
    return;
  }
  if (isTransientOverloadError(err)) {
    modelCooldownUntil.set(key, now + 90 * 1000);
    return;
  }
  if (isModelNotFoundError(err)) {
    modelCooldownUntil.set(key, now + NOT_FOUND_COOLDOWN_MS);
  }
}

export function isModelCooledDown(apiKey: string, modelName: string): boolean {
  const key = makeKey(apiKey, modelName);
  const until = modelCooldownUntil.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(key);
    return false;
  }
  return true;
}

/**
 * Returns active (non-cooled-down) models first.
 * If every model in the list is cooled down, returns the full list as a last resort
 * so the request still attempts recovery rather than failing immediately.
 */
export function selectAvailableModels(apiKey: string, models: string[]): string[] {
  const unique = Array.from(new Set(models.filter(Boolean)));
  const available = unique.filter(m => !isModelCooledDown(apiKey, m));
  return available.length > 0 ? available : unique;
}
