import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Volume2, Clock, Award, Briefcase, EyeOff, Eye } from 'lucide-react';
import { EnglishLevel, ScenarioItem, UserPreferences } from '../types';
import type { ActiveScenarioContext } from '../types/buddy';
import { speakText } from '../services/aiService';
import { useLanguage } from '../i18n/LanguageContext';
import { ScrollablePillsBar } from '../components/ScrollablePillsBar';
import { getResolvedAppearance } from '../utils/appearance';

interface ScenariosViewProps {
  scenarios: ScenarioItem[];
  preferences: UserPreferences;
  onUpdatePreferences?: (prefs: Partial<UserPreferences>) => void;
  completedScenarioIds?: string[];
  onStartScenarioSession: (scenario: ScenarioItem) => void;
  onStartExamSimulation?: (examContext: ActiveScenarioContext) => void;
}

const EXAM_SIMULATIONS: Array<{
  id: string;
  titlePl: string;
  titleEn: string;
  badge: string;
  durationSec: number;
  examType: 'ielts' | 'fce' | 'job_interview';
  descPl: string;
  descEn: string;
  goal: string;
  cueCardBullets: string[];
  keyPhrases: string[];
}> = [
  {
    id: 'exam_ielts_part2_3',
    titlePl: 'IELTS Speaking (Part 2 Cue Card + Part 3 Discussion)',
    titleEn: 'IELTS Speaking (Part 2 Cue Card + Part 3 Discussion)',
    badge: 'IELTS Band 4.0–9.0 · 4:00 min',
    durationSec: 240,
    examType: 'ielts',
    descPl:
      'Oficjalna symulacja ustnego egzaminu IELTS: wypowiedź ciągła na podstawie karty zadań (Cue Card) oraz pogłębione pytania egzaminatora.',
    descEn:
      'Official IELTS Speaking simulation: 1-2 min long turn based on a Cue Card followed by examiner discussion questions.',
    goal: 'Describe a skill or project you learned recently, explain how you learned it, and discuss how technology changes adult education.',
    cueCardBullets: [
      'Describe a practical skill or project you learned recently',
      'Explain what steps you took and what was challenging',
      'Discuss why this skill is valuable for your future'
    ],
    keyPhrases: [
      'What really stood out to me was...',
      'At first, I found it quite challenging to...',
      'Looking at the bigger picture...'
    ]
  },
  {
    id: 'exam_cambridge_fce',
    titlePl: 'Cambridge B2 First (FCE) — Collaborative Task & Opinion',
    titleEn: 'Cambridge B2 First (FCE) — Collaborative Task & Opinion',
    badge: 'Cambridge B2 / C1 · 4:00 min',
    durationSec: 240,
    examType: 'fce',
    descPl:
      'Symulacja części 3 i 4 egzaminu Cambridge B2 First: wspólne rozważanie za i przeciw oraz uzasadnianie swojego wyboru przed egzaminatorem.',
    descEn:
      'Cambridge B2 First Parts 3 & 4 simulation: weighing pros and cons and justifying your decision with the examiner.',
    goal: 'Discuss the most effective ways to improve work-life balance and reach a reasoned conclusion with the examiner.',
    cueCardBullets: [
      'Compare remote work, flexible hours, and digital detox',
      'Weigh the advantages and drawbacks of each option',
      'Decide which factor has the biggest long-term impact'
    ],
    keyPhrases: [
      'On the one hand... on the other hand...',
      'Taking everything into account...',
      'I firmly believe that...'
    ]
  },
  {
    id: 'exam_job_interview',
    titlePl: 'Rozmowa Rekrutacyjna po Angielsku (HR & Technical Screening)',
    titleEn: 'Job Interview in English (HR & Competency Screening)',
    badge: 'Career / STAR Method · 5:00 min',
    durationSec: 300,
    examType: 'job_interview',
    descPl:
      'Symulacja rozmowy kwalifikacyjnej na stanowisko międzynarodowe z wykorzystaniem metody STAR (Situation, Task, Action, Result).',
    descEn:
      'Timed international job interview simulation using the STAR method (Situation, Task, Action, Result).',
    goal: 'Present your professional background clearly, answer a behavioral challenge question using STAR, and highlight your key strengths.',
    cueCardBullets: [
      'Introduce your core experience and professional strengths',
      'Describe a difficult problem you solved at work (STAR)',
      'Explain why you are a strong fit for an international team'
    ],
    keyPhrases: [
      'My main strength lies in...',
      'To tackle this challenge, I decided to...',
      'As a result, we managed to...'
    ]
  }
];

