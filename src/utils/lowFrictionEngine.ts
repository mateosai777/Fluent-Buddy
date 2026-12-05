import { EnglishLevel, PhraseItem } from '../types';
import { matchesActivePhraseLevel } from '../data';
import { isPhraseDueToday, getTodayDateKey } from './storage';
import type { BuddyMemory } from '../types/buddy';

export interface PatternVariantItem {
  english: string;
  polish: string;
  slotHighlight: string;
}

export interface PhrasePatternMatrix {
  corePatternEn: string;
  corePatternPl: string;
  variants: [PatternVariantItem, PatternVariantItem, PatternVariantItem];
}

export interface PhraseMemoryHook {
  chunking: string;
  mentalImagePl: string;
  mentalImageEn: string;
  polishTrapWrong: string;
  polishTrapRight: string;
  polishTrapExplanationPl: string;
  polishTrapExplanationEn: string;
  miniDialogue: {
    speakerA: string;
    speakerB: string;
  };
}

interface PatternRule {
  match: RegExp;
  coreEn: string;
  corePl: string;
  variants: [PatternVariantItem, PatternVariantItem, PatternVariantItem];
}

const PATTERN_RULES: PatternRule[] = [
  {
    match: /^i'm looking forward to\b|^i am looking forward to\b/i,
    coreEn: "I'm looking forward to + [noun / -ing]",
    corePl: 'Nie mogę się doczekać + [rzeczownik / czasownik z -ing]',
    variants: [
      {
        english: "I'm looking forward to the weekend.",
        polish: 'Nie mogę się doczekać weekendu.',
        slotHighlight: 'the weekend'
      },
      {
        english: "I'm looking forward to working with you.",
        polish: 'Nie mogę się doczekać współpracy z Tobą.',
        slotHighlight: 'working with you'
      },
      {
        english: "I'm looking forward to hearing from you.",
        polish: 'Nie mogę się doczekać wieści od Ciebie.',
        slotHighlight: 'hearing from you'
      }
    ]
  },
  {
    match: /^could you\b|^can you\b/i,
    coreEn: 'Could you + [verb] + please?',
    corePl: 'Czy mógłbyś / mogłabyś + [czynność]?',
    variants: [
      {
        english: 'Could you repeat that, please?',
        polish: 'Czy mógłbyś to powtórzyć?',
        slotHighlight: 'repeat that'
      },
      {
        english: 'Could you send me the details?',
        polish: 'Czy mógłbyś przesłać mi szczegóły?',
        slotHighlight: 'send me the details'
      },
      {
        english: 'Could you give me a second?',
        polish: 'Czy mógłbyś dać mi sekundę?',
        slotHighlight: 'give me a second'
      }
    ]
  },
  {
    match: /^i'd like to\b|^i would like to\b/i,
    coreEn: "I'd like to + [verb]",
    corePl: 'Chciałbym / Chciałabym + [bezokolicznik]',
    variants: [
      {
        english: "I'd like to book a table for two.",
        polish: 'Chciałbym zarezerwować stolik dla dwóch osób.',
        slotHighlight: 'book a table for two'
      },
      {
        english: "I'd like to pay by card.",
        polish: 'Chciałbym zapłacić kartą.',
        slotHighlight: 'pay by card'
      },
      {
        english: "I'd like to ask a quick question.",
        polish: 'Chciałbym zadać szybkie pytanie.',
        slotHighlight: 'ask a quick question'
      }
    ]
  },
  {
    match: /^would you mind\b|^do you mind\b/i,
    coreEn: 'Would you mind + [verb-ing] / if I...?',
    corePl: 'Czy miałbyś coś przeciwko + [-ing / jeśli ja...]?',
    variants: [
      {
        english: 'Would you mind opening the window?',
        polish: 'Czy miałbyś coś przeciwko otwarciu okna?',
        slotHighlight: 'opening the window'
      },
      {
        english: 'Would you mind waiting a few minutes?',
        polish: 'Czy miałbyś coś przeciwko poczekaniu kilku minut?',
        slotHighlight: 'waiting a few minutes'
      },
      {
        english: 'Would you mind if I joined you?',
        polish: 'Czy miałbyś coś przeciwko, gdybym dołączył?',
        slotHighlight: 'if I joined you'
      }
    ]
  },
  {
    match: /^let's\b|^let us\b/i,
    coreEn: "Let's + [base verb]",
    corePl: 'Zróbmy to / Niech my + [czasownik podstawowy]',
    variants: [
      {
        english: "Let's stay in touch.",
        polish: 'Bądźmy w kontakcie.',
        slotHighlight: 'stay in touch'
      },
      {
        english: "Let's grab a coffee tomorrow.",
        polish: 'Wyskoczmy jutro na kawę.',
        slotHighlight: 'grab a coffee tomorrow'
      },
      {
        english: "Let's get straight to the point.",
        polish: 'Przejdźmy od razu do sedna.',
        slotHighlight: 'get straight to the point'
      }
    ]
  },
  {
    match: /^i'm not sure\b|^i am not sure\b/i,
    coreEn: "I'm not sure + [if / what / how...]",
    corePl: 'Nie jestem pewien + [czy / co / jak...]',
    variants: [
      {
        english: "I'm not sure if that will work.",
        polish: 'Nie jestem pewien, czy to zadziała.',
        slotHighlight: 'if that will work'
      },
      {
        english: "I'm not sure what to do next.",
        polish: 'Nie jestem pewien, co zrobić dalej.',
        slotHighlight: 'what to do next'
      },
      {
        english: "I'm not sure how long it will take.",
        polish: 'Nie jestem pewien, ile to potrwa.',
        slotHighlight: 'how long it will take'
      }
    ]
  },
  {
    match: /^i need to\b|^i have to\b/i,
    coreEn: 'I need to + [verb]',
    corePl: 'Muszę / Potrzebuję + [czynność]',
    variants: [
      {
        english: 'I need to think about it.',
        polish: 'Muszę to przemyśleć.',
        slotHighlight: 'think about it'
      },
      {
        english: 'I need to get some fresh air.',
        polish: 'Muszę zaczerpnąć świeżego powietrza.',
        slotHighlight: 'get some fresh air'
      },
      {
        english: 'I need to recharge my batteries.',
        polish: 'Muszę naładować baterie.',
        slotHighlight: 'recharge my batteries'
      }
    ]
  },
  {
    match: /^how much\b|^how many\b|^how long\b/i,
    coreEn: 'How [much / long / far] + [question]?',
    corePl: 'Ile [kosztuje / trwa / jak daleko] + [pytanie]?',
    variants: [
      {
        english: 'How much does it cost altogether?',
        polish: 'Ile to kosztuje w sumie?',
        slotHighlight: 'much does it cost'
      },
      {
        english: 'How long does it take to get there?',
        polish: 'Ile czasu zajmuje dotarcie tam?',
        slotHighlight: 'long does it take'
      },
      {
        english: 'How far is it from the station?',
        polish: 'Jak daleko jest to od stacji?',
        slotHighlight: 'far is it'
      }
    ]
  },
  {
    match: /^it depends\b|^that depends\b/i,
    coreEn: 'It depends on + [noun / wh-clause]',
    corePl: 'To zależy od + [czegoś / kogoś]',
    variants: [
      {
        english: 'It depends on the weather.',
        polish: 'To zależy od pogody.',
        slotHighlight: 'the weather'
      },
      {
        english: 'It depends on the budget.',
        polish: 'To zależy od budżetu.',
        slotHighlight: 'the budget'
      },
      {
        english: 'It depends on what you prefer.',
        polish: 'To zależy od tego, co wolisz.',
        slotHighlight: 'what you prefer'
      }
    ]
  },
  {
    match: /^what do you think\b|^how do you feel\b/i,
    coreEn: 'What do you think about + [topic / -ing]?',
    corePl: 'Co sądzisz o + [temat / -ing]?',
    variants: [
      {
        english: 'What do you think about this idea?',
        polish: 'Co sądzisz o tym pomyśle?',
        slotHighlight: 'this idea'
      },
      {
        english: 'What do you think about starting earlier?',
        polish: 'Co sądzisz o tym, żeby zacząć wcześniej?',
        slotHighlight: 'starting earlier'
      },
      {
        english: 'What do you think about the new plan?',
        polish: 'Co sądzisz o nowym planie?',
        slotHighlight: 'the new plan'
      }
    ]
  }
];

