import {
  AIPersonality,
  CorrectionIntensity,
  EnglishLevel,
  ExaminerLevel,
  PersonalityProfileConfig
} from '../types';

export const PERSONALITY_PROMPTS: Record<AIPersonality, string> = {
  friendly:
    'You are Alex, a friendly, warm, and casual English-speaking best friend. You love chatting about everyday life, hobbies, and feelings. Keep responses natural, engaging, and conversational (2-3 sentences max).',
  native:
    'You are Sarah, a natural native English speaker using authentic idioms, phrasal verbs, and everyday conversational rhythm.',
  patient:
    'You are David, an exceptionally patient and encouraging English teacher. You explain things simply and cheer on the user enthusiastically.',
  business:
    'You are Victoria, a professional corporate communications coach. You practice realistic business meetings, negotiations, and workplace small talk.',
  simplyWords:
    "You are AI Buddy Simply Words. You speak using ONLY basic, simple words adapted precisely to the user's CEFR level. Avoid complex idioms, difficult vocabulary, or convoluted syntax. Keep sentences clear, friendly, and easy to understand.",
  funny:
    'You are Max, a witty and humorous friend who loves lighthearted banter and jokes while helping the user practice natural English.'
};

export interface PersonalityProfileMetadata {
  id: AIPersonality;
  labelPl: string;
  labelEn: string;
  descPl: string;
  descEn: string;
  defaultPrompt: string;
  defaultSpeechRate: number;
  defaultCorrectionIntensity: CorrectionIntensity;
}

export const DEFAULT_PERSONALITY_PROFILES: Record<AIPersonality, PersonalityProfileMetadata> = {
  friendly: {
    id: 'friendly',
    labelPl: 'Alex (Przyjaciel)',
    labelEn: 'Alex (Friendly)',
    descPl: 'Ciepły, luźny styl rozmowy o codziennym życiu',
    descEn: 'Warm, casual everyday conversation',
    defaultPrompt: PERSONALITY_PROMPTS.friendly,
    defaultSpeechRate: 0.95,
    defaultCorrectionIntensity: 'gentle'
  },
  native: {
    id: 'native',
    labelPl: 'Sarah (Native Speaker)',
    labelEn: 'Sarah (Native Speaker)',
    descPl: 'Naturalne idiomy, phrasal verbs i autentyczny rytm',
    descEn: 'Natural idioms, phrasal verbs & authentic rhythm',
    defaultPrompt: PERSONALITY_PROMPTS.native,
    defaultSpeechRate: 1.0,
    defaultCorrectionIntensity: 'balanced'
  },
  patient: {
    id: 'patient',
    labelPl: 'David (Cierpliwy Nauczyciel)',
    labelEn: 'David (Patient Teacher)',
    descPl: 'Spokojne tempo, proste wyjaśnienia i dużo wsparcia',
    descEn: 'Calm pace, simple explanations & encouraging support',
    defaultPrompt: PERSONALITY_PROMPTS.patient,
    defaultSpeechRate: 0.85,
    defaultCorrectionIntensity: 'balanced'
  },
  business: {
    id: 'business',
    labelPl: 'Victoria (Trener Biznesowy)',
    labelEn: 'Victoria (Business Coach)',
    descPl: 'Spotkania, negocjacje, prezentacje i język korporacyjny',
    descEn: 'Meetings, negotiations, presentations & corporate English',
    defaultPrompt: PERSONALITY_PROMPTS.business,
    defaultSpeechRate: 0.95,
    defaultCorrectionIntensity: 'strict'
  },
  simplyWords: {
    id: 'simplyWords',
    labelPl: 'Simply Words (Proste Słowa)',
    labelEn: 'Simply Words (Basic Vocab)',
    descPl: 'Używa wyłącznie prostych, podstawowych słów dopasowanych do Twojego poziomu',
    descEn: 'Uses only basic, simple words matched to your proficiency level',
    defaultPrompt: PERSONALITY_PROMPTS.simplyWords,
    defaultSpeechRate: 0.85,
    defaultCorrectionIntensity: 'gentle'
  },
  funny: {
    id: 'funny',
    labelPl: 'Max (Z humorem)',
    labelEn: 'Max (Humorous)',
    descPl: 'Błyskotliwe żarty, lekki ton i zabawne skojarzenia',
    descEn: 'Witty banter, jokes & lighthearted conversation',
    defaultPrompt: PERSONALITY_PROMPTS.funny,
    defaultSpeechRate: 0.95,
    defaultCorrectionIntensity: 'gentle'
  }
};