const PHRASE_TRANSLATIONS: Record<string, string> = {
  "I spent my weekend...": "Spędziłem swój weekend...",
  "What about you?": "A co u Ciebie?",
  "I'm planning to...": "Planuję...",
  "I usually wake up at...": "Zwykle budzę się o...",
  "First thing I do is...": "Pierwszą rzeczą, którą robię, jest...",
  "I prefer tea over coffee.": "Wolę herbatę od kawy.",
  "I have a dog named...": "Mam psa o imieniu...",
  "I walk him twice a day.": "Wyprowadzam go dwa razy dziennie.",
  "He loves playing fetch.": "Uwielbia bawić się w aportowanie.",
  "It's raining outside.": "Na zewnątrz pada deszcz.",
  "I love autumn because...": "Kocham jesień, ponieważ...",
  "The sun is shining today.": "Dziś świeci słońce.",
  "Busy day today, right?": "Pracowity dziś dzień, prawda?",
  "It's finally sunny outside!": "Wreszcie jest słonecznie na zewnątrz!",
  "Have a good afternoon.": "Miłego popołudnia.",
  "Can I get a latte, please?": "Czy mogę prosić o latte?",
  "For here or to go?": "Na miejscu czy na wynos?",
  "How much is that altogether?": "Ile to będzie razem?",
  "Hi, I live next door.": "Cześć, mieszkam obok.",
  "Nice to meet you!": "Miło Cię poznać!",
  "Welcome to the building.": "Witamy w budynku.",
  "Where is the fruit section?": "Gdzie jest dział z owocami?",
  "I would like a kilo of apples.": "Chciałbym kilogram jabłek.",
  "Can I pay by card?": "Czy mogę zapłacić kartą?",
  "Excuse me, what time is it?": "Przepraszam, która jest godzina?",
  "Is this the bus to the center?": "Czy to autobus do centrum?",
  "Thank you for your help.": "Dziękuję za pomoc.",
  "Today is my first day.": "Dzisiaj jest mój pierwszy dzień.",
  "Where is the coffee machine?": "Gdzie jest ekspres do kawy?",
  "Glad to work with you.": "Cieszę się, że będziemy razem pracować.",
  "Two tickets for the 7 PM show.": "Dwa bilety na seans o 19:00.",
  "In the middle row, please.": "W środkowym rzędzie, proszę.",
  "One large popcorn, please.": "Jeden duży popcorn, proszę.",
  "In my free time I...": "W wolnym czasie...",
  "I'm really into...": "Bardzo interesuję się...",
  "I used to play...": "Kiedyś grałem w...",
  "First, chop the onions...": "Najpierw posiekaj cebulę...",
  "Add a pinch of salt...": "Dodaj szczyptę soli...",
  "Let it simmer for 20 minutes.": "Gotuj na wolnym ogniu przez 20 minut.",
  "Could we get the menu, please?": "Czy moglibyśmy prosić menu?",
  "What do you recommend?": "Co polecasz?",
  "I'll have...": "Poproszę / Wezmę...",
  "Excuse me, how do I get to...": "Przepraszam, jak dojdę do...",
  "Turn left at the traffic lights.": "Skręć w lewo na światłach.",
  "It's within walking distance.": "To jest w zasięgu spaceru.",
  "Two return tickets to London, please.": "Poproszę dwa bilety powrotne do Londynu.",
  "Which platform does it depart from?": "Z którego peronu odjeżdża?",
  "Does this train require a seat reservation?": "Czy ten pociąg wymaga rezerwacji miejsc?",
  "Do you have this in medium?": "Czy macie to w rozmiarze M?",
  "Where is the fitting room?": "Gdzie jest przymierzalnia?",
  "It fits me perfectly.": "Pasuje na mnie idealnie.",
  "Where are the fresh vegetables?": "Gdzie są świeże warzywa?",
  "Are these apples locally grown?": "Czy te jabłka są z lokalnych upraw?",
  "Do you have gluten-free bread?": "Czy macie chleb bezglutenowy?",
  "Where can I find sci-fi novels?": "Gdzie znajdę powieści science-fiction?",
  "Who is the author of this bestseller?": "Kto jest autorem tego bestsellera?",
  "Do you sell gift cards?": "Czy sprzedajecie karty podarunkowe?",
  "I'd love to come! What can I bring?": "Chętnie przyjdę! Co mogę przynieść?",
  "Thank you for inviting me, but I'm busy.": "Dziękuję za zaproszenie, ale jestem zajęty.",
  "Maybe next time!": "Może następnym razem!",
  "Are you free on Tuesday morning?": "Czy jesteś wolny we wtorek rano?",
  "Let's meet at 10 AM.": "Spotkajmy się o 10:00.",
  "I'll send you a calendar invite.": "Wyślę Ci zaproszenie w kalendarzu.",
  "We always gather around...": "Zawsze zbieramy się wokół...",
  "It's a family tradition to...": "To rodzinna tradycja, aby...",
  "Everyone pitches in with...": "Każdy dokłada swoją cegiełkę do...",
  "Here is my passport.": "Oto mój paszport.",
  "Is my bag within the weight limit?": "Czy moja torba mieści się w limicie wagowym?",
  "Can I get a window seat?": "Czy mogę dostać miejsce przy oknie?",
  "I have a reservation under...": "Mam rezerwację na nazwisko...",
  "The air conditioning isn't working.": "Klimatyzacja nie działa.",
  "Could we get extra towels?": "Czy możemy prosić o dodatkowe ręczniki?",
  "I'd like to return this item.": "Chciałbym zwrócić ten produkt.",
  "It stopped working after two days.": "Przestał działać po dwóch dniach.",
  "Can I get a full refund?": "Czy mogę otrzymać pełny zwrot pieniędzy?",
  "I need something for a sore throat.": "Potrzebuję czegoś na ból gardła.",
  "Take one pill every eight hours.": "Bierz jedną tabletkę co osiem godzin.",
  "Do you need a doctor's prescription for this?": "Czy potrzebna jest na to recepta?",
  "I have over five years of experience in...": "Mam ponad pięć lat doświadczenia w...",
  "My main strength is...": "Moją główną zaletą jest...",
  "I'm eager to contribute to...": "Chcę chętnie wnieść wkład w...",
  "What brings you to this conference?": "Co sprowadza Cię na tę konferencję?",
  "Our company specializes in...": "Nasza firma specjalizuje się w...",
  "Let's connect on LinkedIn.": "Połączmy się na LinkedInie.",
  "What line of work are you in?": "W jakiej branży pracujesz?",
  "How do you know the host?": "Skąd znasz gospodarza?",
  "It's been great chatting with you.": "Świetnie się z Tobą rozmawiało.",
  "The plot twist blew my mind.": "Zwrot akcji zwalił mnie z nóg.",
  "I felt the ending was a bit rushed.": "Czułem, że zakończenie było trochę pospieszne.",
  "Who is your favorite character?": "Kto jest Twoją ulubioną postacią?",
  "By the time I turn...": "Zanim skończę...",
  "My primary objective is...": "Moim głównym celem jest...",
  "I'm aiming to...": "Dążę do tego, aby...",
  "We decided to remodel...": "Zdecydowaliśmy się wyremontować...",
  "It took months of planning...": "Zajęło to miesiące planowania...",
  "The layout is much better now.": "Układ pomieszczeń jest teraz o wiele lepszy.",
  "I'd like to pick up my rental.": "Chciałbym odebrać wynajęty samochód.",
  "Does this include full insurance?": "Czy to obejmuje pełne ubezpieczenie?",
  "What fuel policy applies?": "Jaka obowiązuje polityka paliwowa?",
  "My luggage didn't arrive on the carousel.": "Mój bagaż nie pojawił się na taśmie.",
  "Here is my baggage claim ticket.": "Oto mój kwit bagażowy.",
  "Where should it be delivered once found?": "Gdzie należy go dostarczyć po odnalezieniu?",
  "What is the processor and RAM capacity?": "Jaki jest procesor i pojemność pamięci RAM?",
  "Does it come with an international warranty?": "Czy posiada międzynarodową gwarancję?",
  "Are there any bundle deals?": "Czy są jakieś oferty pakietowe?",
  "As far as my tasks go...": "Jeśli chodzi o moje zadania...",
  "We are on track with...": "Idziemy zgodnie z planem z...",
  "Let's touch base tomorrow.": "Złapmy się jutro na krótką rozmowę.",
  "Given the current scope, we need more time.": "Biorąc pod uwagę obecny zakres, potrzebujemy więcej czasu.",
  "If we push the release by a week...": "Jeśli przesuniemy wydanie o tydzień...",
  "Let's compromise on this milestone.": "Pójdźmy na kompromis w kwestii tego etapu.",
  "You've shown great progress in...": "Pokazałeś ogromny postęp w...",
  "An area for improvement is...": "Obszarem do poprawy jest...",
  "Let's set goals for next quarter.": "Ustalmy cele na kolejny kwartał.",
  "What if we introduced a feature that...": "A gdybyśmy wprowadzili funkcję, która...",
  "Let's think outside the box.": "Pomyślmy nieszablonowo.",
  "That's a fascinating perspective.": "To fascynująca perspektywa.",
  "You won't believe what happened to me...": "Nie uwierzysz, co mi się przydarzyło...",
  "To make matters worse...": "Co gorsza...",
  "We couldn't stop laughing.": "Nie mogliśmy przestać się śmiać."
};