const PATTERN_CACHE = new Map<string, PhrasePatternMatrix>();
const HOOK_CACHE = new Map<string, PhraseMemoryHook>();

const SHORT_CHUNK_FRAME_SETS: Array<
  Array<{
    buildEn: (chunk: string, lowerChunk: string) => string;
    buildPl: (pl: string) => string;
    highlight: (chunk: string) => string;
  }>
> = [
  [
    {
      buildEn: chunk => `${chunk}.`,
      buildPl: pl => pl,
      highlight: chunk => chunk
    },
    {
      buildEn: (_c, lower) => `To be honest, ${lower}.`,
      buildPl: pl => `Szczerze mówiąc — ${pl.toLowerCase()}`,
      highlight: () => 'To be honest'
    },
    {
      buildEn: (_c, lower) => `Actually, ${lower} right now.`,
      buildPl: pl => `Tak naprawdę — ${pl.toLowerCase()} właśnie teraz.`,
      highlight: () => 'right now'
    }
  ],
  [
    {
      buildEn: (_c, lower) => `In my opinion, ${lower}.`,
      buildPl: pl => `Moim zdaniem — ${pl.toLowerCase()}`,
      highlight: () => 'In my opinion'
    },
    {
      buildEn: (_c, lower) => `Most of the time, ${lower}.`,
      buildPl: pl => `Przez większość czasu — ${pl.toLowerCase()}`,
      highlight: () => 'Most of the time'
    },
    {
      buildEn: (_c, lower) => `Believe me, ${lower}.`,
      buildPl: pl => `Uwierz mi — ${pl.toLowerCase()}`,
      highlight: () => 'Believe me'
    }
  ],
  [
    {
      buildEn: (_c, lower) => `As far as I know, ${lower}.`,
      buildPl: pl => `O ile wiem — ${pl.toLowerCase()}`,
      highlight: () => 'As far as I know'
    },
    {
      buildEn: (_c, lower) => `At the end of the day, ${lower}.`,
      buildPl: pl => `Koniec końców — ${pl.toLowerCase()}`,
      highlight: () => 'At the end of the day'
    },
    {
      buildEn: (_c, lower) => `From my perspective, ${lower}.`,
      buildPl: pl => `Z mojej perspektywy — ${pl.toLowerCase()}`,
      highlight: () => 'From my perspective'
    }
  ]
];

