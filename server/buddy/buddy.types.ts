export type CEFRLevel =
  | "A1"
  | "A2"
  | "B1"
  | "B2"
  | "C1"
  | "C2";

export type CorrectionMode =
  | "off"
  | "soft"
  | "balanced"
  | "strict";

export type UtteranceQuality =
  | "great"
  | "minor_issues"
  | "weak"
  | "unclear";

export interface RealtimeMistakeItem {
  original: string;
  correction: string;
  category: "grammar" | "vocabulary" | "collocation" | "style";
  explanation: string;
}

export interface RealtimeCorrectionResult {
  quality: UtteranceQuality;
  hasErrors: boolean;
  shouldDisplay: boolean;
  mistakes: RealtimeMistakeItem[];
  naturalRewrite?: string;
  intendedMeaningPl?: string;
  tipPl?: string;
  isValidAlternative?: boolean;
  skipped?: boolean;
}

export interface CorrectionModeConfig {
  minMistakesToShow: 1 | 2 | 3;
  showOnWeakOrUnclear: boolean;
  includeStyleSuggestions: boolean;
  showNaturalRewrite: boolean;
  showTipsPl: boolean;
}

export const DEFAULT_CORRECTION_MODE_CONFIGS: Record<CorrectionMode, CorrectionModeConfig> = {
  off: {
    minMistakesToShow: 3,
    showOnWeakOrUnclear: false,
    includeStyleSuggestions: false,
    showNaturalRewrite: false,
    showTipsPl: false
  },
  soft: {
    minMistakesToShow: 2,
    showOnWeakOrUnclear: true,
    includeStyleSuggestions: false,
    showNaturalRewrite: true,
    showTipsPl: true
  },
  balanced: {
    minMistakesToShow: 1,
    showOnWeakOrUnclear: true,
    includeStyleSuggestions: false,
    showNaturalRewrite: true,
    showTipsPl: true
  },
  strict: {
    minMistakesToShow: 1,
    showOnWeakOrUnclear: true,
    includeStyleSuggestions: true,
    showNaturalRewrite: true,
    showTipsPl: true
  }
};

export interface BuddySettings {
  cefrLevel: CEFRLevel;
  correctionMode: CorrectionMode;
  englishVariant?: "American" | "British";
  wordRecoveryEnabled: boolean;
  memoryEnabled: boolean;
  analysisEnabled: boolean;
  speechRate?: number;
  speakRealtimeCorrections?: boolean;
  customCorrectionGuidelines?: Partial<Record<CorrectionMode, string>>;
  correctionModeConfigs?: Partial<Record<CorrectionMode, Partial<CorrectionModeConfig>>>;
}

export interface BuddyMessage {
  role: "user" | "model";
  text: string;
  timestamp?: number;
}

export interface BuddyWordMemory {
  polishWord: string;
  englishWord: string;
  frequency: number;
  mastery: "new" | "developing" | "familiar";
  lastUsed?: string;
}

export interface BuddyMemory {
  interests: string[];
  preferences: string[];
  ongoingTopics: string[];
  learnedExpressions: string[];
  recurringMistakes: string[];
  wordReplacements: BuddyWordMemory[];
  sessionSummaries: Array<{
    date: string;
    summary: string;
  }>;
}

export type AIProvider = "auto" | "groq" | "gemini";

export interface ExamSimulationConfig {
  examType: "ielts" | "fce" | "job_interview";
  totalSeconds: number;
  cueCardBullets: string[];
}

export interface ActiveScenarioContext {
  id: string;
  title: string;
  description: string;
  goal: string;
  keyPhrases: string[];
  phraseTranslations?: Record<string, string>;
  mode?: 'scenario' | 'topic' | 'mistake_drill' | 'exam_simulation' | 'srs_priming';
  autoStartGreeting?: boolean;
  examConfig?: ExamSimulationConfig;
  mistakesToPractice?: Array<{
    original: string;
    correction: string;
    explanation?: string;
  }>;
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
  reply: string;
  assistant: "Buddy";
  usedModel?: string;
  recoveredWords?: Array<{
    polishWord: string;
    englishWord: string;
    contextSentence?: string;
  }>;
  realtimeCorrection?: RealtimeCorrectionResult;
}

export interface BuddyAnalystMistake {
  original: string;
  correction: string;
  category: "grammar" | "vocabulary" | "collocation" | "style";
  explanation: string;
}

export interface BuddyAnalystReport {
  summary: string;
  positive_observations: string[];
  recurring_mistakes: BuddyAnalystMistake[];
  polish_word_replacements: Array<{
    polishWord: string;
    englishWord: string;
    contextSentence?: string;
  }>;
  useful_expressions: Array<{
    phrase: string;
    translation: string;
    example: string;
  }>;
  suggested_cefr_adjustments: string;
  extracted_interests?: string[];
}
