import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense, lazy } from 'react';
import {
  UserPreferences,
  DailyStats,
  PhraseItem,
  ScenarioItem,
  CustomTopicItem,
  ConversationSession,
  ConversationMessage,
  SessionMistake,
  CarDrivePhraseReportItem
} from './types';
import {
  DEFAULT_PREFERENCES,
  INITIAL_STATS,
  INITIAL_PHRASES,
  INITIAL_SCENARIOS,
  INITIAL_CUSTOM_TOPICS,
  INITIAL_SESSIONS,
  loadStorage,
  saveStorage,
  getTodayDateKey,
  canAdvanceSrsToday,
  computeNextSrsState,
  computeLapseSrsState,
  isPhraseDueToday,
  getDailyDuePhrases,
  computeVocabularyProgressStats,
  getResolvedExaminerThresholds
} from './utils/storage';
import {
  evaluatePhraseUsedInSentence,
  mapExaminerToScoringStrictness
} from './utils/answerScore';
import { applyAppearanceToDocument, getResolvedAppearance } from './utils/appearance';
import { isSingleWordEntry, matchesActivePhraseLevel } from './data';
import { useBuddySettings } from './hooks/useBuddySettings';
import { useBuddyMemory } from './hooks/useBuddyMemory';
import type { BuddySettings, BuddyAnalystReport, ActiveScenarioContext } from './types/buddy';
import { LanguageProvider } from './i18n/LanguageContext';
import { translate } from './i18n/translations';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { HandsFreeAudioCoachModal } from './components/HandsFreeAudioCoachModal';
import {
  selectPreChatPrimingPhrases,
  selectEspresso90sPhrases
} from './utils/lowFrictionEngine';
import { DashboardView } from './views/DashboardView';
import { AiBuddyView } from './views/AiBuddyView';
import { CarDriverView } from './views/CarDriverView';
import { DailyPracticeView } from './views/DailyPracticeView';
import { PhrasebookView } from './views/PhrasebookView';

// Lazy-load secondary views to keep initial mobile bundle lean
const ScenariosView = lazy(() =>
  import('./views/ScenariosView').then(m => ({ default: m.ScenariosView }))
);
const CustomTopicsView = lazy(() =>
  import('./views/CustomTopicsView').then(m => ({ default: m.CustomTopicsView }))
);
const AnalyticsView = lazy(() =>
  import('./views/AnalyticsView').then(m => ({ default: m.AnalyticsView }))
);
const SettingsView = lazy(() =>
  import('./views/SettingsView').then(m => ({ default: m.SettingsView }))
);

const ACTIVE_CHAT_STORAGE_KEY = 'fluent_buddy_active_chat';

function loadActiveChatMessages(): ConversationMessage[] {
  try {
    const raw = sessionStorage.getItem(ACTIVE_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m: any) => m && typeof m.content === 'string' && !m.isStreaming)
      .slice(-50);
  } catch {
    return [];
  }
}

