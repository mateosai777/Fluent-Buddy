import {
  withTimeout,
  markModelCooldown,
  selectAvailableModels,
  isModelNotFoundError
} from "./model-quota";

export const GROQ_API_BASE = "https://api.groq.com/openai/v1";

export const DEFAULT_GROQ_CHAT_MODEL = "llama-3.3-70b-versatile";
export const DEFAULT_GROQ_FAST_MODEL = "llama-3.1-8b-instant";
export const DEFAULT_GROQ_STT_MODEL = "whisper-large-v3-turbo";

export const DEFAULT_GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "qwen/qwen3-32b",
  "openai/gpt-oss-20b"
];

const DECOMMISSIONED_GROQ_MODELS: Record<string, string> = {
  "gemma2-9b-it": DEFAULT_GROQ_FAST_MODEL,
  "gemma-7b-it": DEFAULT_GROQ_FAST_MODEL,
  "qwen-qwq-32b": "qwen/qwen3-32b",
  "llama3-70b-8192": DEFAULT_GROQ_CHAT_MODEL,
  "llama3-8b-8192": DEFAULT_GROQ_FAST_MODEL,
  "mixtral-8x7b-32768": DEFAULT_GROQ_CHAT_MODEL
};

// Per-key cache of accessible chat models & cooldown when a key lacks chat model permissions
const discoveredGroqModelsByKey = new Map<string, { models: string[]; fetchedAt: number }>();
const groqKeyChatUnavailableUntil = new Map<string, number>();

export function normalizeGroqModel(modelId?: string, fallback = DEFAULT_GROQ_CHAT_MODEL): string {
  const clean = (modelId || "").trim();
  if (!clean) return fallback;
  return DECOMMISSIONED_GROQ_MODELS[clean] || clean;
}

