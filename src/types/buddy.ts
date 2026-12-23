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

export const DEFAULT_CORRECTION_GUIDELINES: Record<CorrectionMode, string> = {
  off: "Nie poprawiaj błędów gramatycznych ani słownikowych w trakcie rozmowy (chyba że użytkownik sam o to poprosi). Skup się w 100% na naturalnej konwersacji.",
  soft: "Poprawiaj błędy wybiórczo i delikatnie — tylko przy poważniejszych błędach lub bardzo słabej/niezrozumiałej wypowiedzi. Jeśli użytkownik użył innych, ale poprawnych słów o tym samym sensie, uznaj zdanie za w pełni poprawne.",
  balanced: "Wskazuj zauważalne błędy gramatyczne, słownikowe i kolokacje na karcie korekty na żywo, podając poprawną, naturalną wersję całego zdania przy błędach. Akceptuj poprawne synonimy i inne poprawne sformułowania o tym samym sensie.",
  strict: "Dokładnie analizuj gramatykę, słownictwo, kolokacje i naturalność każdej wypowiedzi oraz podawaj pełną naturalną wersję native speakera. Nigdy nie oznaczaj jako błędu poprawnych synonimów ani poprawnych alternatywnych zdań o tym samym znaczeniu."
};

export const DEFAULT_CORRECTION_GUIDELINES_EN: Record<CorrectionMode, string> = {
  off: "Do not correct grammar or vocabulary errors during the conversation unless the user explicitly asks for a correction. Focus 100% on natural conversation.",
  soft: "Correct selectively only for major errors or weak/unclear utterances, offering a complete natural sentence. Treat valid synonyms with the same meaning as completely correct.",
  balanced: "Highlight noticeable grammar, vocabulary, and collocation mistakes on the live correction card and provide a full natural rewrite when mistakes appear. Always accept valid synonyms that convey the same meaning.",
  strict: "Carefully analyze grammar, vocabulary, collocations, and naturalness on every utterance and provide a native-sounding rewrite. Never mark valid synonyms or equally correct alternative phrasing as mistakes."
};

export const DEFAULT_BUDDY_SETTINGS: BuddySettings = {
  cefrLevel: "A2",
  correctionMode: "balanced",
  englishVariant: "American",
  wordRecoveryEnabled: true,
  memoryEnabled: true,
  analysisEnabled: true,
  speechRate: 0.95,
  speakRealtimeCorrections: false,
  customCorrectionGuidelines: {},
  correctionModeConfigs: {}
};

export const BUDDY_SETTINGS_KEY =
  "fluent-buddy-settings-v1";

export const BUDDY_MEMORY_KEY =
  "fluent-buddy-memory-v1";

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

export const DEFAULT_BUDDY_MEMORY: BuddyMemory = {
  interests: ["technology", "travel", "everyday life"],
  preferences: [],
  ongoingTopics: [],
  learnedExpressions: [],
  recurringMistakes: [],
  wordReplacements: [],
  sessionSummaries: []
};

export interface ExamSimulationConfig {
  examType: 'ielts' | 'fce' | 'job_interview';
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

export interface BuddyHintItem {
  english: string;
  polish: string;
}

export interface BuddyAnalystReport {
  summary: string;
  positive_observations: string[];
  recurring_mistakes: Array<{
    original: string;
    correction: string;
    category: "grammar" | "vocabulary" | "collocation" | "style";
    explanation: string;
  }>;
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