/**
 * Pillar 2: Generates 3 rapid pattern variants ("Metoda Klocków Lego") for any phrase in 0ms (memoized).
 * Supports variantSetIndex (0, 1, 2) for instant 0ms switching between Lego sets without network delay.
 */
export function getPatternVariantsForPhrase(
  item: PhraseItem,
  variantSetIndex: number = 0
): PhrasePatternMatrix {
  const normalizedSet = ((variantSetIndex % 3) + 3) % 3;
  const cacheKey = `${item.id}:${item.phrase}:${normalizedSet}`;
  const cached = PATTERN_CACHE.get(cacheKey);
  if (cached) return cached;

  const clean = item.phrase.trim();

  if (normalizedSet === 0) {
    for (const rule of PATTERN_RULES) {
      if (rule.match.test(clean)) {
        const result: PhrasePatternMatrix = {
          corePatternEn: rule.coreEn,
          corePatternPl: rule.corePl,
          variants: rule.variants
        };
        PATTERN_CACHE.set(cacheKey, result);
        return result;
      }
    }
  }

  // Dynamic Pattern Matrix builder for any phrase
  const words = clean.replace(/[.!?]+$/, '').split(/\s+/);
  const punctuation = clean.endsWith('?') ? '?' : '.';

  if (words.length >= 4) {
    const prefixLen = Math.min(3, Math.max(2, Math.floor(words.length * 0.6)));
    const coreWords = words.slice(0, prefixLen).join(' ');
    const originalTail = words.slice(prefixLen).join(' ');

    const tailPools: Array<Array<{ enTail: string; plSuffix: string }>> = [
      [
        { enTail: 'right now', plSuffix: '(w tej chwili)' },
        { enTail: 'later today', plSuffix: '(później dzisiaj)' },
        { enTail: 'with the team', plSuffix: '(z zespołem)' }
      ],
      [
        { enTail: 'as soon as possible', plSuffix: '(tak szybko jak to możliwe)' },
        { enTail: 'before the meeting', plSuffix: '(przed spotkaniem)' },
        { enTail: 'without any stress', plSuffix: '(bez żadnego stresu)' }
      ],
      [
        { enTail: 'this weekend', plSuffix: '(w ten weekend)' },
        { enTail: 'in this situation', plSuffix: '(w tej sytuacji)' },
        { enTail: 'step by step', plSuffix: '(krok po kroku)' }
      ]
    ];

    const pool = tailPools[normalizedSet];
    const baseClean = clean.replace(/[.!?]+$/, '');
    const basePl = item.translation.replace(/[.!?]+$/, '');

    const result: PhrasePatternMatrix = {
      corePatternEn: `${coreWords} + [...]`,
      corePatternPl: `Rdzeń zwrotu: "${item.translation}" (Zestaw #${normalizedSet + 1})`,
      variants:
        normalizedSet === 0
          ? [
              {
                english: clean,
                polish: item.translation,
                slotHighlight: originalTail
              },
              {
                english: `${baseClean} ${pool[0].enTail}${punctuation}`,
                polish: `${basePl} ${pool[0].plSuffix}${punctuation}`,
                slotHighlight: pool[0].enTail
              },
              {
                english: item.example || `${baseClean} ${pool[1].enTail}${punctuation}`,
                polish: `W pełnym zdaniu: ${item.translation}`,
                slotHighlight: baseClean
              }
            ]
          : [
              {
                english: `${baseClean} ${pool[0].enTail}${punctuation}`,
                polish: `${basePl} ${pool[0].plSuffix}${punctuation}`,
                slotHighlight: pool[0].enTail
              },
              {
                english: `${baseClean} ${pool[1].enTail}${punctuation}`,
                polish: `${basePl} ${pool[1].plSuffix}${punctuation}`,
                slotHighlight: pool[1].enTail
              },
              {
                english: `${baseClean} ${pool[2].enTail}${punctuation}`,
                polish: `${basePl} ${pool[2].plSuffix}${punctuation}`,
                slotHighlight: pool[2].enTail
              }
            ]
    };

    PATTERN_CACHE.set(cacheKey, result);
    return result;
  }

  // Short expression / idiom (1-3 words): embed the core chunk into 3 natural conversational frames
  const coreChunk = clean.replace(/[.!?]+$/, '');
  const lowerChunk = coreChunk.charAt(0).toLowerCase() + coreChunk.slice(1);
  const frameSet = SHORT_CHUNK_FRAME_SETS[normalizedSet];

  const result: PhrasePatternMatrix = {
    corePatternEn: `[Frame] + "${coreChunk}"`,
    corePatternPl: `Osadzenie zwrotu "${item.translation}" w 3 gotowych zdaniach (Zestaw #${normalizedSet + 1})`,
    variants: [
      {
        english: frameSet[0].buildEn(coreChunk, lowerChunk),
        polish: frameSet[0].buildPl(item.translation),
        slotHighlight: frameSet[0].highlight(coreChunk)
      },
      {
        english: frameSet[1].buildEn(coreChunk, lowerChunk),
        polish: frameSet[1].buildPl(item.translation),
        slotHighlight: frameSet[1].highlight(coreChunk)
      },
      {
        english:
          normalizedSet === 0 && item.example
            ? item.example
            : frameSet[2].buildEn(coreChunk, lowerChunk),
        polish:
          normalizedSet === 0 && item.example
            ? `W kontekście: "${item.example}"`
            : frameSet[2].buildPl(item.translation),
        slotHighlight: frameSet[2].highlight(coreChunk)
      }
    ]
  };

  PATTERN_CACHE.set(cacheKey, result);
  return result;
}