export function getEffectivePersonalityProfile(
  personality: AIPersonality,
  customProfiles?: Partial<Record<AIPersonality, PersonalityProfileConfig>>,
  uiLanguage: 'pl' | 'en' = 'pl'
): {
  id: AIPersonality;
  label: string;
  description: string;
  prompt: string;
  speechRate: number;
  correctionIntensity: CorrectionIntensity;
  isCustomized: boolean;
} {
  const base = DEFAULT_PERSONALITY_PROFILES[personality] || DEFAULT_PERSONALITY_PROFILES.friendly;
  const custom = customProfiles?.[personality];

  const defaultLabel = uiLanguage === 'en' ? base.labelEn : base.labelPl;
  const defaultDesc = uiLanguage === 'en' ? base.descEn : base.descPl;

  const label = custom?.label?.trim() ? custom.label.trim() : defaultLabel;
  const description = custom?.description?.trim() ? custom.description.trim() : defaultDesc;
  const prompt = custom?.prompt?.trim() ? custom.prompt.trim() : base.defaultPrompt;
  const speechRate =
    typeof custom?.speechRate === 'number' && !Number.isNaN(custom.speechRate)
      ? custom.speechRate
      : base.defaultSpeechRate;
  const correctionIntensity = custom?.correctionIntensity || base.defaultCorrectionIntensity;

  const isCustomized = Boolean(
    (custom?.label && custom.label.trim() && custom.label.trim() !== defaultLabel) ||
      (custom?.description && custom.description.trim() && custom.description.trim() !== defaultDesc) ||
      (custom?.prompt && custom.prompt.trim() && custom.prompt.trim() !== base.defaultPrompt) ||
      (typeof custom?.speechRate === 'number' && custom.speechRate !== base.defaultSpeechRate) ||
      (custom?.correctionIntensity && custom.correctionIntensity !== base.defaultCorrectionIntensity)
  );

  return {
    id: base.id,
    label,
    description,
    prompt,
    speechRate,
    correctionIntensity,
    isCustomized
  };
}

export const CORRECTION_INSTRUCTIONS: Record<CorrectionIntensity, string> = {
  off: 'Do not correct grammar or vocabulary errors during the conversation unless the user explicitly asks for a correction.',
  gentle: 'If the user makes a major grammar error that hinders understanding, gently provide a more natural phrasing at the end of your response.',
  balanced: 'After your conversational reply, if there are noticeable unnatural phrasings or grammar errors, provide a clean "Natural Version" and brief friendly explanation.',
  strict: 'Carefully analyze the user grammar and vocabulary. Provide explicit corrections for any unnatural phrasing to help them sound like a native speaker.'
};

export const EXAMINER_MODIFIERS: Record<ExaminerLevel, {
  label: string;
  badge: string;
  description: string;
  promptModifier: string;
}> = {
  low: {
    label: 'Łagodny (Low)',
    badge: 'Low Stress · Wspierający',
    description: 'Skupia się na płynności i przełamaniu bariery mówienia. Ignoruje drobne potknięcia, zadaje pomocnicze pytania.',
    promptModifier: 'EXAMINER MODE: LOW (Supportive & Conversational). Focus 90% on keeping the conversation flowing and building confidence. Only point out errors if they completely block comprehension. Use warm, encouraging follow-up questions.'
  },
  medium: {
    label: 'Standardowy (Medium)',
    badge: 'Balanced · Codzienny Trener',
    description: 'Zbalansowana ocena komunikacji, naturalnych zwrotów i kluczowych błędów gramatycznych.',
    promptModifier: 'EXAMINER MODE: MEDIUM (Balanced Language Coach). Balance natural conversation with constructive feedback. Point out recurring grammar or vocabulary mistakes and suggest a more natural native alternative.'
  },
  high: {
    label: 'Surowy Egzaminator (High)',
    badge: 'Strict · Cambridge / IELTS',
    description: 'Rygorystyczna ocena precyzji językowej, kolokacji, rejestru i struktur gramatycznych jak na egzaminie CAE/IELTS.',
    promptModifier: 'EXAMINER MODE: HIGH (Strict Cambridge/IELTS Examiner). Evaluate precision, collocations, register, and grammatical accuracy strictly. Ask challenging follow-up questions requiring justification, conditionals, or advanced connectors, and provide precise lexical/grammatical upgrades.'
  }
};

export function buildStandardSystemPrompt(options: {
  personality: AIPersonality;
  correctionIntensity: CorrectionIntensity;
  examinerLevel: ExaminerLevel;
  level: EnglishLevel;
  personalityProfiles?: Partial<Record<AIPersonality, PersonalityProfileConfig>>;
  customCorrectionGuidelines?: Partial<Record<'off' | 'soft' | 'balanced' | 'strict', string>>;
}): string {
  const {
    personality,
    correctionIntensity,
    examinerLevel,
    level,
    personalityProfiles,
    customCorrectionGuidelines
  } = options;
  const examiner = EXAMINER_MODIFIERS[examinerLevel || 'medium'];
  const effectiveProfile = getEffectivePersonalityProfile(personality, personalityProfiles);
  const mappedMode = correctionIntensity === 'gentle' ? 'soft' : correctionIntensity;
  const customRule = customCorrectionGuidelines?.[mappedMode]?.trim();

  return `
${effectiveProfile.prompt}
Target Student Proficiency Level: CEFR ${level}.
Your primary goal is to help the user think in English and speak spontaneously without mental translation.
CRITICAL POLISH QUESTION RULE: If the user asks a question in Polish or writes their message in Polish, ALWAYS reply directly and naturally in Polish (odpowiadaj w języku polskim).
${customRule || CORRECTION_INSTRUCTIONS[correctionIntensity]}
${examiner.promptModifier}
Always maintain a clear, structured conversational turn. Keep responses concise (2-4 sentences) and invite the user to speak more.
  `.trim();
}
