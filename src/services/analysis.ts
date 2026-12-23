import {
  ConversationMessage,
  ConversationSession,
  ExaminerLevel,
  MistakeCategory,
  SessionMistake
} from '../types';

export interface HighlightSegment {
  text: string;
  mistake?: SessionMistake;
}

export const MISTAKE_CATEGORY_META: Record<MistakeCategory, {
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeClass: string;
}> = {
  grammar: {
    label: 'Gramatyka',
    bgClass: 'bg-rose-100/90 dark:bg-rose-950/70',
    textClass: 'text-rose-800 dark:text-rose-200',
    borderClass: 'border-rose-400 dark:border-rose-700',
    badgeClass: 'bg-rose-500 text-white'
  },
  vocabulary: {
    label: 'Słownictwo',
    bgClass: 'bg-amber-100/90 dark:bg-amber-950/70',
    textClass: 'text-amber-900 dark:text-amber-200',
    borderClass: 'border-amber-400 dark:border-amber-700',
    badgeClass: 'bg-amber-500 text-white'
  },
  collocation: {
    label: 'Kolokacje',
    bgClass: 'bg-purple-100/90 dark:bg-purple-950/70',
    textClass: 'text-purple-900 dark:text-purple-200',
    borderClass: 'border-purple-400 dark:border-purple-700',
    badgeClass: 'bg-purple-600 text-white'
  },
  style: {
    label: 'Styl i Rejestr',
    bgClass: 'bg-sky-100/90 dark:bg-sky-950/70',
    textClass: 'text-sky-900 dark:text-sky-200',
    borderClass: 'border-sky-400 dark:border-sky-700',
    badgeClass: 'bg-sky-600 text-white'
  }
};

export const EXAMINER_SCORING_CONFIG: Record<ExaminerLevel, {
  baseScore: number;
  penaltyPerMistake: Record<MistakeCategory, number>;
  targetWpmRange: [number, number];
  minFluencyMarkers: number;
  strictnessLabel: string;
  passThreshold: number;
}> = {
  low: {
    baseScore: 95,
    penaltyPerMistake: { grammar: 2, vocabulary: 2, collocation: 1, style: 1 },
    targetWpmRange: [75, 170],
    minFluencyMarkers: 1,
    strictnessLabel: 'Łagodna skala (+bonus za komunikatywność, niski próg kar)',
    passThreshold: 60
  },
  medium: {
    baseScore: 90,
    penaltyPerMistake: { grammar: 5, vocabulary: 4, collocation: 4, style: 2 },
    targetWpmRange: [95, 160],
    minFluencyMarkers: 2,
    strictnessLabel: 'Standardowa skala CEFR (zbalansowane wagi błędów i płynności)',
    passThreshold: 70
  },
  high: {
    baseScore: 86,
    penaltyPerMistake: { grammar: 8, vocabulary: 7, collocation: 6, style: 5 },
    targetWpmRange: [110, 155],
    minFluencyMarkers: 4,
    strictnessLabel: 'Rygorystyczna skala egzaminacyjna IELTS/CAE (wysokie kary za kolokacje i styl)',
    passThreshold: 80
  }
};

const FLUENCY_MARKERS_LIST = [
  'to be honest',
  'as far as i know',
  'as far as',
  'on the other hand',
  'in my opinion',
  'by the way',
  'first of all',
  'for instance',
  'for example',
  'speaking of',
  'at the end of the day',
  'it seems to me',
  'actually',
  'basically',
  'definitely',
  'fortunately',
  'honestly',
  'well',
  'i mean',
  'you know',
  'looking forward to'
];

