import { GoogleGenAI, Type } from "@google/genai";
import {
  sanitizeModelConfig,
  safeParseJson,
  withTimeout,
  markModelCooldown,
  selectAvailableModels,
  isRateLimitError
} from "./model-quota";
import {
  generateGroqChatCompletion,
  DEFAULT_GROQ_CHAT_MODEL,
  DEFAULT_GROQ_FAST_MODEL
} from "./groq.service";
import {
  DEFAULT_CORRECTION_MODE_CONFIGS,
  type AIProvider,
  type BuddyMessage,
  type BuddySettings,
  type CorrectionModeConfig,
  type RealtimeCorrectionResult,
  type RealtimeMistakeItem,
  type UtteranceQuality
} from "./buddy.types";

function getEffectiveModeConfig(settings: BuddySettings): CorrectionModeConfig {
  const base = DEFAULT_CORRECTION_MODE_CONFIGS[settings.correctionMode] || DEFAULT_CORRECTION_MODE_CONFIGS.balanced;
  const custom = settings.correctionModeConfigs?.[settings.correctionMode];
  if (!custom) return base;
  return {
    minMistakesToShow:
      custom.minMistakesToShow === 1 || custom.minMistakesToShow === 2 || custom.minMistakesToShow === 3
        ? custom.minMistakesToShow
        : base.minMistakesToShow,
    showOnWeakOrUnclear:
      typeof custom.showOnWeakOrUnclear === "boolean" ? custom.showOnWeakOrUnclear : base.showOnWeakOrUnclear,
    includeStyleSuggestions:
      typeof custom.includeStyleSuggestions === "boolean" ? custom.includeStyleSuggestions : base.includeStyleSuggestions,
    showNaturalRewrite:
      typeof custom.showNaturalRewrite === "boolean" ? custom.showNaturalRewrite : base.showNaturalRewrite,
    showTipsPl:
      typeof custom.showTipsPl === "boolean" ? custom.showTipsPl : base.showTipsPl
  };
}

const ANALYZER_TIMEOUT_MS = 6500;

const TRIVIAL_VALID_UTTERANCES = new Set([
  "hi",
  "hello",
  "hey",
  "yes",
  "yeah",
  "yep",
  "no",
  "nope",
  "ok",
  "okay",
  "alright",
  "sure",
  "thanks",
  "thank you",
  "thank you very much",
  "great",
  "nice",
  "cool",
  "good",
  "fine",
  "bye",
  "goodbye",
  "see you",
  "please",
  "sorry",
  "welcome",
  "you're welcome",
  "awesome",
  "perfect",
  "right",
  "exactly",
  "true",
  "maybe",
  "wow",
  "really",
  "good morning",
  "good afternoon",
  "good evening",
  "good night"
]);

const POLISH_DIACRITICS_REGEX = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g;

const POLISH_QUESTION_PATTERNS = [
  /\bco to znaczy\b/i,
  /\bjak powiedzie[cć]\b/i,
  /\bjak si[eę] m[oó]wi\b/i,
  /\bjak mam to powiedzie[cć]\b/i,
  /\bdlaczego\b/i,
  /\bnie rozumiem\b/i,
  /\bmo[zż]esz (?:mi )?(?:to )?(?:wyt[lł]umaczy[cć]|wyja[sś]ni[cć]|przet[lł]umaczy[cć]|powt[oó]rzy[cć])\b/i,
  /\bwyt[lł]umacz\b/i,
  /\bprzet[lł]umacz\b/i,
  /\bwyja[sś]nij\b/i,
  /\bpo polsku\b/i,
  /\bpo angielsku\b/i,
  /\bo czym mo[zż]emy\b/i,
  /\bco u ciebie\b/i,
  /\bjak si[eę] masz\b/i,
  /\bjak to napisa[cć]\b/i,
  /\bczy to jest poprawn/i
];

