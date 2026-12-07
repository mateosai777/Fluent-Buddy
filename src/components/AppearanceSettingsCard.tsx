import React, { useState } from 'react';
import {
  Palette,
  Type,
  Layout,
  Eye,
  EyeOff,
  RotateCcw,
  Sun,
  Moon,
  Sparkles,
  Volume2,
  Check,
  Sliders
} from 'lucide-react';
import {
  AppearanceConfig,
  BorderRadiusPreset,
  ButtonSizePreset,
  CardDensityPreset,
  FontFamilyPreset,
  MenuSizePreset,
  TabType,
  ThemePresetId,
  UserPreferences
} from '../types';
import {
  DEFAULT_APPEARANCE,
  THEME_PRESETS,
  getResolvedAppearance
} from '../utils/appearance';
import { useLanguage } from '../i18n/LanguageContext';

interface AppearanceSettingsCardProps {
  preferences: UserPreferences;
  onUpdatePreferences: (newPrefs: Partial<UserPreferences>) => void;
}

type AppearanceSectionTab =
  | 'themes'
  | 'colors'
  | 'fonts'
  | 'menu_buttons'
  | 'visibility'
  | 'pillars';

export const AppearanceSettingsCard: React.FC<AppearanceSettingsCardProps> = ({
  preferences,
  onUpdatePreferences
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const [activeSubTab, setActiveSubTab] = useState<AppearanceSectionTab>('pillars');
  const [resetSuccess, setResetSuccess] = useState(false);

  const appearance = getResolvedAppearance(preferences.appearance);

  const updateAppearance = (patch: Partial<AppearanceConfig>) => {
    const next: AppearanceConfig = {
      ...appearance,
      ...patch
    };
    onUpdatePreferences({ appearance: next });
  };

  const handleResetAppearance = () => {
    onUpdatePreferences({
      appearance: { ...DEFAULT_APPEARANCE }
    });
    setResetSuccess(true);
    setTimeout(() => setResetSuccess(false), 2500);
  };

  const toggleNavTab = (tabId: TabType) => {
    const current = appearance.visibleNavTabs;
    const exists = current.includes(tabId);
    let next: TabType[];
    if (exists) {
      if (current.length <= 1) return; // Allow reducing down to a single icon on the bottom menu
      next = current.filter(t => t !== tabId);
    } else {
      next = [...current, tabId];
    }
    updateAppearance({ visibleNavTabs: next });
  };

  const navTabMeta: Array<{ id: TabType; labelPl: string; labelEn: string }> = [
    { id: 'dashboard', labelPl: 'Start (Dashboard)', labelEn: 'Home (Dashboard)' },
    { id: 'buddy', labelPl: 'AI Buddy (Rozmowa)', labelEn: 'AI Buddy (Voice Chat)' },
    { id: 'car', labelPl: 'Kierowca (Tryb Samochodowy Hands-Free)', labelEn: 'Driver (Car Hands-Free Mode)' },
    { id: 'scenarios', labelPl: 'Scenariusze i Egzaminy', labelEn: 'Scenarios & Exams' },
    { id: 'phrasebook', labelPl: 'Moje Zwroty (Fiszki)', labelEn: 'Phrasebook' },
    { id: 'practice', labelPl: 'Trening Dzienny (Skrót w menu)', labelEn: 'Daily Practice (Pin to Nav)' },
    { id: 'custom', labelPl: 'Własne Tematy AI (Skrót w menu)', labelEn: 'Custom AI Topics (Pin to Nav)' },
    { id: 'analytics', labelPl: 'Raporty i Statystyki', labelEn: 'Reports & Analytics' },
    { id: 'settings', labelPl: 'Ustawienia', labelEn: 'Settings' }
  ];

  const visibilityToggles: Array<{
    key: keyof AppearanceConfig;
    titlePl: string;
    titleEn: string;
    descPl: string;
    descEn: string;
    badge: string;
  }> = [
    {
      key: 'showCarModeCard',
      titlePl: 'Karta „🚗 Tryb Samochodowy (Kierowca)” na ekranie Start',
      titleEn: 'Car Driver Mode Banner on Home Screen',
      descPl: 'Kafelek szybkiego uruchomienia kokpitu Hands-Free dla kierowcy na ekranie głównym',
      descEn: 'Quick-launch banner for the Hands-Free Car Cockpit on the main Dashboard',
      badge: 'Kierowca'
    },
    {
      key: 'showExamSimulator',
      titlePl: 'Symulator Egzaminu Ustnego (IELTS / FCE / Rekrutacja)',
      titleEn: 'Timed Speaking Exam & Job Interview Simulator',
      descPl: 'Duży kafelek egzaminów na czas na górze zakładki Scenariusze',
      descEn: 'Timed exam simulation banner at the top of Scenarios tab',
      badge: 'Scenariusze'
    },
    {
      key: 'showDailyPhraseCard',
      titlePl: 'Karta „Zwrot Dnia” na ekranie Start',
      titleEn: 'Daily Phrase of the Day Card on Home',
      descPl: 'Wyróżniona karta z codziennym zwrotem do przećwiczenia na Dashboardzie',
      descEn: 'Featured daily phrase card on the main Dashboard',
      badge: 'Dashboard'
    },
    {
      key: 'showDashboardStats',
      titlePl: 'Kafelki Statystyk (Dni z rzędu, Minuty, Zwroty, Pewność)',
      titleEn: 'Dashboard KPI Stat Tiles (Streak, Minutes, Phrases, Confidence)',
      descPl: '4 kafelki podsumowania postępów na górze ekranu Start',
      descEn: '4 progress summary tiles at the top of the Home screen',
      badge: 'Dashboard'
    },
    {
      key: 'showQuickActions',
      titlePl: 'Szybkie Akcje (Rozmowa, Scenariusz, Własny Temat)',
      titleEn: 'Quick Action Tiles on Home',
      descPl: 'Kafelki szybkiego startu po prawej stronie ekranu Start',
      descEn: 'Quick start action cards on the right side of the Dashboard',
      badge: 'Dashboard'
    },
    {
      key: 'showSrsBanner',
      titlePl: 'Pasek powtórek SRS („Do powtórki dziś”)',
      titleEn: 'Spaced Repetition (SRS) Due Banner',
      descPl: 'Powiadomienie o liczbie zwrotów zaplanowanych na dziś wg krzywej zapominania',
      descEn: 'Notification bar showing phrases due for review today',
      badge: 'Dashboard'
    },
    {
      key: 'showAiAvatar',
      titlePl: 'Animowany Awatar AI Buddy nad oknem rozmowy',
      titleEn: 'Animated AI Buddy Avatar Banner above Chat',
      descPl: 'Wizualny pasek z awatarem trenera i wskaźnikiem mówienia w AI Buddy',
      descEn: 'Visual coach avatar and speaking waveform banner in AI Buddy',
      badge: 'AI Buddy'
    },
    {
      key: 'showScenarioChallengeBar',
      titlePl: 'Pasek wyzwań i zwrotów aktywnego scenariusza',
      titleEn: 'Active Scenario Challenge & Key Phrases Bar',
      descPl: 'Lista zwrotów do odhaczenia i zegar egzaminacyjny nad oknem czatu',
      descEn: 'Checklist of target phrases and exam timer above the chat window',
      badge: 'AI Buddy'
    },
    {
      key: 'showWordRecoveryCard',
      titlePl: 'Karta „Chodziło Ci o...” (Gentle Word Recovery)',
      titleEn: 'Gentle Word Recovery ("Did you mean...") Card in Chat',
      descPl: 'Zielona fiszka podpowiadająca angielskie słowo, gdy wtrącisz słowo po polsku',
      descEn: 'Green inline card suggesting the English word when you use a Polish word',
      badge: 'AI Buddy'
    },
    {
      key: 'showShadowingButton',
      titlePl: 'Przycisk „🎧 Shadowing (Tempo & Akcent)” na fiszkach',
      titleEn: 'Shadowing (Pace & Rhythm) Button on Phrase Cards',
      descPl: 'Trening powtarzania w tempie native speakera w Moich Zwrotach',
      descEn: 'Native-speaker rhythm and WPM shadowing drill button in Phrasebook',
      badge: 'Moje Zwroty'
    },
    {
      key: 'showPronunciationButton',
      titlePl: 'Przycisk „Ćwicz wymowę” na fiszkach',
      titleEn: 'Practice Pronunciation Button on Phrase Cards',
      descPl: 'Sprawdzanie dokładności wymowy słowo po słowie w Moich Zwrotach',
      descEn: 'Word-by-word pronunciation verification button in Phrasebook',
      badge: 'Moje Zwroty'
    },
    {
      key: 'showExampleSentences',
      titlePl: 'Zdania przykładowe i kontekst na kartach zwrotów',
      titleEn: 'Example Sentences & Context Box on Phrase Cards',
      descPl: 'Szare pole z kontekstem i przykładem użycia na każdej fiszce (można ukryć dla minimalistycznego widoku)',
      descEn: 'Gray box with usage context and example sentence on phrase cards',
      badge: 'Moje Zwroty'
    },
    {
      key: 'showPowerDrillInPractice',
      titlePl: 'Karta „Power Drill z Twoich rozmów” w Treningu Dziennym',
      titleEn: 'Personal Memory Power Drill in Daily Practice',
      descPl: 'Podpowiedzi słówek z Twoich ostatnich rozmów podczas układania zdań',
      descEn: 'Bonus challenge words from your recent AI Buddy chats during sentence practice',
      badge: 'Trening'
    },
    {
      key: 'showExamBandSheet',
      titlePl: 'Arkusz oceny egzaminacyjnej IELTS Band (4.0–9.0) & CEFR',
      titleEn: 'Official 4-Criteria IELTS Band & CEFR Assessment Sheet',
      descPl: '4-kryteriowy arkusz egzaminacyjny w Raporcie po zakończeniu rozmowy',
      descEn: '4-criteria IELTS Speaking Band assessment in the post-session Report',
      badge: 'Raporty'
    },
    {
      key: 'showVocabularyRadar',
      titlePl: 'Radar Bogactwa Słownictwa CEFR & Detektor prostych słów A1',
      titleEn: 'CEFR Vocabulary Radar & Overused Basic A1 Words Detector',
      descPl: 'Wykres poziomów słownictwa A1→B2+ oraz propozycje zamienników w Raporcie',
      descEn: 'CEFR lexical distribution bar and B1/B2 word upgrades in the Report',
      badge: 'Raporty'
    },
    {
      key: 'reducedMotion',
      titlePl: 'Redukcja animacji i efektów pulsowania (Accessibility)',
      titleEn: 'Reduced Motion & Pulse Animations',
      descPl: 'Wyłącza płynne przejścia i animacje pulsowania dla większego spokoju wzroku',
      descEn: 'Disables smooth transitions and pulsing animations for visual comfort',
      badge: 'Dostępność'
    }
  ];

  const hiddenCount = visibilityToggles.filter(item => {
    if (item.key === 'reducedMotion') return false;
    return !appearance[item.key];
  }).length;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {isEn
                  ? 'Appearance, Themes & Full UI Personalization'
                  : 'Wygląd, Motywy („Skórki”) i Pełna Personalizacja'}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                {isEn ? 'Custom Studio' : 'Studio Wyglądu'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEn
                ? 'Customize menu size, English/translation/example font sizes, button dimensions, theme skins, individual colors, and visible app modules.'
                : 'Dostosuj rozmiar menu, czcionki słów angielskich/tłumaczeń/przykładów, przyciski, skórki, własne kolory oraz widoczność modułów (np. ukryj Symulator Egzaminu).'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
          {/* Quick Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={() => onUpdatePreferences({ darkMode: !preferences.darkMode })}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-indigo-500 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {preferences.darkMode ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>{isEn ? 'Light Mode' : 'Tryb Jasny'}</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-600" />
                <span>{isEn ? 'Dark Mode' : 'Tryb Ciemny'}</span>
              </>
            )}
          </button>

          {/* Reset Appearance Button */}
          <button
            type="button"
            onClick={handleResetAppearance}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 dark:text-slate-300 hover:text-rose-600 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            title={isEn ? 'Restore default appearance' : 'Przywróć domyślny wygląd'}
          >
            {resetSuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600">{isEn ? 'Restored!' : 'Przywrócono!'}</span>
              </>
            ) : (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isEn ? 'Reset Default' : 'Domyślny wygląd'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Interactive Preview Box */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            {isEn ? 'Live Preview (Phrases, Chat & Buttons)' : 'Podgląd na żywo (Fiszki, Czat i Przyciski)'}
          </span>
          <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
            EN: {appearance.englishFontSizePx}px · PL: {appearance.translationFontSizePx}px · EX:{' '}
            {appearance.exampleFontSizePx}px
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Sample Phrase Card Preview */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
                Business · B2
              </span>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                ✓ Mastered
              </span>
            </div>
            <div>
              <div className="fb-phrase-en font-bold text-slate-900 dark:text-white">
                "Let's touch base tomorrow morning."
              </div>
              <div className="fb-phrase-pl font-medium text-slate-500 dark:text-slate-400 mt-1">
                Zdzwońmy się / skontaktujmy się jutro rano.
              </div>
            </div>
            {appearance.showExampleSentences && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 fb-phrase-example text-slate-600 dark:text-slate-300 italic">
                "Let's touch base tomorrow morning before the client presentation."
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{isEn ? 'Listen' : 'Posłuchaj'}</span>
              </button>
              {appearance.showShadowingButton && (
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                >
                  🎧 Shadowing
                </button>
              )}
            </div>
          </div>

          {/* Sample Chat Bubble Preview */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between gap-2.5 shadow-2xs">
            <div className="self-start max-w-[88%] rounded-2xl rounded-bl-xs px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 fb-chat-text">
              How do you usually prepare for an important meeting?
            </div>
            <div className="self-end max-w-[88%] rounded-2xl rounded-br-xs px-3.5 py-2.5 bg-indigo-600 text-white fb-user-bubble fb-chat-text">
              I always review the agenda and touch base with my team first.
            </div>
          </div>
        </div>
      </div>

      {/* Category Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          {
            id: 'pillars' as AppearanceSectionTab,
            icon: Sparkles,
            labelPl: '⚡ 6 Filarów Szybkiej Nauki',
            labelEn: '⚡ 6 Learning Pillars'
          },
          {
            id: 'themes' as AppearanceSectionTab,
            icon: Palette,
            labelPl: '1. Skórki',
            labelEn: '1. Skins'
          },
          {
            id: 'colors' as AppearanceSectionTab,
            icon: Sliders,
            labelPl: '2. Własne Kolory',
            labelEn: '2. Colors'
          },
          {
            id: 'fonts' as AppearanceSectionTab,
            icon: Type,
            labelPl: '3. Czcionki',
            labelEn: '3. Fonts'
          },
          {
            id: 'menu_buttons' as AppearanceSectionTab,
            icon: Layout,
            labelPl: '4. Menu i Przyciski',
            labelEn: '4. Menu & Buttons'
          },
          {
            id: 'visibility' as AppearanceSectionTab,
            icon: hiddenCount > 0 ? EyeOff : Eye,
            labelPl: `5. Wyświetlanie${hiddenCount > 0 ? ` (${hiddenCount})` : ''}`,
            labelEn: `5. Visibility${hiddenCount > 0 ? ` (${hiddenCount})` : ''}`
          }
        ].map(tab => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? tab.labelEn : tab.labelPl}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: THEMES ("SKÓRKI") */}
      {activeSubTab === 'themes' && (
        <div className="space-y-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Choose a curated color skin for the entire application or switch to Custom Mode to design your own palette:'
              : 'Wybierz jedną z gotowych skórek kolorystycznych dla całej aplikacji lub włącz Tryb Własny:'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(Object.keys(THEME_PRESETS) as Array<Exclude<ThemePresetId, 'custom'>>).map(skinId => {
              const skin = THEME_PRESETS[skinId];
              const isSelected = appearance.themePreset === skinId;
              return (
                <button
                  key={skin.id}
                  type="button"
                  onClick={() =>
                    updateAppearance({
                      themePreset: skin.id,
                      customPrimaryColor: skin.primaryHex
                    })
                  }
                  className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 ring-2 ring-indigo-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-5 h-5 rounded-full border border-white/40 shadow-xs shrink-0"
                          style={{ backgroundColor: skin.primaryHex }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                          style={{ backgroundColor: skin.secondaryHex }}
                        />
                      </div>
                      {isSelected && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          {isEn ? 'Active' : 'Aktywna'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {isEn ? skin.nameEn : skin.namePl}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {isEn ? skin.descEn : skin.descPl}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 pt-1">
                    {[skin.palette[400], skin.palette[500], skin.palette[600], skin.palette[700]].map(
                      (hex, i) => (
                        <span
                          key={i}
                          className="h-1.5 flex-1 rounded-full"
                          style={{ backgroundColor: hex }}
                        />
                      )
                    )}
                  </div>
                </button>
              );
            })}

            {/* Custom Skin Tile */}
            <button
              type="button"
              onClick={() => {
                updateAppearance({ themePreset: 'custom' });
                setActiveSubTab('colors');
              }}
              className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                appearance.themePreset === 'custom'
                  ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 ring-2 ring-indigo-600/20'
                  : 'border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-5 h-5 rounded-full border border-slate-300 shadow-xs"
                    style={{ backgroundColor: appearance.customPrimaryColor || '#4f46e5' }}
                  />
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    RGB / HEX
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Custom Color Skin' : 'Własna Skórka (Custom)'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {isEn
                    ? 'Pick your own primary accent, background, and text colors'
                    : 'Wybierz dowolny kolor z palety RGB dla akcentu, tła i tekstów'}
                </div>
              </div>
              <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                {isEn ? 'Configure colors →' : 'Konfiguruj kolory →'}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* SECTION 2: INDIVIDUAL CUSTOM COLORS */}
      {activeSubTab === 'colors' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Fine-tune individual colors for any element. Leave an element on "Auto" to automatically follow the active theme skin and Light/Dark mode.'
              : 'Dostosuj indywidualnie kolory poszczególnych elementów aplikacji. Kliknij „Auto”, aby dany element automatycznie dopasowywał się do wybranej skórki i trybu Jasny/Ciemny.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. Primary Accent Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Primary Accent & Buttons Color' : 'Główny kolor akcentu i przycisków'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Automatically generates a full 50–950 shade palette'
                    : 'Generuje pełną paletę odcieni dla przycisków i odznak'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={appearance.customPrimaryColor || '#4f46e5'}
                  onChange={e =>
                    updateAppearance({
                      themePreset: 'custom',
                      customPrimaryColor: e.target.value
                    })
                  }
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
            </div>

            {/* 2. English Words & Phrases Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'English Words & Phrases Color' : 'Kolor angielskich słów i zwrotów'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.customEnglishColor
                    ? appearance.customEnglishColor
                    : isEn
                    ? 'Auto (Theme default)'
                    : 'Auto (Domyślny dla motywu)'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={
                    appearance.customEnglishColor ||
                    (preferences.darkMode ? '#f8fafc' : '#0f172a')
                  }
                  onChange={e => updateAppearance({ customEnglishColor: e.target.value })}
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                {appearance.customEnglishColor && (
                  <button
                    type="button"
                    onClick={() => updateAppearance({ customEnglishColor: '' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            {/* 3. Polish Translations Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Translations Color' : 'Kolor polskich tłumaczeń'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.customTranslationColor
                    ? appearance.customTranslationColor
                    : isEn
                    ? 'Auto (Theme default)'
                    : 'Auto (Domyślny dla motywu)'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={
                    appearance.customTranslationColor ||
                    (preferences.darkMode ? '#94a3b8' : '#475569')
                  }
                  onChange={e => updateAppearance({ customTranslationColor: e.target.value })}
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                {appearance.customTranslationColor && (
                  <button
                    type="button"
                    onClick={() => updateAppearance({ customTranslationColor: '' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            {/* 4. Example Sentences Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Example Sentences Color' : 'Kolor zdań przykładowych'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.customExampleColor
                    ? appearance.customExampleColor
                    : isEn
                    ? 'Auto (Theme default)'
                    : 'Auto (Domyślny dla motywu)'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={
                    appearance.customExampleColor ||
                    (preferences.darkMode ? '#cbd5e1' : '#334155')
                  }
                  onChange={e => updateAppearance({ customExampleColor: e.target.value })}
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                {appearance.customExampleColor && (
                  <button
                    type="button"
                    onClick={() => updateAppearance({ customExampleColor: '' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            {/* 5. User Chat Bubble Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Your Chat Message Bubble Color' : 'Kolor Twoich dymków w czacie AI Buddy'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.customUserBubbleColor
                    ? appearance.customUserBubbleColor
                    : isEn
                    ? 'Auto (Primary accent)'
                    : 'Auto (Główny kolor akcentu)'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={
                    appearance.customUserBubbleColor ||
                    appearance.customPrimaryColor ||
                    '#4f46e5'
                  }
                  onChange={e => updateAppearance({ customUserBubbleColor: e.target.value })}
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                {appearance.customUserBubbleColor && (
                  <button
                    type="button"
                    onClick={() => updateAppearance({ customUserBubbleColor: '' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            {/* 6. Application Background Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Application Background Color' : 'Kolor tła całej aplikacji'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.customBgColor
                    ? appearance.customBgColor
                    : isEn
                    ? 'Auto (Follows Light/Dark mode)'
                    : 'Auto (Wg trybu Jasny/Ciemny)'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={
                    appearance.customBgColor ||
                    (preferences.darkMode ? '#020617' : '#f8fafc')
                  }
                  onChange={e => updateAppearance({ customBgColor: e.target.value })}
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                {appearance.customBgColor && (
                  <button
                    type="button"
                    onClick={() => updateAppearance({ customBgColor: '' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            {/* 7. Card / Tile Surface Background Color */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 sm:col-span-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Cards & Tiles Surface Color' : 'Kolor tła kafelków i kart'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.customCardBgColor
                    ? appearance.customCardBgColor
                    : isEn
                    ? 'Auto (White in Light Mode / Slate-900 in Dark Mode)'
                    : 'Auto (Biały w trybie jasnym / Grafitowy w trybie ciemnym)'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={
                    appearance.customCardBgColor ||
                    (preferences.darkMode ? '#0f172a' : '#ffffff')
                  }
                  onChange={e => updateAppearance({ customCardBgColor: e.target.value })}
                  className="w-9 h-9 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                {appearance.customCardBgColor && (
                  <button
                    type="button"
                    onClick={() => updateAppearance({ customCardBgColor: '' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: FONT SIZES & TYPOGRAPHY */}
      {activeSubTab === 'fonts' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 1. English Words & Phrases Font Size */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? 'English Words & Phrases Font Size'
                    : 'Rozmiar czcionki angielskich słów i zwrotów'}
                </label>
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {appearance.englishFontSizePx} px
                </span>
              </div>
              <input
                type="range"
                min={14}
                max={32}
                step={1}
                value={appearance.englishFontSizePx}
                onChange={e => updateAppearance({ englishFontSizePx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>14px (Kompaktowy)</span>
                <span>18px (Domyślny)</span>
                <span>32px (Bardzo duży)</span>
              </div>
            </div>

            {/* 2. Polish Translations Font Size */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Translations Font Size' : 'Rozmiar czcionki polskich tłumaczeń'}
                </label>
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {appearance.translationFontSizePx} px
                </span>
              </div>
              <input
                type="range"
                min={11}
                max={24}
                step={1}
                value={appearance.translationFontSizePx}
                onChange={e => updateAppearance({ translationFontSizePx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>11px (Drobny)</span>
                <span>14px (Domyślny)</span>
                <span>24px (Duży)</span>
              </div>
            </div>

            {/* 3. Example Sentences Font Size */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Examples & Context Font Size' : 'Rozmiar czcionki przykładów i kontekstu'}
                </label>
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {appearance.exampleFontSizePx} px
                </span>
              </div>
              <input
                type="range"
                min={11}
                max={22}
                step={1}
                value={appearance.exampleFontSizePx}
                onChange={e => updateAppearance({ exampleFontSizePx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>11px (Drobny)</span>
                <span>13px (Domyślny)</span>
                <span>22px (Duży)</span>
              </div>
            </div>

            {/* 4. AI Buddy Chat Messages Font Size */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'AI Buddy Chat Font Size' : 'Rozmiar czcionki rozmowy w AI Buddy'}
                </label>
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {appearance.chatFontSizePx} px
                </span>
              </div>
              <input
                type="range"
                min={12}
                max={24}
                step={1}
                value={appearance.chatFontSizePx}
                onChange={e => updateAppearance({ chatFontSizePx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>12px</span>
                <span>14px (Domyślny)</span>
                <span>24px</span>
              </div>
            </div>
          </div>

          {/* Global UI Scale & Font Family */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Global App Zoom / UI Scale' : 'Ogólna skala całego interfejsu (Zoom UI)'}
                </label>
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {appearance.uiScalePercent}%
                </span>
              </div>
              <input
                type="range"
                min={85}
                max={115}
                step={5}
                value={appearance.uiScalePercent}
                onChange={e => updateAppearance({ uiScalePercent: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>85%</span>
                <span>100% (Standard)</span>
                <span>115%</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                {isEn ? 'Typography / Font Family' : 'Krój czcionki aplikacji'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'inter', label: 'Inter UI' },
                    { id: 'system', label: 'Systemowa' },
                    { id: 'serif', label: 'Klasyczna Serif' },
                    { id: 'mono', label: 'JetBrains Mono' },
                    { id: 'dyslexic', label: 'Czytelna (Dyslexic)' }
                  ] as Array<{ id: FontFamilyPreset; label: string }>
                ).map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => updateAppearance({ fontFamily: f.id })}
                    className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      appearance.fontFamily === f.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: MENU SIZE, BUTTON SIZE & NAVIGATION TABS */}
      {activeSubTab === 'menu_buttons' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Menu Size */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Top & Bottom Menu Bar Size' : 'Rozmiar paska menu (górnego i dolnego)'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Adjusts navigation height, icon dimensions, and spacing'
                    : 'Zmienia wysokość paska nawigacji, wielkość ikon oraz odstępy'}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'small', labelPl: 'Małe', labelEn: 'Small' },
                    { id: 'compact', labelPl: 'Kompaktowe', labelEn: 'Compact' },
                    { id: 'normal', labelPl: 'Standardowe', labelEn: 'Standard' },
                    { id: 'large', labelPl: 'Duże', labelEn: 'Large' }
                  ] as Array<{ id: MenuSizePreset; labelPl: string; labelEn: string }>
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ menuSize: opt.id })}
                    className={`py-2.5 px-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      appearance.menuSize === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? opt.labelEn : opt.labelPl}
                  </button>
                ))}
              </div>

              {/* Show Menu Labels toggle */}
              <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isEn
                    ? 'Show text labels under bottom menu icons'
                    : 'Pokazuj podpisy tekstowe pod ikonami menu'}
                </span>
                <button
                  type="button"
                  onClick={() => updateAppearance({ showMenuLabels: !appearance.showMenuLabels })}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    appearance.showMenuLabels
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {appearance.showMenuLabels ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* Button Size */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Buttons Size Across App' : 'Rozmiar przycisków w aplikacji'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Controls button height, padding, and touch target comfort'
                    : 'Steruje wielkością, wypełnieniem i wygodą klikania przycisków'}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'small', labelPl: 'Małe', labelEn: 'Small' },
                    { id: 'compact', labelPl: 'Kompaktowe', labelEn: 'Compact' },
                    { id: 'normal', labelPl: 'Standardowe', labelEn: 'Standard' },
                    { id: 'large', labelPl: 'Duże (Touch)', labelEn: 'Large (Touch)' }
                  ] as Array<{ id: ButtonSizePreset; labelPl: string; labelEn: string }>
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ buttonSize: opt.id })}
                    className={`py-2.5 px-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      appearance.buttonSize === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? opt.labelEn : opt.labelPl}
                  </button>
                ))}
              </div>
            </div>

            {/* Corner Border Radius */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Buttons & Cards Corner Shape' : 'Kształt i zaokrąglenie rogów'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Choose sharp technical corners, modern rounded, or pill buttons'
                    : 'Wybierz ostre krawędzie, nowoczesne zaokrąglenia lub styl kapsułek'}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'sharp', labelPl: 'Ostre', labelEn: 'Sharp' },
                    { id: 'rounded', labelPl: 'Zaokrąglone', labelEn: 'Rounded' },
                    { id: 'pill', labelPl: 'Kapsułki (Pill)', labelEn: 'Pill Shape' }
                  ] as Array<{ id: BorderRadiusPreset; labelPl: string; labelEn: string }>
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ borderRadius: opt.id })}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      appearance.borderRadius === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? opt.labelEn : opt.labelPl}
                  </button>
                ))}
              </div>
            </div>

            {/* Card Padding / Density */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'Card & Tile Spacing Density' : 'Gęstość upakowania kafelków i kart'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'More content on screen (Compact) or more breathing room (Spacious)'
                    : 'Więcej treści na jednym ekranie (Kompaktowe) lub więcej oddechu (Przestronne)'}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'large', labelPl: 'Duże (Maksymalne)', labelEn: 'Max Packing (Large)' },
                    { id: 'compact', labelPl: 'Kompaktowe', labelEn: 'Compact' },
                    { id: 'normal', labelPl: 'Standardowe', labelEn: 'Standard' },
                    { id: 'spacious', labelPl: 'Przestronne', labelEn: 'Spacious' }
                  ] as Array<{ id: CardDensityPreset; labelPl: string; labelEn: string }>
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ cardDensity: opt.id })}
                    className={`py-2.5 px-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      appearance.cardDensity === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? opt.labelEn : opt.labelPl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Customizable Bottom Navigation Tabs */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {isEn
                  ? 'Customize Bottom Menu Bar Tabs (Pin or Hide Tabs)'
                  : 'Konfiguracja zakładek dolnego menu (Ukryj lub przypnij dodatkowe skróty)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Choose which tabs appear in the bottom navigation bar (even a single tab!). Settings are also always accessible from the top bar.'
                  : 'Wybierz, które ikonki mają wyświetlać się w dolnym pasku nawigacji (w tym kafelek Ustawienia). Jeśli zaznaczysz tylko jedną opcję, na dolnym menu będzie widoczna tylko ta jedna ikonka.'}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {navTabMeta.map(tab => {
                const isVisible = appearance.visibleNavTabs.includes(tab.id);
                const isLastRemaining = isVisible && appearance.visibleNavTabs.length <= 1;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => toggleNavTab(tab.id)}
                    title={
                      isLastRemaining
                        ? isEn
                          ? 'At least 1 tab must remain active'
                          : 'Co najmniej 1 zakładka musi pozostać aktywna'
                        : undefined
                    }
                    className={`p-2.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isVisible
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-700 dark:text-indigo-300'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300'
                    }`}
                  >
                    <span className="truncate">{isEn ? tab.labelEn : tab.labelPl}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        isVisible
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {isVisible ? (isEn ? 'Visible' : 'Widoczne') : isEn ? 'Hidden' : 'Ukryte'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: MODULE & SECTION VISIBILITY TOGGLES */}
      {activeSubTab === 'visibility' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Show or hide specific modules (such as the Timed Speaking Exam Simulator, IELTS sheet, or AI Avatar) to create a clean, distraction-free workspace:'
                : 'Włącz lub ukryj wybrane moduły (np. Symulator Egzaminu Ustnego, Arkusz IELTS, Awatar AI czy Przyklady na fiszkach), aby stworzyć własny, minimalistyczny interfejs:'}
            </p>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  updateAppearance({
                    showCarModeCard: true,
                    showExamSimulator: true,
                    showDailyPhraseCard: true,
                    showDashboardStats: true,
                    showQuickActions: true,
                    showSrsBanner: true,
                    showAiAvatar: true,
                    showScenarioChallengeBar: true,
                    showWordRecoveryCard: true,
                    showShadowingButton: true,
                    showPronunciationButton: true,
                    showExampleSentences: true,
                    showPowerDrillInPractice: true,
                    showExamBandSheet: true,
                    showVocabularyRadar: true
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs font-bold shrink-0 cursor-pointer"
              >
                {isEn ? 'Show All Modules' : 'Pokaż wszystkie moduły'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibilityToggles.map(item => {
              const isEnabled = Boolean(appearance[item.key]);
              return (
                <div
                  key={String(item.key)}
                  onClick={() => updateAppearance({ [item.key]: !isEnabled })}
                  className={`p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer ${
                    isEnabled
                      ? 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-800'
                      : 'bg-rose-50/30 dark:bg-rose-950/20 border-rose-200/70 dark:border-rose-900/40 opacity-80'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
                        {item.badge}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {isEn ? item.titleEn : item.titlePl}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {isEn ? item.descEn : item.descPl}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      updateAppearance({ [item.key]: !isEnabled });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                      isEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isEnabled ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Visible' : 'Widoczne'}</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Hidden' : 'Ukryte'}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 6: 6 LOW-FRICTION SPOKEN ACQUISITION PILLARS */}
      {activeSubTab === 'pillars' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50">
            <div>
              <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-200">
                {isEn
                  ? '⚡ 6 Pillars of Low-Friction Spoken Acquisition (Toggle Individual Pillars)'
                  : '⚡ 6 Filarów Szybkiego Przyswajania Mowy przy Minimalnym Wysiłku'}
              </div>
              <p className="text-[11px] text-indigo-800/80 dark:text-indigo-300/80 mt-0.5">
                {isEn
                  ? 'Each pillar can be enabled or disabled independently at any time. Disabling a pillar hides its buttons and deactivates its automation across Dashboard, Phrasebook, Daily Practice, and AI Buddy.'
                  : 'Każdy z 6 filarów neuro-lingwistycznych możesz w dowolnej chwili włączyć lub wyłączyć jednym kliknięciem. Wyłączenie filaru ukrywa jego przyciski oraz dezaktywuje automatyzację na ekranie Start, w Moich Zwrotach, Treningu Dziennym i Czacie AI Buddy.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  updateAppearance({
                    enablePillar1AudioCoach: true,
                    enablePillar2PatternDrill: true,
                    enablePillar3IntraSessionRecall: true,
                    enablePillar4PreChatPriming: true,
                    enablePillar5Espresso90s: true,
                    enablePillar6MemoryHooks: true
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                {isEn ? 'Enable All 6' : 'Włącz wszystkie 6'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(
              [
                {
                  key: 'enablePillar1AudioCoach' as keyof AppearanceConfig,
                  number: 'Filar 1',
                  badge: 'Styl Pimsleur · Hands-Free',
                  titlePl: '🎧 Tryb „Słuchawki w Kieszeni” (Hands-Free Audio Coach)',
                  titleEn: '🎧 Hands-Free Audio Coach (Pimsleur Loop)',
                  descPl:
                    'Trening bez patrzenia w ekran: Lektor czyta po polsku → Pauza na Twoją odpowiedź z ciągłym mikrofonem → Wzorzec native speakera EN → 3s na głośne echo. Dostępny na Dashboardzie, w Treningu Dziennym i Moich Zwrotach.',
                  descEn:
                    'Eyes-free audio loop: Polish TTS prompt → timed user speaking window → English native model → 3s echo repeat.'
                },
                {
                  key: 'enablePillar2PatternDrill' as keyof AppearanceConfig,
                  number: 'Filar 2',
                  badge: 'Styl Glossika / Speak.com',
                  titlePl: '🧩 Metoda „Klocków Lego” (3 Warianty / Pattern Chunking)',
                  titleEn: '🧩 Pattern Chunking (3 Lego Sentence Variants)',
                  descPl:
                    'Na każdej fiszce dodaje szufladę „🧩 3 Warianty (Klocki Lego)”: ten sam rdzeń zwrotu w 3 błyskawicznych zdaniach (twierdzenie, inny kontekst, pytanie) z weryfikacją głosem.',
                  descEn:
                    'Adds a 3-sentence pattern substitution drawer on every flashcard so your brain automates the core chunk instead of memorizing a single line.'
                },
                {
                  key: 'enablePillar3IntraSessionRecall' as keyof AppearanceConfig,
                  number: 'Filar 3',
                  badge: 'Ultra-Short Spaced Recall',
                  titlePl: '🔄 Algorytm „Pętla 5-25-120” (Powrót zwrotu w tej samej sesji)',
                  titleEn: '🔄 5-25-120 Intra-Session Spaced Recall Loop',
                  descPl:
                    'Gdy w Fast-Talk lub Audio Coachu pominiesz zwrot (lub zabraknie Ci czasu), aplikacja nie odkłada go na jutro, lecz automatycznie wstawia go ponownie za 2 karty oraz na końcu rundy.',
                  descEn:
                    'Automatically re-inserts missed or timed-out phrases 2 cards later and at the end of the round during Fast-Talk and Audio Coach.'
                },
                {
                  key: 'enablePillar4PreChatPriming' as keyof AppearanceConfig,
                  number: 'Filar 4',
                  badge: 'Active Production Transfer',
                  titlePl: '🔥 „Misja 3 Zwrotów” w Czacie z AI Buddy (Pre-Chat Priming)',
                  titleEn: '🔥 3-Phrase Speaking Mission in AI Buddy Chat',
                  descPl:
                    'Losuje 3 Twoje zwroty z dzisiejszych powtórek SRS / Gentle Word Recovery, przypina je nad czatem, a AI Buddy celowo zadaje pytania tak, abyś musiał ich naturalnie użyć w rozmowie.',
                  descEn:
                    'Selects 3 due SRS phrases, pins them above the chat with live checkmarks, and instructs AI Buddy to steer the conversation so you speak them naturally.'
                },
                {
                  key: 'enablePillar5Espresso90s' as keyof AppearanceConfig,
                  number: 'Filar 5',
                  badge: 'Zero-Decision Habit',
                  titlePl: '⚡ „Espresso 90 sekund” (1-Kliknięciowy Sprint Głosowy)',
                  titleEn: '⚡ Espresso 90 Seconds (1-Click Voice Micro-Session)',
                  descPl:
                    'Przycisk 1-Click na ekranie Start: automatycznie dobiera 5 najważniejszych zwrotów na dziś i uruchamia 90-sekundowy sprint głosowy ze stałym mikrofonem bez wybierania opcji.',
                  descEn:
                    '1-Click button on Dashboard that picks your top 5 priority phrases and launches a 90-second continuous-mic voice sprint.'
                },
                {
                  key: 'enablePillar6MemoryHooks' as keyof AppearanceConfig,
                  number: 'Filar 6',
                  badge: 'Dual-Coding & Prosody',
                  titlePl: '🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka',
                  titleEn: '🧠 AI Memory Hook, Breath Chunking & Polish Interference Trap',
                  descPl:
                    'Na każdej fiszce pokazuje skojarzenie obrazowe (Memory Hook), podział na grupy oddechowe [A] • [B] oraz kontrast ❌ Typowa kalka z polskiego vs ✅ Naturalny zwrot native speakera (+ wzbogacenie AI).',
                  descEn:
                    'Displays vivid memory hooks, prosodic breath chunks, and Polish L1 literal-translation trap warnings on flashcards with optional 1-click AI enrichment.'
                }
              ]
            ).map(pillar => {
              const isEnabled = Boolean(appearance[pillar.key]);
              return (
                <div
                  key={String(pillar.key)}
                  onClick={() => updateAppearance({ [pillar.key]: !isEnabled })}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                    isEnabled
                      ? 'bg-slate-50/80 dark:bg-slate-800/50 border-indigo-200 dark:border-indigo-900/60 shadow-2xs'
                      : 'bg-rose-50/30 dark:bg-rose-950/20 border-rose-200/70 dark:border-rose-900/40 opacity-80'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-600 text-white">
                          {pillar.number}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-300">
                          {pillar.badge}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          updateAppearance({ [pillar.key]: !isEnabled });
                        }}
                        className={`px-3 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                          isEnabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isEnabled ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{isEn ? 'ACTIVE (ON)' : 'WŁĄCZONY'}</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>{isEn ? 'DISABLED (OFF)' : 'WYŁĄCZONY'}</span>
                          </>
                        )}
                      </button>
                    </div>

                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {isEn ? pillar.titleEn : pillar.titlePl}
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isEn ? pillar.descEn : pillar.descPl}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
