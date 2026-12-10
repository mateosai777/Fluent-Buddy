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

export interface BuddySettings {
  cefrLevel: CEFRLevel;
  correctionMode: CorrectionMode;
  englishVariant?: "American" | "British";
  wordRecoveryEnabled: boolean;
  memoryEnabled: boolean;
  analysisEnabled: boolean;
  speechRate?: number;
  customCorrectionGuidelines?: Partial<Record<CorrectionMode, string>>;
}

export const DEFAULT_CORRECTION_GUIDELINES: Record<CorrectionMode, string> = {
  off: "Nie poprawiaj błędów gramatycznych ani słownikowych w trakcie rozmowy (chyba że użytkownik sam o to poprosi). Skup się w 100% na naturalnej konwersacji.",
  soft: "Poprawiaj błędy wybiórczo i delikatnie — tylko wtedy, gdy utrudniają zrozumienie. Zamiast wykładów gramatycznych stosuj naturalne przeformułowanie zdania, zachowując płynność rozmowy.",
  balanced: "Po naturalnej odpowiedzi konwersacyjnej krótko wskaż zauważalne błędy lub nienaturalne zwroty, podając poprawną, naturalną wersję (Natural Version) i jednozdaniowe przyjazne wyjaśnienie.",
  strict: "Dokładnie analizuj gramatykę, słownictwo i naturalność każdej wypowiedzi. Wyraźnie wskaż każdy błąd oraz zaproponuj naturalny odpowiednik na poziomie native speakera przed kontynuowaniem rozmowy."
};

export const DEFAULT_CORRECTION_GUIDELINES_EN: Record<CorrectionMode, string> = {
  off: "Do not correct grammar or vocabulary errors during the conversation unless the user explicitly asks for a correction. Focus 100% on natural conversation.",
  soft: "Correct selectively only when an error hinders understanding. Prefer natural reformulation without interrupting conversational flow. Avoid grammar lectures.",
  balanced: "After your conversational reply, recast noticeable errors naturally and offer brief, friendly phrasing suggestions while keeping the conversation flowing.",
  strict: "Carefully analyze grammar and vocabulary. Point out errors clearly and suggest a more natural native alternative before continuing the conversation."
};

export const DEFAULT_BUDDY_SETTINGS: BuddySettings = {
  cefrLevel: "A2",
  correctionMode: "soft",
  englishVariant: "American",
  wordRecoveryEnabled: true,
  memoryEnabled: true,
  analysisEnabled: true,
  speechRate: 0.95,
  customCorrectionGuidelines: {}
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
