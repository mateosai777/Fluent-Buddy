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

function toLowerStart(str: string): string {
  if (!str) return str;
  if (/^I(\s|['’]|$)/.test(str)) return str;
  return str.charAt(0).toLowerCase() + str.slice(1);
}

function toLowerStartPl(str: string): string {
  if (!str) return str;
  return str.charAt(0).toLowerCase() + str.slice(1);
}

const FRAGMENT_OR_IDIOM_OVERRIDES: Record<
  string,
  {
    coreEn: string;
    corePl: string;
    sets: [
      [PatternVariantItem, PatternVariantItem, PatternVariantItem],
      [PatternVariantItem, PatternVariantItem, PatternVariantItem],
      [PatternVariantItem, PatternVariantItem, PatternVariantItem]
    ];
  }
> = {
  a1_20: {
    coreEn: 'My name is + [name]',
    corePl: 'Nazywam się + [imię]',
    sets: [
      [
        { english: 'My name is Anna.', polish: 'Nazywam się Anna.', slotHighlight: 'Anna' },
        { english: 'My name is Mark.', polish: 'Nazywam się Marek.', slotHighlight: 'Mark' },
        { english: 'Hello, my name is John.', polish: 'Cześć, nazywam się Jan.', slotHighlight: 'John' }
      ],
      [
        { english: 'Hi, my name is Kate.', polish: 'Cześć, nazywam się Kasia.', slotHighlight: 'Kate' },
        { english: 'My name is Tom, nice to meet you.', polish: 'Nazywam się Tomek, miło Cię poznać.', slotHighlight: 'Tom' },
        { english: 'Good morning, my name is Peter.', polish: 'Dzień dobry, nazywam się Piotr.', slotHighlight: 'Peter' }
      ],
      [
        { english: 'My name is Alex and I work here.', polish: 'Nazywam się Alex i tu pracuję.', slotHighlight: 'Alex' },
        { english: 'Excuse me, my name is Sara.', polish: 'Przepraszam, nazywam się Sara.', slotHighlight: 'Sara' },
        { english: 'My name is David, from Poland.', polish: 'Nazywam się Dawid, z Polski.', slotHighlight: 'David' }
      ]
    ]
  },
  b1_12: {
    coreEn: 'On the one hand [A], on the other hand [B]',
    corePl: 'Z jednej strony [A], z drugiej strony [B]',
    sets: [
      [
        { english: "On the one hand it's cheap, on the other hand it's poor quality.", polish: 'Z jednej strony to tanie, z drugiej słabej jakości.', slotHighlight: 'poor quality' },
        { english: "On the one hand it's fast, on the other hand it's risky.", polish: 'Z jednej strony to szybkie, z drugiej ryzykowne.', slotHighlight: "it's risky" },
        { english: "On the one hand I want to go, on the other hand I'm tired.", polish: 'Z jednej strony chcę iść, z drugiej jestem zmęczony.', slotHighlight: "I'm tired" }
      ],
      [
        { english: 'On the one hand we save money, on the other hand we lose time.', polish: 'Z jednej strony oszczędzamy, z drugiej tracimy czas.', slotHighlight: 'we lose time' },
        { english: "On the one hand it's flexible, on the other hand it's demanding.", polish: 'Z jednej strony to elastyczne, z drugiej wymagające.', slotHighlight: "it's demanding" },
        { english: 'On the one hand it looks easy, on the other hand it takes effort.', polish: 'Z jednej strony wygląda łatwo, z drugiej wymaga wysiłku.', slotHighlight: 'takes effort' }
      ],
      [
        { english: 'On the one hand I agree, on the other hand I have doubts.', polish: 'Z jednej strony się zgadzam, z drugiej mam wątpliwości.', slotHighlight: 'have doubts' },
        { english: 'On the one hand the price is fair, on the other hand delivery is slow.', polish: 'Z jednej strony cena jest dobra, z drugiej dostawa jest wolna.', slotHighlight: 'delivery is slow' },
        { english: "On the one hand it's exciting, on the other hand it's stressful.", polish: 'Z jednej strony to ekscytujące, z drugiej stresujące.', slotHighlight: "it's stressful" }
      ]
    ]
  },
  b1_25: {
    coreEn: 'If I were you, I would + [base verb]',
    corePl: 'Na Twoim miejscu + [zrobiłbym coś]',
    sets: [
      [
        { english: 'If I were you, I would accept this job offer.', polish: 'Na Twoim miejscu przyjąłbym tę ofertę pracy.', slotHighlight: 'accept this job offer' },
        { english: 'If I were you, I would wait until tomorrow.', polish: 'Na Twoim miejscu poczekałbym do jutra.', slotHighlight: 'wait until tomorrow' },
        { english: 'If I were you, I would ask for feedback.', polish: 'Na Twoim miejscu poprosiłbym o opinię.', slotHighlight: 'ask for feedback' }
      ],
      [
        { english: 'If I were you, I would double-check the details.', polish: 'Na Twoim miejscu sprawdziłbym szczegóły jeszcze raz.', slotHighlight: 'double-check the details' },
        { english: 'If I were you, I would take a short break.', polish: 'Na Twoim miejscu zrobiłbym krótką przerwę.', slotHighlight: 'take a short break' },
        { english: 'If I were you, I would call them right away.', polish: 'Na Twoim miejscu zadzwoniłbym do nich od razu.', slotHighlight: 'call them right away' }
      ],
      [
        { english: 'If I were you, I would keep it simple.', polish: 'Na Twoim miejscu nie komplikowałbym tego.', slotHighlight: 'keep it simple' },
        { english: 'If I were you, I would negotiate the price.', polish: 'Na Twoim miejscu negocjowałbym cenę.', slotHighlight: 'negotiate the price' },
        { english: 'If I were you, I would write it down.', polish: 'Na Twoim miejscu zapisałbym to.', slotHighlight: 'write it down' }
      ]
    ]
  },
  b1_40: {
    coreEn: 'Under no circumstances + [auxiliary + subject + verb]',
    corePl: 'W żadnych okolicznościach + [nie wolno...]',
    sets: [
      [
        { english: 'Under no circumstances should you share this password.', polish: 'W żadnych okolicznościach nie udostępniaj tego hasła.', slotHighlight: 'share this password' },
        { english: 'Do not open that door under any circumstances.', polish: 'Nie otwieraj tych drzwi w żadnych okolicznościach.', slotHighlight: 'under any circumstances' },
        { english: 'Under no circumstances can we miss this deadline.', polish: 'W żadnych okolicznościach nie możemy przegapić tego terminu.', slotHighlight: 'miss this deadline' }
      ],
      [
        { english: 'Under no circumstances should you sign without reading.', polish: 'W żadnych okolicznościach nie podpisuj bez czytania.', slotHighlight: 'sign without reading' },
        { english: 'Under no circumstances will we compromise on safety.', polish: 'W żadnych okolicznościach nie pójdziemy na kompromis w sprawie bezpieczeństwa.', slotHighlight: 'compromise on safety' },
        { english: 'Under no circumstances should you leave it unattended.', polish: 'W żadnych okolicznościach nie zostawiaj tego bez nadzoru.', slotHighlight: 'leave it unattended' }
      ],
      [
        { english: 'Under no circumstances are guests allowed backstage.', polish: 'W żadnych okolicznościach goście nie mogą wchodzić za kulisy.', slotHighlight: 'allowed backstage' },
        { english: 'Under no circumstances should you skip this step.', polish: 'W żadnych okolicznościach nie pomijaj tego kroku.', slotHighlight: 'skip this step' },
        { english: 'Under no circumstances can we ignore the warning.', polish: 'W żadnych okolicznościach nie możemy zignorować ostrzeżenia.', slotHighlight: 'ignore the warning' }
      ]
    ]
  },
  b1_43: {
    coreEn: '[Something] + cost(s) an arm and a leg',
    corePl: '[Coś] + kosztuje majątek',
    sets: [
      [
        { english: 'That new laptop costs an arm and a leg.', polish: 'Ten nowy laptop kosztuje majątek.', slotHighlight: 'costs an arm and a leg' },
        { english: 'Car repairs can cost an arm and a leg.', polish: 'Naprawy samochodu potrafią kosztować majątek.', slotHighlight: 'cost an arm and a leg' },
        { english: 'Rent in the city center costs an arm and a leg.', polish: 'Czynsz w centrum miasta kosztuje majątek.', slotHighlight: 'costs an arm and a leg' }
      ],
      [
        { english: 'These designer shoes cost an arm and a leg.', polish: 'Te markowe buty kosztują majątek.', slotHighlight: 'cost an arm and a leg' },
        { english: 'Flying last minute usually costs an arm and a leg.', polish: 'Lot na ostatnią chwilę zwykle kosztuje majątek.', slotHighlight: 'costs an arm and a leg' },
        { english: 'It looks great, even though it cost an arm and a leg.', polish: 'Wygląda świetnie, chociaż kosztowało majątek.', slotHighlight: 'cost an arm and a leg' }
      ],
      [
        { english: 'Dining there without a reservation costs an arm and a leg.', polish: 'Kolacja tam bez rezerwacji kosztuje majątek.', slotHighlight: 'costs an arm and a leg' },
        { english: 'Good quality rarely comes cheap — sometimes it costs an arm and a leg.', polish: 'Dobra jakość rzadko bywa tania — czasem kosztuje majątek.', slotHighlight: 'costs an arm and a leg' },
        { english: 'Fixing that engine would cost an arm and a leg.', polish: 'Naprawa tego silnika kosztowałaby majątek.', slotHighlight: 'cost an arm and a leg' }
      ]
    ]
  },
  b1_45: {
    coreEn: "[Something] + is a piece of cake",
    corePl: '[Coś] + to bułka z masłem',
    sets: [
      [
        { english: 'The exam was a piece of cake.', polish: 'Egzamin był bułką z masłem.', slotHighlight: 'a piece of cake' },
        { english: "Don't worry, this task is a piece of cake.", polish: 'Nie martw się, to zadanie to bułka z masłem.', slotHighlight: 'a piece of cake' },
        { english: 'For someone with your skills, it will be a piece of cake.', polish: 'Dla kogoś z Twoimi umiejętnościami to będzie bułka z masłem.', slotHighlight: 'a piece of cake' }
      ],
      [
        { english: 'Setting up the app is a piece of cake.', polish: 'Konfiguracja aplikacji to bułka z masłem.', slotHighlight: 'a piece of cake' },
        { english: 'Once you learn the basics, driving is a piece of cake.', polish: 'Gdy poznasz podstawy, jazda to bułka z masłem.', slotHighlight: 'a piece of cake' },
        { english: 'Compared to yesterday, today is a piece of cake.', polish: 'W porównaniu z wczoraj, dzisiaj to bułka z masłem.', slotHighlight: 'a piece of cake' }
      ],
      [
        { english: 'Cooking pasta is a piece of cake.', polish: 'Gotowanie makaronu to bułka z masłem.', slotHighlight: 'a piece of cake' },
        { english: 'You will see — the interview will be a piece of cake.', polish: 'Zobaczysz — rozmowa kwalifikacyjna będzie bułką z masłem.', slotHighlight: 'a piece of cake' },
        { english: 'Honestly, that whole project felt like a piece of cake.', polish: 'Szczerze mówiąc, cały ten projekt poszedł jak po maśle.', slotHighlight: 'a piece of cake' }
      ]
    ]
  },
  b1_47: {
    coreEn: "Pull [someone's] leg",
    corePl: 'Droczyć się z kimś / nabierać kogoś',
    sets: [
      [
        { english: 'Are you serious or are you pulling my leg?', polish: 'Mówisz poważnie, czy nabierasz mnie?', slotHighlight: 'pulling my leg' },
        { english: "Don't believe him, he's just pulling your leg.", polish: 'Nie wierz mu, on tylko się z Tobą droczy.', slotHighlight: 'pulling your leg' },
        { english: 'Wait, are you pulling my leg right now?', polish: 'Czekaj, czy Ty mnie teraz nabierasz?', slotHighlight: 'pulling my leg' }
      ],
      [
        { english: 'She was only pulling your leg about the exam.', polish: 'Ona tylko żartowała z Ciebie z tym egzaminem.', slotHighlight: 'pulling your leg' },
        { english: 'Stop pulling my leg and tell me the truth.', polish: 'Przestań się ze mną droczyć i powiedz prawdę.', slotHighlight: 'pulling my leg' },
        { english: 'I thought he was serious, but he was pulling my leg.', polish: 'Myślałem, że mówi serio, a on mnie nabierał.', slotHighlight: 'pulling my leg' }
      ],
      [
        { english: 'Come on, you must be pulling my leg!', polish: 'Daj spokój, na pewno ze mnie żartujesz!', slotHighlight: 'pulling my leg' },
        { english: 'He loves pulling his friends’ legs with funny stories.', polish: 'On uwielbia nabierać znajomych zabawnymi historiami.', slotHighlight: 'pulling his friends’ legs' },
        { english: "I'm not pulling your leg — it really happened.", polish: 'Nie nabieram Cię — to naprawdę się stało.', slotHighlight: 'pulling your leg' }
      ]
    ]
  },
  b1_48: {
    coreEn: '[Action] + once in a blue moon',
    corePl: '[Coś dzieje się] + od wielkiego dzwonu',
    sets: [
      [
        { english: 'I eat fast food once in a blue moon.', polish: 'Jem fast food od wielkiego dzwonu.', slotHighlight: 'once in a blue moon' },
        { english: 'We see each other once in a blue moon.', polish: 'Widujemy się od wielkiego dzwonu.', slotHighlight: 'once in a blue moon' },
        { english: 'He checks his social media once in a blue moon.', polish: 'On sprawdza media społecznościowe bardzo rzadko.', slotHighlight: 'once in a blue moon' }
      ],
      [
        { english: 'That kind of opportunity comes once in a blue moon.', polish: 'Taka okazja zdarza się raz na ruski rok.', slotHighlight: 'once in a blue moon' },
        { english: 'I go to the cinema once in a blue moon.', polish: 'Chodzę do kina od wielkiego dzwonu.', slotHighlight: 'once in a blue moon' },
        { english: 'She cooks a huge dinner once in a blue moon.', polish: 'Ona gotuje wielką kolację od święta.', slotHighlight: 'once in a blue moon' }
      ],
      [
        { english: 'It snows in this town once in a blue moon.', polish: 'W tym mieście śnieg pada niezwykle rzadko.', slotHighlight: 'once in a blue moon' },
        { english: 'They take a long vacation once in a blue moon.', polish: 'Biorą długi urlop od wielkiego dzwonu.', slotHighlight: 'once in a blue moon' },
        { english: 'I drink soda only once in a blue moon.', polish: 'Piję napoje gazowane tylko od wielkiego dzwonu.', slotHighlight: 'once in a blue moon' }
      ]
    ]
  },
  b2_18: {
    coreEn: 'Bridge the gap + [between A and B]',
    corePl: 'Wypełnić lukę / zbliżyć do siebie [A i B]',
    sets: [
      [
        { english: 'We need a new strategy to bridge the gap between sales and tech.', polish: 'Potrzebujemy nowej strategii, by połączyć sprzedaż i dział tech.', slotHighlight: 'bridge the gap' },
        { english: 'Open dialogue helps bridge the gap between teams.', polish: 'Otwarty dialog pomaga zniwelować różnice między zespołami.', slotHighlight: 'bridge the gap' },
        { english: 'This course will help bridge the gap.', polish: 'Ten kurs pomoże wypełnić tę lukę.', slotHighlight: 'bridge the gap' }
      ],
      [
        { english: 'Good mentoring can bridge the gap for junior staff.', polish: 'Dobry mentoring potrafi szybko nadrobić braki u młodszych osób.', slotHighlight: 'bridge the gap' },
        { english: 'Let’s meet weekly to bridge the gap between departments.', polish: 'Spotykajmy się co tydzień, by zbliżyć oba działy.', slotHighlight: 'bridge the gap' },
        { english: 'Technology helps bridge the gap across time zones.', polish: 'Technologia pomaga pokonać dystans między strefami czasowymi.', slotHighlight: 'bridge the gap' }
      ],
      [
        { english: 'Our goal is to bridge the gap between theory and practice.', polish: 'Naszym celem jest połączenie teorii z praktyką.', slotHighlight: 'bridge the gap' },
        { english: 'Clear feedback helps bridge the gap quickly.', polish: 'Jasny feedback szybko usuwa nieporozumienia.', slotHighlight: 'bridge the gap' },
        { english: 'A short workshop is enough to bridge the gap.', polish: 'Krótkie warsztaty wystarczą, by wyrównać poziom.', slotHighlight: 'bridge the gap' }
      ]
    ]
  },
  b2_19: {
    coreEn: 'Gain insight into + [topic / data]',
    corePl: 'Zyskać wgląd w + [temat / dane]',
    sets: [
      [
        { english: 'This dashboard helps us gain insight into user behavior.', polish: 'Ten panel pomaga nam zrozumieć zachowania użytkowników.', slotHighlight: 'user behavior' },
        { english: 'Surveys let us gain insight into customer needs.', polish: 'Ankiety pozwalają lepiej poznać potrzeby klientów.', slotHighlight: 'customer needs' },
        { english: 'We need to gain insight into the root cause.', polish: 'Musimy głębiej zrozumieć główną przyczynę.', slotHighlight: 'the root cause' }
      ],
      [
        { english: 'Talking to clients helps gain insight into their daily work.', polish: 'Rozmowa z klientami daje wgląd w ich codzienną pracę.', slotHighlight: 'their daily work' },
        { english: 'This study helped us gain insight into market trends.', polish: 'To badanie pozwoliło nam lepiej poznać trendy rynkowe.', slotHighlight: 'market trends' },
        { english: 'Data analysis helps teams gain insight into performance.', polish: 'Analiza danych daje zespołom wgląd w wyniki.', slotHighlight: 'performance' }
      ],
      [
        { english: 'Reading reports helps you gain insight into the industry.', polish: 'Czytanie raportów pozwala zgłębić branżę.', slotHighlight: 'the industry' },
        { english: 'Testing early helps us gain insight into potential bugs.', polish: 'Wczesne testy pomagają wcześnie wykryć potencjalne błędy.', slotHighlight: 'potential bugs' },
        { english: 'I wanted to gain insight into how the system works.', polish: 'Chciałem zrozumieć, jak dokładnie działa ten system.', slotHighlight: 'how the system works' }
      ]
    ]
  },
  b2_22: {
    coreEn: '[Result] + fell / falls short of expectations',
    corePl: '[Wynik] + nie spełnił oczekiwań',
    sets: [
      [
        { english: 'Q3 sales unfortunately fell short of expectations.', polish: 'Sprzedaż w trzecim kwartale niestety nie spełniła oczekiwań.', slotHighlight: 'fell short of expectations' },
        { english: 'The first prototype fell short of expectations.', polish: 'Pierwszy prototyp nie spełnił oczekiwań.', slotHighlight: 'fell short of expectations' },
        { english: 'We cannot let the final release fall short of expectations.', polish: 'Nie możemy pozwolić, by finalna wersja zawiodła oczekiwania.', slotHighlight: 'fall short of expectations' }
      ],
      [
        { english: 'Customer turnout fell short of our expectations.', polish: 'Frekwencja klientów była niższa od naszych oczekiwań.', slotHighlight: 'fell short of our expectations' },
        { english: 'The hotel service fell short of expectations.', polish: 'Obsługa w hotelu nie spełniła oczekiwań.', slotHighlight: 'fell short of expectations' },
        { english: 'Without testing, results often fall short of expectations.', polish: 'Bez testów wyniki często rozczarowują.', slotHighlight: 'fall short of expectations' }
      ],
      [
        { english: 'The new battery life fell short of expectations.', polish: 'Czas pracy nowej baterii rozczarował względem zapowiedzi.', slotHighlight: 'fell short of expectations' },
        { english: 'Sadly, the campaign fell short of expectations.', polish: 'Niestety kampania nie przyniosła oczekiwanych efektów.', slotHighlight: 'fell short of expectations' },
        { english: 'Let’s make sure the quality doesn’t fall short of expectations.', polish: 'Dopilnujmy, żeby jakość nie zawiodła oczekiwań.', slotHighlight: 'fall short of expectations' }
      ]
    ]
  },
  b2_23: {
    coreEn: 'Throw light on + [issue / question]',
    corePl: 'Rzucić światło na + [sprawę / problem]',
    sets: [
      [
        { english: 'This new report throws light on customer retention issues.', polish: 'Ten nowy raport rzuca światło na kwestię utrzymania klientów.', slotHighlight: 'customer retention issues' },
        { english: 'Could you throw light on what happened yesterday?', polish: 'Czy mógłbyś wyjaśnić, co wydarzyło się wczoraj?', slotHighlight: 'what happened yesterday' },
        { english: 'These numbers throw light on the recent slowdown.', polish: 'Te liczby wyjaśniają ostatnie spowolnienie.', slotHighlight: 'the recent slowdown' }
      ],
      [
        { english: 'The audit will throw light on our main expenses.', polish: 'Audyt rzuci światło na nasze główne wydatki.', slotHighlight: 'our main expenses' },
        { english: 'Her feedback threw light on why users left early.', polish: 'Jej opinia wyjaśniła, dlaczego użytkownicy rezygnowali.', slotHighlight: 'why users left early' },
        { english: 'A quick demo might throw light on this feature.', polish: 'Krótkie demo może lepiej wyjaśnić tę funkcję.', slotHighlight: 'this feature' }
      ],
      [
        { english: 'Recent data throws light on the whole situation.', polish: 'Najnowsze dane rozjaśniają całą sytuację.', slotHighlight: 'the whole situation' },
        { english: 'We need more context to throw light on that delay.', polish: 'Potrzebujemy więcej kontekstu, aby wyjaśnić to opóźnienie.', slotHighlight: 'that delay' },
        { english: 'The witness statement threw light on the mystery.', polish: 'Zeznanie świadka rzuciło światło na tę tajemnicę.', slotHighlight: 'the mystery' }
      ]
    ]
  },
  b2_36: {
    coreEn: 'Back to the drawing board',
    corePl: 'Wrócić do punktu wyjścia / zacząć od nowa',
    sets: [
      [
        { english: 'The prototype failed safety tests, so it is back to the drawing board.', polish: 'Prototyp nie przeszedł testów, więc wracamy do punktu wyjścia.', slotHighlight: 'back to the drawing board' },
        { english: 'Our first plan didn’t work — back to the drawing board!', polish: 'Nasz pierwszy plan nie wypalił — zaczynamy od zera!', slotHighlight: 'back to the drawing board' },
        { english: 'Sometimes going back to the drawing board leads to a better idea.', polish: 'Czasem powrót do deski kreślarskiej daje lepszy pomysł.', slotHighlight: 'back to the drawing board' }
      ],
      [
        { english: 'The client rejected the layout, so we are back to the drawing board.', polish: 'Klient odrzucił projekt, więc wracamy do punktu wyjścia.', slotHighlight: 'back to the drawing board' },
        { english: 'Don’t get discouraged — let’s go back to the drawing board.', polish: 'Nie zniechęcaj się — zacznijmy projekt od nowa.', slotHighlight: 'back to the drawing board' },
        { english: 'If the budget gets cut, it is back to the drawing board.', polish: 'Jeśli obetną budżet, musimy zacząć planowanie od nowa.', slotHighlight: 'back to the drawing board' }
      ],
      [
        { english: 'That approach was too slow, so back to the drawing board.', polish: 'To podejście było za wolne, więc wracamy do początku.', slotHighlight: 'back to the drawing board' },
        { english: 'We had to go back to the drawing board twice.', polish: 'Musieliśmy wracać do punktu wyjścia dwa razy.', slotHighlight: 'back to the drawing board' },
        { english: 'Honestly, going back to the drawing board saved the project.', polish: 'Szczerze mówiąc, zaczęcie od nowa uratowało projekt.', slotHighlight: 'back to the drawing board' }
      ]
    ]
  },
  b2_38: {
    coreEn: '[Problem] + is just the tip of the iceberg',
    corePl: '[Problem] + to tylko wierzchołek góry lodowej',
    sets: [
      [
        { english: 'These three bugs are just the tip of the iceberg.', polish: 'Te trzy błędy to tylko wierzchołek góry lodowej.', slotHighlight: 'tip of the iceberg' },
        { english: 'What we see today is only the tip of the iceberg.', polish: 'To, co widzimy dziś, to dopiero wierzchołek góry lodowej.', slotHighlight: 'tip of the iceberg' },
        { english: 'That small delay might be just the tip of the iceberg.', polish: 'To małe opóźnienie może być tylko wierzchołkiem góry lodowej.', slotHighlight: 'tip of the iceberg' }
      ],
      [
        { english: 'The missing invoice was just the tip of the iceberg.', polish: 'Brakująca faktura była tylko wierzchołkiem góry lodowej.', slotHighlight: 'tip of the iceberg' },
        { english: 'Believe me, those complaints are just the tip of the iceberg.', polish: 'Uwierz mi, te skargi to dopiero początek większej sprawy.', slotHighlight: 'tip of the iceberg' },
        { english: 'Rising costs are only the tip of the iceberg.', polish: 'Rosnące koszty to jedynie wierzchołek góry lodowej.', slotHighlight: 'tip of the iceberg' }
      ],
      [
        { english: 'When you look closer, it is clear this is just the tip of the iceberg.', polish: 'Gdy przyjrzysz się bliżej, widać, że to tylko czubek góry lodowej.', slotHighlight: 'tip of the iceberg' },
        { english: 'Those errors were merely the tip of the iceberg.', polish: 'Te błędy były zaledwie wierzchołkiem góry lodowej.', slotHighlight: 'tip of the iceberg' },
        { english: 'I fear this issue is just the tip of the iceberg.', polish: 'Obawiam się, że ten problem to dopiero wierzchołek góry lodowej.', slotHighlight: 'tip of the iceberg' }
      ]
    ]
  },
  b2_44: {
    coreEn: '[Event] + was a blessing in disguise',
    corePl: '[Zdarzenie] + okazało się szczęściem w nieszczęściu',
    sets: [
      [
        { english: 'Missing that flight turned out to be a blessing in disguise.', polish: 'Spóźnienie na ten lot okazało się szczęściem w nieszczęściu.', slotHighlight: 'blessing in disguise' },
        { english: 'Losing that client was actually a blessing in disguise.', polish: 'Utrata tamtego klienta wyszła nam w sumie na dobre.', slotHighlight: 'blessing in disguise' },
        { english: 'Sometimes a delay is a blessing in disguise.', polish: 'Czasem opóźnienie bywa szczęściem w nieszczęściu.', slotHighlight: 'blessing in disguise' }
      ],
      [
        { english: 'The rain forced us indoors, which was a blessing in disguise.', polish: 'Deszcz zmusił nas do wejścia do środka, co wyszło na dobre.', slotHighlight: 'blessing in disguise' },
        { english: 'Looking back, changing teams was a blessing in disguise.', polish: 'Patrząc wstecz, zmiana zespołu była szczęściem w nieszczęściu.', slotHighlight: 'blessing in disguise' },
        { english: 'It felt awful then, yet it was a blessing in disguise.', polish: 'Wtedy wydawało się to straszne, ale wyszło na dobre.', slotHighlight: 'blessing in disguise' }
      ],
      [
        { english: 'Not getting that job was a blessing in disguise.', polish: 'Nieotrzymanie tamtej pracy okazało się szczęściem w nieszczęściu.', slotHighlight: 'blessing in disguise' },
        { english: 'Honestly, the cancellation was a blessing in disguise.', polish: 'Szczerze mówiąc, to odwołanie wyszło wszystkim na dobre.', slotHighlight: 'blessing in disguise' },
        { english: 'Every closed door can be a blessing in disguise.', polish: 'Każde zamknięte drzwi mogą okazać się szansą.', slotHighlight: 'blessing in disguise' }
      ]
    ]
  },
  b2_48: {
    coreEn: '[Subject] + is / was on cloud nine',
    corePl: '[Ktoś] + jest / był w siódmym niebie',
    sets: [
      [
        { english: 'When she accepted the job offer, she was on cloud nine.', polish: 'Kiedy przyjęła ofertę pracy, była w siódmym niebie.', slotHighlight: 'on cloud nine' },
        { english: 'After passing the exam, I was on cloud nine.', polish: 'Po zdaniu egzaminu byłem w siódmym niebie.', slotHighlight: 'on cloud nine' },
        { english: 'He has been on cloud nine all week.', polish: 'On jest w siódmym niebie przez cały tydzień.', slotHighlight: 'on cloud nine' }
      ],
      [
        { english: 'They were on cloud nine after winning the match.', polish: 'Byli w siódmym niebie po wygranym meczu.', slotHighlight: 'on cloud nine' },
        { english: 'Hearing that good news put me on cloud nine.', polish: 'Ta dobra wiadomość sprawiła, że byłem w siódmym niebie.', slotHighlight: 'on cloud nine' },
        { english: 'You look like you are on cloud nine today!', polish: 'Wyglądasz dzisiaj, jakbyś był w siódmym niebie!', slotHighlight: 'on cloud nine' }
      ],
      [
        { english: 'She was on cloud nine when her book got published.', polish: 'Była w siódmym niebie, gdy wydano jej książkę.', slotHighlight: 'on cloud nine' },
        { english: 'We were all on cloud nine after the launch.', polish: 'Wszyscy byliśmy w siódmym niebie po premierze.', slotHighlight: 'on cloud nine' },
        { english: 'Honestly, getting that upgrade put me on cloud nine.', polish: 'Szczerze mówiąc, ten upgrade wprawił mnie w zachwyt.', slotHighlight: 'on cloud nine' }
      ]
    ]
  },
  b2_50: {
    coreEn: '[Verb] + through thick and thin',
    corePl: '[Wspierać się] + na dobre i na złe',
    sets: [
      [
        { english: 'They have supported each other through thick and thin.', polish: 'Wspierali się nawzajem na dobre i na złe.', slotHighlight: 'through thick and thin' },
        { english: 'True friends stay with you through thick and thin.', polish: 'Prawdziwi przyjaciele zostają z Tobą na dobre i na złe.', slotHighlight: 'through thick and thin' },
        { english: 'Our team stuck together through thick and thin.', polish: 'Nasz zespół trzymał się razem na dobre i na złe.', slotHighlight: 'through thick and thin' }
      ],
      [
        { english: 'She stood by him through thick and thin.', polish: 'Stała przy nim na dobre i na złe.', slotHighlight: 'through thick and thin' },
        { english: 'We have worked together through thick and thin for years.', polish: 'Pracujemy razem od lat na dobre i na złe.', slotHighlight: 'through thick and thin' },
        { english: 'Family supports you through thick and thin.', polish: 'Rodzina wspiera Cię w dobrych i złych chwilach.', slotHighlight: 'through thick and thin' }
      ],
      [
        { english: 'I know I can count on you through thick and thin.', polish: 'Wiem, że mogę na Ciebie liczyć na dobre i na złe.', slotHighlight: 'through thick and thin' },
        { english: 'They remained loyal through thick and thin.', polish: 'Pozostali lojalni w każdych okolicznościach.', slotHighlight: 'through thick and thin' },
        { english: 'Good partners stick around through thick and thin.', polish: 'Dobrzy partnerzy zostają na dobre i na złe.', slotHighlight: 'through thick and thin' }
      ]
    ]
  }
};

function buildEllipsisMatrix(item: PhraseItem, normalizedSet: number): PhrasePatternMatrix {
  const clean = item.phrase.trim();
  const baseStarter = clean.replace(/[.!?…]+$/, '').trim();
  const basePl = item.translation.replace(/[.!?…]+$/, '').trim();

  // Special dialogue or semantic starters
  if (/^speaking of which/i.test(baseStarter)) {
    const sets: Array<[PatternVariantItem, PatternVariantItem, PatternVariantItem]> = [
      [
        { english: item.example || 'Speaking of which, did you renew your passport?', polish: item.translation, slotHighlight: 'did you renew your passport' },
        { english: 'Speaking of which, have you seen the new schedule?', polish: 'A skoro o tym mowa, widziałeś nowy harmonogram?', slotHighlight: 'have you seen the new schedule' },
        { english: 'Speaking of which, let’s check the details.', polish: 'A skoro o tym mowa, sprawdźmy szczegóły.', slotHighlight: 'let’s check the details' }
      ],
      [
        { english: 'Speaking of which, are you free tomorrow morning?', polish: 'A skoro o tym mowa, masz czas jutro rano?', slotHighlight: 'are you free tomorrow morning' },
        { english: 'Speaking of which, I forgot to send that file.', polish: 'A skoro o tym mowa, zapomniałem wysłać ten plik.', slotHighlight: 'I forgot to send that file' },
        { english: 'Speaking of which, what did they decide?', polish: 'A skoro o tym mowa, co oni zdecydowali?', slotHighlight: 'what did they decide' }
      ],
      [
        { english: 'Speaking of which, we need to book the room.', polish: 'A skoro o tym mowa, musimy zarezerwować salę.', slotHighlight: 'we need to book the room' },
        { english: 'Speaking of which, how is your project going?', polish: 'A skoro o tym mowa, jak idzie Twój projekt?', slotHighlight: 'how is your project going' },
        { english: 'Speaking of which, I’ll call you later today.', polish: 'A skoro o tym mowa, zadzwonię do Ciebie później.', slotHighlight: 'I’ll call you later today' }
      ]
    ];
    return {
      corePatternEn: `${baseStarter}, + [clause]`,
      corePatternPl: `${basePl}, + [dokończenie myśli]`,
      variants: sets[normalizedSet]
    };
  }

  if (/^to make matters worse/i.test(baseStarter)) {
    const sets: Array<[PatternVariantItem, PatternVariantItem, PatternVariantItem]> = [
      [
        { english: item.example || 'To make matters worse, it started raining.', polish: item.translation, slotHighlight: 'it started raining' },
        { english: 'To make matters worse, the train was delayed.', polish: 'Na domiar złego pociąg był opóźniony.', slotHighlight: 'the train was delayed' },
        { english: 'To make matters worse, my phone battery died.', polish: 'Na domiar złego padła mi bateria w telefonie.', slotHighlight: 'my phone battery died' }
      ],
      [
        { english: 'To make matters worse, we got stuck in traffic.', polish: 'Na domiar złego utknęliśmy w korku.', slotHighlight: 'we got stuck in traffic' },
        { english: 'To make matters worse, the Wi-Fi went down.', polish: 'Na domiar złego przestało działać Wi-Fi.', slotHighlight: 'the Wi-Fi went down' },
        { english: 'To make matters worse, I left my keys inside.', polish: 'Na domiar złego zostawiłem klucze w środku.', slotHighlight: 'I left my keys inside' }
      ],
      [
        { english: 'To make matters worse, the meeting ran an hour late.', polish: 'Na domiar złego spotkanie przeciągnęło się o godzinę.', slotHighlight: 'ran an hour late' },
        { english: 'To make matters worse, nobody told us in advance.', polish: 'Na domiar złego nikt nam wcześniej nie powiedział.', slotHighlight: 'nobody told us' },
        { english: 'To make matters worse, the shop was already closed.', polish: 'Na domiar złego sklep był już zamknięty.', slotHighlight: 'was already closed' }
      ]
    ];
    return {
      corePatternEn: `${baseStarter}, + [bad surprise]`,
      corePatternPl: `${basePl}, + [dodatkowy problem]`,
      variants: sets[normalizedSet]
    };
  }

  if (/\bbut$/i.test(baseStarter) || /\bthat$/i.test(baseStarter)) {
    const clausePools: Array<Array<{ en: string; pl: string }>> = [
      [
        { en: 'we need a clear plan first.', pl: 'najpierw potrzebujemy jasnego planu.' },
        { en: 'the budget is quite tight right now.', pl: 'budżet jest teraz dość napięty.' },
        { en: 'quality always comes first.', pl: 'jakość zawsze jest na pierwszym miejscu.' }
      ],
      [
        { en: 'timing matters just as much as cost.', pl: 'czas ma tu tak samo duże znaczenie jak koszt.' },
        { en: 'we should double-check the numbers.', pl: 'powinniśmy jeszcze raz sprawdzić liczby.' },
        { en: 'this approach saves time in the long run.', pl: 'to podejście oszczędza czas w dłuższej perspektywie.' }
      ],
      [
        { en: 'everyone agrees on the main goal.', pl: 'wszyscy zgadzają się co do głównego celu.' },
        { en: 'the schedule might change tomorrow.', pl: 'harmonogram może się jutro zmienić.' },
        { en: 'small details make a big difference.', pl: 'małe szczegóły robią dużą różnicę.' }
      ]
    ];
    const pool = clausePools[normalizedSet];
    const sep = ' ';
    return {
      corePatternEn: `${baseStarter} + [full clause]`,
      corePatternPl: `${basePl} + [pełne zdanie]`,
      variants: [
        normalizedSet === 0 && item.example
          ? { english: item.example, polish: `${basePl} — w pełnym zdaniu.`, slotHighlight: baseStarter }
          : { english: `${baseStarter}${sep}${pool[0].en}`, polish: `${basePl} ${pool[0].pl}`, slotHighlight: pool[0].en },
        { english: `${baseStarter}${sep}${pool[1].en}`, polish: `${basePl} ${pool[1].pl}`, slotHighlight: pool[1].en },
        { english: `${baseStarter}${sep}${pool[2].en}`, polish: `${basePl} ${pool[2].pl}`, slotHighlight: pool[2].en }
      ]
    };
  }

  // Standalone discourse/adverbial starter (e.g., "As far as I know...", "In the long run...", "To sum up...")
  const starterClausePools: Array<Array<{ en: string; pl: string }>> = [
    [
      { en: 'this is the best option for us.', pl: 'to najlepsza opcja dla nas.' },
      { en: 'we need to keep things simple.', pl: 'powinniśmy stawiać na prostotę.' },
      { en: 'that approach makes total sense.', pl: 'to podejście ma pełen sens.' }
    ],
    [
      { en: 'it will save us a lot of time.', pl: 'to zaoszczędzi nam mnóstwo czasu.' },
      { en: 'we should review the results first.', pl: 'najpierw powinniśmy przejrzeć wyniki.' },
      { en: 'clear communication is the key.', pl: 'jasna komunikacja to podstawa.' }
    ],
    [
      { en: 'I agree with the main point.', pl: 'zgadzam się z głównym wnioskiem.' },
      { en: 'things are moving in the right direction.', pl: 'sprawy idą w dobrym kierunku.' },
      { en: 'it is worth taking a closer look.', pl: 'warto przyjrzeć się temu bliżej.' }
    ]
  ];
  const pool = starterClausePools[normalizedSet];
  return {
    corePatternEn: `${baseStarter}, + [main sentence]`,
    corePatternPl: `${basePl}, + [główna myśl]`,
    variants: [
      normalizedSet === 0 && item.example
        ? { english: item.example, polish: `W pełnym zdaniu: ${item.translation}`, slotHighlight: baseStarter }
        : { english: `${baseStarter}, ${pool[0].en}`, polish: `${basePl}, ${pool[0].pl}`, slotHighlight: pool[0].en },
      { english: `${baseStarter}, ${pool[1].en}`, polish: `${basePl}, ${pool[1].pl}`, slotHighlight: pool[1].en },
      { english: `${baseStarter}, ${pool[2].en}`, polish: `${basePl}, ${pool[2].pl}`, slotHighlight: pool[2].en }
    ]
  };
}

/**
 * Pillar 2: Generates 3 rapid pattern variants ("Metoda Klocków Lego") for any phrase in 0ms (memoized).
 * Supports variantSetIndex (0, 1, 2) for instant 0ms switching between Lego sets without network delay.
 * Enforces grammatical completeness across questions, exclamations, imperatives, ellipsis starters, and idioms.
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

  // 1. High-precision overrides for idioms / fragmented expressions
  const override = FRAGMENT_OR_IDIOM_OVERRIDES[item.id];
  if (override) {
    const result: PhrasePatternMatrix = {
      corePatternEn: override.coreEn,
      corePatternPl: override.corePl,
      variants: override.sets[normalizedSet]
    };
    PATTERN_CACHE.set(cacheKey, result);
    return result;
  }

  // 2. Pattern Rules on primary set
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

  // 3. Ellipsis / incomplete starters ("...")
  if (clean.includes('...')) {
    const result = buildEllipsisMatrix(item, normalizedSet);
    PATTERN_CACHE.set(cacheKey, result);
    return result;
  }

  const baseClean = clean.replace(/[.!?…]+$/, '').trim();
  const lowerClean = toLowerStart(clean);
  const lowerBase = toLowerStart(baseClean);
  const plLower = toLowerStartPl(item.translation);

  // 4. Questions ("...?") -> always preserve "?" and use question-compatible openers
  if (clean.endsWith('?')) {
    const questionFrameSets: Array<
      [
        { en: string; pl: string; slot: string },
        { en: string; pl: string; slot: string },
        { en: string; pl: string; slot: string }
      ]
    > = [
      [
        { en: clean, pl: item.translation, slot: baseClean },
        { en: `Quick question: ${lowerClean}`, pl: `Szybkie pytanie: ${plLower}`, slot: 'Quick question' },
        {
          en: item.example && item.example.trim().endsWith('?') ? item.example.trim() : `By the way, ${lowerClean}`,
          pl: item.example && item.example.trim().endsWith('?') ? `W kontekście: ${item.translation}` : `A tak przy okazji — ${plLower}`,
          slot: 'By the way'
        }
      ],
      [
        { en: `By the way, ${lowerClean}`, pl: `A tak przy okazji — ${plLower}`, slot: 'By the way' },
        { en: `Just wondering — ${lowerClean}`, pl: `Tak z ciekawości — ${plLower}`, slot: 'Just wondering' },
        { en: `Hey, ${lowerClean}`, pl: `Hej — ${plLower}`, slot: 'Hey' }
      ],
      [
        { en: `Out of curiosity, ${lowerClean}`, pl: `Z czystej ciekawości — ${plLower}`, slot: 'Out of curiosity' },
        { en: `Before we wrap up, ${lowerClean}`, pl: `Zanim skończymy — ${plLower}`, slot: 'Before we wrap up' },
        { en: `One quick thing: ${lowerClean}`, pl: `Jedna szybka sprawa: ${plLower}`, slot: 'One quick thing' }
      ]
    ];

    const selected = questionFrameSets[normalizedSet];
    const result: PhrasePatternMatrix = {
      corePatternEn: `[Opener] + "${baseClean}?"`,
      corePatternPl: `Naturalne zadanie pytania "${item.translation}" (Zestaw #${normalizedSet + 1})`,
      variants: [
        { english: selected[0].en, polish: selected[0].pl, slotHighlight: selected[0].slot },
        { english: selected[1].en, polish: selected[1].pl, slotHighlight: selected[1].slot },
        { english: selected[2].en, polish: selected[2].pl, slotHighlight: selected[2].slot }
      ]
    };
    PATTERN_CACHE.set(cacheKey, result);
    return result;
  }

  // 5. Wishes, greetings, exclamations & short fixed social formulas (skip "Please ..." / "Let's ..." imperatives)
  const isPleaseImperative = /^please\b/i.test(clean);
  const isTellImperative = /^(tell me|don't be)\b/i.test(clean);
  const isGreetingOrWish =
    !isPleaseImperative &&
    !isTellImperative &&
    (clean.endsWith('!') ||
      /^(good morning|good night|good job|good luck|congratulations|happy birthday|have a |enjoy your|feel better|break a leg|welcome|cheers|nice to meet|see you|long time no see|yes, please|no, thank you|excuse me|repeat, please|maybe later|never mind|just a second|here you go|no problem|no hard feelings|sorry for|thank you|thanks for|one ticket|a window seat|an aisle seat|so far, so good|speak of the devil|better late|better safe)/i.test(
        clean
      ));

  if (isGreetingOrWish) {
    const isPoliteService =
      /^(yes, please|no, thank you|excuse me|repeat, please|maybe later|never mind|just a second|here you go|no problem|no hard feelings|one ticket|a window seat|an aisle seat|sorry for)/i.test(
        clean
      );
    const isReactionOrExcl =
      /^(what a|sounds good|no wonder|that's|count me in|you made|you shouldn't|you won't|of course|good job|cheers|so far|speak of|better late|better safe|long time no see)/i.test(
        clean
      );
    const isQuickActionCue = /^(repeat, please|just a second|here you go)/i.test(clean);
    const exText = item.example && item.example.trim() ? item.example.trim() : clean;
    const socialSets: Array<
      [
        { en: string; pl: string; slot: string },
        { en: string; pl: string; slot: string },
        { en: string; pl: string; slot: string }
      ]
    > = isQuickActionCue
      ? [
          [
            { en: clean, pl: item.translation, slot: baseClean },
            { en: exText, pl: `W dialogu: ${item.translation}`, slot: baseClean },
            {
              en: /^repeat/i.test(clean) ? `Sorry — ${lowerClean}` : `Sure — ${lowerClean}`,
              pl: /^repeat/i.test(clean) ? `Przepraszam — ${plLower}` : `Jasne — ${plLower}`,
              slot: /^repeat/i.test(clean) ? 'Sorry' : 'Sure'
            }
          ],
          [
            {
              en: /^repeat/i.test(clean) ? `One more time — ${lowerClean}` : `Hold on, ${lowerClean}`,
              pl: /^repeat/i.test(clean) ? `Jeszcze raz — ${plLower}` : `Chwileczkę — ${plLower}`,
              slot: /^repeat/i.test(clean) ? 'One more time' : 'Hold on'
            },
            {
              en: /^here/i.test(clean) ? `All set — ${lowerClean}` : `Wait — ${lowerClean}`,
              pl: /^here/i.test(clean) ? `Gotowe — ${plLower}` : `Czekaj — ${plLower}`,
              slot: /^here/i.test(clean) ? 'All set' : 'Wait'
            },
            {
              en: /^repeat/i.test(clean) ? `If you don't mind, ${lowerClean}` : `Hey — ${lowerClean}`,
              pl: /^repeat/i.test(clean) ? `Jeśli możesz — ${plLower}` : `Hej — ${plLower}`,
              slot: /^repeat/i.test(clean) ? "If you don't mind" : 'Hey'
            }
          ],
          [
            {
              en: /^here/i.test(clean) ? `There you are — ${lowerClean}` : `Alright, ${lowerClean}`,
              pl: /^here/i.test(clean) ? `Proszę — ${plLower}` : `Dobra — ${plLower}`,
              slot: /^here/i.test(clean) ? 'There you are' : 'Alright'
            },
            {
              en: /^just a/i.test(clean) ? `One moment, ${lowerClean}` : `Okay, ${lowerClean}`,
              pl: /^just a/i.test(clean) ? `Momencik — ${plLower}` : `Okej — ${plLower}`,
              slot: /^just a/i.test(clean) ? 'One moment' : 'Okay'
            },
            {
              en: /^repeat/i.test(clean) ? `Excuse me — ${lowerClean}` : `No rush — ${lowerClean}`,
              pl: /^repeat/i.test(clean) ? `Przepraszam — ${plLower}` : `Bez pośpiechu — ${plLower}`,
              slot: /^repeat/i.test(clean) ? 'Excuse me' : 'No rush'
            }
          ]
        ]
      : isPoliteService
      ? [
          [
            { en: clean, pl: item.translation, slot: baseClean },
            { en: exText, pl: `W dialogu: ${item.translation}`, slot: baseClean },
            { en: `Actually, ${lowerClean}`, pl: `Właściwie to — ${plLower}`, slot: 'Actually' }
          ],
          [
            { en: `Oh, ${lowerClean}`, pl: `Ach — ${plLower}`, slot: 'Oh' },
            { en: /^no,/i.test(clean) ? `No, I'm good — thank you.` : `Sure — ${lowerClean}`, pl: item.translation, slot: baseClean },
            { en: `If possible, ${lowerClean}`, pl: `Jeśli to możliwe — ${plLower}`, slot: 'If possible' }
          ],
          [
            { en: `Honestly, ${lowerClean}`, pl: `Szczerze mówiąc — ${plLower}`, slot: 'Honestly' },
            { en: `Just so you know — ${lowerClean}`, pl: `Tak dla pewności — ${plLower}`, slot: 'Just so you know' },
            { en: `Alright then — ${lowerClean}`, pl: `W takim razie — ${plLower}`, slot: 'Alright then' }
          ]
        ]
      : isReactionOrExcl
        ? [
            [
              { en: clean, pl: item.translation, slot: baseClean },
              { en: exText, pl: `W rozmowie: ${item.translation}`, slot: baseClean },
              { en: `Hey — ${lowerClean}`, pl: `Hej — ${plLower}`, slot: 'Hey' }
            ],
            [
              { en: `Oh, ${lowerClean}`, pl: `O — ${plLower}`, slot: 'Oh' },
              { en: `Alright, ${lowerClean}`, pl: `Dobra, ${plLower}`, slot: 'Alright' },
              { en: `Seriously, ${lowerClean}`, pl: `Serio — ${plLower}`, slot: 'Seriously' }
            ],
            [
              { en: `Well, ${lowerClean}`, pl: `Cóż — ${plLower}`, slot: 'Well' },
              { en: `Wait — ${lowerClean}`, pl: `Chwila — ${plLower}`, slot: 'Wait' },
              { en: `By the way — ${lowerClean}`, pl: `Przy okazji — ${plLower}`, slot: 'By the way' }
            ]
          ]
        : [
            [
              { en: clean, pl: item.translation, slot: baseClean },
              { en: exText, pl: `W rozmowie: ${item.translation}`, slot: baseClean },
              { en: `Hey — ${lowerClean}`, pl: `Hej — ${plLower}`, slot: 'Hey' }
            ],
            [
              { en: `Just wanted to say: ${lowerClean}`, pl: `Chciałem tylko powiedzieć: ${plLower}`, slot: 'Just wanted to say' },
              { en: `Alright then — ${lowerClean}`, pl: `No to — ${plLower}`, slot: 'Alright then' },
              { en: `Once again: ${lowerClean}`, pl: `Jeszcze raz: ${plLower}`, slot: 'Once again' }
            ],
            [
              { en: `Before we wrap up: ${lowerClean}`, pl: `Na zakończenie: ${plLower}`, slot: 'Before we wrap up' },
              { en: `From all of us: ${lowerClean}`, pl: `Od nas wszystkich: ${plLower}`, slot: 'From all of us' },
              { en: `Hey everyone — ${lowerClean}`, pl: `Hej wszystkim — ${plLower}`, slot: 'Hey everyone' }
            ]
          ];

    const selected = socialSets[normalizedSet];
    const result: PhrasePatternMatrix = {
      corePatternEn: `[Context] + "${baseClean}"`,
      corePatternPl: `Użycie zwrotu "${item.translation}" w naturalnym dialogu (Zestaw #${normalizedSet + 1})`,
      variants: [
        { english: selected[0].en, polish: selected[0].pl, slotHighlight: selected[0].slot },
        { english: selected[1].en, polish: selected[1].pl, slotHighlight: selected[1].slot },
        { english: selected[2].en, polish: selected[2].pl, slotHighlight: selected[2].slot }
      ]
    };
    PATTERN_CACHE.set(cacheKey, result);
    return result;
  }

  // 6. Imperatives & "Let's ..." / "Don't ..."
  const startsWithLets = /^let['’]?s\b/i.test(clean);
  const startsWithDont = /^don['’]?t\b/i.test(clean);
  const startsWithBareVerb =
    /^(open|close|slow|wait|turn|let me|take|keep|give|text|say|make|watch|go|please|tell|rise|play|draw|strike|set|clear|learn|get|read|cut|call|cross|leave|spill|burn|hit)\b/i.test(
      clean
    );

  if (startsWithLets || startsWithDont || startsWithBareVerb) {
    const exText = item.example && item.example.trim() ? item.example.trim() : clean;
    let impSets: Array<
      [
        { en: string; pl: string; slot: string },
        { en: string; pl: string; slot: string },
        { en: string; pl: string; slot: string }
      ]
    >;

    if (startsWithLets) {
      impSets = [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: exText, pl: `W kontekście: ${item.translation}`, slot: baseClean },
          { en: `Hey team, ${lowerClean}`, pl: `Słuchajcie, ${plLower}`, slot: 'Hey team' }
        ],
        [
          { en: `If you agree, ${lowerClean}`, pl: `Jeśli się zgadzasz, ${plLower}`, slot: 'If you agree' },
          { en: `To save time, ${lowerClean}`, pl: `Żeby oszczędzić czas, ${plLower}`, slot: 'To save time' },
          { en: `First of all, ${lowerClean}`, pl: `Przede wszystkim — ${plLower}`, slot: 'First of all' }
        ],
        [
          { en: `In that case, ${lowerClean}`, pl: `W takim razie — ${plLower}`, slot: 'In that case' },
          { en: `Before we finish, ${lowerClean}`, pl: `Zanim skończymy — ${plLower}`, slot: 'Before we finish' },
          { en: `Right now, ${lowerClean}`, pl: `Teraz — ${plLower}`, slot: 'Right now' }
        ]
      ];
    } else if (startsWithDont) {
      impSets = [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: exText, pl: `W kontekście: ${item.translation}`, slot: baseClean },
          { en: `Please ${lowerClean}`, pl: `Proszę — ${plLower}`, slot: 'Please' }
        ],
        [
          { en: `Trust me, ${lowerClean}`, pl: `Zaufaj mi — ${plLower}`, slot: 'Trust me' },
          { en: `Remember, ${lowerClean}`, pl: `Pamiętaj — ${plLower}`, slot: 'Remember' },
          { en: `Just ${lowerClean}`, pl: `Po prostu — ${plLower}`, slot: 'Just' }
        ],
        [
          { en: `Seriously, ${lowerClean}`, pl: `Serio — ${plLower}`, slot: 'Seriously' },
          { en: `Honestly, ${lowerClean}`, pl: `Szczerze — ${plLower}`, slot: 'Honestly' },
          { en: `Whatever happens, ${lowerClean}`, pl: `Cokolwiek się stanie — ${plLower}`, slot: 'Whatever happens' }
        ]
      ];
    } else if (/^let me\b/i.test(clean)) {
      impSets = [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: exText, pl: `W kontekście: ${item.translation}`, slot: baseClean },
          { en: `Hold on, ${lowerClean}`, pl: `Chwileczkę, ${plLower}`, slot: 'Hold on' }
        ],
        [
          { en: `One second — ${lowerClean}`, pl: `Sekundkę — ${plLower}`, slot: 'One second' },
          { en: `Actually, ${lowerClean}`, pl: `W sumie — ${plLower}`, slot: 'Actually' },
          { en: `Please ${lowerClean}`, pl: `Proszę — ${plLower}`, slot: 'Please' }
        ],
        [
          { en: `Just ${lowerClean}`, pl: `Po prostu — ${plLower}`, slot: 'Just' },
          { en: `Before you go, ${lowerClean}`, pl: `Zanim pójdziesz — ${plLower}`, slot: 'Before you go' },
          { en: `Give me a moment — ${lowerClean}`, pl: `Daj mi chwilę — ${plLower}`, slot: 'Give me a moment' }
        ]
      ];
    } else if (/^please\b/i.test(clean)) {
      impSets = [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: exText, pl: `W kontekście: ${item.translation}`, slot: baseClean },
          { en: `When you have a moment, ${lowerClean}`, pl: `Gdy będziesz mieć chwilę, ${plLower}`, slot: 'When you have a moment' }
        ],
        [
          { en: `If you don't mind, ${lowerClean}`, pl: `Jeśli nie masz nic przeciwko, ${plLower}`, slot: "If you don't mind" },
          { en: `Hey, ${lowerClean}`, pl: `Hej — ${plLower}`, slot: 'Hey' },
          { en: `Before the meeting, ${lowerClean}`, pl: `Przed spotkaniem — ${plLower}`, slot: 'Before the meeting' }
        ],
        [
          { en: `When you're ready, ${lowerClean}`, pl: `Gdy będziesz gotowy, ${plLower}`, slot: "When you're ready" },
          { en: `If possible, ${lowerClean}`, pl: `Jeśli to możliwe, ${plLower}`, slot: 'If possible' },
          { en: `Just to be safe, ${lowerClean}`, pl: `Tak dla pewności — ${plLower}`, slot: 'Just to be safe' }
        ]
      ];
    } else {
      const hasFirstPerson = /\b(me|my)\b/i.test(clean);
      impSets = [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: exText, pl: `W kontekście: ${item.translation}`, slot: baseClean },
          { en: `Please ${lowerClean}`, pl: `Proszę — ${plLower}`, slot: 'Please' }
        ],
        [
          { en: `Remember to ${lowerBase}.`, pl: `Pamiętaj, żeby: ${plLower}`, slot: 'Remember to' },
          { en: `Try to ${lowerBase}.`, pl: `Spróbuj: ${plLower}`, slot: 'Try to' },
          {
            en: hasFirstPerson ? `Could you ${lowerBase}?` : `We should ${lowerBase}.`,
            pl: hasFirstPerson ? `Czy mógłbyś: ${plLower}?` : `Powinniśmy: ${plLower}`,
            slot: hasFirstPerson ? 'Could you' : 'We should'
          }
        ],
        [
          { en: `Make sure to ${lowerBase}.`, pl: `Upewnij się, żeby: ${plLower}`, slot: 'Make sure to' },
          { en: `It helps to ${lowerBase}.`, pl: `Warto: ${plLower}`, slot: 'It helps to' },
          {
            en: hasFirstPerson ? `Just ${lowerClean}` : `Don't forget to ${lowerBase}.`,
            pl: hasFirstPerson ? `Po prostu — ${plLower}` : `Nie zapomnij: ${plLower}`,
            slot: hasFirstPerson ? 'Just' : "Don't forget to"
          }
        ]
      ];
    }

    const selected = impSets[normalizedSet];
    const result: PhrasePatternMatrix = {
      corePatternEn: `[Frame] + "${baseClean}"`,
      corePatternPl: `Konstrukcja z czasownikiem "${item.translation}" (Zestaw #${normalizedSet + 1})`,
      variants: [
        { english: selected[0].en, polish: selected[0].pl, slotHighlight: selected[0].slot },
        { english: selected[1].en, polish: selected[1].pl, slotHighlight: selected[1].slot },
        { english: selected[2].en, polish: selected[2].pl, slotHighlight: selected[2].slot }
      ]
    };
    PATTERN_CACHE.set(cacheKey, result);
    return result;
  }

  // 7. Complete Declarative Statements (safe conversational discourse openers — zero clashing tails)
  const startsWithHonestyMarker = /^(to be honest|honestly|actually|as far as i know|in my opinion|from my perspective|by the way|sorry)/i.test(clean);
  const exText = item.example && item.example.trim() ? item.example.trim() : clean;

  const statementSets: Array<
    [
      { en: string; pl: string; slot: string },
      { en: string; pl: string; slot: string },
      { en: string; pl: string; slot: string }
    ]
  > = startsWithHonestyMarker
    ? [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: exText, pl: `W pełnym zdaniu: ${item.translation}`, slot: baseClean },
          { en: `Right now, ${lowerClean}`, pl: `W tej chwili — ${plLower}`, slot: 'Right now' }
        ],
        [
          { en: `In this situation, ${lowerClean}`, pl: `W tej sytuacji — ${plLower}`, slot: 'In this situation' },
          { en: `Usually, ${lowerClean}`, pl: `Zazwyczaj — ${plLower}`, slot: 'Usually' },
          { en: `For me, ${lowerClean}`, pl: `Dla mnie — ${plLower}`, slot: 'For me' }
        ],
        [
          { en: `In my experience, ${lowerClean}`, pl: `Z mojego doświadczenia — ${plLower}`, slot: 'In my experience' },
          { en: `Most of the time, ${lowerClean}`, pl: `Przez większość czasu — ${plLower}`, slot: 'Most of the time' },
          { en: `In this case, ${lowerClean}`, pl: `W tym przypadku — ${plLower}`, slot: 'In this case' }
        ]
      ]
    : [
        [
          { en: clean, pl: item.translation, slot: baseClean },
          { en: `Honestly, ${lowerClean}`, pl: `Szczerze mówiąc — ${plLower}`, slot: 'Honestly' },
          { en: exText, pl: `W pełnym zdaniu: ${item.translation}`, slot: baseClean }
        ],
        [
          { en: `To be honest, ${lowerClean}`, pl: `Szczerze mówiąc — ${plLower}`, slot: 'To be honest' },
          { en: `Actually, ${lowerClean}`, pl: `Tak naprawdę — ${plLower}`, slot: 'Actually' },
          { en: `Believe me, ${lowerClean}`, pl: `Uwierz mi — ${plLower}`, slot: 'Believe me' }
        ],
        [
          { en: `By the way, ${lowerClean}`, pl: `A tak przy okazji — ${plLower}`, slot: 'By the way' },
          { en: `Just so you know, ${lowerClean}`, pl: `Tak żebyś wiedział — ${plLower}`, slot: 'Just so you know' },
          { en: `At the end of the day, ${lowerClean}`, pl: `Koniec końców — ${plLower}`, slot: 'At the end of the day' }
        ]
      ];

  const selected = statementSets[normalizedSet];
  const words = baseClean.split(/\s+/);
  const coreWords = words.slice(0, Math.min(3, Math.max(2, Math.floor(words.length * 0.6)))).join(' ');

  const result: PhrasePatternMatrix = {
    corePatternEn: words.length >= 4 ? `${coreWords} + [...]` : `[Opener] + "${baseClean}"`,
    corePatternPl: `Rdzeń zwrotu: "${item.translation}" (Zestaw #${normalizedSet + 1})`,
    variants: [
      { english: selected[0].en, polish: selected[0].pl, slotHighlight: selected[0].slot },
      { english: selected[1].en, polish: selected[1].pl, slotHighlight: selected[1].slot },
      { english: selected[2].en, polish: selected[2].pl, slotHighlight: selected[2].slot }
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
  } else if (lower.includes('interested in')) {
    polishTrapWrong = '❌ Interested about / Interested with';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Uwaga na kalkę — po angielsku jesteś zainteresowany W czymś: zawsze "interested IN", nigdy "about".';
    polishTrapExplanationEn =
      'English uses "interested IN", not "about" or "with".';
  } else if (lower.includes('good at') || lower.includes('bad at')) {
    polishTrapWrong = '❌ Good in English / Bad from math';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Uwaga na kalkę: po polsku mówimy "dobry W czymś", a po angielsku zawsze "good AT" (albo "bad AT").';
    polishTrapExplanationEn =
      'Use "good AT" or "bad AT" for skills, never "in".';
  } else if (lower.includes('afraid of') || lower.includes('scared of')) {
    polishTrapWrong = '❌ Afraid from...';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po angielsku boimy się przyimka OF — zawsze mówimy "afraid OF" albo "scared OF", nigdy "from".';
    polishTrapExplanationEn =
      'Use "afraid OF" / "scared OF", never "from".';
  } else if (lower.includes('wait for') || lower.includes('waiting for')) {
    polishTrapWrong = '❌ Wait on someone / Wait someone';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po polsku czekamy NA kogoś, ale po angielsku czekamy DLA kogoś — zawsze "wait FOR", nie "on".';
    polishTrapExplanationEn =
      'Always say "wait FOR someone", not "wait on".';
  } else if (lower.includes('listen to')) {
    polishTrapWrong = '❌ Listen music (bez "to")';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Czasownik "listen" jest jak celownik — zawsze kieruje uwagę DO dźwięku, więc wymaga "TO": "listen to".';
    polishTrapExplanationEn =
      '"Listen" always takes "TO" before the object ("listen to music").';
  } else if (lower.includes('discuss')) {
    polishTrapWrong = '❌ Discuss about the problem';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Uwaga na najczęstszą polską kalkę: po "discuss" NIE stawiamy "about" — mówimy od razu "discuss the topic".';
    polishTrapExplanationEn =
      'Never add "about" after "discuss".';
  } else if (lower.includes('married to')) {
    polishTrapWrong = '❌ Married with someone';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po polsku "żonaty Z kimś", ale po angielsku zawsze "married TO", nigdy "with".';
    polishTrapExplanationEn =
      'In English you are "married TO" someone, never "with".';
  } else if (lower.includes('get back to you')) {
    polishTrapWrong = '❌ I return to you';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Zamiast sztywnego "return to you", native speakerzy zawsze mówią "get back to you" — odezwę się później.';
    polishTrapExplanationEn =
      '"Get back to you" is the natural idiom for replying or calling back later.';
  } else if (lower.includes('used to')) {
    polishTrapWrong = '❌ I use to go... (bez "-d")';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Zwróć uwagę na nawyk z przeszłości: wyraźne "used to" oznacza "kiedyś zwykłem", a nie teraźniejsze używanie.';
    polishTrapExplanationEn =
      '"Used to" expresses past habits or states.';
  } else if (lower.includes('would you mind') || lower.includes('do you mind')) {
    polishTrapWrong = '❌ Do you mind to open...?';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po "would you mind" czasownik przyjmuje końcówkę "-ING" albo "if I..." — nigdy nie używaj "to".';
    polishTrapExplanationEn =
      'Follow "mind" with "-ing" or "if I...", not "to + verb".';
  } else if (lower.includes('make sure') || lower.includes('made sure')) {
    polishTrapWrong = '❌ Do sure / Be sure that...';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Po angielsku upewniamy się robiąc pewność: mówimy "make sure", a nie "do sure".';
    polishTrapExplanationEn =
      'Always use "make sure" to mean checking or ensuring something.';
  } else if (lower.includes('take care of')) {
    polishTrapWrong = '❌ Care about (w znaczeniu opiekować się)';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      '"Take care OF" to zająć się lub zaopiekować, a "care about" to tylko troszczyć się uczuciowo.';
    polishTrapExplanationEn =
      '"Take care OF" means handle or look after; "care about" means having feelings about something.';
  } else if (lower.includes('on time') || lower.includes('in time')) {
    polishTrapWrong = '❌ At time / On the time';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Zapamiętaj różnicę: "ON time" to punktualnie co do minuty, a "IN time" to zdążyć w ostatniej chwili.';
    polishTrapExplanationEn =
      '"ON time" means punctual; "IN time" means before it is too late.';
  } else if (lower.includes('for a while') || lower.includes('for two') || lower.includes('for years') || lower.includes('since ')) {
    polishTrapWrong = '❌ Since two years (zamiast "for")';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Przez jakiś czas trwania to zawsze "FOR" (np. for two days), a "SINCE" podaje konkretny punkt startu w przeszłości.';
    polishTrapExplanationEn =
      'Use "for" with durations and "since" with starting points.';
  } else if (lower.includes('actually')) {
    polishTrapWrong = '❌ Actually = aktualnie (false friend)';
    polishTrapRight = `✅ ${clean}`;
    polishTrapExplanationPl =
      'Uwaga na fałszywego przyjaciela: "actually" znaczy "właściwie / tak naprawdę", a nie "aktualnie" (currently).';
    polishTrapExplanationEn =
      '"Actually" means "in fact", not "currently".';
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

export function hasSpecificPolishTrapRule(phraseText: string): boolean {
  const lower = (phraseText || '').toLowerCase();
  const specificTriggers = [
    'depend on',
    'depends on',
    'looking forward to',
    'agree',
    'make sense',
    'makes sense',
    'take a photo',
    'take a picture',
    'take a break',
    'in charge of',
    'responsible for',
    "i'd like",
    'would like',
    'could you',
    'on the other hand',
    'by the way',
    'at the end of the day',
    'interested in',
    'good at',
    'bad at',
    'afraid of',
    'scared of',
    'wait for',
    'waiting for',
    'listen to',
    'discuss',
    'married to',
    'get back to you',
    'used to',
    'would you mind',
    'do you mind',
    'make sure',
    'made sure',
    'take care of',
    'on time',
    'in time',
    'for a while',
    'for two',
    'for years',
    'since ',
    'actually'
  ];
  return specificTriggers.some(t => lower.includes(t));
}

function sanitizeCueForPolishSpeech(raw: string): string {
  return (raw || '')
    .replace(/[❌✅💡🧠⚡🔥🐢🎯🔊🔁]/g, '')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/[„”"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Quick Win #3: Builds ONE concise 4-6 second spoken Polish memory anchor / Polish trap
 * to play before the slower 0.80x model when the driver misses a phrase twice in Car Mode.
 */
export function buildSpokenCarMemoryCuePl(
  item: PhraseItem,
  aiHook?: { polishTrapExplanationPl?: string; mentalImagePl?: string } | null
): string {
  const trapAi = sanitizeCueForPolishSpeech(aiHook?.polishTrapExplanationPl || '');
  if (trapAi && trapAi.length >= 16) {
    const trimmed = trapAi.length > 145 ? `${trapAi.slice(0, 142).trim()}...` : trapAi;
    return `Wskazówka pamięciowa: ${trimmed}`;
  }

  const imageAi = sanitizeCueForPolishSpeech(aiHook?.mentalImagePl || '');
  if (imageAi && imageAi.length >= 16) {
    const trimmed = imageAi.length > 145 ? `${imageAi.slice(0, 142).trim()}...` : imageAi;
    return `Skojarzenie: ${trimmed}`;
  }

  if (hasSpecificPolishTrapRule(item.phrase)) {
    const hook = getMemoryHookForPhrase(item);
    const trap = sanitizeCueForPolishSpeech(hook.polishTrapExplanationPl);
    if (trap) {
      const trimmed = trap.length > 145 ? `${trap.slice(0, 142).trim()}...` : trap;
      return `Uwaga na pułapkę: ${trimmed}`;
    }
  }

  // Fallback contextual cue anchored in real situation + opening rhythm chunk (never generic boilerplate)
  const cleanEn = item.phrase.split('/')[0]?.trim() || item.phrase.trim();
  const words = cleanEn.replace(/[.!?…]+$/, '').split(/\s+/).filter(Boolean);
  const secondWordClean = (words[1] || '').toLowerCase().replace(/[^a-z']/g, '');
  const danglingSecond = /^(a|an|the|to|of|in|on|at|for|with|thank|good|nice|great|my|your|our|this|that|no|not|are|is|am|be|do)$/.test(
    secondWordClean
  );
  const chunkSize = words.length >= 3 && danglingSecond ? 3 : Math.min(2, words.length);
  const openingChunk = words.slice(0, chunkSize).join(' ').replace(/[,:;]+$/, '');
  const cleanCtx = sanitizeCueForPolishSpeech(item.context || '').replace(/[.!?…]+$/, '').trim();
  if (cleanCtx && cleanCtx.length >= 6 && cleanCtx.length <= 70) {
    return `Skojarz z sytuacją: ${cleanCtx}. Zacznij od słów: ${openingChunk}.`;
  }
  return `Nie tłumacz słowo po słowie — złap początek zdania: ${openingChunk}, i powtórz jednym płynnym rytmem.`;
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
