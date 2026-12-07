import React from 'react';
import {
  Mic,
  Flame,
  Clock,
  Award,
  Volume2,
  BookmarkPlus,
  ArrowRight,
  Sparkles,
  Compass,
  BookOpen,
  BarChart2,
  RotateCw,
  Zap,
  Headphones,
  Car
} from 'lucide-react';
import { UserPreferences, DailyStats, PhraseItem } from '../types';
import type { VocabularyProgressStats } from '../utils/storage';
import { speakText } from '../services/aiService';
import { useLanguage } from '../i18n/LanguageContext';
import { getResolvedAppearance } from '../utils/appearance';
import { PhraseLowFrictionDrawer } from '../components/PhraseLowFrictionDrawer';

interface DashboardViewProps {
  preferences: UserPreferences;
  onUpdatePreferences?: (prefs: Partial<UserPreferences>) => void;
  stats: DailyStats;
  vocabStats?: VocabularyProgressStats;
  dailyPhrase: PhraseItem;
  isDailyPhraseInBook?: boolean;
  dueTodayCount?: number;
  onNavigate: (tab: string) => void;
  onLaunchFastTalk?: () => void;
  onLaunchEspresso90s?: () => void;
  onOpenAudioCoach?: () => void;
  onStartPreChatPriming?: () => void;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onAddPhraseToBook: (phrase: PhraseItem) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  preferences,
  onUpdatePreferences,
  stats,
  vocabStats,
  dailyPhrase,
  isDailyPhraseInBook = false,
  dueTodayCount = 0,
  onNavigate,
  onLaunchFastTalk,
  onLaunchEspresso90s,
  onOpenAudioCoach,
  onStartPreChatPriming,
  onPracticePhraseSuccess,
  onAddPhraseToBook,
}) => {
  const { t, lang } = useLanguage();
  const [added, setAdded] = React.useState(false);
  const appearance = getResolvedAppearance(preferences.appearance);

  const handleAdd = () => {
    if (isDailyPhraseInBook) {
      onNavigate('phrasebook');
      return;
    }
    onAddPhraseToBook(dailyPhrase);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('dash.greeting.morning');
    if (hour < 18) return t('dash.greeting.afternoon');
    return t('dash.greeting.evening');
  };

  return (
    <div className="space-y-6 pb-24 px-4 sm:px-6 max-w-5xl mx-auto pt-4">
      {/* Greeting Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg">
        <div className="absolute top-0 right-0 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-indigo-200/90 text-xs font-medium">
              <span>{t('dash.levelLabel', { level: preferences.level })}</span>
              <span aria-hidden="true">·</span>
              <span>{preferences.accent === 'british' ? 'British English' : 'American English'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
              {getGreeting()}, {preferences.name}!
            </h2>
            <p className="text-indigo-200/85 text-sm max-w-md leading-relaxed">
              {t('dash.subtitle')}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
            {onLaunchFastTalk && (
              <button
                type="button"
                onClick={onLaunchFastTalk}
                className="min-h-[48px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
              >
                <Zap className="w-5 h-5" />
                <span>Fast-Talk (3s/5s/10s)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('buddy')}
              className="min-h-[48px] px-6 py-3.5 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-3 shadow-lg shadow-teal-500/20 hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-5 h-5" />
              <span>{t('dash.talkWithBuddy')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Pillar 5: Espresso 90s + Pillar 1: Audio Coach + Pillar 4: 3-Phrase Mission Bar */}
      {(appearance.enablePillar5Espresso90s ||
        appearance.enablePillar1AudioCoach ||
        appearance.enablePillar4PreChatPriming) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {appearance.enablePillar5Espresso90s && onLaunchEspresso90s && (
            <button
              type="button"
              onClick={onLaunchEspresso90s}
              className="p-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white text-left shadow-md hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-black/20 px-2.5 py-0.5 rounded-full">
                  <Zap className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Pillar 5 · Zero-Click' : 'Filar 5 · Zero Klikania'}</span>
                </div>
                <div className="text-base font-extrabold">
                  {lang === 'en' ? '⚡ Espresso 90 Seconds' : '⚡ Espresso 90 sekund'}
                </div>
                <div className="text-xs text-white/90 leading-snug">
                  {lang === 'en'
                    ? '5 personalized phrases by voice (Always-On Mic)'
                    : '5 najważniejszych zwrotów na dziś głosem (Mikrofon na stałe)'}
                </div>
              </div>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>
          )}

          {appearance.enablePillar1AudioCoach && onOpenAudioCoach && (
            <button
              type="button"
              onClick={onOpenAudioCoach}
              className="p-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-teal-600 text-white text-left shadow-md hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-black/20 px-2.5 py-0.5 rounded-full">
                  <Headphones className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Pillar 1 · Pimsleur Mode' : 'Filar 1 · Styl Pimsleur'}</span>
                </div>
                <div className="text-base font-extrabold">
                  {lang === 'en' ? '🎧 Pocket Audio Coach' : '🎧 Słuchawki w Kieszeni'}
                </div>
                <div className="text-xs text-white/90 leading-snug">
                  {lang === 'en'
                    ? 'Polish prompt → pause → English model (zero screen)'
                    : 'Pytanie PL → Pauza na odpowiedź → Wzorzec EN (bez ekranu)'}
                </div>
              </div>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>
          )}

          {appearance.enablePillar4PreChatPriming && onStartPreChatPriming && (
            <button
              type="button"
              onClick={onStartPreChatPriming}
              className="p-4 rounded-2xl bg-gradient-to-r from-rose-600 to-pink-600 text-white text-left shadow-md hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-black/20 px-2.5 py-0.5 rounded-full">
                  <Flame className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Pillar 4 · Speak.com Mode' : 'Filar 4 · Styl Speak.com'}</span>
                </div>
                <div className="text-base font-extrabold">
                  {lang === 'en' ? '🔥 3-Phrase Chat Mission' : '🔥 Misja 3 Zwrotów w Czacie'}
                </div>
                <div className="text-xs text-white/90 leading-snug">
                  {lang === 'en'
                    ? 'AI Buddy provokes you to use 3 due phrases in live chat'
                    : 'AI Buddy prowokuje rozmowę, byś użył 3 dzisiejszych zwrotów'}
                </div>
              </div>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* Dedicated Car / Driver Hands-Free Mode Banner (can be hidden in Settings) */}
      {appearance.showCarModeCard !== false && (
        <button
          type="button"
          onClick={() => onNavigate('car')}
          className="w-full p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-amber-500/40 text-white text-left shadow-lg hover:border-amber-400 active:scale-[0.99] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
              <Car className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                <span>{lang === 'en' ? 'NEW · 100% HANDS-FREE IN CAR' : 'NOWOŚĆ · 100% HANDS-FREE ZA KIEROWNICĄ'}</span>
              </div>
              <div className="text-base sm:text-lg font-black">
                {lang === 'en'
                  ? '🚗 Car Driver Mode (Polish Prompt → English Answer → 3x 0.8x Correction)'
                  : '🚗 Tryb Samochodowy „Kierowca” (PL → Twoja odpowiedź EN → Korekta 3x 0.8x)'}
              </div>
              <div className="text-xs text-slate-300 leading-snug">
                {lang === 'en'
                  ? 'Night HUD cockpit, Wake Lock, voice commands ("Skip", "Repeat", "Hint"), Bluetooth delay compensation & spoken summary.'
                  : 'Nocny kokpit HUD, blokada wygaszania ekranu, komendy głosowe („Dalej”, „Powtórz”, „Podpowiedź”), filtr Bluetooth i głosowe podsumowanie trasy.'}
              </div>
            </div>
          </div>
          <div className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs sm:text-sm shrink-0">
            <span>{lang === 'en' ? 'Open Cockpit' : 'Otwórz Kokpit'}</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </button>
      )}

      {/* Optimal 5–10 Daily Phrases Queue + Quick Limit Selector */}
      {appearance.showSrsBanner && (
        <div className="bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-sm font-bold text-amber-950 dark:text-amber-100">
              <RotateCw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {dueTodayCount > 0
                  ? lang === 'en'
                    ? `You have ${dueTodayCount} phrases for today (optimal daily dose: 5–10 phrases)`
                    : `Masz ${dueTodayCount} zwrotów na dziś (optymalna dzienna porcja: ${preferences.dailyPhrasesLimit || 8} zwrotów)`
                  : lang === 'en'
                  ? `Today's batch of ${preferences.dailyPhrasesLimit || 8} phrases is complete! Great job.`
                  : `Dzisiejsza porcja (${preferences.dailyPhrasesLimit || 8} zwrotów) została ukończona! Świetna robota.`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800/90 dark:text-amber-200/80 pl-6">
              <span>{lang === 'en' ? 'Daily dose:' : 'Dzienna porcja nauki:'}</span>
              {([5, 8, 10] as const).map(limit => {
                const isSelected = (preferences.dailyPhrasesLimit || 8) === limit;
                return (
                  <button
                    key={limit}
                    type="button"
                    onClick={() => onUpdatePreferences?.({ dailyPhrasesLimit: limit })}
                    className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-white/80 dark:bg-slate-800 text-amber-900 dark:text-amber-200 hover:bg-amber-200/60'
                    }`}
                  >
                    {limit} {lang === 'en' ? '/ day' : 'dziennie'}
                  </button>
                );
              })}
              {vocabStats && vocabStats.practicedTodayCount > 0 && (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  · {lang === 'en' ? `Done today: ${vocabStats.practicedTodayCount}` : `Przećwiczono dziś: ${vocabStats.practicedTodayCount}`}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('phrasebook')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('dash.openDue')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Licznik Poznanych Słów oraz Zwrotów (Learned Words & Phrases Counter) */}
      {vocabStats && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-indigo-200/80 dark:border-indigo-900/60 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {lang === 'en'
                    ? 'Learned Words & Phrases Counter'
                    : 'Licznik Poznanych Słów oraz Zwrotów'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'en'
                    ? 'Your cumulative English vocabulary from practiced phrases, AI Buddy conversations, and mastered expressions'
                    : 'Twoje łączne słownictwo z przećwiczonych zwrotów, rozmów z AI Buddy oraz utrwalonych wyrażeń'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('phrasebook')}
              className="self-start sm:self-center px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <span>{lang === 'en' ? 'Open Phrasebook' : 'Otwórz bazę zwrotów'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* 1. Poznane Słowa */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50/90 to-white dark:from-indigo-950/40 dark:to-slate-900 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  {lang === 'en' ? '🔤 Learned Words' : '🔤 Poznane słowa (EN)'}
                </div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {vocabStats.learnedWordsCount}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {lang === 'en'
                    ? `${vocabStats.masteredWordsCount} mastered · ${vocabStats.totalAvailableWordsCount} in database`
                    : `${vocabStats.masteredWordsCount} utrwalonych · z ${vocabStats.totalAvailableWordsCount} w bazie`}
                </div>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-indigo-600/10 dark:bg-indigo-400/10 text-indigo-600 dark:text-indigo-300 font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums">
                {vocabStats.totalAvailableWordsCount > 0
                  ? `${Math.min(100, Math.round((vocabStats.learnedWordsCount / vocabStats.totalAvailableWordsCount) * 100))}%`
                  : '0%'}
              </div>
            </div>

            {/* 2. Poznane Zwroty (Łącznie w nauce + opanowane) */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-teal-50/90 to-white dark:from-teal-950/40 dark:to-slate-900 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-teal-700 dark:text-teal-300">
                  {lang === 'en' ? '💬 Learned Phrases' : '💬 Poznane zwroty'}
                </div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {vocabStats.learnedPhrasesCount}{' '}
                  <span className="text-xs font-semibold text-slate-400">
                    / {vocabStats.totalPhrasesCount}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {lang === 'en'
                    ? `${vocabStats.masteredPhrasesCount} mastered · ${vocabStats.inProgressPhrasesCount} in progress`
                    : `${vocabStats.masteredPhrasesCount} opanowanych · ${vocabStats.inProgressPhrasesCount} w nauce`}
                </div>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-teal-600/10 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300 font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums">
                {vocabStats.totalPhrasesCount > 0
                  ? `${Math.min(100, Math.round((vocabStats.learnedPhrasesCount / vocabStats.totalPhrasesCount) * 100))}%`
                  : '0%'}
              </div>
            </div>

            {/* 3. Dzisiejsza Porcja (5-10 zwrotów) */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/90 to-white dark:from-amber-950/40 dark:to-slate-900 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  {lang === 'en' ? '🎯 Daily Phrases Goal' : '🎯 Zwroty przećwiczone dziś'}
                </div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {vocabStats.practicedTodayCount}{' '}
                  <span className="text-xs font-semibold text-slate-400">
                    / {preferences.dailyPhrasesLimit || 8}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {dueTodayCount > 0
                    ? lang === 'en'
                      ? `${dueTodayCount} left for today`
                      : `Pozostało na dziś: ${dueTodayCount}`
                    : lang === 'en'
                    ? 'Daily target achieved!'
                    : 'Dzisiejszy cel osiągnięty!'}
                </div>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-amber-600/10 dark:bg-amber-400/10 text-amber-700 dark:text-amber-300 font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums">
                {Math.min(
                  100,
                  Math.round(
                    (vocabStats.practicedTodayCount / Math.max(1, preferences.dailyPhrasesLimit || 8)) * 100
                  )
                )}
                %
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Daily Progress Stats */}
      {appearance.showDashboardStats && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {t('dash.stat.days', { count: stats.streakDays })}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {t('dash.stat.streak')}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {stats.minutesToday} / {preferences.dailyGoalMinutes}m
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {t('dash.stat.dailyGoal')}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {vocabStats ? `${vocabStats.learnedPhrasesCount} (${stats.phrasesMastered})` : stats.phrasesMastered}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {lang === 'en' ? 'Learned (Mastered)' : 'Poznane zwroty (Opanowane)'}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <BarChart2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {stats.confidenceScore}%
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {t('dash.stat.confidence')}
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Quick Actions Grid */}
      {appearance.showQuickActions && (
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t('dash.quickActions')}
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {onLaunchFastTalk && (
            <button
              type="button"
              onClick={onLaunchFastTalk}
              className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-transparent dark:from-amber-500/15 dark:to-slate-900 border border-amber-300/80 dark:border-amber-800/70 text-left hover:border-amber-500 transition-all group cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center mb-3 group-hover:scale-105 transition-transform shadow-xs">
                <Zap className="w-5 h-5" />
              </div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                ⚡ Fast-Talk
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === 'en'
                  ? '5–20 phrases · 3s/5s/10s reflex + AI report'
                  : '5–20 zwrotów na czas (3s/5s/10s) + raport AI'}
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('practice')}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-left hover:border-indigo-500/60 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-slate-900 dark:text-white">
              {t('dash.action.practice')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('dash.action.practiceDesc')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('scenarios')}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-left hover:border-teal-500/60 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <Compass className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-slate-900 dark:text-white">
              {t('dash.action.scenarios')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('dash.action.scenariosDesc')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('custom')}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-left hover:border-pink-500/60 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-pink-50 dark:bg-pink-950/50 text-pink-600 dark:text-pink-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-slate-900 dark:text-white">
              {t('dash.action.custom')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('dash.action.customDesc')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-left hover:border-purple-500/60 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <BarChart2 className="w-5 h-5" />
            </div>
            <div className="font-semibold text-sm text-slate-900 dark:text-white">
              {t('dash.action.reports')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('dash.action.reportsDesc')}
            </div>
          </button>
        </div>
      </div>
      )}

      {/* Daily Phrase Card */}
      {appearance.showDailyPhraseCard && (
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('dash.dailyPhrase')} · {dailyPhrase.level || preferences.level} · {dailyPhrase.category}
          </div>
          <button
            type="button"
            onClick={() =>
              speakText(
                dailyPhrase.phrase,
                preferences.accent,
                preferences.speechRate || 0.95,
                preferences.selectedVoiceURI,
                preferences.speechPitch
              )
            }
            className="min-w-[40px] min-h-[40px] rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 transition-colors flex items-center justify-center cursor-pointer"
            title={t('dash.listen')}
            aria-label={t('dash.listen')}
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1">
          <h4 className="fb-phrase-en text-xl font-bold text-slate-900 dark:text-white">
            "{dailyPhrase.phrase}"
          </h4>
          <p className="fb-phrase-pl text-sm font-medium text-slate-600 dark:text-slate-300">
            {dailyPhrase.translation}
          </p>
        </div>

        {appearance.showExampleSentences && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 fb-phrase-example text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
            <div>
              <strong className="text-slate-900 dark:text-white">{t('dash.context')}:</strong> {dailyPhrase.context}
            </div>
            <div>
              <strong className="text-slate-900 dark:text-white">{t('dash.example')}:</strong> "{dailyPhrase.example}"
            </div>
          </div>
        )}

        {/* Pillar 2 (3 Lego Variants) & Pillar 6 (Memory Hook & Polish Native Trap) */}
        <PhraseLowFrictionDrawer
          item={dailyPhrase}
          preferences={preferences}
          showPillar2PatternDrill={appearance.enablePillar2PatternDrill}
          showPillar6MemoryHooks={appearance.enablePillar6MemoryHooks}
          onPracticePhraseSuccess={onPracticePhraseSuccess}
        />

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={handleAdd}
            disabled={added}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              added
                ? 'bg-emerald-600 text-white'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>
              {added
                ? t('dash.addedToBook')
                : isDailyPhraseInBook
                ? t('dash.practiceInBook')
                : t('dash.addToBook')}
            </span>
          </button>
        </div>
      </div>
      )}
    </div>
  );
};
