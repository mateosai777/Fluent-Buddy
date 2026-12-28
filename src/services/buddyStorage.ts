import {
  BuddySettings,
  DEFAULT_BUDDY_SETTINGS,
  BUDDY_SETTINGS_KEY,
  BUDDY_MEMORY_KEY,
  BuddyMemory,
  DEFAULT_BUDDY_MEMORY,
  CEFRLevel,
  CorrectionMode,
  BuddyAnalystReport
} from "../types/buddy";

const validLevels: CEFRLevel[] = [
  "A1", "A2", "B1", "B2", "C1", "C2"
];

const validCorrections: CorrectionMode[] = [
  "off", "soft", "balanced", "strict"
];

export function loadBuddySettings(): BuddySettings {
  try {
    const stored = localStorage.getItem(
      BUDDY_SETTINGS_KEY
    );

    if (!stored) {
      return { ...DEFAULT_BUDDY_SETTINGS };
    }

    const parsed = JSON.parse(stored);

    return {
      cefrLevel: validLevels.includes(parsed.cefrLevel)
        ? parsed.cefrLevel
        : DEFAULT_BUDDY_SETTINGS.cefrLevel,

      correctionMode: validCorrections.includes(
        parsed.correctionMode
      )
        ? parsed.correctionMode
        : DEFAULT_BUDDY_SETTINGS.correctionMode,

      englishVariant:
        parsed.englishVariant === "British"
          ? "British"
          : "American",

      wordRecoveryEnabled:
        typeof parsed.wordRecoveryEnabled === "boolean"
          ? parsed.wordRecoveryEnabled
          : DEFAULT_BUDDY_SETTINGS.wordRecoveryEnabled,

      memoryEnabled:
        typeof parsed.memoryEnabled === "boolean"
          ? parsed.memoryEnabled
          : DEFAULT_BUDDY_SETTINGS.memoryEnabled,

      analysisEnabled:
        typeof parsed.analysisEnabled === "boolean"
          ? parsed.analysisEnabled
          : DEFAULT_BUDDY_SETTINGS.analysisEnabled,

      speechRate:
        typeof parsed.speechRate === "number" && !Number.isNaN(parsed.speechRate)
          ? Math.min(2, Math.max(0.5, parsed.speechRate))
          : DEFAULT_BUDDY_SETTINGS.speechRate,

      speakRealtimeCorrections:
        typeof parsed.speakRealtimeCorrections === "boolean"
          ? parsed.speakRealtimeCorrections
          : DEFAULT_BUDDY_SETTINGS.speakRealtimeCorrections,

      customCorrectionGuidelines:
        parsed.customCorrectionGuidelines && typeof parsed.customCorrectionGuidelines === "object"
          ? {
              ...(typeof parsed.customCorrectionGuidelines.off === "string"
                ? { off: parsed.customCorrectionGuidelines.off }
                : {}),
              ...(typeof parsed.customCorrectionGuidelines.soft === "string"
                ? { soft: parsed.customCorrectionGuidelines.soft }
                : {}),
              ...(typeof parsed.customCorrectionGuidelines.balanced === "string"
                ? { balanced: parsed.customCorrectionGuidelines.balanced }
                : {}),
              ...(typeof parsed.customCorrectionGuidelines.strict === "string"
                ? { strict: parsed.customCorrectionGuidelines.strict }
                : {})
            }
          : {},

      correctionModeConfigs:
        parsed.correctionModeConfigs && typeof parsed.correctionModeConfigs === "object"
          ? validCorrections.reduce<NonNullable<BuddySettings["correctionModeConfigs"]>>((acc, mode) => {
              const raw = parsed.correctionModeConfigs[mode];
              if (!raw || typeof raw !== "object") return acc;
              const entry: NonNullable<NonNullable<BuddySettings["correctionModeConfigs"]>[CorrectionMode]> = {};
              if (raw.minMistakesToShow === 1 || raw.minMistakesToShow === 2 || raw.minMistakesToShow === 3) {
                entry.minMistakesToShow = raw.minMistakesToShow;
              }
              if (typeof raw.showOnWeakOrUnclear === "boolean") entry.showOnWeakOrUnclear = raw.showOnWeakOrUnclear;
              if (typeof raw.includeStyleSuggestions === "boolean") entry.includeStyleSuggestions = raw.includeStyleSuggestions;
              if (typeof raw.showNaturalRewrite === "boolean") entry.showNaturalRewrite = raw.showNaturalRewrite;
              if (typeof raw.showTipsPl === "boolean") entry.showTipsPl = raw.showTipsPl;
              if (Object.keys(entry).length > 0) acc[mode] = entry;
              return acc;
            }, {})
          : {}
    };
  } catch {
    return { ...DEFAULT_BUDDY_SETTINGS };
  }
}

