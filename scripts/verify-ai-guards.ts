import assert from "node:assert/strict";
import {
  isLikelyPolishText,
  isOriginalGroundedInMessage,
  isRewriteGroundedInMessage,
  isRawOutputGrounded,
  sanitizeAndFinalizeResult
} from "../server/buddy/buddy.realtime-correction";
import type { BuddySettings } from "../server/buddy/buddy.types";

const defaultSettings: BuddySettings = {
  cefrLevel: "B1",
  correctionMode: "balanced",
  wordRecoveryEnabled: true,
  memoryEnabled: true,
  analysisEnabled: true,
  englishVariant: "American"
};

const userUtterance =
  "Yes, I'm braved when I watch horror film, but sometimes I afraid the caricature.";

// 1. Exact leaked hallucination from screenshot MUST be rejected
const leakedHallucination = {
  quality: "weak",
  hasErrors: true,
  mistakes: [
    {
      original: "I went to sklep yesterday",
      correction: "I went to the shop yesterday",
      category: "vocabulary",
      explanation: "Please remember to use 'shop' instead of 'sklep' in English."
    }
  ],
  naturalRewrite: "I went to the shop yesterday",
  intendedMeaningPl: "I went to a store or market place yesterday",
  tipPl: "In English, it is better to use 'shop' instead of 'sklep'."
};

assert.equal(isRawOutputGrounded(leakedHallucination, userUtterance), false, "Hallucinated sklep rewrite must fail grounding");
assert.equal(isOriginalGroundedInMessage("I went to sklep yesterday", userUtterance), false, "Hallucinated mistake original must fail grounding");
assert.equal(isRewriteGroundedInMessage("I went to the shop yesterday", userUtterance), false, "Hallucinated rewrite must fail grounding");
assert.equal(sanitizeAndFinalizeResult(leakedHallucination, userUtterance, defaultSettings), undefined, "Sanitizer must drop fully hallucinated card");

// 2. Real grounded Polish correction MUST pass cleanly
const validCorrection = {
  quality: "weak",
  hasErrors: true,
  mistakes: [
    {
      original: "braved",
      correction: "brave",
      category: "grammar",
      explanation: "Po czasowniku 'am' używamy przymiotnika."
    },
    {
      original: "horror film",
      correction: "horror films",
      category: "grammar",
      explanation: "Mówiąc o gatunku ogólnie, używamy liczby mnogiej."
    },
    {
      original: "I afraid",
      correction: "I am afraid of",
      category: "grammar",
      explanation: "Przed 'afraid' potrzebujemy 'am', a po nim 'of'."
    },
    {
      original: "the caricature",
      correction: "the characters",
      category: "vocabulary",
      explanation: "Słowo 'caricature' znaczy karykatura; prawdopodobnie chodziło o postacie (characters)."
    }
  ],
  naturalRewrite:
    "Yes, I'm brave when I watch horror films, but sometimes I'm afraid of the characters.",
  intendedMeaningPl:
    "Chciałeś powiedzieć, że jesteś odważny, gdy oglądasz horrory, ale czasem boisz się postaci.",
  tipPl: "Pamiętaj o 'am' przed przymiotnikami opisującymi uczucia, np. 'I'm afraid'."
};

assert.equal(isRawOutputGrounded(validCorrection, userUtterance), true, "Valid correction must pass grounding");
const finalized = sanitizeAndFinalizeResult(validCorrection, userUtterance, defaultSettings);
assert.ok(finalized, "Valid correction must survive sanitizer");
assert.equal(finalized.mistakes.length, 4, "All 4 grounded mistakes must be preserved");
assert.ok(finalized.intendedMeaningPl && finalized.intendedMeaningPl.length > 0, "Polish intendedMeaningPl must stay");
assert.ok(finalized.tipPl && finalized.tipPl.length > 0, "Polish tipPl must stay");

// 3. Mixed card: 1 hallucinated mistake + 1 real mistake -> drops hallucination, clears English-only helper fields
const mixedEnglishHelpers = {
  quality: "minor_issues",
  hasErrors: true,
  mistakes: [
    {
      original: "I went to sklep yesterday",
      correction: "I went to the shop yesterday",
      category: "vocabulary",
      explanation: "Use shop instead of sklep."
    },
    {
      original: "braved",
      correction: "brave",
      category: "grammar",
      explanation: "Po 'am' używamy przymiotnika."
    }
  ],
  naturalRewrite:
    "Yes, I'm brave when I watch horror films, but sometimes I'm afraid of the characters.",
  intendedMeaningPl: "I went to a store or market place yesterday",
  tipPl: "In English, it is better to use 'shop' instead of 'sklep'."
};

const mixedResult = sanitizeAndFinalizeResult(mixedEnglishHelpers, userUtterance, defaultSettings);
assert.ok(mixedResult, "Mixed grounded result should survive");
assert.equal(mixedResult.mistakes.length, 1, "Ungrounded mistake must be stripped");
assert.equal(mixedResult.mistakes[0].original, "braved", "Real mistake must remain");
assert.equal(mixedResult.intendedMeaningPl, undefined, "English-only intendedMeaningPl must be cleared");
assert.equal(mixedResult.tipPl, undefined, "English-only tipPl must be cleared");

// 4. Language detector sanity checks
assert.equal(isLikelyPolishText("In English, it is better to use 'shop' instead of 'sklep'."), false);
assert.equal(isLikelyPolishText("I went to a store or market place yesterday"), false);
assert.equal(isLikelyPolishText("Chciałeś powiedzieć, że boisz się postaci."), true);
assert.equal(isLikelyPolishText("Po 'am' uzywamy przymiotnika, a nie czasu przeszlego."), true);