const POLISH_COMMON_WORDS = new Set([
  "co", "to", "znaczy", "jak", "jest", "nie", "tak", "czy", "dla", "ale",
  "albo", "lub", "moze", "może", "mozna", "można", "prosze", "proszę",
  "dziekuje", "dziękuję", "czesc", "cześć", "hej", "witam", "tutaj",
  "teraz", "dzisiaj", "wczoraj", "jutro", "bardzo", "dobrze", "zle", "źle",
  "mam", "masz", "mamy", "chce", "chcę", "chcialbym", "chciałbym",
  "chcialabym", "chciałabym", "wiem", "rozumiem", "ktory", "który",
  "ktora", "która", "gdzie", "kiedy", "czemu", "dlaczego", "powiedziec",
  "powiedzieć", "znaczy", "slowo", "słowo", "zdanie", "czas", "czasie",
  "mozemy", "możemy", "porozmawiac", "porozmawiać", "pomoz", "pomóż"
]);

function normalizeComparable(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/[.,!?;:"'„”‘’()[\]{}—–-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isPredominantlyPolishMessage(message: string): boolean {
  const clean = (message || "").trim();
  if (!clean) return false;

  if (POLISH_QUESTION_PATTERNS.some(rx => rx.test(clean))) {
    return true;
  }

  const tokens = clean
    .toLowerCase()
    .replace(/[.,!?;:"'„”()[\]{}]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return false;

  let polishHits = 0;
  for (const token of tokens) {
    if (POLISH_COMMON_WORDS.has(token) || /[ąćęłńóśźż]/.test(token)) {
      polishHits++;
    }
  }

  const ratio = polishHits / tokens.length;
  const diacriticCount = (clean.match(POLISH_DIACRITICS_REGEX) || []).length;

  if (tokens.length <= 3 && polishHits >= 2) return true;
  if (ratio >= 0.45) return true;
  if (diacriticCount >= 3 && ratio >= 0.3) return true;

  return false;
}

function isTrivialValidUtterance(message: string): boolean {
  const norm = normalizeComparable(message);
  if (!norm || norm.length < 2) return true;
  return TRIVIAL_VALID_UTTERANCES.has(norm);
}

const VALID_QUALITIES = new Set<UtteranceQuality>([
  "great",
  "minor_issues",
  "weak",
  "unclear"
]);

const VALID_CATEGORIES = new Set<RealtimeMistakeItem["category"]>([
  "grammar",
  "vocabulary",
  "collocation",
  "style"
]);

interface RawAnalyzerOutput {
  quality?: string;
  hasErrors?: boolean;
  isValidAlternative?: boolean;
  mistakes?: Array<{
    original?: string;
    correction?: string;
    category?: string;
    explanation?: string;
  }>;
  naturalRewrite?: string;
  intendedMeaningPl?: string;
  tipPl?: string;
}

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    quality: {
      type: Type.STRING,
      description: "One of: great, minor_issues, weak, unclear"
    },
    hasErrors: {
      type: Type.BOOLEAN
    },
    isValidAlternative: {
      type: Type.BOOLEAN,
      description:
        "True if the learner used different valid words/synonyms with the same meaning and the sentence is completely acceptable."
    },
    mistakes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          original: { type: Type.STRING },
          correction: { type: Type.STRING },
          category: {
            type: Type.STRING,
            description: "One of: grammar, vocabulary, collocation, style"
          },
          explanation: {
            type: Type.STRING,
            description: "Short, friendly explanation in Polish."
          }
        },
        required: ["original", "correction", "category", "explanation"]
      }
    },
    naturalRewrite: {
      type: Type.STRING,
      description:
        "Complete, natural corrected English version of the user's utterance adapted to their CEFR level. Leave empty string if quality is great."
    },
    intendedMeaningPl: {
      type: Type.STRING,
      description:
        "Short Polish confirmation of what the user likely meant (REQUIRED when quality is weak or unclear; optional/empty otherwise)."
    },
    tipPl: {
      type: Type.STRING,
      description: "One short, practical Polish takeaway tip (optional)."
    }
  },
  required: ["quality", "hasErrors", "mistakes", "naturalRewrite", "intendedMeaningPl"]
};