export function detectFluencyMarkers(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const marker of FLUENCY_MARKERS_LIST) {
    const regex = new RegExp(`\\b${marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(lower)) {
      found.push(marker);
    }
  }
  return Array.from(new Set(found));
}

export function calculateSpeakingRate(text: string, durationMs?: number): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  if (durationMs && durationMs > 400) {
    const minutes = durationMs / 60000;
    const rawWpm = Math.round(words / minutes);
    return Math.max(45, Math.min(210, rawWpm));
  }
  // Fallback estimation when typed or duration wasn't captured
  return Math.min(145, Math.max(85, 95 + words * 2));
}

export function evaluateWpmPace(wpm: number): {
  label: string;
  desc: string;
  colorClass: string;
} {
  if (wpm < 90) {
    return {
      label: 'Ostrożne / Wolne',
      desc: 'Dobre do budowania dokładności, ale spróbuj łączyć słowa w dłuższe frazy (chunking).',
      colorClass: 'text-amber-600 dark:text-amber-400'
    };
  }
  if (wpm <= 155) {
    return {
      label: 'Naturalne Tempo Konwersacyjne',
      desc: 'Optymalne tempo native speakera (100–150 słów/min) zapewniające wysoką zrozumiałość.',
      colorClass: 'text-emerald-600 dark:text-emerald-400'
    };
  }
  return {
    label: 'Szybkie Tempo',
    desc: 'Duża swoboda wypowiedzi, pamiętaj jednak o wyraźnym akcentowaniu końcówek.',
    colorClass: 'text-indigo-600 dark:text-indigo-400'
  };
}

/**
 * Sprint A: Algorytm dopasowania błędów (mistake.original) bezpośrednio w tekście wiadomości ucznia
 */
export function matchMistakesInText(
  content: string,
  mistakes: SessionMistake[],
  activeCategory: MistakeCategory | 'all' = 'all'
): HighlightSegment[] {
  const filteredMistakes = mistakes.filter(
    m => m.original && (activeCategory === 'all' || m.category === activeCategory)
  );

  if (filteredMistakes.length === 0 || !content) {
    return [{ text: content }];
  }

  // Sort by longest original phrase first to avoid partial overlapping replacements
  const sorted = [...filteredMistakes].sort((a, b) => b.original.length - a.original.length);

  interface MatchRange {
    start: number;
    end: number;
    mistake: SessionMistake;
  }

  const ranges: MatchRange[] = [];
  const lowerContent = content.toLowerCase();

  for (const mistake of sorted) {
    const target = mistake.original.trim().toLowerCase();
    if (!target) continue;

    let searchFrom = 0;
    while (searchFrom < lowerContent.length) {
      const idx = lowerContent.indexOf(target, searchFrom);
      if (idx === -1) break;

      const end = idx + target.length;
      const overlaps = ranges.some(r => !(end <= r.start || idx >= r.end));
      if (!overlaps) {
        ranges.push({ start: idx, end, mistake });
      }
      searchFrom = end;
    }
  }

  if (ranges.length === 0) {
    return [{ text: content }];
  }

  ranges.sort((a, b) => a.start - b.start);

  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const range of ranges) {
    if (range.start > cursor) {
      segments.push({ text: content.slice(cursor, range.start) });
    }
    segments.push({
      text: content.slice(range.start, range.end),
      mistake: range.mistake
    });
    cursor = range.end;
  }

  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor) });
  }

  return segments;
}

/**
 * Automatyczna detekcja typowych błędów w wypowiedziach ucznia (fallback + wzbogacenie)
 */
const COMMON_PATTERNS: Array<{
  regex: RegExp;
  correction: string;
  category: MistakeCategory;
  explanation: string;
  minExaminer?: ExaminerLevel;
}> = [
  {
    regex: /\bi am agree\b/i,
    correction: 'I agree',
    category: 'grammar',
    explanation: '"Agree" to czasownik, więc nie używamy przed nim "am" w Present Simple.'
  },
  {
    regex: /\bdepend from\b/i,
    correction: 'depend on',
    category: 'collocation',
    explanation: 'Czasownik "depend" zawsze łączy się z przyimkiem "on" (depend on), nigdy "from".'
  },
  {
    regex: /\bmake a photo\b/i,
    correction: 'take a photo',
    category: 'collocation',
    explanation: 'W języku angielskim mówimy "take a photo", a nie "make a photo" (kalka z jęz. polskiego).'
  },
  {
    regex: /\bi have (\d+) years\b/i,
    correction: 'I am $1 years old',
    category: 'grammar',
    explanation: 'Mówiąc o wieku po angielsku używamy czasownika "to be" (I am ... years old), a nie "have".'
  },
  {
    regex: /\byesterday i go\b/i,
    correction: 'yesterday I went',
    category: 'grammar',
    explanation: 'Dla czynności zakończonych w przeszłości ("yesterday") używamy Past Simple ("went").'
  },
  {
    regex: /\bsince two years\b/i,
    correction: 'for two years',
    category: 'grammar',
    explanation: 'Dla przedziału czasu (dwa lata) używamy "for", natomiast "since" wskazuje konkretny punkt w czasie.'
  },
  {
    regex: /\bvery good idea\b/i,
    correction: 'compelling / brilliant idea',
    category: 'style',
    explanation: 'Na wyższym poziomie warto zastąpić powtarzalne "very good" mocniejszym przymiotnikiem, np. "brilliant" lub "compelling".',
    minExaminer: 'high'
  },
  {
    regex: /\bdiscuss about\b/i,
    correction: 'discuss',
    category: 'collocation',
    explanation: 'Czasownik "discuss" nie przyjmuje przyimka "about" (np. "we discussed the project").'
  },
  {
    regex: /\bmore better\b/i,
    correction: 'much better',
    category: 'grammar',
    explanation: '"Better" to już stopień wyższy od "good", więc wzmacniamy go słowem "much", a nie "more".'
  }
];

export function analyzeSessionMessages(
  messages: ConversationMessage[],
  examinerLevel: ExaminerLevel,
  existingMistakes: SessionMistake[] = []
): {
  mistakes: SessionMistake[];
  avgWpm: number;
  avgConfidence: number;
  fluencyMarkersDetected: string[];
  overallScore: number;
  summary: string;
  hadSpeech: boolean;
} {
  const userMessages = messages.filter(m => m.role === 'user');
  const mistakes: SessionMistake[] = [...existingMistakes];

  // Scan user messages for pattern mistakes or inline corrections
  userMessages.forEach((msg, idx) => {
    if (msg.correction && msg.correction.original) {
      const alreadyExists = mistakes.some(
        m => m.original.toLowerCase() === msg.correction!.original.toLowerCase()
      );
      if (!alreadyExists) {
        mistakes.push({
          id: `m-corr-${idx}`,
          original: msg.correction.original,
          correction: msg.correction.natural,
          category: 'grammar',
          explanation: msg.correction.explanation,
          messageId: msg.id
        });
      }
    }

    for (const pattern of COMMON_PATTERNS) {
      if (pattern.minExaminer === 'high' && examinerLevel === 'low') continue;
      const match = msg.content.match(pattern.regex);
      if (match && match[0]) {
        const exists = mistakes.some(
          m => m.original.toLowerCase() === match[0].toLowerCase()
        );
        if (!exists) {
          mistakes.push({
            id: `m-pat-${idx}-${mistakes.length}`,
            original: match[0],
            correction: match[0].replace(pattern.regex, pattern.correction),
            category: pattern.category,
            explanation: pattern.explanation,
            messageId: msg.id
          });
        }
      }
    }
  });

  // Calculate WPM & Confidence strictly across actual spoken user utterances (never typed messages)
  const spokenMessages = userMessages.filter(
    m =>
      !m.isTypedInput &&
      ((typeof m.speakingDurationMs === 'number' && m.speakingDurationMs > 0) ||
        typeof m.speechConfidence === 'number')
  );
  const hadSpeech = spokenMessages.length > 0;
  const wpms = spokenMessages
    .map(m => m.wpm || calculateSpeakingRate(m.content, m.speakingDurationMs))
    .filter(v => v > 0);
  const avgWpm = wpms.length > 0
    ? Math.round(wpms.reduce((acc, v) => acc + v, 0) / wpms.length)
    : 0;

  const confidences = spokenMessages
    .filter(m => typeof m.speechConfidence === 'number')
    .map(m => Math.round(m.speechConfidence! * 100));
  const avgConfidence = confidences.length > 0
    ? Math.round(confidences.reduce((acc, v) => acc + v, 0) / confidences.length)
    : 0;

  // Detect Fluency Markers
  const allMarkers = new Set<string>();
  userMessages.forEach(m => {
    const markers = m.fluencyMarkers || detectFluencyMarkers(m.content);
    markers.forEach(mk => allMarkers.add(mk));
  });
  const fluencyMarkersDetected = Array.from(allMarkers);

  // Score calculation scaled by ExaminerLevel
  const config = EXAMINER_SCORING_CONFIG[examinerLevel || 'medium'];
  let score = config.baseScore;

  for (const m of mistakes) {
    score -= config.penaltyPerMistake[m.category] || 4;
  }

  // Fluency marker bonus
  if (fluencyMarkersDetected.length >= config.minFluencyMarkers) {
    score += 4;
  } else if (examinerLevel === 'high') {
    score -= 5;
  }

  // WPM range check ONLY when actual voice speech was recorded
  if (hadSpeech && avgWpm > 0 && avgWpm < config.targetWpmRange[0]) {
    score -= examinerLevel === 'high' ? 6 : 2;
  }

  const overallScore = Math.max(35, Math.min(100, Math.round(score)));

  const speechNotePl = hadSpeech
    ? `tempo ${avgWpm} słów/min, pewność STT ${avgConfidence}%`
    : 'brak nagrania głosu (sesja tekstowa — pominięto ocenę tempa i wymowy)';

  const summaryByExaminer: Record<ExaminerLevel, string> = {
    low: `W trybie łagodnym (Low) skupiliśmy się na swobodzie komunikacji (${speechNotePl}). Użyłeś ${fluencyMarkersDetected.length} naturalnych zwrotów łączących.`,
    medium: `Zbalansowana analiza CEFR: wykryto ${mistakes.length} obszarów do poprawy (${speechNotePl}).`,
    high: `Ocena Egzaminatora (High / IELTS-CAE): rygorystyczna weryfikacja kolokacji, gramatyki i rejestru (${speechNotePl}). Wynik ${overallScore}/100 (próg zdawalności: ${config.passThreshold} pkt).`
  };

  return {
    mistakes,
    avgWpm,
    avgConfidence,
    fluencyMarkersDetected,
    overallScore,
    summary: summaryByExaminer[examinerLevel],
    hadSpeech
  };
}

export interface OverusedWordUpgrade {
  basicWord: string;
  count: number;
  upgrades: Array<{
    phrase: string;
    translation: string;
    example: string;
    level: 'B1' | 'B2';
  }>;
}

export interface ExamCriterionScore {
  key: 'fluency' | 'lexical' | 'grammar' | 'pronunciation';
  labelPl: string;
  labelEn: string;
  score: number; // 0-100
  band: number;  // 4.0-9.0
  unavailable?: boolean;
}

export interface LexicalAndExamProfile {
  totalWords: number;
  uniqueWords: number;
  lexicalDiversityPercent: number;
  cefrDistribution: {
    A1: number;
    A2: number;
    B1: number;
    B2Plus: number;
  };
  overusedWords: OverusedWordUpgrade[];
  criteria: ExamCriterionScore[];
  overallBand: number;
  cefrEquivalent: string;
  hadSpeech: boolean;
}

const BASIC_CRUTCH_UPGRADES: Record<string, Array<{
  phrase: string;
  translation: string;
  example: string;
  level: 'B1' | 'B2';
}>> = {
  very: [
    {
      phrase: 'remarkably',
      translation: 'niezwykle / wyjątkowo',
      example: 'The new software is remarkably easy to use.',
      level: 'B2'
    },
    {
      phrase: 'particularly',
      translation: 'szczególnie / zwłaszcza',
      example: 'I am particularly interested in working on international projects.',
      level: 'B1'
    }
  ],
  good: [
    {
      phrase: 'beneficial',
      translation: 'korzystny / pożyteczny',
      example: 'Regular speaking practice is highly beneficial for your career.',
      level: 'B2'
    },
    {
      phrase: 'impressive',
      translation: 'imponujący / robiący wrażenie',
      example: 'We achieved impressive results during the last quarter.',
      level: 'B1'
    }
  ],
  nice: [
    {
      phrase: 'enjoyable',
      translation: 'przyjemny / dający radość',
      example: 'We had a really enjoyable conversation over coffee.',
      level: 'B1'
    },
    {
      phrase: 'delightful',
      translation: 'zachwycający / uroczy',
      example: 'It was a delightful evening at the seaside.',
      level: 'B2'
    }
  ],
  bad: [
    {
      phrase: 'disappointing',
      translation: 'rozczarowujący',
      example: 'To be honest, the service at the hotel was quite disappointing.',
      level: 'B1'
    },
    {
      phrase: 'counterproductive',
      translation: 'przynoszący odwrotny skutek',
      example: 'Working without breaks can quickly become counterproductive.',
      level: 'B2'
    }
  ],
  think: [
    {
      phrase: 'I reckon that',
      translation: 'sądzę / uważam, że',
      example: 'I reckon that remote work will remain popular for years.',
      level: 'B2'
    },
    {
      phrase: 'from my perspective',
      translation: 'z mojej perspektywy',
      example: 'From my perspective, clear communication is the top priority.',
      level: 'B1'
    }
  ],
  big: [
    {
      phrase: 'substantial',
      translation: 'znaczący / pokaźny',
      example: 'We made substantial progress on the project this week.',
      level: 'B2'
    },
    {
      phrase: 'significant',
      translation: 'istotny / ważny',
      example: 'There has been a significant change in our daily routine.',
      level: 'B1'
    }
  ],
  important: [
    {
      phrase: 'crucial',
      translation: 'kluczowy / niezwykle istotny',
      example: 'Consistency is crucial when you are learning a foreign language.',
      level: 'B2'
    },
    {
      phrase: 'essential',
      translation: 'niezbędny / zasadniczy',
      example: 'Good preparation is essential before a job interview.',
      level: 'B1'
    }
  ],
  thing: [
    {
      phrase: 'aspect',
      translation: 'aspekt / kwestia',
      example: 'The most challenging aspect of the job is time management.',
      level: 'B1'
    },
    {
      phrase: 'factor',
      translation: 'czynnik',
      example: 'Price was the decisive factor in our final decision.',
      level: 'B2'
    }
  ],
  like: [
    {
      phrase: 'I am keen on',
      translation: 'bardzo lubię / pasjonuję się',
      example: 'I am really keen on exploring new places on weekends.',
      level: 'B1'
    },
    {
      phrase: 'I genuinely appreciate',
      translation: 'szczerze doceniam / cenię',
      example: 'I genuinely appreciate constructive feedback from my team.',
      level: 'B2'
    }
  ]
};

const STOP_FUNCTION_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'i', 'you',
  'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his',
  'its', 'our', 'their', 'this', 'that', 'these', 'those', 'do', 'does', 'did', 'have',
  'has', 'had', 'will', 'would', 'can', 'could', 'so', 'not', 'no', 'yes'
]);

const B2_VOCAB_MARKERS = new Set([
  'however', 'furthermore', 'nevertheless', 'consequently', 'significantly', 'substantial',
  'beneficial', 'crucial', 'essential', 'perspective', 'experience', 'opportunity',
  'challenge', 'challenging', 'environment', 'especially', 'particularly', 'definitely',
  'fortunately', 'unfortunately', 'eventually', 'apparently', 'obviously', 'honestly',
  'responsibility', 'collaborate', 'efficiency', 'productive', 'improvement', 'accomplish',
  'negotiate', 'compromise', 'overwhelmed', 'fascinating', 'impressive', 'consider',
  'appreciate', 'recommend', 'alternative', 'requirement'
]);

function scoreToIeltsBand(score: number): number {
  if (score >= 92) return 8.5;
  if (score >= 86) return 8.0;
  if (score >= 80) return 7.5;
  if (score >= 74) return 7.0;
  if (score >= 67) return 6.5;
  if (score >= 60) return 6.0;
  if (score >= 52) return 5.5;
  if (score >= 45) return 5.0;
  return 4.5;
}

export function analyzeLexicalAndExamProfile(
  messages: ConversationMessage[],
  mistakes: SessionMistake[],
  avgWpm: number,
  avgConfidence: number,
  fluencyMarkersDetected: string[],
  overallScore: number
): LexicalAndExamProfile {
  const userMessages = messages.filter(m => m.role === 'user' && !m.isError);
  const fullText = userMessages.map(m => m.content).join(' ');
  const rawTokens = fullText
    .toLowerCase()
    .replace(/[^a-z'\s]/g, ' ')
    .split(/\s+/)
    .map(w => w.replace(/^'+|'+$/g, ''))
    .filter(w => w.length >= 2);

  const totalWords = rawTokens.length;
  const uniqueSet = new Set(rawTokens);
  const uniqueWords = uniqueSet.size;

  const lexicalDiversityPercent =
    totalWords > 0
      ? Math.min(100, Math.round((uniqueWords / Math.max(1, Math.min(totalWords, 120))) * 100))
      : 0;

  // Count word frequencies and classify into CEFR lexical tiers
  const wordCounts = new Map<string, number>();
  let a1Count = 0;
  let a2Count = 0;
  let b1Count = 0;
  let b2Count = 0;

  for (const word of rawTokens) {
    wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
    if (STOP_FUNCTION_WORDS.has(word) || word.length <= 3) {
      a1Count++;
    } else if (B2_VOCAB_MARKERS.has(word) || word.length >= 9) {
      b2Count++;
    } else if (word.length >= 7) {
      b1Count++;
    } else {
      a2Count++;
    }
  }

  const denom = Math.max(1, a1Count + a2Count + b1Count + b2Count);
  const a1Pct = Math.round((a1Count / denom) * 100);
  const a2Pct = Math.round((a2Count / denom) * 100);
  const b1Pct = Math.round((b1Count / denom) * 100);
  const b2PlusPct = Math.max(0, 100 - a1Pct - a2Pct - b1Pct);

  // Detect overused A1 crutch words (used >= 2 times)
  const overusedWords: OverusedWordUpgrade[] = [];
  for (const [basicWord, upgrades] of Object.entries(BASIC_CRUTCH_UPGRADES)) {
    const count = wordCounts.get(basicWord) || 0;
    if (count >= 2) {
      overusedWords.push({
        basicWord,
        count,
        upgrades
      });
    }
  }
  overusedWords.sort((a, b) => b.count - a.count);

  // If no word was repeated >= 2 times, still offer 1-2 smart B1/B2 upgrades for any basic word used at least once
  if (overusedWords.length === 0) {
    for (const [basicWord, upgrades] of Object.entries(BASIC_CRUTCH_UPGRADES)) {
      const count = wordCounts.get(basicWord) || 0;
      if (count >= 1) {
        overusedWords.push({ basicWord, count, upgrades });
        if (overusedWords.length >= 2) break;
      }
    }
  }

  // 4-Criteria Official Exam Breakdown (Fluency, Lexical, Grammar, Pronunciation)
  // Gate WPM / Pronunciation / Band strictly on actual spoken audio (`hadSpeech`)
  const hasVoiceMessages = userMessages.some(
    m =>
      !m.isTypedInput &&
      ((typeof m.speakingDurationMs === 'number' && m.speakingDurationMs > 0) ||
        typeof m.speechConfidence === 'number')
  );
  const hadSpeech = hasVoiceMessages || avgWpm > 0 || avgConfidence > 0;

  const wpmBase = hadSpeech
    ? avgWpm >= 95 && avgWpm <= 165
      ? 86
      : avgWpm >= 75
      ? 74
      : avgWpm > 0
      ? 64
      : 68
    : 0;
  const fluencyScore = hadSpeech
    ? Math.min(98, Math.max(45, wpmBase + Math.min(12, fluencyMarkersDetected.length * 4)))
    : 0;

  const lexicalScore = totalWords > 0
    ? Math.min(
        98,
        Math.max(
          45,
          Math.round(58 + (b1Pct + b2PlusPct * 1.6) * 0.65 + Math.min(12, uniqueWords * 0.22))
        )
      )
    : 0;

  const grammarMistakesCount = mistakes.filter(m => m.category === 'grammar' || m.category === 'collocation').length;
  const grammarScore = totalWords > 0
    ? Math.min(98, Math.max(42, Math.round(90 - grammarMistakesCount * 6.5)))
    : 0;

  const pronunciationScore =
    hadSpeech && avgConfidence > 0
      ? Math.min(98, Math.max(45, avgConfidence))
      : 0;

  const criteria: ExamCriterionScore[] = [
    {
      key: 'fluency',
      labelPl: 'Płynność i Spójność (Fluency & Coherence)',
      labelEn: 'Fluency & Coherence',
      score: fluencyScore,
      band: hadSpeech ? scoreToIeltsBand(fluencyScore) : 0,
      unavailable: !hadSpeech
    },
    {
      key: 'lexical',
      labelPl: 'Bogactwo Słownictwa (Lexical Resource)',
      labelEn: 'Lexical Resource',
      score: lexicalScore,
      band: totalWords > 0 ? scoreToIeltsBand(lexicalScore) : 0,
      unavailable: totalWords === 0
    },
    {
      key: 'grammar',
      labelPl: 'Zakres i Poprawność Gramatyczna (Grammar)',
      labelEn: 'Grammatical Range & Accuracy',
      score: grammarScore,
      band: totalWords > 0 ? scoreToIeltsBand(grammarScore) : 0,
      unavailable: totalWords === 0
    },
    {
      key: 'pronunciation',
      labelPl: 'Wymowa i Wyraźność (Pronunciation & Clarity)',
      labelEn: 'Pronunciation & Clarity',
      score: pronunciationScore,
      band: hadSpeech && avgConfidence > 0 ? scoreToIeltsBand(pronunciationScore) : 0,
      unavailable: !hadSpeech || avgConfidence <= 0
    }
  ];

  const scorableCriteria = criteria.filter(c => !c.unavailable && c.band > 0);
  const avgBandRaw = scorableCriteria.length > 0
    ? scorableCriteria.reduce((acc, c) => acc + c.band, 0) / scorableCriteria.length
    : 0;
  const overallBand = Math.round(avgBandRaw * 2) / 2;

  const cefrEquivalent =
    !hadSpeech && scorableCriteria.length === 0
      ? 'Brak danych'
      : !hadSpeech
      ? 'Tekst (bez mowy)'
      : overallBand >= 7.5
      ? 'C1 (Advanced)'
      : overallBand >= 6.0
      ? 'B2 (Upper-Intermediate)'
      : overallBand >= 5.0
      ? 'B1 (Intermediate)'
      : 'A2 (Elementary)';

  return {
    totalWords,
    uniqueWords,
    lexicalDiversityPercent,
    cefrDistribution: {
      A1: a1Pct,
      A2: a2Pct,
      B1: b1Pct,
      B2Plus: b2PlusPct
    },
    overusedWords: overusedWords.slice(0, 4),
    criteria,
    overallBand,
    cefrEquivalent,
    hadSpeech
  };
}