export function saveBuddySettings(
  settings: BuddySettings
): void {
  try {
    localStorage.setItem(
      BUDDY_SETTINGS_KEY,
      JSON.stringify(settings)
    );
  } catch (error) {
    console.error(
      "Unable to save Buddy settings:",
      error
    );
  }
}

export function resetBuddySettings(): BuddySettings {
  const defaults = { ...DEFAULT_BUDDY_SETTINGS };
  saveBuddySettings(defaults);
  return defaults;
}

export function loadBuddyMemory(): BuddyMemory {
  try {
    const stored = localStorage.getItem(BUDDY_MEMORY_KEY);
    if (!stored) {
      return { ...DEFAULT_BUDDY_MEMORY };
    }
    const parsed = JSON.parse(stored);
    return {
      interests: Array.isArray(parsed.interests) ? parsed.interests : DEFAULT_BUDDY_MEMORY.interests,
      preferences: Array.isArray(parsed.preferences) ? parsed.preferences : [],
      ongoingTopics: Array.isArray(parsed.ongoingTopics) ? parsed.ongoingTopics : [],
      learnedExpressions: Array.isArray(parsed.learnedExpressions) ? parsed.learnedExpressions : [],
      recurringMistakes: Array.isArray(parsed.recurringMistakes) ? parsed.recurringMistakes : [],
      wordReplacements: Array.isArray(parsed.wordReplacements) ? parsed.wordReplacements : [],
      sessionSummaries: Array.isArray(parsed.sessionSummaries) ? parsed.sessionSummaries : []
    };
  } catch {
    return { ...DEFAULT_BUDDY_MEMORY };
  }
}

export function saveBuddyMemory(memory: BuddyMemory): void {
  try {
    localStorage.setItem(BUDDY_MEMORY_KEY, JSON.stringify(memory));
  } catch (error) {
    console.error("Unable to save Buddy memory:", error);
  }
}

export function resetBuddyMemory(): BuddyMemory {
  const defaults = { ...DEFAULT_BUDDY_MEMORY, wordReplacements: [], sessionSummaries: [] };
  saveBuddyMemory(defaults);
  return defaults;
}

export function addInterestToBuddyMemory(
  currentMemory: BuddyMemory,
  interest: string
): BuddyMemory {
  const clean = interest.trim();
  if (!clean) return currentMemory;
  const exists = currentMemory.interests.some(
    i => i.toLowerCase() === clean.toLowerCase()
  );
  if (exists) return currentMemory;
  const next: BuddyMemory = {
    ...currentMemory,
    interests: [...currentMemory.interests, clean]
  };
  saveBuddyMemory(next);
  return next;
}

export function removeInterestFromBuddyMemory(
  currentMemory: BuddyMemory,
  interest: string
): BuddyMemory {
  const next: BuddyMemory = {
    ...currentMemory,
    interests: currentMemory.interests.filter(i => i !== interest)
  };
  saveBuddyMemory(next);
  return next;
}