function buildRealtimeCorrectionPrompt(
  userMessage: string,
  history: BuddyMessage[],
  settings: BuddySettings
): string {
  const recentContext = (history || [])
    .slice(-4)
    .map(m => `${m.role === "user" ? "Learner" : "Buddy"}: ${m.text}`)
    .join("\n");

  const modeConfig = getEffectiveModeConfig(settings);
  const customRule = settings.customCorrectionGuidelines?.[settings.correctionMode]?.trim();
  const modeRule = customRule
    ? `Active correction mode (${settings.correctionMode.toUpperCase()} — user custom rule): ${customRule}`
    : settings.correctionMode === "soft"
    ? "Active correction mode: SOFT (prioritize real grammar/meaning errors and weak/broken sentences; ignore tiny stylistic nitpicks)."
    : settings.correctionMode === "strict"
    ? "Active correction mode: STRICT (catch all genuine grammar, tense, article, preposition, collocation, and unnatural calque errors — STILL NEVER flag valid synonyms or already-correct natural sentences!)."
    : "Active correction mode: BALANCED (catch all genuine grammar, tense, article, preposition, wrong word, and unnatural collocation errors while keeping tone warm and supportive).";
  const styleRule = modeConfig.includeStyleSuggestions
    ? "- Style & naturalness suggestions: ENABLED (you may flag clearly unnatural or awkward phrasing as category 'style' when it genuinely helps sound more natural — still NEVER flag valid synonyms)."
    : "- Style & naturalness suggestions: DISABLED (focus on grammar, vocabulary, and collocation errors; do NOT emit category 'style' nitpicks).";

  return `You are a fair, accurate real-time English language coach evaluating ONE spoken/typed utterance from a Polish learner practicing English.

LEARNER PROFILE:
- CEFR level: ${settings.cefrLevel}
- English variety: ${settings.englishVariant || "American"}
- ${modeRule}
${styleRule}

RECENT CONVERSATION CONTEXT:
${recentContext || "(Start of conversation)"}

LEARNER'S CURRENT UTTERANCE TO EVALUATE:
"${userMessage.slice(0, 800)}"

============================================================
CRITICAL RULE #1 — SYNONYM & VALID ALTERNATIVE FAIRNESS (NON-NEGOTIABLE):
- If the learner's English sentence is grammatically correct, natural, and clearly expresses the intended meaning — EVEN IF they used different valid words, synonyms, simpler vocabulary, or alternative correct phrasing (for example: "big" instead of "large"/"huge", "store" instead of "shop", "buy" instead of "purchase", "movie" instead of "film", "very tired" instead of "exhausted", "really liked" instead of "loved", "kids" instead of "children", "start" instead of "begin", "a lot of" instead of "many") — the sentence MUST be judged COMPLETELY CORRECT!
- In that case, return:
  quality: "great", hasErrors: false, isValidAlternative: true, mistakes: [], naturalRewrite: "", intendedMeaningPl: "".
- NEVER penalize valid synonyms, British vs American spelling/word choices unless genuinely wrong, or simpler CEFR-appropriate wording.
- NEVER invent a mistake just to give feedback! An empty mistakes array is the right answer for a correct sentence.
============================================================

CRITICAL RULE #2 — CATCH ALL GENUINE ERRORS WHEN PRESENT:
- When the utterance DOES contain genuine errors (wrong verb tense, wrong irregular verb like "buyed", missing articles "to shop" / "big apple", extra/wrong articles like "have a 20 years old", wrong collocations / Polish calques like "very like", "have 30 years", "I have a 20 years old" -> "I am 20 years old", "make a photo", wrong prepositions, broken word order, missing auxiliary/subject):
  - List EVERY distinct genuine mistake in "mistakes" (do NOT stop after only 1 mistake if there are 3 or 4 real mistakes!).
  - Each mistake MUST have:
    - "original": the exact wrong phrase/word from the learner's message
    - "correction": the natural English fix (MUST actually differ from "original")
    - "category": "grammar" | "vocabulary" | "collocation" | "style"
    - "explanation": a concise, friendly explanation in **Polish** (max 1 short sentence).
  - Provide "naturalRewrite": the complete, natural corrected English sentence preserving the learner's exact intended meaning and vocabulary choices wherever their words were already valid (do NOT replace their valid synonyms unnecessarily!).

CRITICAL RULE #3 — HANDLING WEAK OR UNCLEAR UTTERANCES:
- Classify "quality" strictly as one of:
  - "great": Grammatically correct and natural (including valid synonyms / simpler equivalents). No genuine errors.
  - "minor_issues": Clearly understandable with 1–2 genuine errors (e.g., one missed article or wrong tense).
  - "weak": Multiple errors (3+ genuine errors) OR heavily broken grammar / Polish word-order calque that sounds clearly broken even though the meaning can be guessed. MUST include BOTH a full, natural "naturalRewrite" (appropriate for CEFR ${settings.cefrLevel}) AND a clear Polish "intendedMeaningPl" confirming what they tried to say (e.g., "Chodziło Ci o to, że wczoraj byłeś w pracy bardzo zmęczony...").
  - "unclear": Severely fragmented, garbled, or ambiguous utterance where the meaning is hard to be sure of. MUST include "intendedMeaningPl" (e.g., "Prawdopodobnie miałeś na myśli: ...") AND a clean, ready-to-say "naturalRewrite" plus a helpful Polish "tipPl".

CRITICAL RULE #4 — ISOLATED POLISH WORDS (CODE-SWITCHING):
- If the learner inserted an isolated Polish word into an English sentence because they forgot it (e.g. "I went to sklep yesterday"), do NOT scold them; simply give the natural English version in "naturalRewrite" and focus "mistakes" on genuine English errors (or translate the missing word gently as category "vocabulary").
- If the entire message is purely a Polish question or Polish remark, return quality: "great", hasErrors: false, mistakes: [], naturalRewrite: "", intendedMeaningPl: "".

CRITICAL RULE #5 — SPEECH-TO-TEXT TOLERANCE:
- Ignore missing capitalization, missing trailing punctuation, or harmless speech-recognition punctuation quirks. Never flag punctuation or capitalization as mistakes.

Return ONLY valid JSON matching the schema:
{
  "quality": "great" | "minor_issues" | "weak" | "unclear",
  "hasErrors": boolean,
  "isValidAlternative": boolean,
  "mistakes": [{ "original": string, "correction": string, "category": "grammar" | "vocabulary" | "collocation" | "style", "explanation": string }],
  "naturalRewrite": string,
  "intendedMeaningPl": string,
  "tipPl": string
}`;
}