// 5. Static repo guards: no literal leaked examples in AI prompts & no retired models in standalone APK audio
import fs from "node:fs";
import path from "node:path";

const promptFiles = [
  "server/buddy/buddy.realtime-correction.ts",
  "server/buddy/buddy.prompt.ts",
  "server/buddy/buddy.word-recovery.ts",
  "server/prompts/buddy.system.txt",
  "server/prompts/buddy.analyst.txt"
];
for (const rel of promptFiles) {
  const txt = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
  assert.equal(txt.includes("I went to sklep yesterday"), false, `${rel} must not contain leaked sklep sentence`);
  assert.equal(txt.includes("Yesterday I went to sklepie"), false, `${rel} must not contain leaked sklepie block`);
}
const groqTxt = fs.readFileSync(path.resolve(process.cwd(), "server/buddy/groq.service.ts"), "utf8");
assert.equal(groqTxt.includes("(np. sklep, samochód, praca, zmęczony)"), false, "groq.service.ts must not seed Whisper with noun list");

const standaloneTxt = fs.readFileSync(path.resolve(process.cwd(), "src/services/standaloneAiFallback.ts"), "utf8");
assert.equal(standaloneTxt.includes("gemini-2.5-flash"), false, "standaloneAiFallback.ts must not call retired gemini-2.5-flash");

// 6. Bilingual TTS language detection (v3.30.3 regression: single stray Polish word must NOT switch English sentence to pl-PL)
import { isPolishSegment, splitBilingualChunks } from "../src/services/aiService";
import { sanitizeBuddyReplyText } from "../server/buddy/buddy.service";

assert.equal(
  isPolishSegment("Can you please, jak piła, tell me about what you enjoy?"),
  false,
  "Mostly English sentence with stray Polish word 'jak piła' must stay EN (avoiding 'me' -> 'Mistrzostwom Europy')"
);
assert.equal(
  isPolishSegment("I was really zmęczony after work."),
  false,
  "Mostly English sentence with one Polish word must stay EN"
);
assert.equal(
  isPolishSegment("I'm really zmęczony."),
  false,
  "Short English sentence with contraction and one Polish word must stay EN"
);
assert.equal(isPolishSegment("Przykład:"), true, "Polish header must be PL");
assert.equal(
  isPolishSegment("I feel good, but I am very tired."),
  false,
  "Pure English example must be EN"
);
assert.equal(
  isPolishSegment("Po czasowniku 'am' używamy przymiotnika 'brave'."),
  true,
  "Polish grammar explanation with short quoted EN words must be PL"
);
assert.equal(
  isPolishSegment("Świetnie! Spróbuj jeszcze raz."),
  true,
  "Pure Polish encouragement must be PL"
);
assert.equal(
  isPolishSegment("Pamiętaj, że po 'I' zawsze dodajemy 'am'."),
  true,
  "Polish tip with quoted EN tokens must be PL"
);

const bilingChunks = splitBilingualChunks('Przykład: "I feel good, but I am very tired."');
assert.equal(bilingChunks.length, 2, "Bilingual quoted example must split into 2 chunks");
assert.equal(bilingChunks[0].isPolish, true, "First chunk 'Przykład:' must be PL");
assert.equal(bilingChunks[1].isPolish, false, "Second chunk quoted EN sentence must be EN");

const userReportedReply =
  "Of course! Let me know what you appreciate about movie-watching, watching. Can you please, jak piła, tell me about what you enjoy?";
const userReportedChunks = splitBilingualChunks(userReportedReply);
assert.equal(
  userReportedChunks.every((c) => !c.isPolish),
  true,
  "Reported mostly-English reply must never flip any chunk to Polish TTS"
);

// 7. Conservative duplicate-word hygiene helper
assert.equal(
  sanitizeBuddyReplyText("Of course! Let me know what you appreciate about movie-watching, watching."),
  "Of course! Let me know what you appreciate about movie-watching.",
  "Must collapse hyphen-suffix duplicate 'movie-watching, watching'"
);
assert.equal(
  sanitizeBuddyReplyText("Can you please tell the the truth?"),
  "Can you please tell the truth?",
  "Must collapse stuttered 'the the'"
);

// 8. Phrase database & CEFR calibration integrity (v3.31.0)
import {
  ALL_PHRASES,
  CEFR_RECALIBRATED_LEVEL_OVERRIDES,
  isSingleWordEntry
} from "../src/data/index";

assert.equal(ALL_PHRASES.length, 1295, "Expected 1,295 unique multi-word phrases");
const seenIds = new Set<string>();
const seenNorm = new Set<string>();
for (const p of ALL_PHRASES) {
  assert.equal(seenIds.has(p.id), false, `Duplicate phrase ID: ${p.id}`);
  seenIds.add(p.id);
  const norm = p.phrase.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
  assert.equal(seenNorm.has(norm), false, `Duplicate phrase text: ${p.phrase}`);
  seenNorm.add(norm);
  assert.equal(isSingleWordEntry(p.phrase), false, `Single word leaked into A1-C2 pool: ${p.id} (${p.phrase})`);
  assert.ok(p.phrase.trim() && p.translation.trim() && p.context.trim() && p.example.trim(), `Empty field in ${p.id}`);
}
for (const ovId of Object.keys(CEFR_RECALIBRATED_LEVEL_OVERRIDES)) {
  assert.equal(seenIds.has(ovId), true, `Dead CEFR override ID: ${ovId}`);
}

console.log("ALL_AI_GUARDS_TESTS_PASSED");