export const ScenariosView: React.FC<ScenariosViewProps> = ({
  scenarios,
  preferences,
  onUpdatePreferences,
  completedScenarioIds = [],
  onStartScenarioSession,
  onStartExamSimulation,
}) => {
  const { t, lang } = useLanguage();
  const appearance = getResolvedAppearance(preferences.appearance);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [showAllLevels, setShowAllLevels] = useState<boolean>(false);
  const [activePhraseByCard, setActivePhraseByCard] = useState<Record<string, string | null>>({});

  const toggleExamSimulatorVisibility = (visible: boolean) => {
    if (!onUpdatePreferences) return;
    onUpdatePreferences({
      appearance: {
        ...appearance,
        showExamSimulator: visible
      }
    });
  };

  const categories = ['All', 'Everyday Life', 'Travel', 'Shopping', 'Business', 'Social English'];

  const effectiveLevel: EnglishLevel = ['A1', 'A2', 'B1', 'B2'].includes(preferences.level)
    ? preferences.level
    : 'B2';

  const levelFiltered = showAllLevels
    ? scenarios.filter(s => ['A1', 'A2', 'B1', 'B2'].includes(s.level))
    : scenarios.filter(s => s.level === effectiveLevel);

  const filtered =
    selectedCategory === 'All'
      ? levelFiltered
      : levelFiltered.filter(s => s.category === selectedCategory);

  const completedSet = new Set(completedScenarioIds);
  const completedInScope = levelFiltered.filter(s => completedSet.has(s.id)).length;

  const handleTogglePhrase = (scenarioId: string, phrase: string) => {
    setActivePhraseByCard(prev => ({
      ...prev,
      [scenarioId]: prev[scenarioId] === phrase ? null : phrase,
    }));
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t('scenarios.title')}
            </h2>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {t('scenarios.completedCount', { done: completedInScope, total: levelFiltered.length })}
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('scenarios.subtitle')}
          </p>
        </div>

        {/* Toggle Current Level vs All Levels */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl self-start shrink-0">
          <button
            type="button"
            onClick={() => setShowAllLevels(false)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              !showAllLevels
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('scenarios.onlyLevel', { level: effectiveLevel })}
          </button>
          <button
            type="button"
            onClick={() => setShowAllLevels(true)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              showAllLevels
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('scenarios.allLevels')}
          </button>
        </div>
      </div>

      {/* Pillar 4: Timed Speaking Exam & Job Interview Simulator (Can be hidden in Settings -> Appearance or via quick button) */}
      {onStartExamSimulation && !appearance.showExamSimulator && onUpdatePreferences && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => toggleExamSimulatorVisibility(true)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>
              {lang === 'en'
                ? 'Show Speaking Exam Simulator (IELTS / FCE)'
                : 'Pokaż Symulator Egzaminu Ustnego (IELTS / FCE)'}
            </span>
          </button>
        </div>
      )}
      {onStartExamSimulation && appearance.showExamSimulator && (
        <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-950 rounded-3xl p-6 border border-indigo-800/60 text-white space-y-4 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-400 uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                <span>
                  {lang === 'en'
                    ? 'Timed Speaking Exam & Interview Simulator'
                    : 'Symulator Egzaminu Ustnego i Rekrutacji na Czas'}
                </span>
              </div>
              <h3 className="text-lg font-bold text-white">
                {lang === 'en'
                  ? 'IELTS Speaking · Cambridge B2 First (FCE) · International Job Interview'
                  : 'IELTS Speaking · Cambridge B2 First (FCE) · Rozmowa Rekrutacyjna STAR'}
              </h3>
              <p className="text-xs text-indigo-200/80">
                {lang === 'en'
                  ? 'Includes a live countdown timer, Cue Card checklist in AI Buddy, and a 4-criteria IELTS Band & CEFR assessment sheet in your session report.'
                  : 'Obejmuje zegar odliczający czas (Cue Card) w AI Buddy oraz oficjalny 4-kryteriowy arkusz oceny IELTS Band (4.0–9.0) i CEFR w raporcie sesji.'}
              </p>
            </div>
            {onUpdatePreferences && (
              <button
                type="button"
                onClick={() => toggleExamSimulatorVisibility(false)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-indigo-200 text-[11px] font-semibold flex items-center gap-1.5 shrink-0 self-start transition-colors cursor-pointer"
                title={
                  lang === 'en'
                    ? 'Hide Exam Simulator (can also be toggled in Settings → Appearance)'
                    : 'Ukryj Symulator Egzaminu (możesz też przełączać w Ustawienia → Wygląd)'
                }
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Hide' : 'Ukryj'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {EXAM_SIMULATIONS.map(exam => (
              <div
                key={exam.id}
                className="rounded-2xl p-4 bg-white/10 border border-white/15 flex flex-col justify-between gap-3 hover:border-teal-400/60 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-teal-300">
                    <span className="inline-flex items-center gap-1">
                      {exam.examType === 'job_interview' ? (
                        <Briefcase className="w-3.5 h-3.5" />
                      ) : (
                        <Award className="w-3.5 h-3.5" />
                      )}
                      {exam.badge}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white leading-snug">
                    {lang === 'en' ? exam.titleEn : exam.titlePl}
                  </div>
                  <p className="text-xs text-indigo-100/85 leading-relaxed">
                    {lang === 'en' ? exam.descEn : exam.descPl}
                  </p>
                  <ul className="space-y-1 text-[11px] text-indigo-200/90 pt-1">
                    {exam.cueCardBullets.map((b, i) => (
                      <li key={i} className="leading-snug">
                        • {b}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onStartExamSimulation({
                      id: exam.id,
                      title: lang === 'en' ? exam.titleEn : exam.titlePl,
                      description: lang === 'en' ? exam.descEn : exam.descPl,
                      goal: exam.goal,
                      keyPhrases: exam.keyPhrases,
                      mode: 'exam_simulation',
                      autoStartGreeting: true,
                      examConfig: {
                        examType: exam.examType,
                        totalSeconds: exam.durationSec,
                        cueCardBullets: exam.cueCardBullets
                      }
                    })
                  }
                  className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'en' ? 'Start Timed Exam' : 'Rozpocznij Egzamin na Czas'}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Category Filter Tabs */}
      <ScrollablePillsBar className="py-0.5">
        {categories.map(cat => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedCategory === cat
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-500'
            }`}
          >
            {cat}
          </button>
        ))}
      </ScrollablePillsBar>

      {/* Scenario Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map(scenario => {
          const isCompleted = completedSet.has(scenario.id);
          const activePhrase = activePhraseByCard[scenario.id];
          const activeTranslation = activePhrase
            ? PHRASE_TRANSLATIONS[activePhrase] || activePhrase
            : null;

          return (
            <div
              key={scenario.id}
              className={`rounded-3xl p-6 border space-y-4 flex flex-col justify-between transition-colors ${
                isCompleted
                  ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300/80 dark:border-emerald-800/70'
                  : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-indigo-500/50'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span className="text-indigo-600 dark:text-indigo-400">{scenario.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{scenario.category}</span>
                  </div>
                  {isCompleted && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('scenarios.completedBadge')}</span>
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {scenario.title}
                </h3>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {scenario.description}
                </p>

                <div className="space-y-2 pt-2">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('scenarios.keyExpressions')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {scenario.keyPhrases.map((phrase, idx) => {
                      const isSelected = activePhrase === phrase;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleTogglePhrase(scenario.id, phrase)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-600 text-white font-semibold'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-600 dark:hover:text-indigo-300'
                          }`}
                        >
                          "{phrase}"
                        </button>
                      );
                    })}
                  </div>

                  {/* Mobile-Friendly Tap-to-Translate & Audio Drawer */}
                  {activePhrase && activeTranslation && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 animate-in fade-in">
                      <div className="min-w-0 text-xs space-y-0.5">
                        <div className="fb-phrase-en font-semibold text-slate-900 dark:text-white">
                          {activePhrase}
                        </div>
                        <div className="fb-phrase-pl text-slate-600 dark:text-slate-300">
                          PL: {activeTranslation}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            activePhrase,
                            preferences.accent,
                            preferences.speechRate || 0.95,
                            preferences.selectedVoiceURI,
                            preferences.speechPitch
                          )
                        }
                        className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 flex items-center justify-center shrink-0 cursor-pointer"
                        title={t('report.listen')}
                        aria-label={t('report.listen')}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartScenarioSession(scenario)}
                className="w-full min-h-[44px] mt-3 py-2.5 px-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-600 hover:text-white text-indigo-600 dark:text-indigo-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{isCompleted ? t('scenarios.repeatSim') : t('scenarios.startSim')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