function sanitizeAndFinalizeResult(
  raw: RawAnalyzerOutput | null,
  userMessage: string,
  settings: BuddySettings
): RealtimeCorrectionResult | undefined {
  if (!raw || typeof raw !== "object") return undefined;

  const rawQuality = String(raw.quality || "").toLowerCase().trim() as UtteranceQuality;
  let quality: UtteranceQuality = VALID_QUALITIES.has(rawQuality) ? rawQuality : "great";

  const modeConfig = getEffectiveModeConfig(settings);

  // Deduplicate and filter out no-op / stylistic synonym false positives
  const seenKeys = new Set<string>();
  const cleanedMistakes: RealtimeMistakeItem[] = [];

  if (Array.isArray(raw.mistakes)) {
    for (const item of raw.mistakes) {
      const original = String(item?.original || "").trim();
      const correction = String(item?.correction || "").trim();
      const explanation = String(item?.explanation || "").trim();
      const rawCat = String(item?.category || "grammar").toLowerCase().trim() as RealtimeMistakeItem["category"];
      const category = VALID_CATEGORIES.has(rawCat) ? rawCat : "grammar";

      if (!original || !correction || !explanation) continue;
      if (normalizeComparable(original) === normalizeComparable(correction)) continue;
      if (category === "style" && !modeConfig.includeStyleSuggestions) continue;

      const dedupKey = `${normalizeComparable(original)}->${normalizeComparable(correction)}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      cleanedMistakes.push({
        original,
        correction,
        category,
        explanation
      });
    }
  }

  let naturalRewrite = modeConfig.showNaturalRewrite
    ? String(raw.naturalRewrite || "").trim()
    : "";
  const intendedMeaningPl = String(raw.intendedMeaningPl || "").trim();
  const tipPl = modeConfig.showTipsPl
    ? String(raw.tipPl || "").trim()
    : "";
  const isValidAlternative = Boolean(raw.isValidAlternative);

  // If naturalRewrite is identical to the user's message (ignoring punctuation/case), clear it
  if (naturalRewrite && normalizeComparable(naturalRewrite) === normalizeComparable(userMessage)) {
    naturalRewrite = "";
  }

  // If style-only mistakes were filtered out and no other mistakes remain, treat as great
  if (
    !modeConfig.includeStyleSuggestions &&
    Array.isArray(raw.mistakes) &&
    raw.mistakes.length > 0 &&
    cleanedMistakes.length === 0 &&
    quality !== "weak" &&
    quality !== "unclear"
  ) {
    return {
      quality: "great",
      hasErrors: false,
      shouldDisplay: false,
      mistakes: [],
      isValidAlternative: true
    };
  }

  // Enforce consistency: if marked great & no mistakes, ensure zero errors
  if (quality === "great" && cleanedMistakes.length === 0) {
    return {
      quality: "great",
      hasErrors: false,
      shouldDisplay: false,
      mistakes: [],
      isValidAlternative: isValidAlternative || true
    };
  }

  // If mistakes were found despite "great", upgrade quality appropriately
  if (quality === "great" && cleanedMistakes.length > 0) {
    quality = cleanedMistakes.length >= 3 ? "weak" : "minor_issues";
  }

  // If minor_issues has >= 3 genuine mistakes, elevate to weak so user gets prominent full rewrite
  if (quality === "minor_issues" && cleanedMistakes.length >= 3) {
    quality = "weak";
  }

  // If quality is minor_issues but all mistakes were filtered out and no rewrite differs, treat as great
  if (quality === "minor_issues" && cleanedMistakes.length === 0 && !naturalRewrite) {
    return {
      quality: "great",
      hasErrors: false,
      shouldDisplay: false,
      mistakes: [],
      isValidAlternative: true
    };
  }

  const hasErrors =
    cleanedMistakes.length > 0 || quality === "weak" || quality === "unclear";

  let shouldDisplay = false;
  if (settings.correctionMode === "off") {
    shouldDisplay = false;
  } else {
    const severeTriggered =
      modeConfig.showOnWeakOrUnclear && (quality === "weak" || quality === "unclear");
    const countTriggered = cleanedMistakes.length >= modeConfig.minMistakesToShow;
    const singleRewriteFallback =
      modeConfig.minMistakesToShow === 1 && hasErrors && Boolean(naturalRewrite);
    shouldDisplay = severeTriggered || countTriggered || singleRewriteFallback;
  }

  return {
    quality,
    hasErrors,
    shouldDisplay,
    mistakes: cleanedMistakes.slice(0, 6),
    ...(naturalRewrite ? { naturalRewrite } : {}),
    ...(intendedMeaningPl ? { intendedMeaningPl } : {}),
    ...(tipPl ? { tipPl } : {}),
    ...(isValidAlternative ? { isValidAlternative } : {})
  };
}

export async function analyzeRealtimeCorrection(params: {
  ai: GoogleGenAI | null;
  userMessage: string;
  history?: BuddyMessage[];
  settings: BuddySettings;
  apiKey?: string;
  aiProvider?: AIProvider;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<RealtimeCorrectionResult | undefined> {
  const {
    ai,
    userMessage,
    history = [],
    settings,
    apiKey = "",
    aiProvider = "auto",
    groqApiKey = "",
    groqModel
  } = params;

  // Completely disabled when user turns corrections off
  if (settings.correctionMode === "off") {
    return undefined;
  }

  const cleanMsg = (userMessage || "").trim();
  if (!cleanMsg || cleanMsg.length < 2) {
    return {
      quality: "great",
      hasErrors: false,
      shouldDisplay: false,
      mistakes: [],
      skipped: true
    };
  }

  // Skip pure Polish questions/remarks (Buddy replies in Polish instead of grading English)
  if (isPredominantlyPolishMessage(cleanMsg)) {
    return {
      quality: "great",
      hasErrors: false,
      shouldDisplay: false,
      mistakes: [],
      skipped: true
    };
  }

  // Skip trivial valid 1-2 word acknowledgments
  if (isTrivialValidUtterance(cleanMsg)) {
    return {
      quality: "great",
      hasErrors: false,
      shouldDisplay: false,
      mistakes: [],
      skipped: true
    };
  }

  const prompt = buildRealtimeCorrectionPrompt(cleanMsg, history, settings);
  const preferGroqFirst =
    (aiProvider === "groq" || aiProvider === "auto") && Boolean(groqApiKey);

  const runGroq = async (): Promise<RawAnalyzerOutput | null> => {
    if (!groqApiKey) return null;
    try {
      const res = await generateGroqChatCompletion({
        apiKey: groqApiKey,
        primaryModel: groqModel || DEFAULT_GROQ_CHAT_MODEL,
        fallbackModel: DEFAULT_GROQ_FAST_MODEL,
        systemPrompt:
          "You are a precise, fair English error-correction analyzer for Polish learners. Always respond with valid JSON only.",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        maxTokens: 650,
        jsonMode: true,
        timeoutMs: ANALYZER_TIMEOUT_MS
      });
      return safeParseJson<RawAnalyzerOutput | null>(res.text, null);
    } catch {
      return null;
    }
  };

  const runGemini = async (): Promise<RawAnalyzerOutput | null> => {
    if (!ai) return null;
    const candidates = selectAvailableModels(apiKey, [
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
      "gemini-4-hydrogen"
    ]);

    for (const modelName of candidates) {
      try {
        const result = await withTimeout(
          ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: sanitizeModelConfig(modelName, {
              temperature: 0.1,
              responseMimeType: "application/json",
              responseSchema: GEMINI_RESPONSE_SCHEMA
            })
          }),
          ANALYZER_TIMEOUT_MS,
          `RealtimeCorrection ${modelName}`
        );
        const parsed = safeParseJson<RawAnalyzerOutput | null>(
          result.text || "",
          null
        );
        if (parsed && typeof parsed === "object") {
          return parsed;
        }
        // Fallback: retry once without strict responseSchema if response was empty/unparseable
        const retryResult = await withTimeout(
          ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: sanitizeModelConfig(modelName, {
              temperature: 0.1,
              responseMimeType: "application/json"
            })
          }),
          ANALYZER_TIMEOUT_MS,
          `RealtimeCorrection ${modelName} plain`
        );
        const retryParsed = safeParseJson<RawAnalyzerOutput | null>(
          retryResult.text || "",
          null
        );
        if (retryParsed && typeof retryParsed === "object") {
          return retryParsed;
        }
      } catch (err: any) {
        markModelCooldown(apiKey, modelName, err);
        console.log(`[RealtimeCorrection] ${modelName} failed:`, String(err?.message || err).slice(0, 120));
        if (isRateLimitError(err)) {
          continue;
        }
      }
    }
    return null;
  };

  let rawResult: RawAnalyzerOutput | null = null;
  if (preferGroqFirst) {
    rawResult = await runGroq();
    if (!rawResult) rawResult = await runGemini();
  } else {
    rawResult = await runGemini();
    if (!rawResult) rawResult = await runGroq();
  }

  return sanitizeAndFinalizeResult(rawResult, cleanMsg, settings);
}
