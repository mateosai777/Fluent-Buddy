import type {
  BuddySettings,
  BuddyMemory,
  BuddyAnalystReport,
  ActiveScenarioContext,
  BuddyHintItem,
  RealtimeCorrectionResult
} from "../types/buddy";
import type { AIProvider } from "../types";
import { isStandaloneAndroidApk } from "../utils/androidBridge";
import {
  callStandaloneAiDirect,
  safeJsonParseStandalone,
  transcribeAudioStandaloneDirect
} from "./standaloneAiFallback";

const REMOTE_BACKEND_BASES = [
  "https://ais-pre-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app",
  "https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app"
];

function isNetworkFetchError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    err?.name === "TypeError" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("load failed")
  );
}

async function fetchBackendWithApkFallback(
  apiPath: string,
  init: RequestInit
): Promise<Response> {
  if (!isStandaloneAndroidApk()) {
    let lastLocalErr: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const localRes = await fetch(apiPath, init);
        const ct = localRes.headers.get("content-type") || "";
        if (!ct.includes("text/html")) {
          return localRes;
        }
        // If proxy unexpectedly served HTML for an /api route, retry once
        lastLocalErr = new Error(`Serwer zwrócił nieprawidłową odpowiedź (${localRes.status})`);
      } catch (err: any) {
        if (init.signal?.aborted) throw err;
        lastLocalErr = err;
      }
      if (attempt === 0) {
        await new Promise(r => setTimeout(r, 400));
      }
    }
    throw lastLocalErr || new Error("Brak połączenia z serwerem aplikacji.");
  }

  let lastErr: any = null;
  for (const base of REMOTE_BACKEND_BASES) {
    try {
      const res = await fetch(`${base}${apiPath}`, init);
      const ct = res.headers.get("content-type") || "";
      if (res.type !== "opaqueredirect" && !ct.includes("text/html")) {
        return res;
      }
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  return fetch(`${REMOTE_BACKEND_BASES[0]}${apiPath}`, init);
}

export interface BuddyMessage {
  role: "user" | "model";
  text: string;
}

export interface BuddyChatRequest {
  message: string;
  history: BuddyMessage[];
  settings: BuddySettings;
  memory?: Partial<BuddyMemory>;
  scenarioContext?: ActiveScenarioContext;
  personality?: string;
  customPrompt?: string;
  useCustomPrompt?: boolean;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}

export interface BuddyChatResponse {
  assistant: "Buddy";
  reply: string;
  usedModel?: string;
  recoveredWords?: Array<{
    polishWord: string;
    englishWord: string;
    contextSentence?: string;
  }>;
  realtimeCorrection?: RealtimeCorrectionResult;
}

function getStoredProviderConfig(overrides?: {
  apiKey?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}) {
  let storedPrefs: any = {};
  try {
    const raw = localStorage.getItem("fluent_buddy_preferences");
    if (raw) storedPrefs = JSON.parse(raw);
  } catch {
    // Ignore parse error
  }

  const effectiveApiKey =
    overrides?.apiKey ||
    storedPrefs?.apiKey ||
    localStorage.getItem("fluent_buddy_api_key") ||
    "";
  const effectiveGroqKey =
    overrides?.groqApiKey ||
    storedPrefs?.groqApiKey ||
    localStorage.getItem("fluent_buddy_groq_api_key") ||
    "";
  const aiProvider: AIProvider =
    overrides?.aiProvider || storedPrefs?.aiProvider || "auto";
  const groqModel: string =
    overrides?.groqModel || storedPrefs?.groqModel || "llama-3.3-70b-versatile";

  return {
    apiKey: effectiveApiKey,
    groqApiKey: effectiveGroqKey,
    aiProvider,
    groqModel
  };
}

export async function streamMessageToBuddy(
  params: BuddyChatRequest,
  options: {
    onChunk: (delta: string, fullText: string) => void;
    signal?: AbortSignal;
    timeoutMs?: number;
  }
): Promise<BuddyChatResponse> {
  const providerCfg = getStoredProviderConfig(params);

  if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
    try {
      const systemInstruction = [
        params.customPrompt && params.customPrompt.trim()
          ? params.customPrompt.trim()
          : `You are Fluent Buddy, a warm, encouraging English speaking coach for a Polish learner at CEFR level ${params.settings?.cefrLevel || 'B1'}.`,
        `Target learner CEFR level: ${params.settings?.cefrLevel || 'B1'}.`,
        params.scenarioContext
          ? `Active scenario: ${params.scenarioContext.title} (${params.scenarioContext.goal}). Target phrases: ${(params.scenarioContext.keyPhrases || []).join(', ')}.`
          : '',
        params.settings?.customCorrectionGuidelines?.[params.settings.correctionMode]?.trim()
          ? `Correction Mode (${params.settings.correctionMode.toUpperCase()}): ${params.settings.customCorrectionGuidelines[params.settings.correctionMode]!.trim()}`
          : `Correction Mode: ${params.settings?.correctionMode || 'soft'}.`,
        'HIGHEST-PRIORITY RULE: If the user asks a question in Polish or writes their message in Polish (e.g. "Co to znaczy?", "Jak powiedzieć...?", "Dlaczego...?", or any Polish question/sentence), you MUST reply directly and naturally in Polish (odpowiadaj w języku polskim).',
        'When the user speaks or writes in English, reply naturally in 2-4 concise spoken sentences in English and end with an engaging follow-up question.',
        'If the user speaks an English sentence and inserts an isolated Polish word because they forgot the English word, confirm the English equivalent in double quotes (e.g. Did you mean "shop"?) and continue naturally.'
      ]
        .filter(Boolean)
        .join('\n');

      const { text, usedModel } = await callStandaloneAiDirect({
        prompt: params.message,
        systemInstruction,
        history: params.history,
        ...providerCfg,
        primaryModel: params.primaryModel,
        temperature: 0.7,
        maxTokens: 500
      });
      options.onChunk(text, text);
      return {
        assistant: 'Buddy',
        reply: text,
        usedModel,
        recoveredWords: []
      };
    } catch {
      // Fall through to remote Cloud Run backend
    }
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 20000;
  let timedOut = false;

  const resetTimer = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  resetTimer();

  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const response = await fetchBackendWithApkFallback("/api/buddy/chat/stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream"
      },
      body: JSON.stringify({
        ...params,
        ...providerCfg
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(errBody.error || `Buddy stream error: ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !response.body) {
      const json: BuddyChatResponse = await response.json();
      if (json.reply) options.onChunk(json.reply, json.reply);
      return json;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let sseBuffer = "";
    let fullText = "";
    let finalResult: BuddyChatResponse | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      resetTimer();
      sseBuffer += decoder.decode(value, { stream: true });

      const events = sseBuffer.split("\n\n");
      sseBuffer = events.pop() || "";

      for (const rawEvent of events) {
        const lines = rawEvent.split("\n");
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;

          let parsed: any;
          try {
            parsed = JSON.parse(payloadStr);
          } catch {
            continue;
          }

          if (parsed.type === "chunk" && typeof parsed.text === "string") {
            fullText += parsed.text;
            options.onChunk(parsed.text, fullText);
          } else if (parsed.type === "done") {
            finalResult = {
              assistant: "Buddy",
              reply: String(parsed.reply || fullText).trim(),
              usedModel: parsed.usedModel,
              recoveredWords: Array.isArray(parsed.recoveredWords)
                ? parsed.recoveredWords
                : [],
              ...(parsed.realtimeCorrection
                ? { realtimeCorrection: parsed.realtimeCorrection }
                : {})
            };
          } else if (parsed.type === "error") {
            throw new Error(parsed.error || "Buddy could not respond");
          }
        }
      }
    }

    if (finalResult) {
      return finalResult;
    }

    if (fullText.trim()) {
      return {
        assistant: "Buddy",
        reply: fullText.trim(),
        recoveredWords: []
      };
    }

    throw new Error("Brak odpowiedzi z serwera AI. Spróbuj ponownie.");
  } catch (err: any) {
    if (timedOut) {
      throw new Error("Przekroczono czas oczekiwania na odpowiedź modelu (timeout). Spróbuj ponownie.");
    }
    if (!options.signal?.aborted && isNetworkFetchError(err)) {
      // Fallback directly to provider API if user configured Gemini or Groq key
      if (providerCfg.apiKey || providerCfg.groqApiKey) {
        try {
          const { text, usedModel } = await callStandaloneAiDirect({
            prompt: params.message,
            systemInstruction: `You are Fluent Buddy, a warm English speaking coach for a Polish learner at CEFR level ${params.settings?.cefrLevel || 'B1'}. Reply naturally in 2-4 concise spoken sentences and end with a follow-up question. If the user writes in Polish, reply in Polish.`,
            history: params.history,
            ...providerCfg,
            primaryModel: params.primaryModel === 'gemini-4-hydrogen' ? 'gemini-3.5-flash-lite' : params.primaryModel,
            temperature: 0.7,
            maxTokens: 500
          });
          options.onChunk(text, text);
          return {
            assistant: "Buddy",
            reply: text,
            usedModel,
            recoveredWords: []
          };
        } catch {
          // fall through to clear Polish error below
        }
      }
      throw new Error("Brak połączenia z serwerem AI (sprawdź internet lub odśwież aplikację i spróbuj ponownie).");
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function fetchRealtimeCorrection(params: {
  message: string;
  history: BuddyMessage[];
  settings: BuddySettings;
  apiKey?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
  timeoutMs?: number;
}): Promise<RealtimeCorrectionResult | undefined> {
  if (!params.message?.trim() || params.settings.correctionMode === "off") {
    return undefined;
  }
  const providerCfg = getStoredProviderConfig(params);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 15000);
  try {
    const response = await fetchBackendWithApkFallback("/api/buddy/realtime-correction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: params.message.trim(),
        history: params.history.slice(-6),
        settings: params.settings,
        ...providerCfg
      }),
      signal: controller.signal
    });
    if (!response.ok) return undefined;
    const data = await response.json().catch(() => ({}));
    return (data?.realtimeCorrection as RealtimeCorrectionResult) || undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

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

export async function benchmarkVoiceModels(params: {
  apiKey?: string;
  groqApiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  groqModel?: string;
  force?: boolean;
}): Promise<ModelBenchmarkReport | null> {
  try {
    const providerCfg = getStoredProviderConfig(params);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const response = await fetchBackendWithApkFallback("/api/buddy/benchmark-models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: providerCfg.apiKey,
          groqApiKey: providerCfg.groqApiKey,
          primaryModel: params.primaryModel,
          fallbackModel: params.fallbackModel,
          groqModel: params.groqModel,
          force: Boolean(params.force)
        }),
        signal: controller.signal
      });
      if (!response.ok) return null;
      return (await response.json()) as ModelBenchmarkReport;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

export async function fetchBuddyHints(params: {
  history: BuddyMessage[];
  cefrLevel: string;
  scenarioContext?: ActiveScenarioContext | null;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<BuddyHintItem[]> {
  try {
    const providerCfg = getStoredProviderConfig(params);

    if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
      try {
        const { text } = await callStandaloneAiDirect({
          prompt: `Give 2 natural CEFR ${params.cefrLevel || 'B1'} English replies with Polish translations for this conversation. Return ONLY JSON: {"hints":[{"english":"...","polish":"..."},{"english":"...","polish":"..."}]}`,
          history: params.history.slice(-4),
          ...providerCfg,
          primaryModel: params.primaryModel,
          jsonMode: true,
          maxTokens: 320
        });
        const parsed = safeJsonParseStandalone<{ hints?: BuddyHintItem[] }>(text, { hints: [] });
        return Array.isArray(parsed.hints) ? parsed.hints.slice(0, 2) : [];
      } catch {
        // Fall through to remote backend
      }
    }

    const response = await fetchBackendWithApkFallback("/api/buddy/hints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...params,
        ...providerCfg
      })
    });

    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data.hints) ? data.hints : [];
  } catch {
    return [];
  }
}

export async function transcribeBilingualAudio(params: {
  audioBase64: string;
  mimeType: string;
  apiKey?: string;
  groqApiKey?: string;
  aiProvider?: AIProvider;
  timeoutMs?: number;
}): Promise<{ transcript: string; usedModel?: string; error?: string }> {
  const providerCfg = getStoredProviderConfig(params);

  // If running in standalone Android APK and user has configured a Gemini or Groq key, call provider directly first
  if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
    try {
      const directResult = await transcribeAudioStandaloneDirect({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        ...providerCfg
      });
      return {
        transcript: directResult.transcript,
        usedModel: directResult.usedModel
      };
    } catch {
      // Fall back to remote backend below
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 22000);

  try {
    const response = await fetchBackendWithApkFallback("/api/buddy/transcribe-bilingual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        ...providerCfg
      }),
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      // Last-chance direct transcription if local backend failed and keys exist
      if (providerCfg.apiKey || providerCfg.groqApiKey) {
        try {
          const directResult = await transcribeAudioStandaloneDirect({
            audioBase64: params.audioBase64,
            mimeType: params.mimeType,
            ...providerCfg
          });
          return {
            transcript: directResult.transcript,
            usedModel: directResult.usedModel
          };
        } catch (directErr: any) {
          return {
            transcript: "",
            error: directErr?.message || data?.error || `Błąd transkrypcji (${response.status})`
          };
        }
      }
      return {
        transcript: "",
        error: data?.error || `Błąd transkrypcji (${response.status})`
      };
    }

    const transcript = typeof data?.transcript === "string" ? data.transcript.trim() : "";
    return {
      transcript,
      usedModel: typeof data?.usedModel === "string" ? data.usedModel : undefined
    };
  } catch (err: any) {
    if (providerCfg.apiKey || providerCfg.groqApiKey) {
      try {
        const directResult = await transcribeAudioStandaloneDirect({
          audioBase64: params.audioBase64,
          mimeType: params.mimeType,
          ...providerCfg
        });
        return {
          transcript: directResult.transcript,
          usedModel: directResult.usedModel
        };
      } catch {
        // ignore and return error below
      }
    }
    return {
      transcript: "",
      error:
        err?.name === "AbortError"
          ? "Przekroczono czas rozpoznawania mowy. Spróbuj ponownie."
          : "Błąd połączenia podczas rozpoznawania mowy. Sprawdź połączenie z internetem lub klucz API w Ustawieniach."
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function translateAndExtractPhrase(params: {
  selectedText?: string;
  fullMessage: string;
  cefrLevel: string;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<{ phrase: string; translation: string; example: string }> {
  const providerCfg = getStoredProviderConfig(params);

  const response = await fetchBackendWithApkFallback("/api/buddy/translate-phrase", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...params,
      ...providerCfg
    })
  });

  const data = await response.json();
  return {
    phrase: String(data.phrase || params.selectedText || params.fullMessage),
    translation: String(data.translation || "Przydatny zwrot z rozmowy z Buddy"),
    example: String(data.example || params.fullMessage)
  };
}

export async function translateMessageToPolish(params: {
  text: string;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<string> {
  const providerCfg = getStoredProviderConfig(params);

  if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
    try {
      const { text } = await callStandaloneAiDirect({
        prompt: `Translate this English message into natural Polish. Return ONLY the Polish translation:\n${params.text}`,
        ...providerCfg,
        primaryModel: params.primaryModel,
        temperature: 0.2,
        maxTokens: 300
      });
      return text.trim();
    } catch {
      // Fall through to remote backend
    }
  }

  const response = await fetchBackendWithApkFallback("/api/buddy/translate-message", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...params,
      ...providerCfg
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.translation) {
    throw new Error(data.error || "Nie udało się przetłumaczyć wypowiedzi.");
  }
  return String(data.translation).trim();
}

export async function analyzeBuddySessionWithAI(params: {
  messages: BuddyMessage[];
  settings: BuddySettings;
  examinerLevel?: string;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<BuddyAnalystReport | null> {
  try {
    const providerCfg = getStoredProviderConfig(params);

    const response = await fetchBackendWithApkFallback("/api/buddy/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        ...params,
        ...providerCfg
      })
    });

    if (!response.ok) return null;
    const report: BuddyAnalystReport = await response.json();
    return report;
  } catch (err) {
    console.warn("Buddy session analyst fallback:", err);
    return null;
  }
}

export interface GeneratedTopicModule {
  topic: string;
  description: string;
  phrases: string[];
  phraseTranslations: Record<string, string>;
  questions: string[];
  level: string;
  usedModel?: string;
}

export async function generateCustomTopicWithAI(params: {
  topic: string;
  description?: string;
  cefrLevel: string;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<GeneratedTopicModule> {
  const providerCfg = getStoredProviderConfig(params);

  const response = await fetchBackendWithApkFallback("/api/topics/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...params,
      ...providerCfg
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Failed to generate topic (${response.status})`);
  }

  return data as GeneratedTopicModule;
}

export interface FastTalkItemInput {
  targetEnglish: string;
  polishTranslation: string;
  userSpoken: string;
  reactionTimeSec: number;
  localScorePercent: number;
}

export interface FastTalkAiItemEvaluation {
  index: number;
  score: number;
  status: 'perfect' | 'synonym' | 'partial' | 'missed';
  feedback: string;
  naturalAlternative?: string;
}

export interface FastTalkAiReport {
  overallAiScore: number | null;
  reflexGrade: string | null;
  coachSummary: string;
  strengths: string[];
  focusAreas: string[];
  evaluations: FastTalkAiItemEvaluation[];
  usedModel?: string;
}

export async function evaluateFastTalkWithAI(params: {
  items: FastTalkItemInput[];
  challengeMode: 'pl_to_en' | 'en_speed' | 'cloze';
  secondsPerPhrase: 3 | 5 | 10;
  cefrLevel: string;
  uiLanguage: 'pl' | 'en';
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<FastTalkAiReport | null> {
  try {
    const providerCfg = getStoredProviderConfig(params);

    if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
      try {
        const langLabel = params.uiLanguage === 'en' ? 'English' : 'Polish';
        const { text, usedModel } = await callStandaloneAiDirect({
          prompt: `Evaluate this Fast-Talk speaking reflex drill (${params.secondsPerPhrase}s/phrase, CEFR ${params.cefrLevel}). Return ONLY valid JSON: {"overallAiScore":85,"reflexGrade":"A","coachSummary":"2 sentences in ${langLabel}","strengths":["..."],"focusAreas":["..."],"evaluations":[{"index":0,"score":90,"status":"perfect","feedback":"...","naturalAlternative":""}]}\nItems:\n${JSON.stringify(params.items)}`,
          ...providerCfg,
          primaryModel: params.primaryModel,
          jsonMode: true,
          temperature: 0.3,
          maxTokens: 1200
        });
        const parsed = safeJsonParseStandalone<FastTalkAiReport | null>(text, null);
        if (parsed) return { ...parsed, usedModel };
      } catch {
        // Fall through to remote backend
      }
    }

    const response = await fetchBackendWithApkFallback('/api/buddy/fast-talk-evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        ...providerCfg
      })
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data as FastTalkAiReport;
  } catch (err) {
    console.warn('Fast-Talk AI evaluation fallback to local scoring:', err);
    return null;
  }
}

export interface AiPhraseMemoryKitResponse {
  mentalImagePl: string;
  polishTrapWrong: string;
  polishTrapExplanationPl: string;
  corePatternEn: string;
  variants: Array<{
    english: string;
    polish: string;
    slotHighlight: string;
  }>;
  usedModel?: string;
}

export async function generateAiMemoryHookAndPatterns(params: {
  phrase: string;
  translation: string;
  context?: string;
  cefrLevel: string;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<AiPhraseMemoryKitResponse | null> {
  try {
    const providerCfg = getStoredProviderConfig(params);

    if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
      try {
        const { text, usedModel } = await callStandaloneAiDirect({
          prompt: `Generate a cognitive memory kit in Polish for English phrase "${params.phrase}" (${params.translation}, CEFR ${params.cefrLevel}). Return ONLY JSON: {"mentalImagePl":"...","polishTrapWrong":"❌ ...","polishTrapExplanationPl":"...","corePatternEn":"...","variants":[{"english":"...","polish":"...","slotHighlight":"..."}]}`,
          ...providerCfg,
          primaryModel: params.primaryModel,
          jsonMode: true,
          temperature: 0.4,
          maxTokens: 700
        });
        const parsed = safeJsonParseStandalone<AiPhraseMemoryKitResponse | null>(text, null);
        if (parsed) return { ...parsed, usedModel };
      } catch {
        // Fall through to remote backend
      }
    }

    const response = await fetchBackendWithApkFallback('/api/buddy/phrase-memory-hook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        ...providerCfg
      })
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data as AiPhraseMemoryKitResponse;
  } catch (err) {
    console.warn('Phrase memory hook AI error:', err);
    return null;
  }
}

export interface CarSynonymCheckResult {
  accepted: boolean;
  scorePct: number;
  kind: 'synonym' | 'exact' | 'different_meaning' | 'unclear';
  praiseHintPl?: string;
  usedModel?: string;
}

export async function checkCarPhraseSynonymWithAI(params: {
  targetPhrase: string;
  polishTranslation: string;
  userSpoken: string;
  examinerLevel: string;
  cefrLevel: string;
  apiKey?: string;
  primaryModel?: string;
  fallbackModel?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
  timeoutMs?: number;
}): Promise<CarSynonymCheckResult | null> {
  const timeoutMs = params.timeoutMs ?? 4500;
  try {
    const providerCfg = getStoredProviderConfig(params);

    if (isStandaloneAndroidApk() && (providerCfg.apiKey || providerCfg.groqApiKey)) {
      try {
        const directPromise = callStandaloneAiDirect({
          prompt: `Judge if a Polish driver's spoken English sentence "${params.userSpoken}" expresses the EXACT SAME meaning as target "${params.targetPhrase}" (Polish: "${params.polishTranslation}", strictness: ${params.examinerLevel}, CEFR: ${params.cefrLevel}). Accept natural valid synonyms/paraphrases. Return ONLY JSON: {"accepted":true,"scorePct":90,"kind":"synonym","praiseHintPl":"..."}`,
          ...providerCfg,
          primaryModel: params.primaryModel,
          jsonMode: true,
          temperature: 0.1,
          maxTokens: 200
        });
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), timeoutMs)
        );
        const { text, usedModel } = await Promise.race([directPromise, timeoutPromise]);
        const parsed = safeJsonParseStandalone<CarSynonymCheckResult | null>(text, null);
        if (parsed && typeof parsed.accepted === 'boolean') {
          return { ...parsed, usedModel };
        }
      } catch {
        // Fall through to remote backend
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchBackendWithApkFallback('/api/buddy/car-synonym-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          ...providerCfg
        }),
        signal: controller.signal
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (typeof data?.accepted !== 'boolean') return null;
      return data as CarSynonymCheckResult;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}