export function incrementWordMasteryByEnglish(
  currentMemory: BuddyMemory,
  englishPhrase: string
): BuddyMemory {
  const cleanEn = englishPhrase.toLowerCase().trim();
  if (!cleanEn) return currentMemory;

  let changed = false;
  const nowStr = new Date().toISOString().slice(0, 10);
  const updatedList = currentMemory.wordReplacements.map(item => {
    const itemEn = item.englishWord.toLowerCase();
    if (itemEn === cleanEn || cleanEn.includes(itemEn) || itemEn.includes(cleanEn)) {
      changed = true;
      const nextFreq = (item.frequency || 1) + 1;
      const nextMastery: "new" | "developing" | "familiar" =
        nextFreq >= 4 ? "familiar" : nextFreq >= 2 ? "developing" : "new";
      return {
        ...item,
        frequency: nextFreq,
        mastery: nextMastery,
        lastUsed: nowStr
      };
    }
    return item;
  });

  if (!changed) return currentMemory;

  const next: BuddyMemory = {
    ...currentMemory,
    wordReplacements: updatedList
  };
  saveBuddyMemory(next);
  return next;
}

export function recordWordRecoveriesInMemory(
  currentMemory: BuddyMemory,
  pairs: Array<{ polishWord: string; englishWord: string }>
): BuddyMemory {
  if (!pairs || pairs.length === 0) return currentMemory;

  const updatedList = [...currentMemory.wordReplacements];
  const nowStr = new Date().toISOString().slice(0, 10);

  for (const pair of pairs) {
    const pl = pair.polishWord.toLowerCase().trim();
    const en = pair.englishWord.trim();
    if (!pl || !en) continue;

    const existingIdx = updatedList.findIndex(
      w => w.polishWord.toLowerCase() === pl
    );

    if (existingIdx >= 0) {
      const existing = updatedList[existingIdx];
      const nextFreq = (existing.frequency || 1) + 1;
      const nextMastery =
        nextFreq >= 4 ? "familiar" : nextFreq >= 2 ? "developing" : "new";
      updatedList.splice(existingIdx, 1);
      updatedList.unshift({
        ...existing,
        englishWord: en,
        frequency: nextFreq,
        mastery: nextMastery,
        lastUsed: nowStr
      });
    } else {
      updatedList.unshift({
        polishWord: pl,
        englishWord: en,
        frequency: 1,
        mastery: "new",
        lastUsed: nowStr
      });
    }
  }

  const nextMemory: BuddyMemory = {
    ...currentMemory,
    wordReplacements: updatedList.slice(0, 50)
  };
  saveBuddyMemory(nextMemory);
  return nextMemory;
}

export function mergeAnalystReportIntoMemory(
  currentMemory: BuddyMemory,
  report: BuddyAnalystReport
): BuddyMemory {
  let nextMemory = recordWordRecoveriesInMemory(
    currentMemory,
    report.polish_word_replacements || []
  );

  // Newest entries first so prompt slicing [0..N] always sends the most recent context
  const newInterests = Array.from(
    new Set([
      ...(report.extracted_interests || []),
      ...nextMemory.interests
    ])
  ).slice(0, 20);

  const newExpressions = Array.from(
    new Set([
      ...(report.useful_expressions || []).map(u => u.phrase),
      ...nextMemory.learnedExpressions
    ])
  ).slice(0, 30);

  const newMistakes = Array.from(
    new Set([
      ...(report.recurring_mistakes || []).map(
        m => `${m.original} -> ${m.correction}`
      ),
      ...nextMemory.recurringMistakes
    ])
  ).slice(0, 20);

  const newSummaries = [
    {
      date: new Date().toISOString().slice(0, 10),
      summary: report.summary
    },
    ...nextMemory.sessionSummaries
  ].slice(0, 15);

  nextMemory = {
    ...nextMemory,
    interests: newInterests,
    learnedExpressions: newExpressions,
    recurringMistakes: newMistakes,
    sessionSummaries: newSummaries
  };

  saveBuddyMemory(nextMemory);
  return nextMemory;
}
