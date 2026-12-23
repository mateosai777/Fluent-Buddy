import type {
  BuddySettings
} from "./buddy.types";

const levels = [
  "A1", "A2", "B1", "B2", "C1", "C2"
] as const;

const corrections = [
  "off", "soft", "balanced", "strict"
] as const;

export function validateBuddySettings(
  value: unknown
): BuddySettings | null {

  if (!value || typeof value !== "object") {
    return null;
  }

  const data = value as Record<string, unknown>;

  if (
    !levels.includes(data.cefrLevel as typeof levels[number]) ||
    !corrections.includes(
      data.correctionMode as typeof corrections[number]
    ) ||
    typeof data.wordRecoveryEnabled !== "boolean" ||
    typeof data.memoryEnabled !== "boolean" ||
    typeof data.analysisEnabled !== "boolean"
  ) {
    return null;
  }

  const englishVariant =
    data.englishVariant === "British" ? "British" : "American";

  const rawGuidelines =
    data.customCorrectionGuidelines && typeof data.customCorrectionGuidelines === "object"
      ? (data.customCorrectionGuidelines as Record<string, unknown>)
      : null;

  const customCorrectionGuidelines: BuddySettings["customCorrectionGuidelines"] = {};
  if (rawGuidelines) {
    for (const mode of corrections) {
      if (typeof rawGuidelines[mode] === "string" && rawGuidelines[mode]!.trim().length > 0) {
        customCorrectionGuidelines[mode] = rawGuidelines[mode]!.trim().slice(0, 1200);
      }
    }
  }

  const rawModeConfigs =
    data.correctionModeConfigs && typeof data.correctionModeConfigs === "object"
      ? (data.correctionModeConfigs as Record<string, unknown>)
      : null;

  const correctionModeConfigs: NonNullable<BuddySettings["correctionModeConfigs"]> = {};
  if (rawModeConfigs) {
    for (const mode of corrections) {
      const raw = rawModeConfigs[mode];
      if (!raw || typeof raw !== "object") continue;
      const cfg = raw as Record<string, unknown>;
      const entry: NonNullable<NonNullable<BuddySettings["correctionModeConfigs"]>[typeof mode]> = {};
      if (cfg.minMistakesToShow === 1 || cfg.minMistakesToShow === 2 || cfg.minMistakesToShow === 3) {
        entry.minMistakesToShow = cfg.minMistakesToShow;
      }
      if (typeof cfg.showOnWeakOrUnclear === "boolean") entry.showOnWeakOrUnclear = cfg.showOnWeakOrUnclear;
      if (typeof cfg.includeStyleSuggestions === "boolean") entry.includeStyleSuggestions = cfg.includeStyleSuggestions;
      if (typeof cfg.showNaturalRewrite === "boolean") entry.showNaturalRewrite = cfg.showNaturalRewrite;
      if (typeof cfg.showTipsPl === "boolean") entry.showTipsPl = cfg.showTipsPl;
      if (Object.keys(entry).length > 0) {
        correctionModeConfigs[mode] = entry;
      }
    }
  }

  return {
    cefrLevel: data.cefrLevel as BuddySettings["cefrLevel"],
    correctionMode: data.correctionMode as BuddySettings["correctionMode"],
    englishVariant,
    wordRecoveryEnabled: data.wordRecoveryEnabled,
    memoryEnabled: data.memoryEnabled,
    analysisEnabled: data.analysisEnabled,
    speechRate:
      typeof data.speechRate === "number" && !Number.isNaN(data.speechRate)
        ? data.speechRate
        : 0.95,
    speakRealtimeCorrections: Boolean(data.speakRealtimeCorrections),
    customCorrectionGuidelines,
    correctionModeConfigs
  };
}