function computeNextStreak(prev: DailyStats, todayKey: string): number {
  if (prev.lastActiveDate === todayKey) {
    return Math.max(1, prev.streakDays);
  }
  if (prev.lastActiveDate) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = getTodayDateKey(yesterday);
    if (prev.lastActiveDate === yesterdayKey) {
      return Math.max(1, prev.streakDays + 1);
    }
  }
  return 1;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const previousTabRef = useRef<string>('dashboard');

  const handleTabChange = useCallback((nextTab: string) => {
    setActiveTab(prev => {
      if (nextTab === 'settings') {
        if (prev === 'settings') {
          return previousTabRef.current && previousTabRef.current !== 'settings'
            ? previousTabRef.current
            : 'dashboard';
        }
        previousTabRef.current = prev;
        return 'settings';
      }
      previousTabRef.current = nextTab;
      return nextTab;
    });
  }, []);

  useEffect(() => {
    const handleCarMediaCmd = (e: Event) => {
      const cmd = (e as CustomEvent)?.detail?.command;
      if (cmd === 'start_radio' || cmd === 'start_interactive') {
        setActiveTab(prev => {
          if (prev !== 'car') {
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('fluent-buddy-car-media-command', {
                  detail: { command: cmd, reDispatched: true }
                })
              );
            }, 120);
          }
          return 'car';
        });
      }
    };
    window.addEventListener('fluent-buddy-car-media-command', handleCarMediaCmd);
    return () => window.removeEventListener('fluent-buddy-car-media-command', handleCarMediaCmd);
  }, []);

  const [practiceInitialMode, setPracticeInitialMode] = useState<'standard' | 'fast_talk'>('standard');
  const [espressoSubset, setEspressoSubset] = useState<PhraseItem[] | null>(null);
  const [carReportRetryQueue, setCarReportRetryQueue] = useState<{
    phrases: PhraseItem[];
    label: string;
  } | null>(null);
  const [showDashboardAudioCoach, setShowDashboardAudioCoach] = useState(false);
  const [activeScenario, setActiveScenario] = useState<ActiveScenarioContext | null>(null);
  const [chatMessages, setChatMessages] = useState<ConversationMessage[]>(() =>
    loadActiveChatMessages()
  );

  const {
    settings: buddySettings,
    updateSettings: updateBuddySettingsState,
    resetSettings: resetBuddySettingsState
  } = useBuddySettings();
  const {
    memory: buddyMemory,
    recordRecoveredWords,
    applyAnalystReport,
    addInterest,
    removeInterest,
    incrementWordMastery,
    replaceMemory,
    clearMemory: clearBuddyMemory
  } = useBuddyMemory();

  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    const loadedPrefs = {
      ...DEFAULT_PREFERENCES,
      ...loadStorage('preferences', DEFAULT_PREFERENCES)
    };
    const syncedIntensity =
      buddySettings.correctionMode === 'strict'
        ? 'strict'
        : buddySettings.correctionMode === 'balanced'
        ? 'balanced'
        : buddySettings.correctionMode === 'off'
        ? 'off'
        : 'gentle';
    const fixRetiredModel = (m: string | undefined, def: string) => {
      const clean = (m || '').trim();
      if (!clean || clean.startsWith('gemini-2.5') || clean.startsWith('gemini-2.0') || clean.startsWith('gemini-1.5')) {
        return def;
      }
      return clean;
    };
    const syncedSpeechRate =
      typeof loadedPrefs.speechRate === 'number' && !Number.isNaN(loadedPrefs.speechRate)
        ? loadedPrefs.speechRate
        : typeof buddySettings.speechRate === 'number' && !Number.isNaN(buddySettings.speechRate)
        ? buddySettings.speechRate
        : 0.95;
    return {
      ...loadedPrefs,
      primaryModel: fixRetiredModel(loadedPrefs.primaryModel, 'gemini-3.5-flash-lite'),
      fallbackModel: fixRetiredModel(loadedPrefs.fallbackModel, 'gemini-3.1-flash-lite'),
      uiLanguage: loadedPrefs.uiLanguage === 'en' ? 'en' : 'pl',
      completedScenarioIds: Array.isArray(loadedPrefs.completedScenarioIds)
        ? loadedPrefs.completedScenarioIds
        : [],
      level: buddySettings.cefrLevel,
      accent: buddySettings.englishVariant === 'British' ? 'british' : 'american',
      correctionIntensity: syncedIntensity,
      speechRate: syncedSpeechRate,
      appearance: getResolvedAppearance(loadedPrefs.appearance)
    };
  });

  const [stats, setStats] = useState<DailyStats>(() => {
    const stored = loadStorage('stats', INITIAL_STATS);
    const todayKey = getTodayDateKey();
    // Reset minutesToday automatically when a new day starts
    if (stored.lastActiveDate && stored.lastActiveDate !== todayKey) {
      return {
        ...stored,
        minutesToday: 0
      };
    }
    return stored;
  });

  const [phrases, setPhrases] = useState<PhraseItem[]>(() => {
    const stored = loadStorage('phrases', INITIAL_PHRASES);
    if (!Array.isArray(stored) || stored.length === 0) return INITIAL_PHRASES;

    const existingIds = new Set(stored.map(p => p.id));
    const existingText = new Set(
      stored.map(p => p.phrase.trim().toLowerCase().replace(/[.!?]+$/, ''))
    );

    const missingBuiltIns = INITIAL_PHRASES.filter(p => {
      const norm = p.phrase.trim().toLowerCase().replace(/[.!?]+$/, '');
      return !existingIds.has(p.id) && !existingText.has(norm);
    });

    return missingBuiltIns.length > 0 ? [...stored, ...missingBuiltIns] : stored;
  });
  const [scenarios] = useState<ScenarioItem[]>(() => loadStorage('scenarios', INITIAL_SCENARIOS));
  const [topics, setTopics] = useState<CustomTopicItem[]>(() => loadStorage('topics', INITIAL_CUSTOM_TOPICS));
  const [sessions, setSessions] = useState<ConversationSession[]>(() =>
    loadStorage('sessions', INITIAL_SESSIONS)
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  // Persist active chat across tab switches and page reloads within the session
  useEffect(() => {
    try {
      const toPersist = chatMessages.filter(m => !m.isStreaming).slice(-50);
      sessionStorage.setItem(ACTIVE_CHAT_STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // Ignore storage quota errors
    }
  }, [chatMessages]);

  // Sync state to localStorage & document attributes
  useEffect(() => {
    saveStorage('preferences', preferences);
    try {
      const cleanKey = (preferences.apiKey || '').trim().replace(/^["']|["']$/g, '');
      if (cleanKey) {
        localStorage.setItem('fluent_buddy_api_key', cleanKey);
      } else {
        localStorage.removeItem('fluent_buddy_api_key');
      }
      const cleanGroqKey = (preferences.groqApiKey || '').trim().replace(/^["']|["']$/g, '');
      if (cleanGroqKey) {
        localStorage.setItem('fluent_buddy_groq_api_key', cleanGroqKey);
      } else {
        localStorage.removeItem('fluent_buddy_groq_api_key');
      }
    } catch {
      // Ignore storage access errors
    }
    document.documentElement.lang = preferences.uiLanguage || 'pl';
    if (preferences.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    applyAppearanceToDocument(
      getResolvedAppearance(preferences.appearance),
      preferences.darkMode
    );
  }, [preferences]);

  useEffect(() => {
    saveStorage('stats', stats);
  }, [stats]);

  useEffect(() => {
    saveStorage('phrases', phrases);
  }, [phrases]);

  useEffect(() => {
    saveStorage('topics', topics);
  }, [topics]);

  useEffect(() => {
    saveStorage('sessions', sessions);
  }, [sessions]);

  const updatePreferences = useCallback(
    (newPrefs: Partial<UserPreferences>) => {
      const buddyPatch: Partial<BuddySettings> = {};
      if (newPrefs.level && newPrefs.level !== buddySettings.cefrLevel) {
        buddyPatch.cefrLevel = newPrefs.level;
      }
      if (newPrefs.accent) {
        buddyPatch.englishVariant = newPrefs.accent === 'british' ? 'British' : 'American';
      }
      if (typeof newPrefs.speechRate === 'number' && !Number.isNaN(newPrefs.speechRate)) {
        buddyPatch.speechRate = Math.round(newPrefs.speechRate * 100) / 100;
      }
      if (newPrefs.correctionIntensity) {
        buddyPatch.correctionMode =
          newPrefs.correctionIntensity === 'strict'
            ? 'strict'
            : newPrefs.correctionIntensity === 'balanced'
            ? 'balanced'
            : newPrefs.correctionIntensity === 'off'
            ? 'off'
            : 'soft';
      }
      if (Object.keys(buddyPatch).length > 0) {
        updateBuddySettingsState(buddyPatch);
      }
      setPreferences(prev => ({ ...prev, ...newPrefs }));
    },
    [buddySettings.cefrLevel, updateBuddySettingsState]
  );

  const handleUpdateBuddySettings = useCallback(
    (updates: Partial<BuddySettings>) => {
      updateBuddySettingsState(updates);
      const prefPatch: Partial<UserPreferences> = {};
      if (updates.cefrLevel) {
        prefPatch.level = updates.cefrLevel;
      }
      if (updates.englishVariant) {
        prefPatch.accent = updates.englishVariant === 'British' ? 'british' : 'american';
      }
      if (typeof updates.speechRate === 'number' && !Number.isNaN(updates.speechRate)) {
        prefPatch.speechRate = Math.round(updates.speechRate * 100) / 100;
      }
      if (updates.correctionMode) {
        prefPatch.correctionIntensity =
          updates.correctionMode === 'strict'
            ? 'strict'
            : updates.correctionMode === 'balanced'
            ? 'balanced'
            : updates.correctionMode === 'off'
            ? 'off'
            : 'gentle';
      }
      if (Object.keys(prefPatch).length > 0) {
        setPreferences(prev => ({ ...prev, ...prefPatch }));
      }
    },
    [updateBuddySettingsState]
  );

  const handleResetBuddySettings = useCallback(() => {
    resetBuddySettingsState();
    setPreferences(prev => ({
      ...prev,
      level: 'A2',
      correctionIntensity: 'gentle',
      speechRate: 0.95,
      accent: 'american'
    }));
  }, [resetBuddySettingsState]);

  // Unified deduplicated add/refresh phrase handler
  const handleAddPhrase = useCallback((item: PhraseItem) => {
    const todayKey = getTodayDateKey();
    const cleanNew = item.phrase.trim().toLowerCase().replace(/[.!?]+$/, '');
    if (!cleanNew) return;
    setPhrases(prev => {
      const existingIdx = prev.findIndex(
        p => p.phrase.trim().toLowerCase().replace(/[.!?]+$/, '') === cleanNew
      );
      if (existingIdx !== -1) {
        return prev.map((p, idx) =>
          idx === existingIdx
            ? {
                ...p,
                nextReviewAt: todayKey,
                status: p.status === 'Mastered' ? 'Learning' : p.status
              }
            : p
        );
      }
      return [{ ...item, nextReviewAt: item.nextReviewAt || todayKey }, ...prev];
    });
  }, []);

  const handleSyncBuiltInPhrases = useCallback(() => {
    setPhrases(prev => {
      const existingIds = new Set(prev.map(p => p.id));
      const existingText = new Set(
        prev.map(p => p.phrase.trim().toLowerCase().replace(/[.!?]+$/, ''))
      );
      const missingBuiltIns = INITIAL_PHRASES.filter(p => {
        const norm = p.phrase.trim().toLowerCase().replace(/[.!?]+$/, '');
        return !existingIds.has(p.id) && !existingText.has(norm);
      });
      return missingBuiltIns.length > 0 ? [...prev, ...missingBuiltIns] : prev;
    });
  }, []);

  const handleEditPhrase = useCallback((phraseId: string, updates: Partial<PhraseItem>) => {
    setPhrases(prev =>
      prev.map(p => (p.id === phraseId ? { ...p, ...updates } : p))
    );
  }, []);

  const handleDeletePhrase = useCallback((phraseId: string) => {
    setPhrases(prev => prev.filter(p => p.id !== phraseId));
  }, []);

  const handleSavePhraseFromChat = useCallback(
    (item: { phrase: string; translation: string; context?: string; example: string }) => {
      const todayKey = getTodayDateKey();
      const normalizedNew = item.phrase.trim().toLowerCase().replace(/[.!?]+$/, '');
      if (!normalizedNew) return;
      setPhrases(prev => {
        const existingIdx = prev.findIndex(
          p => p.phrase.trim().toLowerCase().replace(/[.!?]+$/, '') === normalizedNew
        );
        if (existingIdx !== -1) {
          return prev.map((p, idx) =>
            idx === existingIdx
              ? {
                  ...p,
                  nextReviewAt: todayKey,
                  status: p.status === 'Mastered' ? 'Learning' : p.status
                }
              : p
          );
        }
        const trimmedPhrase = item.phrase.trim();
        const isSingleWord = isSingleWordEntry(trimmedPhrase);
        const newPhrase: PhraseItem = {
          id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          phrase: trimmedPhrase,
          translation: item.translation.trim(),
          context:
            item.context ||
            (isSingleWord
              ? 'Pojedyncze słowo z rozmowy z AI Buddy (poziom A0 — oddzielone od zwrotów A1–C2)'
              : 'Zapisane bezpośrednio z rozmowy z AI Buddy'),
          example: item.example || trimmedPhrase,
          category: 'Everyday',
          status: 'New',
          correctUses: 0,
          level: isSingleWord ? 'A0' : buddySettings.cefrLevel,
          nextReviewAt: todayKey
        };
        return [newPhrase, ...prev];
      });
    },
    [buddySettings.cefrLevel]
  );

  const handleSavePhraseFromReport = useCallback(
    (item: { phrase: string; translation: string; example: string }) => {
      const todayKey = getTodayDateKey();
      const cleanNew = item.phrase.trim().toLowerCase().replace(/[.!?]+$/, '');
      if (!cleanNew) return;
      setPhrases(prev => {
        const existingIdx = prev.findIndex(
          p => p.phrase.trim().toLowerCase().replace(/[.!?]+$/, '') === cleanNew
        );
        if (existingIdx !== -1) {
          return prev.map((p, idx) =>
            idx === existingIdx
              ? {
                  ...p,
                  nextReviewAt: todayKey,
                  status: p.status === 'Mastered' ? 'Learning' : p.status
                }
              : p
          );
        }
        const trimmedPhrase = item.phrase.trim();
        const isSingleWord = isSingleWordEntry(trimmedPhrase);
        const newPhrase: PhraseItem = {
          id: `report-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          phrase: trimmedPhrase,
          translation: item.translation.trim() || trimmedPhrase,
          context: isSingleWord
            ? 'Pojedyncze słowo z raportu AI Buddy (poziom A0 — oddzielone od zwrotów A1–C2)'
            : 'Zapisane z raportu sesji AI Buddy',
          example: item.example || trimmedPhrase,
          category: 'Everyday',
          status: 'New',
          correctUses: 0,
          level: isSingleWord ? 'A0' : buddySettings.cefrLevel,
          nextReviewAt: todayKey
        };
        return [newPhrase, ...prev];
      });
    },
    [buddySettings.cefrLevel]
  );

  const handlePracticePhraseSuccess = useCallback(
    (phraseId: string, englishPhrase: string, markMastered?: boolean) => {
      const todayKey = getTodayDateKey();
      setPhrases(prev =>
        prev.map(p => {
          if (p.id !== phraseId) return p;
          // Enforce SRS P0 rule: advance interval at most ONCE per day and only when due!
          if (!canAdvanceSrsToday(p, todayKey)) {
            if (markMastered && p.status !== 'Mastered') {
              return { ...p, status: 'Mastered' };
            }
            return p;
          }
          const nextUses = (p.correctUses || 0) + 1;
          const nextStatus: PhraseItem['status'] =
            markMastered || nextUses >= 5 ? 'Mastered' : nextUses >= 2 ? 'Familiar' : 'Learning';
          const srs = computeNextSrsState(p.srsIntervalDays);
          return {
            ...p,
            correctUses: nextUses,
            status: p.status === 'Mastered' ? 'Mastered' : nextStatus,
            ...srs
          };
        })
      );

      if (buddySettings.memoryEnabled) {
        incrementWordMastery(englishPhrase);
      }
    },
    [buddySettings.memoryEnabled, incrementWordMastery]
  );

  // SRS failure / lapse path: drops interval back to 1 day and schedules review tomorrow
  const handlePracticePhraseFailure = useCallback((phraseId: string, _englishPhrase: string) => {
    const todayKey = getTodayDateKey();
    setPhrases(prev =>
      prev.map(p => {
        if (p.id !== phraseId) return p;
        // Don't double-penalize or overwrite a same-day lapse repeatedly
        if (p.lastReviewedAt === todayKey && p.srsIntervalDays === 1) {
          return p;
        }
        const lapse = computeLapseSrsState(p.lapseCount);
        return {
          ...p,
          status: p.status === 'Mastered' ? 'Familiar' : p.status === 'New' ? 'Learning' : p.status,
          ...lapse
        };
      })
    );
  }, []);

  // P1 high-priority: sync AI Buddy conversation turns against saved SRS phrases (uses same unified matcher & 1x/day gate!)
  const handleBuddyTurnSrsSync = useCallback(
    (utterance: string) => {
      const clean = (utterance || '').trim();
      if (clean.split(/\s+/).length < 2) return;
      const todayKey = getTodayDateKey();
      const strictness =
        preferences.scoringStrictness || mapExaminerToScoringStrictness(preferences.examinerLevel);
      const matchedIds: Array<{ id: string; phrase: string }> = [];
      for (const p of phrases) {
        if (!canAdvanceSrsToday(p, todayKey)) continue;
        // Skip single-word A0 entries inside free chat unless exact word boundary match
        const res = evaluatePhraseUsedInSentence(p.phrase, clean, {
          strictness,
          strictNegationFail: preferences.strictNegationFail ?? true
        });
        if (res.passed && (p.phrase.trim().split(/\s+/).length >= 2 || p.status !== 'New')) {
          matchedIds.push({ id: p.id, phrase: p.phrase });
        }
        if (matchedIds.length >= 4) break;
      }
      for (const m of matchedIds) {
        handlePracticePhraseSuccess(m.id, m.phrase);
      }
    },
    [
      phrases,
      preferences.scoringStrictness,
      preferences.examinerLevel,
      preferences.strictNegationFail,
      handlePracticePhraseSuccess
    ]
  );

  // Quick Win #1: Track passive Radio exposure separately without modifying SRS intervals or Mastery status
  const handlePassivePhraseExposure = useCallback((phraseId: string, _englishPhrase: string) => {
    const todayKey = getTodayDateKey();
    setPhrases(prev =>
      prev.map(p =>
        p.id === phraseId
          ? {
              ...p,
              passiveExposureCount: (p.passiveExposureCount || 0) + 1,
              lastPassiveExposureAt: todayKey
            }
          : p
      )
    );
  }, []);

  // Automatically sync Gentle Word Recovery PL->EN words to Phrasebook and BuddyMemory
  const handleSyncRecoveredWords = useCallback(
    (
      pairs: Array<{
        polishWord: string;
        englishWord: string;
        contextSentence?: string;
      }>
    ) => {
      if (!buddySettings.wordRecoveryEnabled || !pairs || pairs.length === 0) return;

      if (buddySettings.memoryEnabled) {
        recordRecoveredWords(pairs);
      }

      setPhrases(prev => {
        const next = [...prev];
        const today = getTodayDateKey();
        for (const pair of pairs) {
          const enClean = pair.englishWord.trim();
          const plClean = pair.polishWord.trim();
          if (!enClean || !plClean) continue;

          const existingIdx = next.findIndex(
            p => p.phrase.trim().toLowerCase() === enClean.toLowerCase()
          );
          const isSingleWord = isSingleWordEntry(enClean);
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              level: isSingleWord ? 'A0' : next[existingIdx].level,
              nextReviewAt: next[existingIdx].nextReviewAt || today
            };
          } else {
            const translationText =
              plClean.toLowerCase() === 'polskie słowo'
                ? 'Słowo podpowiedziane przez AI Buddy'
                : plClean;
            next.unshift({
              id: `recovery-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              phrase: enClean,
              translation: translationText,
              context: isSingleWord
                ? 'Pojedyncze słowo z AI Buddy (poziom A0 — oddzielone od zwrotów A1–C2)'
                : 'Zwrot podpowiedziany automatycznie przez AI Buddy (Chodziło Ci o...)',
              example:
                pair.contextSentence ||
                (isSingleWord
                  ? `I used the word "${enClean}" during my conversation with Buddy.`
                  : `I used "${enClean}" during my conversation with Buddy.`),
              category: 'Everyday',
              status: 'New',
              correctUses: 0,
              level: isSingleWord ? 'A0' : buddySettings.cefrLevel,
              nextReviewAt: today
            });
          }
        }
        return next;
      });
    },
    [
      buddySettings.wordRecoveryEnabled,
      buddySettings.memoryEnabled,
      buddySettings.cefrLevel,
      recordRecoveredWords
    ]
  );

  const handleApplyAnalystReport = useCallback(
    (report: BuddyAnalystReport) => {
      if (buddySettings.memoryEnabled) {
        applyAnalystReport(report);
      }
      if (
        buddySettings.wordRecoveryEnabled &&
        report.polish_word_replacements &&
        report.polish_word_replacements.length > 0
      ) {
        handleSyncRecoveredWords(report.polish_word_replacements);
      }
    },
    [
      buddySettings.memoryEnabled,
      buddySettings.wordRecoveryEnabled,
      applyAnalystReport,
      handleSyncRecoveredWords
    ]
  );

  const handleUpdatePhraseStatus = useCallback((phraseId: string, status: PhraseItem['status']) => {
    setPhrases(prev =>
      prev.map(p => {
        if (p.id !== phraseId) return p;
        if (status === 'Mastered') {
          const srs = computeNextSrsState(p.srsIntervalDays);
          return { ...p, status, ...srs };
        }
        return {
          ...p,
          status,
          nextReviewAt: getTodayDateKey()
        };
      })
    );
  }, []);

  const handleAddTopic = useCallback((topic: CustomTopicItem) => {
    setTopics(prev => [topic, ...prev]);
  }, []);

  const handleDeleteTopic = useCallback((topicId: string) => {
    setTopics(prev => prev.filter(t => t.id !== topicId));
  }, []);

  const handleDeleteSession = useCallback((sessionId: string) => {
    setSessions(prev => prev.filter(s => s.id !== sessionId));
    setSelectedSessionId(prev => (prev === sessionId ? null : prev));
  }, []);

  const handleStartScenarioSession = useCallback((scenario: ScenarioItem) => {
    setChatMessages([]);
    setActiveScenario({
      id: scenario.id,
      title: scenario.title,
      description: scenario.description,
      goal: scenario.goal,
      keyPhrases: scenario.keyPhrases,
      mode: 'scenario',
      autoStartGreeting: true
    });
    setActiveTab('buddy');
  }, []);

  const handleStartCustomTopicSession = useCallback((topic: CustomTopicItem) => {
    setChatMessages([]);
    setActiveScenario({
      id: topic.id,
      title: topic.topic,
      description: topic.description,
      goal: topic.questions[0] || topic.description,
      keyPhrases: topic.phrases,
      mode: 'topic',
      autoStartGreeting: true
    });
    setActiveTab('buddy');
  }, []);

  const handleStartMistakeDrill = useCallback((sessionTitle: string, mistakes: SessionMistake[]) => {
    const drillMistakes = mistakes.slice(0, 5).map(m => ({
      original: m.original,
      correction: m.correction,
      explanation: m.explanation
    }));
    setChatMessages([]);
    setActiveScenario({
      id: `drill-${Date.now()}`,
      title: sessionTitle,
      description: 'Targeted speaking drill to practice corrections from your last session report.',
      goal: 'Naturally use the corrected phrases in a friendly follow-up conversation.',
      keyPhrases: drillMistakes.map(m => m.correction).filter(Boolean),
      mode: 'mistake_drill',
      autoStartGreeting: true,
      mistakesToPractice: drillMistakes
    });
    setActiveTab('buddy');
  }, []);

  const handleStartExamSimulation = useCallback((examContext: ActiveScenarioContext) => {
    setChatMessages([]);
    setActiveScenario({
      ...examContext,
      mode: 'exam_simulation',
      autoStartGreeting: true
    });
    setActiveTab('buddy');
  }, []);

  // Pillar 4: Pre-Chat Priming ("Misja 3 Zwrotów w Czacie z AI Buddy")
  const handleStartPreChatPriming = useCallback(
    (customPhrases?: PhraseItem[]) => {
      const selected =
        customPhrases && customPhrases.length > 0
          ? customPhrases.slice(0, 3)
          : selectPreChatPrimingPhrases(phrases, preferences.level, buddyMemory);
      if (selected.length === 0) return;

      const phraseTranslations: Record<string, string> = {};
      for (const item of selected) {
        phraseTranslations[item.phrase] = item.translation;
      }

      setChatMessages([]);
      setActiveScenario({
        id: `srs-priming-${Date.now()}`,
        title:
          preferences.uiLanguage === 'en'
            ? '3-Phrase Speaking Mission (SRS Priming)'
            : '🔥 Misja 3 Zwrotów w Rozmowie (Pre-Chat Priming)',
        description:
          preferences.uiLanguage === 'en'
            ? 'AI Buddy will steer the conversation so you can naturally weave in your 3 target phrases.'
            : 'AI Buddy poprowadzi rozmowę tak, abyś naturalnie wplótł swoje 3 dzisiejsze zwroty z powtórek.',
        goal:
          preferences.uiLanguage === 'en'
            ? 'Use all 3 target phrases naturally in our conversation.'
            : 'Użyj wszystkich 3 celów językowych w naturalnej rozmowie z AI Buddy.',
        keyPhrases: selected.map(p => p.phrase),
        phraseTranslations,
        mode: 'srs_priming',
        autoStartGreeting: true
      });
      setActiveTab('buddy');
    },
    [phrases, preferences.level, preferences.uiLanguage, buddyMemory]
  );

  // Safe JSON backup export: intentionally excludes apiKey and groqApiKey so secrets are never written to exported files
  const handleExportBackup = useCallback(() => {
    const {
      apiKey: _excludedApiKey,
      groqApiKey: _excludedGroqApiKey,
      ...safePreferences
    } = preferences;
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      buddySettings,
      buddyMemory,
      preferences: safePreferences,
      phrases,
      topics,
      sessions,
      stats
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fluent-buddy-backup-${getTodayDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [buddySettings, buddyMemory, preferences, phrases, topics, sessions, stats]);

  // Validated JSON backup import: allowlists known fields and preserves local apiKey / groqApiKey
  const handleImportBackup = useCallback(
    (file: File) => {
      file
        .text()
        .then(rawJson => {
          const parsed = JSON.parse(rawJson);
          if (!parsed || typeof parsed !== 'object') return;
          if (parsed.buddySettings && typeof parsed.buddySettings === 'object') {
            handleUpdateBuddySettings(parsed.buddySettings);
          }
          if (parsed.buddyMemory && typeof parsed.buddyMemory === 'object') {
            replaceMemory(parsed.buddyMemory);
          }
          if (parsed.preferences && typeof parsed.preferences === 'object') {
            const p = parsed.preferences as Partial<UserPreferences>;
            const sanitizedPrefs: Partial<UserPreferences> = {};
            if (typeof p.name === 'string') sanitizedPrefs.name = p.name.slice(0, 60);
            if (typeof p.dailyGoalMinutes === 'number' && p.dailyGoalMinutes >= 5 && p.dailyGoalMinutes <= 180) {
              sanitizedPrefs.dailyGoalMinutes = p.dailyGoalMinutes;
            }
            if (typeof p.darkMode === 'boolean') sanitizedPrefs.darkMode = p.darkMode;
            if (p.uiLanguage === 'pl' || p.uiLanguage === 'en') sanitizedPrefs.uiLanguage = p.uiLanguage;
            if (Array.isArray(p.completedScenarioIds)) {
              sanitizedPrefs.completedScenarioIds = p.completedScenarioIds.filter(
                (id): id is string => typeof id === 'string' && id.length <= 64
              );
            }
            if (typeof p.silenceTimeoutSeconds === 'number') sanitizedPrefs.silenceTimeoutSeconds = p.silenceTimeoutSeconds;
            if (typeof p.speechRate === 'number') sanitizedPrefs.speechRate = p.speechRate;
            if (typeof p.speechPitch === 'number') sanitizedPrefs.speechPitch = p.speechPitch;
            if (typeof p.selectedVoiceURI === 'string' && !p.selectedVoiceURI.startsWith('gemini:')) {
              sanitizedPrefs.selectedVoiceURI = p.selectedVoiceURI;
            }
            if (typeof p.customPrompt === 'string') sanitizedPrefs.customPrompt = p.customPrompt.slice(0, 6000);
            if (typeof p.useCustomPrompt === 'boolean') sanitizedPrefs.useCustomPrompt = p.useCustomPrompt;
            if (typeof p.primaryModel === 'string') sanitizedPrefs.primaryModel = p.primaryModel;
            if (typeof p.fallbackModel === 'string') sanitizedPrefs.fallbackModel = p.fallbackModel;
            if (p.aiProvider === 'auto' || p.aiProvider === 'groq' || p.aiProvider === 'gemini') {
              sanitizedPrefs.aiProvider = p.aiProvider;
            }
            if (typeof p.groqModel === 'string') sanitizedPrefs.groqModel = p.groqModel;
            if (p.personality) sanitizedPrefs.personality = p.personality;
            if (p.examinerLevel) sanitizedPrefs.examinerLevel = p.examinerLevel;
            if (p.examinerThresholds && typeof p.examinerThresholds === 'object') {
              sanitizedPrefs.examinerThresholds = getResolvedExaminerThresholds(p.examinerThresholds);
            }
            if (p.appearance && typeof p.appearance === 'object') {
              sanitizedPrefs.appearance = getResolvedAppearance(p.appearance);
            }
            setPreferences(prev => ({ ...prev, ...sanitizedPrefs }));
          }
          if (Array.isArray(parsed.phrases) && parsed.phrases.length > 0) {
            const validPhrases = parsed.phrases.filter(
              (item: any) => item && typeof item.id === 'string' && typeof item.phrase === 'string'
            );
            if (validPhrases.length > 0) setPhrases(validPhrases);
          }
          if (Array.isArray(parsed.topics) && parsed.topics.length > 0) {
            const validTopics = parsed.topics.filter(
              (t: any) => t && typeof t.id === 'string' && typeof t.topic === 'string'
            );
            if (validTopics.length > 0) setTopics(validTopics);
          }
          if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
            const validSessions = parsed.sessions.filter(
              (s: any) => s && typeof s.id === 'string' && typeof s.title === 'string' && Array.isArray(s.messages)
            );
            if (validSessions.length > 0) setSessions(validSessions);
          }
          if (parsed.stats && typeof parsed.stats === 'object') {
            const s = parsed.stats as Partial<DailyStats>;
            setStats(prev => ({
              ...prev,
              streakDays: typeof s.streakDays === 'number' ? Math.max(0, s.streakDays) : prev.streakDays,
              minutesToday: typeof s.minutesToday === 'number' ? Math.max(0, s.minutesToday) : prev.minutesToday,
              conversationsCompleted:
                typeof s.conversationsCompleted === 'number'
                  ? Math.max(0, s.conversationsCompleted)
                  : prev.conversationsCompleted,
              confidenceScore:
                typeof s.confidenceScore === 'number'
                  ? Math.max(0, Math.min(100, s.confidenceScore))
                  : prev.confidenceScore,
              lastActiveDate: typeof s.lastActiveDate === 'string' ? s.lastActiveDate : prev.lastActiveDate
            }));
          }
        })
        .catch(() => {
          // Ignore invalid JSON file
        });
    },
    [handleUpdateBuddySettings, replaceMemory]
  );

  const handleFinishPractice = useCallback((durationMinutes: number = 5) => {
    const todayKey = getTodayDateKey();
    const addedMinutes = Math.max(1, Math.min(60, Math.round(durationMinutes || 5)));
    setStats(prev => {
      const baseMinutes = prev.lastActiveDate === todayKey ? prev.minutesToday : 0;
      return {
        ...prev,
        streakDays: computeNextStreak(prev, todayKey),
        minutesToday: baseMinutes + addedMinutes,
        confidenceScore: prev.confidenceScore > 0 ? Math.min(100, prev.confidenceScore + 2) : 75,
        lastActiveDate: todayKey
      };
    });
  }, []);

  const handleFinishSession = useCallback((newSession: ConversationSession) => {
    const todayKey = getTodayDateKey();
    setSessions(prev => [newSession, ...prev]);
    if (newSession.scenarioId) {
      setPreferences(prev => {
        const existing = prev.completedScenarioIds || [];
        if (existing.includes(newSession.scenarioId!)) return prev;
        return {
          ...prev,
          completedScenarioIds: [...existing, newSession.scenarioId!]
        };
      });
    }
    setStats(prev => {
      const baseMinutes = prev.lastActiveDate === todayKey ? prev.minutesToday : 0;
      return {
        ...prev,
        streakDays: computeNextStreak(prev, todayKey),
        minutesToday: baseMinutes + newSession.durationMinutes,
        conversationsCompleted: prev.conversationsCompleted + 1,
        confidenceScore:
          prev.confidenceScore > 0
            ? Math.round((prev.confidenceScore + newSession.overallScore) / 2)
            : newSession.overallScore,
        lastActiveDate: todayKey
      };
    });
    setChatMessages([]);
    setActiveScenario(null);
    setSelectedSessionId(newSession.id);
    setActiveTab('analytics');
  }, []);

  const handleSaveDriveSessionReport = useCallback((newSession: ConversationSession) => {
    setSessions(prev => {
      if (prev.some(s => s.id === newSession.id)) return prev;
      return [newSession, ...prev];
    });
    setSelectedSessionId(newSession.id);
    setStats(prev => ({
      ...prev,
      conversationsCompleted: prev.conversationsCompleted + 1,
      confidenceScore:
        prev.confidenceScore > 0
          ? Math.round((prev.confidenceScore + newSession.overallScore) / 2)
          : newSession.overallScore
    }));
  }, []);

  const handleOpenSessionReport = useCallback((sessionId: string) => {
    setSelectedSessionId(sessionId);
    setActiveTab('analytics');
  }, []);

  const handleRetryCarPhrasesFromReport = useCallback(
    (
      items: CarDrivePhraseReportItem[],
      label: string,
      scope: 'all_difficult' | 'needs_review'
    ) => {
      if (!items || items.length === 0) return;

      const normText = (value: string) =>
        value
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, '')
          .replace(/\s+/g, ' ')
          .trim();

      const byId = new Map<string, PhraseItem>();
      const byNorm = new Map<string, PhraseItem>();
      for (const p of phrases) {
        byId.set(p.id, p);
        const key = normText(p.phrase);
        if (key && !byNorm.has(key)) byNorm.set(key, p);
      }

      const orderedItems =
        scope === 'needs_review'
          ? items.filter(i => i.outcome === 'needs_review')
          : [
              ...items.filter(i => i.outcome === 'needs_review'),
              ...items.filter(i => i.outcome === 'after_retry')
            ];

      const resolved: PhraseItem[] = [];
      const seenKeys = new Set<string>();
      for (const entry of orderedItems) {
        const key = normText(entry.phrase);
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);

        const matched = byId.get(entry.phraseId) || byNorm.get(key);
        if (matched) {
          resolved.push(matched);
        } else {
          resolved.push({
            id: entry.phraseId || `report_retry_${resolved.length}`,
            phrase: entry.phrase,
            translation: entry.translation,
            context: 'Powtórka z raportu trasy',
            example: entry.phrase,
            category: entry.category || 'Everyday',
            status: 'Learning',
            correctUses: 0,
            level: entry.level || preferences.level
          });
        }
      }

      if (resolved.length === 0) return;
      const scopeSuffix =
        scope === 'needs_review' ? ' (tylko niezaliczone)' : ' (trudne zwroty)';
      setCarReportRetryQueue({
        phrases: resolved,
        label: `${label}${scopeSuffix}`
      });
      setActiveTab('car');
    },
    [phrases, preferences.level]
  );

  // Derive live real-world stats (mastered count matches Phrasebook 1:1)
  const effectiveStats = useMemo<DailyStats>(() => {
    const realMastered = phrases.filter(p => p.status === 'Mastered').length;
    const todayKey = getTodayDateKey();
    return {
      ...stats,
      minutesToday: stats.lastActiveDate === todayKey ? stats.minutesToday : 0,
      phrasesMastered: realMastered
    };
  }, [stats, phrases]);

  // Optimal Daily Batch (5–10 phrases/day, default 8) for active CEFR level (shown on Dashboard & BottomNav)
  const dueTodayCount = useMemo(() => {
    return getDailyDuePhrases(
      phrases,
      preferences.level,
      getTodayDateKey(),
      preferences.dailyPhrasesLimit || 8
    ).length;
  }, [phrases, preferences.level, preferences.dailyPhrasesLimit]);

  const vocabStats = useMemo(
    () => computeVocabularyProgressStats(phrases, sessions, buddyMemory),
    [phrases, sessions, buddyMemory]
  );

  const existingPhraseKeys = useMemo(
    () => new Set(phrases.map(p => p.phrase.trim().toLowerCase().replace(/[.!?]+$/, ''))),
    [phrases]
  );

  // Deterministic Daily Phrase selected by today's date + active CEFR level (prefers unmastered)
  const dailyPhrase = useMemo<PhraseItem>(() => {
    const levelPool = phrases.filter(p => matchesActivePhraseLevel(p, preferences.level));
    const unmastered = levelPool.filter(p => p.status !== 'Mastered');
    const pool = unmastered.length > 0 ? unmastered : levelPool.length > 0 ? levelPool : INITIAL_PHRASES;

    const todayKey = getTodayDateKey();
    let hash = 0;
    for (let i = 0; i < todayKey.length; i++) {
      hash = (hash * 31 + todayKey.charCodeAt(i)) >>> 0;
    }
    return pool[hash % pool.length] || INITIAL_PHRASES[0];
  }, [phrases, preferences.level]);

  const isDailyPhraseInBook = useMemo(
    () => existingPhraseKeys.has(dailyPhrase.phrase.trim().toLowerCase()),
    [existingPhraseKeys, dailyPhrase]
  );

  // Pillar 5: Espresso 90 Seconds (1-Click 5-phrase continuous-mic voice sprint)
  const handleLaunchEspresso90s = useCallback(() => {
    const selected = selectEspresso90sPhrases(phrases, preferences.level, dailyPhrase, buddyMemory);
    setEspressoSubset(selected);
    setPracticeInitialMode('fast_talk');
    setActiveTab('practice');
  }, [phrases, preferences.level, dailyPhrase, buddyMemory]);

  // Handle Android S22 One UI Home Screen App Shortcuts (?action=espresso | ?action=audiocoach | ?tab=buddy | ?tab=phrasebook)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const actionParam = params.get('action');
    if (actionParam === 'espresso') {
      handleLaunchEspresso90s();
      window.history.replaceState({}, '', window.location.pathname);
    } else if (actionParam === 'audiocoach') {
      setShowDashboardAudioCoach(true);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (
      tabParam &&
      ['dashboard', 'buddy', 'car', 'practice', 'scenarios', 'phrasebook', 'custom', 'analytics', 'settings'].includes(
        tabParam
      )
    ) {
      setActiveTab(tabParam);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [handleLaunchEspresso90s]);

  const uiLang = preferences.uiLanguage || 'pl';

  const lazyFallback = (
    <div className="max-w-4xl mx-auto px-4 py-12 text-center text-xs text-slate-400">
      {translate(uiLang, 'settings.loadingView')}
    </div>
  );

  return (
    <LanguageProvider
      lang={uiLang}
      onChangeLang={nextLang => updatePreferences({ uiLanguage: nextLang })}
    >
      <div className="fb-app-shell min-h-screen bg-[#F7F8FC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 font-sans transition-colors antialiased">
        <Header
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          activeTab={activeTab}
          onTabChange={handleTabChange}
        />

        <main className="w-full">
          {activeTab === 'dashboard' && (
            <DashboardView
              preferences={preferences}
              onUpdatePreferences={updatePreferences}
              stats={effectiveStats}
              vocabStats={vocabStats}
              dailyPhrase={dailyPhrase}
              isDailyPhraseInBook={isDailyPhraseInBook}
              dueTodayCount={dueTodayCount}
              onNavigate={tab => {
                if (tab === 'practice') {
                  setEspressoSubset(null);
                  setPracticeInitialMode('standard');
                }
                setActiveTab(tab);
              }}
              onLaunchFastTalk={() => {
                setEspressoSubset(null);
                setPracticeInitialMode('fast_talk');
                setActiveTab('practice');
              }}
              onLaunchEspresso90s={handleLaunchEspresso90s}
              onOpenAudioCoach={() => setShowDashboardAudioCoach(true)}
              onStartPreChatPriming={() => handleStartPreChatPriming()}
              onPracticePhraseSuccess={handlePracticePhraseSuccess}
              onAddPhraseToBook={handleAddPhrase}
            />
          )}

          {activeTab === 'buddy' && (
            <AiBuddyView
              messages={chatMessages}
              onMessagesChange={setChatMessages}
              onResetChat={() => setChatMessages([])}
              preferences={preferences}
              onUpdatePreferences={updatePreferences}
              buddySettings={buddySettings}
              onUpdateBuddySettings={handleUpdateBuddySettings}
              buddyMemory={buddyMemory}
              activeScenario={activeScenario}
              onClearScenario={() => setActiveScenario(null)}
              onStartPreChatPriming={() => handleStartPreChatPriming()}
              onSavePhraseFromChat={handleSavePhraseFromChat}
              onSyncRecoveredWords={handleSyncRecoveredWords}
              onApplyAnalystReport={handleApplyAnalystReport}
              onFinishSession={handleFinishSession}
              onUserUtteranceSrsSync={handleBuddyTurnSrsSync}
            />
          )}

          {activeTab === 'car' && (
            <CarDriverView
              phrases={phrases}
              preferences={preferences}
              onUpdatePreferences={updatePreferences}
              onUpdatePhraseStatus={handleUpdatePhraseStatus}
              onPracticePhraseSuccess={handlePracticePhraseSuccess}
              onPracticePhraseFailure={handlePracticePhraseFailure}
              onPassiveExposure={handlePassivePhraseExposure}
              onFinishDriveSession={handleFinishPractice}
              onSaveDriveSessionReport={handleSaveDriveSessionReport}
              onOpenDriveReport={handleOpenSessionReport}
              reportRetryQueue={carReportRetryQueue}
              onClearReportRetryQueue={() => setCarReportRetryQueue(null)}
            />
          )}

          {activeTab === 'practice' && (
            <DailyPracticeView
              preferences={preferences}
              phrases={phrases}
              buddyMemory={buddyMemory}
              initialMode={practiceInitialMode}
              initialFastTalkSubset={espressoSubset || undefined}
              autoStartFastTalkSubset={Boolean(espressoSubset && espressoSubset.length > 0)}
              onUpdatePhraseStatus={handleUpdatePhraseStatus}
              onPracticePhraseSuccess={handlePracticePhraseSuccess}
              onPracticePhraseFailure={handlePracticePhraseFailure}
              onFinishPractice={handleFinishPractice}
            />
          )}

          {activeTab === 'scenarios' && (
            <Suspense fallback={lazyFallback}>
              <ScenariosView
                scenarios={scenarios}
                preferences={preferences}
                onUpdatePreferences={updatePreferences}
                completedScenarioIds={preferences.completedScenarioIds || []}
                onStartScenarioSession={handleStartScenarioSession}
                onStartExamSimulation={handleStartExamSimulation}
              />
            </Suspense>
          )}

          {activeTab === 'phrasebook' && (
            <PhrasebookView
              phrases={phrases}
              vocabStats={vocabStats}
              preferences={preferences}
              onUpdatePreferences={updatePreferences}
              onAddPhrase={handleAddPhrase}
              onEditPhrase={handleEditPhrase}
              onDeletePhrase={handleDeletePhrase}
              onUpdatePhraseStatus={handleUpdatePhraseStatus}
              onPracticePhraseSuccess={handlePracticePhraseSuccess}
              onPracticePhraseFailure={handlePracticePhraseFailure}
              onStartPreChatPriming={() => handleStartPreChatPriming()}
              onLaunchFastTalk={() => {
                setEspressoSubset(null);
                setPracticeInitialMode('fast_talk');
                setActiveTab('practice');
              }}
            />
          )}

          {activeTab === 'custom' && (
            <Suspense fallback={lazyFallback}>
              <CustomTopicsView
                topics={topics}
                preferences={preferences}
                onAddTopic={handleAddTopic}
                onDeleteTopic={handleDeleteTopic}
                onStartTopicSession={handleStartCustomTopicSession}
              />
            </Suspense>
          )}

          {activeTab === 'analytics' && (
            <Suspense fallback={lazyFallback}>
              <AnalyticsView
                stats={effectiveStats}
                preferences={preferences}
                sessions={sessions}
                initialSelectedSessionId={selectedSessionId}
                existingPhraseKeys={existingPhraseKeys}
                onDeleteSession={handleDeleteSession}
                onSavePhraseFromReport={handleSavePhraseFromReport}
                onPracticeMistakes={handleStartMistakeDrill}
                onRetryCarPhrases={handleRetryCarPhrasesFromReport}
                onStartConversation={() => setActiveTab('buddy')}
              />
            </Suspense>
          )}

          {activeTab === 'settings' && (
            <Suspense fallback={lazyFallback}>
              <SettingsView
                preferences={preferences}
                onUpdatePreferences={updatePreferences}
                buddySettings={buddySettings}
                onUpdateBuddySettings={handleUpdateBuddySettings}
                onResetBuddySettings={handleResetBuddySettings}
                buddyMemory={buddyMemory}
                onClearBuddyMemory={clearBuddyMemory}
                onAddInterest={addInterest}
                onRemoveInterest={removeInterest}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
                onSyncPhrases={handleSyncBuiltInPhrases}
              />
            </Suspense>
          )}
        </main>

        {/* Pillar 1: Hands-Free Audio Coach Modal launched from Dashboard */}
        <HandsFreeAudioCoachModal
          isOpen={showDashboardAudioCoach}
          phrases={phrases}
          preferences={preferences}
          onPracticePhraseSuccess={handlePracticePhraseSuccess}
          onFinishAudioSession={handleFinishPractice}
          onClose={() => setShowDashboardAudioCoach(false)}
        />

        <BottomNav
          activeTab={activeTab}
          onTabChange={tab => {
            if (tab === 'practice') setEspressoSubset(null);
            handleTabChange(tab);
          }}
          dueTodayCount={dueTodayCount}
          preferences={preferences}
        />
      </div>
    </LanguageProvider>
  );
}
