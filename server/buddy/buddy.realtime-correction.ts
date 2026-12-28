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

const ANALYZER_TIMEOUT_MS = 9500;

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
        "Short natural POLISH sentence (NOT English!) confirming what the learner likely meant in THIS exact utterance. Required when quality is weak or unclear; empty string otherwise."
    },
    tipPl: {
      type: Type.STRING,
      description: "One short, practical takeaway tip written strictly in POLISH (NOT English!). Optional."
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

RECENT CONVERSATION CONTEXT (for reference only — DO NOT grade earlier turns):
${recentContext || "(Start of conversation)"}

LEARNER'S CURRENT UTTERANCE TO EVALUATE (evaluate ONLY the exact text between the markers):
<<<UTTERANCE>>>
${userMessage.slice(0, 800)}
<<<END>>>

============================================================
CRITICAL RULE #0 — STRICT GROUNDING (NON-NEGOTIABLE):
- Every "original" field in "mistakes" MUST be copied verbatim from inside <<<UTTERANCE>>>...<<<END>>>. NEVER invent words that are not in the learner's utterance!
- "naturalRewrite" MUST be a corrected version of the SAME sentence inside <<<UTTERANCE>>>...<<<END>>>, keeping the learner's topic, meaning, and valid words. NEVER replace it with an unrelated sentence or example!
- Write "explanation", "intendedMeaningPl", and "tipPl" strictly in **natural Polish** (never English).
============================================================

CRITICAL RULE #1 — SYNONYM & VALID ALTERNATIVE FAIRNESS (NON-NEGOTIABLE):
- If the learner's English sentence is grammatically correct, natural, and clearly expresses the intended meaning — EVEN IF they used different valid words, synonyms, simpler vocabulary, or alternative correct phrasing — the sentence MUST be judged COMPLETELY CORRECT!
- In that case, return:
  quality: "great", hasErrors: false, isValidAlternative: true, mistakes: [], naturalRewrite: "", intendedMeaningPl: "".
- NEVER penalize valid synonyms, British vs American spelling/word choices unless genuinely wrong, or natural everyday adjectives (e.g., simpler wording that already sounds understandable and valid in context).
- NEVER invent a mistake just to give feedback! An empty mistakes array is the right answer for a correct sentence.

CRITICAL RULE #2 — CATCH ALL GENUINE ERRORS WHEN PRESENT:
- When the utterance DOES contain genuine errors (wrong verb tense, wrong verb/adjective form, missing or wrong articles, wrong prepositions, Polish calques, wrong word choice/meaning, broken word order, missing auxiliary/subject):
  - List EVERY distinct genuine mistake in "mistakes" (do NOT stop after only 1 mistake if there are 3 or 4 real mistakes!).
  - Each mistake MUST have:
    - "original": the exact wrong phrase/word copied verbatim from inside <<<UTTERANCE>>>...<<<END>>>
    - "correction": the natural English fix (MUST actually differ from "original")
    - "category": "grammar" | "vocabulary" | "collocation" | "style"
    - "explanation": a concise, friendly explanation strictly in **Polish** (max 1 short sentence).
  - Provide "naturalRewrite": the complete, natural corrected English version of THIS EXACT utterance preserving the learner's topic, intended meaning, and valid words.

CRITICAL RULE #3 — HANDLING WEAK OR UNCLEAR UTTERANCES:
- Classify "quality" strictly as one of:
  - "great": Grammatically correct and natural (including valid synonyms / simpler equivalents). No genuine errors.
  - "minor_issues": Clearly understandable with 1–2 genuine errors.
  - "weak": Multiple errors (3+ genuine errors) OR heavily broken grammar / Polish word-order calque that sounds clearly broken even though the meaning can be guessed. MUST include BOTH a full, natural "naturalRewrite" (appropriate for CEFR ${settings.cefrLevel}) AND a clear **Polish** "intendedMeaningPl" confirming what they tried to say.
  - "unclear": Severely fragmented, garbled, or ambiguous utterance where the meaning is hard to be sure of. MUST include a **Polish** "intendedMeaningPl" AND a clean, ready-to-say "naturalRewrite" for THIS utterance plus a helpful **Polish** "tipPl".

CRITICAL RULE #4 — ISOLATED POLISH WORDS (CODE-SWITCHING):
- If the learner inserted an isolated Polish word into an English sentence inside <<<UTTERANCE>>>...<<<END>>> because they forgot it, do NOT scold them; simply put the natural English equivalent in "naturalRewrite" and gently note it as category "vocabulary" with a Polish explanation.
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

const GROUNDING_STOPWORDS = new Set([
  "i", "a", "an", "the", "to", "of", "in", "on", "at", "for", "and", "or",
  "but", "is", "am", "are", "was", "were", "be", "been", "do", "does", "did",
  "have", "has", "had", "my", "your", "his", "her", "its", "our", "their",
  "it", "this", "that", "these", "those", "me", "you", "he", "she", "we", "they"
]);

const POLISH_HINT_WORDS = new Set([
  "w", "z", "na", "od", "po", "za", "ze", "u",
  "że", "się", "sie", "jest", "są", "sa", "nie", "ten", "ta", "te",
  "ale", "bo", "gdy", "kiedy", "dla", "jak", "czy", "też", "tez", "bardzo",
  "oraz", "lub", "albo", "więc", "wiec", "tutaj", "tam", "możesz", "mozesz",
  "chciałeś", "chciales", "chciałabym", "chodziło", "chodzilo", "powiedzieć",
  "powiedziec", "pamiętaj", "pamietaj", "używamy", "uzywamy", "oznacza",
  "spróbuj", "sprobuj", "zamiast", "przed", "przyimek", "przyimka", "czasownika",
  "czasownik", "przymiotnika", "przymiotnik", "liczby", "mnogiej", "pojedynczej",
  "zdaniu", "zdanie", "języku", "jezyku", "angielskim", "polskim", "słowo", "slowo",
  "słów", "wyrażenie", "zwrot", "formy", "formę", "czasu", "przeszłego", "teraźniejszego",
  "kontekście", "kontekscie", "prawdopodobnie", "miałeś", "miales", "myśli", "mysli",
  "lepiej", "naturalniej", "brakuje", "dodajemy", "użyj", "uzyj", "zawsze", "to"
]);

const ENGLISH_ONLY_FUNCTION_WORDS = new Set([
  "the", "and", "of", "in", "is", "are", "was", "were", "have", "has", "had",
  "you", "your", "please", "remember", "use", "instead", "better", "went",
  "should", "would", "could", "with", "that", "this", "from", "because", "when"
]);

export function isLikelyPolishText(text: string): boolean {
  const clean = (text || "").trim();
  if (!clean) return false;
  if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(clean)) return true;

  // Strip quoted English fragments before checking language words
  const unquoted = clean
    .replace(/"[^"]*"|'[^']*'|„[^”]*”/g, " ")
    .toLowerCase();
  const tokens = unquoted
    .replace(/[.,!?;:()[\]{}—–-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return false;

  let plHits = 0;
  let enHits = 0;
  for (const tok of tokens) {
    if (POLISH_HINT_WORDS.has(tok) && tok !== "to") plHits++;
    if (ENGLISH_ONLY_FUNCTION_WORDS.has(tok)) enHits++;
  }
  if (enHits >= 2 && plHits <= 1) return false;
  const ratio = plHits / tokens.length;
  return plHits >= 2 || (tokens.length <= 4 && plHits >= 1) || (ratio >= 0.25 && plHits > enHits);
}

function isLanguageCompliant(raw: RawAnalyzerOutput | null): boolean {
  if (!raw || typeof raw !== "object") return false;
  const mistakes = Array.isArray(raw.mistakes) ? raw.mistakes : [];
  if (mistakes.length === 0) return true;
  const validExplanations = mistakes
    .map(m => String(m?.explanation || "").trim())
    .filter(Boolean);
  if (validExplanations.length === 0) return true;
  return validExplanations.some(exp => isLikelyPolishText(exp));
}

export function extractContentTokens(text: string): string[] {
  return normalizeComparable(text)
    .split(" ")
    .filter(tok => tok.length > 0 && !GROUNDING_STOPWORDS.has(tok));
}

export function isOriginalGroundedInMessage(original: string, userMessage: string): boolean {
  const normOrig = normalizeComparable(original);
  const normUser = normalizeComparable(userMessage);
  if (!normOrig || !normUser) return false;
  if (` ${normUser} `.includes(` ${normOrig} `)) return true;

  const origTokens = normOrig.split(" ").filter(Boolean);
  const userTokens = new Set(normUser.split(" ").filter(Boolean));
  if (origTokens.length === 1) {
    return userTokens.has(origTokens[0]);
  }
  const matched = origTokens.filter(tok => userTokens.has(tok)).length;
  return matched / origTokens.length >= 0.75;
}

export function isRewriteGroundedInMessage(naturalRewrite: string, userMessage: string): boolean {
  const normRewrite = normalizeComparable(naturalRewrite);
  const normUser = normalizeComparable(userMessage);
  if (!normRewrite) return true;
  if (!normUser) return false;

  const userContent = extractContentTokens(userMessage);
  const rewriteContent = extractContentTokens(naturalRewrite);
  // Very short utterances can legitimately replace most words (e.g. "I have 20" -> "I am twenty")
  if (userContent.length <= 2) return true;

  const userSet = new Set(userContent);
  let overlap = 0;
  for (const tok of rewriteContent) {
    if (userSet.has(tok)) overlap++;
  }
  if (overlap === 0) return false;

  // Also check simple prefix stem overlap (e.g. braved/brave, horror/horrors)
  const stemMatch = userContent.filter(ut =>
    rewriteContent.some(rt => {
      if (rt === ut) return true;
      const minLen = Math.min(rt.length, ut.length);
      return minLen >= 4 && rt.slice(0, 4) === ut.slice(0, 4);
    })
  ).length;

  return stemMatch / userContent.length >= 0.25;
}

export function isRawOutputGrounded(raw: RawAnalyzerOutput | null, userMessage: string): boolean {
  if (!raw || typeof raw !== "object") return false;
  const rewrite = String(raw.naturalRewrite || "").trim();
  const mistakes = Array.isArray(raw.mistakes) ? raw.mistakes : [];

  // Reject immediately if naturalRewrite is totally unrelated to the learner's utterance
  if (rewrite && !isRewriteGroundedInMessage(rewrite, userMessage)) {
    console.log(
      `[RealtimeCorrection] Rejected ungrounded rewrite: "${rewrite.slice(0, 80)}" for "${userMessage.slice(0, 80)}"`
    );
    return false;
  }

  // Reject if model reported mistakes and NONE of them actually appear in the learner's utterance
  if (mistakes.length > 0) {
    const anyGrounded = mistakes.some(m =>
      isOriginalGroundedInMessage(String(m?.original || ""), userMessage)
    );
    if (!anyGrounded) {
      console.log(
        `[RealtimeCorrection] Rejected ungrounded mistakes (${mistakes.length}) for "${userMessage.slice(0, 80)}"`
      );
      return false;
    }
  }

  return true;
}

export function sanitizeAndFinalizeResult(
  raw: RawAnalyzerOutput | null,
  userMessage: string,
  settings: BuddySettings
): RealtimeCorrectionResult | undefined {
  if (!raw || typeof raw !== "object") return undefined;

  const rawQuality = String(raw.quality || "").toLowerCase().trim() as UtteranceQuality;
  let quality: UtteranceQuality = VALID_QUALITIES.has(rawQuality) ? rawQuality : "great";

  const modeConfig = getEffectiveModeConfig(settings);

  // Deduplicate and filter out ungrounded, no-op, or stylistic synonym false positives
  const seenKeys = new Set<string>();
  const cleanedMistakes: RealtimeMistakeItem[] = [];
  let droppedUngroundedCount = 0;

  if (Array.isArray(raw.mistakes)) {
    for (const item of raw.mistakes) {
      const original = String(item?.original || "").trim();
      const correction = String(item?.correction || "").trim();
      const explanation = String(item?.explanation || "").trim();
      const rawCat = String(item?.category || "grammar").toLowerCase().trim() as RealtimeMistakeItem["category"];
      const category = VALID_CATEGORIES.has(rawCat) ? rawCat : "grammar";

      if (!original || !correction || !explanation) continue;
      if (normalizeComparable(original) === normalizeComparable(correction)) continue;
      if (!isOriginalGroundedInMessage(original, userMessage)) {
        droppedUngroundedCount++;
        continue;
      }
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
  if (naturalRewrite && !isRewriteGroundedInMessage(naturalRewrite, userMessage)) {
    naturalRewrite = "";
  }
  // If every reported mistake was hallucinated and no grounded rewrite survived, abort the bogus card
  if (
    droppedUngroundedCount > 0 &&
    cleanedMistakes.length === 0 &&
    !naturalRewrite
  ) {
    return undefined;
  }

  const rawIntendedMeaningPl = String(raw.intendedMeaningPl || "").trim();
  const intendedMeaningPl =
    rawIntendedMeaningPl && isLikelyPolishText(rawIntendedMeaningPl)
      ? rawIntendedMeaningPl
      : "";
  const rawTipPl = modeConfig.showTipsPl
    ? String(raw.tipPl || "").trim()
    : "";
  const tipPl = rawTipPl && isLikelyPolishText(rawTipPl) ? rawTipPl : "";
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
          "You are a precise, fair English error-correction analyzer for Polish learners. Evaluate ONLY the text between <<<UTTERANCE>>> and <<<END>>>. Write explanation, intendedMeaningPl, and tipPl strictly in Polish. Always respond with valid JSON only.",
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
        if (parsed && typeof parsed === "object" && isRawOutputGrounded(parsed, cleanMsg)) {
          return parsed;
        }
        // Fallback: retry once without strict responseSchema if response was empty/unparseable/ungrounded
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
        if (retryParsed && typeof retryParsed === "object" && isRawOutputGrounded(retryParsed, cleanMsg)) {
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

  const isAcceptableRaw = (candidate: RawAnalyzerOutput | null): boolean =>
    isRawOutputGrounded(candidate, cleanMsg) && isLanguageCompliant(candidate);

  let rawResult: RawAnalyzerOutput | null = null;
  let fallbackGroundedCandidate: RawAnalyzerOutput | null = null;

  if (preferGroqFirst) {
    const first = await runGroq();
    if (isAcceptableRaw(first)) {
      rawResult = first;
    } else {
      if (isRawOutputGrounded(first, cleanMsg)) fallbackGroundedCandidate = first;
      const second = await runGemini();
      rawResult = isAcceptableRaw(second)
        ? second
        : isRawOutputGrounded(second, cleanMsg)
        ? second
        : fallbackGroundedCandidate;
    }
  } else {
    const first = await runGemini();
    if (isAcceptableRaw(first)) {
      rawResult = first;
    } else {
      if (isRawOutputGrounded(first, cleanMsg)) fallbackGroundedCandidate = first;
      const second = await runGroq();
      rawResult = isAcceptableRaw(second)
        ? second
        : isRawOutputGrounded(second, cleanMsg)
        ? second
        : fallbackGroundedCandidate;
    }
  }

  if (!isRawOutputGrounded(rawResult, cleanMsg)) {
    console.log(`[RealtimeCorrection] No grounded result survived for "${cleanMsg.slice(0, 80)}"`);
    return undefined;
  }

  return sanitizeAndFinalizeResult(rawResult, cleanMsg, settings);
}