/**
 * Pillar 6: Generates an instant Memory Hook, Breath Chunking, and "Pułapka Polaka" (Polish Native Trap) for any phrase.
 */
export function getMemoryHookForPhrase(item: PhraseItem): PhraseMemoryHook {
  const cacheKey = `${item.id}:${item.phrase}`;
  const cached = HOOK_CACHE.get(cacheKey);
  if (cached) return cached;
  const clean = item.phrase.trim();
  const lower = clean.toLowerCase();
  const words = clean.split(/\s+/);

  // 1. Breath Chunking (groups of 2-3 words for effortless rhythm)
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 3) {
    chunks.push(words.slice(i, i + 3).join(' '));
  }
  const chunking = chunks.map(c => `[${c}]`).join(' · ');

  // 2. Detect specific Polish traps (prepositions, auxiliaries, false friends, word-for-word calques)
  let polishTrapWrong = `Dosłowne tłumaczenie słowo w słowo z: "${item.translation}"`;
  let polishTrapRight = clean;
  let polishTrapExplanationPl =
    'Nie tłumacz pojedynczych słów z polskiego — wypowiedz cały zwrot jako jeden gotowy blok dźwiękowy.';
  let polishTrapExplanationEn =
    'Avoid word-for-word translation from Polish — speak the entire expression as a single rhythm chunk.';

  if (lower.includes('depend on') || lower.includes('depends on')) {
    polishTrapWrong = '❌ It depends from...';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Polacy mówią "zależy OD" (from), ale po angielsku czasownik "depend" ZAWSZE łączy się z "ON" (jakby coś wisiało NA czymś).';
    polishTrapExplanationEn =
      'Polish speakers often say "depend from", whereas English strictly requires "depend ON".';
  } else if (lower.includes('looking forward to')) {
    polishTrapWrong = '❌ I cannot wait to see / I look forward to see...';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po "looking forward to" słówko "to" jest przyimkiem, więc kolejny czasownik ma końcówkę "-ING" (np. seeing, hearing).';
    polishTrapExplanationEn =
      'In "looking forward to", "to" is a preposition, so any verb after it takes the "-ING" form.';
  } else if (lower.includes('agree')) {
    polishTrapWrong = '❌ I am agree with you.';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'W polskim mówimy "jestem zgodny", ale w angielskim "agree" to zwykły czasownik — nigdy nie dodawaj przed nim "am / is / are"!';
    polishTrapExplanationEn =
      '"Agree" is an action verb in English, so never put "am/is/are" before it.';
  } else if (lower.includes('make sense') || lower.includes('makes sense')) {
    polishTrapWrong = '❌ It has sense.';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po polsku coś "MA sens" (has), ale po angielsku coś "TWORZY sens" (MAKES sense).';
    polishTrapExplanationEn =
      'Polish says "has sense", while English always uses "MAKES sense".';
  } else if (lower.includes('take a photo') || lower.includes('take a picture') || lower.includes('take a break')) {
    polishTrapWrong = '❌ Make a photo / Make a break';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'W angielskim zdjęcia i przerwy się "BIERZE" (TAKE a photo / TAKE a break), a nie "robi" (make).';
    polishTrapExplanationEn =
      'In English you "TAKE" a photo or break, never "make" one.';
  } else if (lower.includes('in charge of') || lower.includes('responsible for')) {
    polishTrapWrong = '❌ Responsible of / In charge for';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Zapamiętaj parę przyimków: "responsible FOR" (za coś), ale "in charge OF" (szef czegoś).';
    polishTrapExplanationEn =
      'Keep the prepositions distinct: "responsible FOR" vs. "in charge OF".';
  } else if (lower.includes("i'd like") || lower.includes('would like') || lower.includes('could you')) {
    polishTrapWrong = '❌ I want... / Give me...';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Bezpośrednie "I want" lub rozkaz w języku angielskim brzmi szorstko. Konstrukcja z "I\'d like / Could you" od razu brzmi uprzejmie i naturalnie.';
    polishTrapExplanationEn =
      'Direct "I want" sounds blunt in English; "I\'d like / Could you" instantly sounds polite and native.';
  } else if (lower.includes('on the other hand') || lower.includes('by the way') || lower.includes('at the end of the day')) {
    polishTrapWrong = '❌ On second side / Swoją drogą (kalkowane)';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'To stały łącznik konwersacyjny (Fluency Marker) — daje Ci 2 sekundy na zebranie myśli bez mówienia "yyy...".';
    polishTrapExplanationEn =
      'This is a native fluency connector that buys you thinking time while sounding effortless.';
  }

  const mentalImagePl = `Wyobraź sobie konkretną scenę (${item.context.toLowerCase()}): zamiast składać słowa, wypowiadasz na jednym wydechu rytm: ${chunking} → "${item.translation}".`;
  const mentalImageEn = `Picture the exact situation (${item.context}): speak it in one smooth breath rhythm: ${chunking}.`;

  const result: PhraseMemoryHook = {
    chunking,
    mentalImagePl,
    mentalImageEn,
    polishTrapWrong,
    polishTrapRight,
    polishTrapExplanationPl,
    polishTrapExplanationEn,
    miniDialogue: {
      speakerA: item.context,
      speakerB: item.example || clean
    }
  };
  HOOK_CACHE.set(cacheKey, result);
  return result;
}