export function resolveGroqApiKey(clientKey?: string): string {
  const clean = (clientKey || process.env.GROQ_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  // Valid Groq API keys always start with "gsk_"
  if (!clean || !clean.startsWith("gsk_")) {
    return "";
  }
  return clean;
}

export function isSupportedGroqChatModel(modelId: string): boolean {
  const id = (modelId || "").trim().toLowerCase();
  if (!id) return false;
  if (DECOMMISSIONED_GROQ_MODELS[id]) return false;
  if (
    id.includes("whisper") ||
    id.includes("tts") ||
    id.includes("playai") ||
    id.includes("guard") ||
    id.includes("safeguard") ||
    id.includes("embed") ||
    id.includes("vision-preview") ||
    id.includes("orpheus")
  ) {
    return false;
  }
  return true;
}

export function buildGroqModelChain(
  apiKey: string,
  primaryModel?: string,
  fallbackModel?: string
): string[] {
  const cached = discoveredGroqModelsByKey.get(apiKey);
  const discovered = cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000 ? cached.models : [];

  const normalizedPrimary = normalizeGroqModel(primaryModel, DEFAULT_GROQ_CHAT_MODEL);
  const normalizedFallback = normalizeGroqModel(fallbackModel, DEFAULT_GROQ_FAST_MODEL);

  const baseCandidates =
    discovered.length > 0
      ? [
          ...(discovered.includes(normalizedPrimary) ? [normalizedPrimary] : []),
          ...(discovered.includes(normalizedFallback) ? [normalizedFallback] : []),
          ...discovered
        ]
      : [
          normalizedPrimary,
          normalizedFallback,
          DEFAULT_GROQ_CHAT_MODEL,
          DEFAULT_GROQ_FAST_MODEL
        ];

  return selectAvailableModels(`groq:${apiKey}`, baseCandidates).slice(0, 3);
}

export async function fetchGroqChatModels(apiKey: string): Promise<string[]> {
  const cleanKey = resolveGroqApiKey(apiKey);
  if (!cleanKey) return DEFAULT_GROQ_MODELS;

  const response = await withTimeout(
    fetch(`${GROQ_API_BASE}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        "Content-Type": "application/json"
      }
    }),
    8000,
    "Groq models.list"
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Groq API error (${response.status}): ${errText.slice(0, 180) || response.statusText}`
    );
  }

  const data: any = await response.json();
  const list: string[] = Array.isArray(data?.data)
    ? data.data
        .map((m: any) => String(m?.id || "").trim())
        .filter((id: string) => isSupportedGroqChatModel(id))
    : [];

  if (list.length > 0) {
    discoveredGroqModelsByKey.set(cleanKey, {
      models: list,
      fetchedAt: Date.now()
    });
    return list;
  }

  return DEFAULT_GROQ_MODELS;
}

export async function verifyGroqApiKey(
  apiKey: string,
  preferredModel?: string
): Promise<{
  success: boolean;
  models: string[];
  usedModel?: string;
  warning?: string;
  error?: string;
}> {
  const raw = (apiKey || "").trim().replace(/^["']|["']$/g, "");
  if (!raw) {
    return {
      success: false,
      models: DEFAULT_GROQ_MODELS,
      error: "Klucz Groq API jest wymagany."
    };
  }
  if (!raw.startsWith("gsk_")) {
    return {
      success: false,
      models: DEFAULT_GROQ_MODELS,
      error: "Klucz Groq API musi zaczynać się od prefiksu gsk_ (console.groq.com)."
    };
  }

  try {
    const models = await fetchGroqChatModels(raw);
    groqKeyChatUnavailableUntil.delete(raw);
    return {
      success: true,
      models,
      usedModel: normalizeGroqModel(preferredModel, models[0] || DEFAULT_GROQ_CHAT_MODEL)
    };
  } catch (err: any) {
    const msg = String(err?.message || "");
    if (msg.includes("401") || msg.toLowerCase().includes("invalid api key")) {
      return {
        success: false,
        models: DEFAULT_GROQ_MODELS,
        error:
          "Klucz Groq API jest nieprawidłowy (401). Upewnij się, że zaczyna się od gsk_ i został skopiowany z console.groq.com."
      };
    }
    if (msg.includes("429")) {
      return {
        success: true,
        models: DEFAULT_GROQ_MODELS,
        warning: "Klucz Groq API jest poprawny, ale chwilowo osiągnięto limit zapytań (429)."
      };
    }
    return {
      success: false,
      models: DEFAULT_GROQ_MODELS,
      error: msg || "Nie udało się zweryfikować klucza Groq API."
    };
  }
}

const WHISPER_HALLUCINATION_PATTERNS = [
  /^__silence__$/i,
  /^\[?(?:silence|noise|inaudible|background noise|music|blank_audio|no speech|cisza|szum)\]?\.?$/i,
  /^thank you(?:\s+very much)?\.?$/i,
  /^thanks for watching!?\.?$/i,
  /^subtitles by/i,
  /^napisy stworzone przez/i,
  /^amara\.org/i,
  /^\.+$/
];

export async function transcribeAudioWithGroq(params: {
  audioBase64: string;
  mimeType?: string;
  apiKey: string;
  prompt?: string;
}): Promise<{ transcript: string; usedModel: string }> {
  const cleanKey = resolveGroqApiKey(params.apiKey);
  if (!cleanKey) {
    throw new Error("Brak klucza Groq API do transkrypcji Whisper.");
  }

  const audioBuffer = Buffer.from(params.audioBase64, "base64");
  const cleanMime = (params.mimeType || "audio/wav").split(";")[0].trim() || "audio/wav";
  const ext = cleanMime.includes("webm")
    ? "webm"
    : cleanMime.includes("mp4") || cleanMime.includes("m4a")
    ? "m4a"
    : "wav";

  const sttModels = selectAvailableModels(`groq:${cleanKey}`, [
    DEFAULT_GROQ_STT_MODEL,
    "whisper-large-v3"
  ]);

  let lastErr: any = null;

  for (const sttModel of sttModels) {
    try {
      const form = new FormData();
      const blob = new Blob([audioBuffer], { type: cleanMime });
      form.append("file", blob, `utterance.${ext}`);
      form.append("model", sttModel);
      form.append("temperature", "0");
      form.append("response_format", "verbose_json");
      form.append(
        "prompt",
        params.prompt ||
          "Bilingual English and Polish speaker practicing English conversation. Keep English words in English and Polish words in Polish (np. sklep, samochód, praca, zmęczony)."
      );

      const response = await withTimeout(
        fetch(`${GROQ_API_BASE}/audio/transcriptions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanKey}`
          },
          body: form
        }),
        9500,
        `Groq STT ${sttModel}`
      );

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        const errorObj: any = new Error(
          `Groq STT ${sttModel} (${response.status}): ${errText.slice(0, 160)}`
        );
        errorObj.status = response.status;
        throw errorObj;
      }

      const data: any = await response.json();

      if (Array.isArray(data?.segments) && data.segments.length > 0) {
        const avgNoSpeech =
          data.segments.reduce(
            (acc: number, seg: any) => acc + (Number(seg?.no_speech_prob) || 0),
            0
          ) / data.segments.length;
        if (avgNoSpeech > 0.86) {
          return { transcript: "", usedModel: `groq:${sttModel}` };
        }
      }

      const rawText = String(data?.text || "")
        .trim()
        .replace(/^["'„”]+|["'„”]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (
        !rawText ||
        WHISPER_HALLUCINATION_PATTERNS.some(regex => regex.test(rawText))
      ) {
        return { transcript: "", usedModel: `groq:${sttModel}` };
      }

      return {
        transcript: rawText,
        usedModel: `groq:${sttModel}`
      };
    } catch (err: any) {
      lastErr = err;
      markModelCooldown(`groq:${cleanKey}`, sttModel, err);
      if (isModelNotFoundError(err) || err?.status === 401 || err?.status === 403) {
        break;
      }
    }
  }

  throw lastErr || new Error("Transkrypcja Groq Whisper nie powiodła się.");
}

export async function generateGroqChatCompletion(params: {
  apiKey: string;
  primaryModel?: string;
  fallbackModel?: string;
  systemPrompt?: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; usedModel: string }> {
  const cleanKey = resolveGroqApiKey(params.apiKey);
  if (!cleanKey) {
    throw new Error("Brak klucza Groq API.");
  }

  const keyDisabledUntil = groqKeyChatUnavailableUntil.get(cleanKey) || 0;
  if (Date.now() < keyDisabledUntil) {
    throw new Error("Groq chat models temporarily unavailable for this key.");
  }

  if (!discoveredGroqModelsByKey.has(cleanKey)) {
    await fetchGroqChatModels(cleanKey).catch(() => {});
  }

  const modelChain = buildGroqModelChain(
    cleanKey,
    params.primaryModel,
    params.fallbackModel
  );

  const fullMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  if (params.systemPrompt) {
    fullMessages.push({ role: "system", content: params.systemPrompt });
  }
  for (const m of params.messages) {
    fullMessages.push(m);
  }

  let lastErr: any = null;
  let notFoundCount = 0;

  for (const modelName of modelChain) {
    try {
      const payload: Record<string, any> = {
        model: modelName,
        messages: fullMessages,
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxTokens ?? 450
      };
      if (params.jsonMode) {
        payload.response_format = { type: "json_object" };
      }

      const response = await withTimeout(
        fetch(`${GROQ_API_BASE}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        }),
        params.timeoutMs ?? 12000,
        `Groq ${modelName}`
      );

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        const errObj: any = new Error(
          `Groq ${modelName} (${response.status}): ${errText.slice(0, 180)}`
        );
        errObj.status = response.status;
        throw errObj;
      }

      const data: any = await response.json();
      const text = String(data?.choices?.[0]?.message?.content || "").trim();
      if (!text) {
        throw new Error(`Empty response from Groq ${modelName}`);
      }

      return {
        text,
        usedModel: `groq:${modelName}`
      };
    } catch (err: any) {
      lastErr = err;
      markModelCooldown(`groq:${cleanKey}`, modelName, err);
      if (err?.status === 401 || err?.status === 403) {
        groqKeyChatUnavailableUntil.set(cleanKey, Date.now() + 10 * 60 * 1000);
        throw err;
      }
      if (isModelNotFoundError(err)) {
        notFoundCount++;
        if (notFoundCount >= 2) {
          groqKeyChatUnavailableUntil.set(cleanKey, Date.now() + 10 * 60 * 1000);
          break;
        }
      }
    }
  }

  throw lastErr || new Error("Wszystkie modele Groq LPU są chwilowo niedostępne.");
}

export async function streamGroqChatCompletion(params: {
  apiKey: string;
  primaryModel?: string;
  fallbackModel?: string;
  systemPrompt?: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onChunk: (delta: string) => void;
}): Promise<{ text: string; usedModel: string }> {
  const cleanKey = resolveGroqApiKey(params.apiKey);
  if (!cleanKey) {
    throw new Error("Brak klucza Groq API.");
  }

  const keyDisabledUntil = groqKeyChatUnavailableUntil.get(cleanKey) || 0;
  if (Date.now() < keyDisabledUntil) {
    throw new Error("Groq chat models temporarily unavailable for this key.");
  }

  if (!discoveredGroqModelsByKey.has(cleanKey)) {
    await fetchGroqChatModels(cleanKey).catch(() => {});
  }

  const modelChain = buildGroqModelChain(
    cleanKey,
    params.primaryModel,
    params.fallbackModel
  );

  const fullMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  if (params.systemPrompt) {
    fullMessages.push({ role: "system", content: params.systemPrompt });
  }
  for (const m of params.messages) {
    fullMessages.push(m);
  }

  let lastErr: any = null;
  let notFoundCount = 0;

  for (const modelName of modelChain) {
    if (params.signal?.aborted) {
      throw new Error("Request aborted");
    }

    let emittedAnyChunk = false;
    let accumulated = "";

    try {
      const response = await withTimeout(
        fetch(`${GROQ_API_BASE}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            "Content-Type": "application/json",
            Accept: "text/event-stream"
          },
          body: JSON.stringify({
            model: modelName,
            messages: fullMessages,
            temperature: params.temperature ?? 0.75,
            max_tokens: params.maxTokens ?? 360,
            stream: true
          }),
          signal: params.signal
        }),
        9000,
        `Groq stream open (${modelName})`
      );

      if (!response.ok || !response.body) {
        const errText = await response.text().catch(() => "");
        const errObj: any = new Error(
          `Groq stream ${modelName} (${response.status}): ${errText.slice(0, 180)}`
        );
        errObj.status = response.status;
        throw errObj;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        if (params.signal?.aborted) {
          throw new Error("Request aborted");
        }

        const { value, done } = await withTimeout(
          reader.read(),
          8000,
          `Groq chunk (${modelName})`
        );
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === "[DONE]") continue;

          try {
            const parsed = JSON.parse(payloadStr);
            const delta = parsed?.choices?.[0]?.delta?.content || "";
            if (delta) {
              emittedAnyChunk = true;
              accumulated += delta;
              params.onChunk(delta);
            }
          } catch {
            // Ignore partial JSON lines
          }
        }
      }

      const cleanReply = accumulated.trim();
      if (!cleanReply) {
        throw new Error(`Empty streamed response from Groq ${modelName}`);
      }

      return {
        text: cleanReply,
        usedModel: `groq:${modelName}`
      };
    } catch (err: any) {
      lastErr = err;
      if (params.signal?.aborted) throw err;

      markModelCooldown(`groq:${cleanKey}`, modelName, err);

      if (emittedAnyChunk && accumulated.trim().length >= 8) {
        return {
          text: accumulated.trim(),
          usedModel: `groq:${modelName}`
        };
      }

      if (err?.status === 401 || err?.status === 403) {
        groqKeyChatUnavailableUntil.set(cleanKey, Date.now() + 10 * 60 * 1000);
        throw err;
      }

      if (isModelNotFoundError(err)) {
        notFoundCount++;
        if (notFoundCount >= 2) {
          groqKeyChatUnavailableUntil.set(cleanKey, Date.now() + 10 * 60 * 1000);
          break;
        }
      }
    }
  }

  throw lastErr || new Error("Groq LPU stream unavailable.");
}