/**
 * Pillar 4: Selects the 3 best phrases for today's Pre-Chat Priming Mission with AI Buddy.
 */
export function selectPreChatPrimingPhrases(
  phrases: PhraseItem[],
  activeLevel: EnglishLevel,
  buddyMemory?: BuddyMemory
): PhraseItem[] {
  const todayKey = getTodayDateKey();
  const picked: PhraseItem[] = [];
  const usedIds = new Set<string>();

  // 1. Prioritize recent recovered words PL->EN from chat
  if (buddyMemory?.wordReplacements && buddyMemory.wordReplacements.length > 0) {
    const recentRecovery = [...buddyMemory.wordReplacements].reverse();
    for (const rw of recentRecovery) {
      if (picked.length >= 2) break;
      const match = phrases.find(
        p => p.phrase.trim().toLowerCase() === rw.englishWord.trim().toLowerCase()
      );
      if (match && !usedIds.has(match.id)) {
        picked.push(match);
        usedIds.add(match.id);
      }
    }
  }

  // 2. Fill remaining up to 3 from SRS Due Today at user's active CEFR level
  const levelDue = phrases.filter(
    p =>
      !usedIds.has(p.id) &&
      matchesActivePhraseLevel(p, activeLevel) &&
      isPhraseDueToday(p, todayKey) &&
      p.status !== 'Mastered'
  );

  for (const p of levelDue) {
    if (picked.length >= 3) break;
    picked.push(p);
    usedIds.add(p.id);
  }

  // 3. Fallback to any unmastered phrases at user's level
  if (picked.length < 3) {
    const unmastered = phrases.filter(
      p => !usedIds.has(p.id) && matchesActivePhraseLevel(p, activeLevel) && p.status !== 'Mastered'
    );
    for (const p of unmastered) {
      if (picked.length >= 3) break;
      picked.push(p);
      usedIds.add(p.id);
    }
  }

  // 4. Final fallback
  for (const p of phrases) {
    if (picked.length >= 3) break;
    if (!usedIds.has(p.id)) {
      picked.push(p);
      usedIds.add(p.id);
    }
  }

  return picked.slice(0, 3);
}

/**
 * Pillar 5: Selects the 5 highest-impact phrases for the 1-Click "Espresso 90s" session on Dashboard.
 * Composition: up to 2 recent chat mistakes/recovered words + 2 SRS due today + 1 Daily Phrase.
 */
export function selectEspresso90sPhrases(
  phrases: PhraseItem[],
  activeLevel: EnglishLevel,
  dailyPhrase: PhraseItem,
  buddyMemory?: BuddyMemory
): PhraseItem[] {
  const todayKey = getTodayDateKey();
  const picked: PhraseItem[] = [];
  const usedIds = new Set<string>();

  const addUnique = (p: PhraseItem | undefined) => {
    if (!p || usedIds.has(p.id) || picked.length >= 5) return;
    picked.push(p);
    usedIds.add(p.id);
  };

  // 1. Always include today's Daily Phrase first
  addUnique(dailyPhrase);

  // 2. Up to 2 recent Gentle Word Recovery phrases from user's conversations
  const recoveryPhrases = phrases.filter(
    p => p.id.startsWith('recovery-') || p.id.startsWith('chat-') || p.id.startsWith('report-')
  );
  for (const rp of recoveryPhrases) {
    if (picked.length >= 3) break;
    addUnique(rp);
  }

  if (picked.length < 3 && buddyMemory?.wordReplacements) {
    for (const rw of [...buddyMemory.wordReplacements].reverse()) {
      if (picked.length >= 3) break;
      const found = phrases.find(
        p => p.phrase.trim().toLowerCase() === rw.englishWord.trim().toLowerCase()
      );
      addUnique(found);
    }
  }

  // 3. Fill up to 5 with SRS Due Today phrases for the active level
  const dueLevel = phrases.filter(
    p =>
      !usedIds.has(p.id) &&
      matchesActivePhraseLevel(p, activeLevel) &&
      isPhraseDueToday(p, todayKey) &&
      p.status !== 'Mastered'
  );
  for (const dp of dueLevel) {
    if (picked.length >= 5) break;
    addUnique(dp);
  }

  // 4. Fallback to any active-level phrases
  const levelPool = phrases.filter(p => !usedIds.has(p.id) && matchesActivePhraseLevel(p, activeLevel));
  for (const lp of levelPool) {
    if (picked.length >= 5) break;
    addUnique(lp);
  }

  return picked.slice(0, 5);
}
