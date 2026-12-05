import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Headphones,
  Play,
  Pause,
  Square,
  SkipForward,
  Mic,
  Volume2,
  CheckCircle2,
  RotateCcw,
  X,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { PhraseItem, UserPreferences } from '../types';
import { matchesActivePhraseLevel } from '../data';
import { speakText, speakPolishText, stopSpeaking } from '../services/aiService';
import { findPresetById, findPolishPresetById } from '../services/voiceCatalog';
import { getResolvedAppearance } from '../utils/appearance';
import { isPhraseDueToday } from '../utils/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface HandsFreeAudioCoachModalProps {
  isOpen: boolean;
  onClose: () => void;
  phrases: PhraseItem[];
  preferences: UserPreferences;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onFinishAudioSession?: (durationMinutes: number) => void;
}

type AudioStepStage = 'idle' | 'speaking_pl' | 'user_turn' | 'speaking_en' | 'echo_turn' | 'completed';

const AUDIO_COACH_SEEN_STORAGE_KEY = 'fluent_buddy_audio_coach_seen_ids_v2';

function loadSeenPhraseIds(): string[] {
  try {
    const raw = localStorage.getItem(AUDIO_COACH_SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSeenPhraseIds(ids: string[]): void {
  try {
    localStorage.setItem(AUDIO_COACH_SEEN_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage errors
  }
}

const NATURAL_POLISH_COACH_TEMPLATES: Array<(cleanTrans: string, contextHint?: string) => string> = [
  (t, ctx) => (ctx ? `${ctx}. Jak powiesz naturalnie po angielsku: ${t}` : `Jak powiesz naturalnie po angielsku: ${t}`),
  (t) => `Twoja kolej — jak wyrazisz myśl: ${t}`,
  (t) => `Wyobraź sobie rozmowę i powiedz po angielsku: ${t}`,
  (t) => `Spróbuj powiedzieć płynnie na głos: ${t}`,
  (t, ctx) => (ctx ? `${ctx}. Odpowiedz po angielsku: ${t}` : `Jak zareagujesz po angielsku słowami: ${t}`),
  (t) => `W codziennej sytuacji chcesz powiedzieć: ${t}`,
  (t) => `Przełóż swobodnie na angielski: ${t}`,
  (t) => `Pomyśl chwilę i powiedz po angielsku: ${t}`,
  (t) => `Jak brzmi po angielsku zwrot: ${t}`,
  (t) => `Odpowiedz rozmówcy po angielsku: ${t}`,
  (t) => `Użyj naturalnego zwrotu dla: ${t}`,
  (t) => `Spróbuj teraz powiedzieć bez wahania: ${t}`,
  (t) => `Jak przekażesz po angielsku informację: ${t}`,
  (t) => `Powiedz głośno i wyraźnie po angielsku: ${t}`,
  (t) => `Kolejna sytuacja — jak powiesz: ${t}`,
  (t) => `Wyraź po angielsku: ${t}`
];

const RECALL_RETRY_TEMPLATES: Array<(cleanTrans: string) => string> = [
  (t) => `Wróćmy na chwilę do wcześniejszego zwrotu. Jak powiesz: ${t}`,
  (t) => `Szybkie utrwalenie pamięci — przypomnij sobie jak brzmi: ${t}`,
  (t) => `Sprawdźmy czy pamiętasz ten zwrot. Powiedz po angielsku: ${t}`,
  (t) => `Jeszcze jedno podejście dla pewności — jak powiesz: ${t}`
];

const POSITIVE_FEEDBACK_PHRASES_PL = [
  'Świetnie! Posłuchaj teraz wzorca.',
  'Brawo, dokładnie tak!',
  'Super wymowa! Porównaj z oryginałem.',
  'Bardzo dobrze! Posłuchaj native speakera.',
  'Znakomicie! Oto naturalne brzmienie.'
];

function buildShortContextHint(item: PhraseItem, index: number): string | undefined {
  // Include a brief situational cue on every 3rd card if context is clean and short
  if (index % 3 !== 0) return undefined;
  const rawCtx = (item.context || '').trim().replace(/[.!?]+$/, '');
  if (!rawCtx || rawCtx.length > 75 || rawCtx.toLowerCase().includes('praktyczny zwrot')) {
    return undefined;
  }
  return rawCtx;
}

function speakPolishCoachLine(
  textPl: string,
  preferences: UserPreferences
): Promise<void> {
  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const safety = setTimeout(finish, 6500);
    // Clean periods inside abbreviations so TTS flows smoothly
    const sanitized = textPl.replace(/[.!?]+$/, '');
    speakPolishText(
      sanitized,
      preferences.speechRate || 0.98,
      preferences.selectedPolishVoiceURI || '',
      preferences.speechPitch,
      {
        onEnd: () => {
          clearTimeout(safety);
          setTimeout(finish, 180);
        },
        onError: () => {
          clearTimeout(safety);
          finish();
        }
      }
    );
  });
}

function speakEnglishModel(
  textEn: string,
  preferences: UserPreferences
): Promise<void> {
  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const safety = setTimeout(finish, 6500);
    speakText(
      textEn,
      preferences.accent,
      preferences.speechRate || 0.95,
      preferences.selectedVoiceURI,
      preferences.speechPitch,
      {
        onEnd: () => {
          clearTimeout(safety);
          setTimeout(finish, 220);
        },
        onError: () => {
          clearTimeout(safety);
          finish();
        }
      }
    );
  });
}

function playAudioCoachChime(kind: 'prompt' | 'ding' | 'next') {
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    if (kind === 'ding') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(783.99, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (kind === 'prompt') {
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      osc.frequency.setValueAtTime(349.23, now);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    }
    setTimeout(() => {
      try {
        ctx.close();
      } catch {}
    }, 280);
  } catch {}
}

export const HandsFreeAudioCoachModal: React.FC<HandsFreeAudioCoachModalProps> = ({
  isOpen,
  onClose,
  phrases,
  preferences,
  onPracticePhraseSuccess,
  onFinishAudioSession
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const appearance = getResolvedAppearance(preferences.appearance);

  const [sessionSize, setSessionSize] = useState<5 | 8 | 10 | 15>(8);
  const [pauseSeconds, setPauseSeconds] = useState<3 | 4 | 6>(4);
  const [readExampleToo, setReadExampleToo] = useState<boolean>(false);
  const [listenWithMic, setListenWithMic] = useState<boolean>(true);
  const [seenIds, setSeenIds] = useState<string[]>(() => loadSeenPhraseIds());

  const [queue, setQueue] = useState<Array<{ item: PhraseItem; isRecallRetry?: boolean }>>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [stage, setStage] = useState<AudioStepStage>('idle');
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [spokenTranscript, setSpokenTranscript] = useState<string>('');
  const [matchedCurrent, setMatchedCurrent] = useState<boolean>(false);
  const [completedCount, setCompletedCount] = useState<number>(0);

  const isRunningRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  isPausedRef.current = isPaused;
  const recognitionRef = useRef<any>(null);
  const startTimeRef = useRef<number>(Date.now());
  const recallCountMapRef = useRef<Record<string, number>>({});
  const matchedCurrentRef = useRef<boolean>(false);
  const promptDeckRef = useRef<number[]>([]);
  const lastTemplateIdxRef = useRef<number>(-1);
  const lastFeedbackIdxRef = useRef<number>(-1);

  const levelPool = useMemo(
    () => phrases.filter(p => matchesActivePhraseLevel(p, preferences.level)),
    [phrases, preferences.level]
  );

  const unseenInLevelCount = useMemo(() => {
    const seenSet = new Set(seenIds);
    return levelPool.filter(p => !seenSet.has(p.id)).length;
  }, [levelPool, seenIds]);

  const activeEnVoiceLabel = useMemo(() => {
    const preset = findPresetById(preferences.selectedVoiceURI || '');
    if (preset) return `${preset.name} (${preset.region})`;
    if (preferences.selectedVoiceURI) return preferences.selectedVoiceURI;
    return preferences.accent === 'british' ? 'Auto UK' : 'Auto US';
  }, [preferences.selectedVoiceURI, preferences.accent]);

  const activePlVoiceLabel = useMemo(() => {
    const preset = findPolishPresetById(preferences.selectedPolishVoiceURI || '');
    if (preset) return preset.name;
    if (preferences.selectedPolishVoiceURI) return preferences.selectedPolishVoiceURI;
    return 'Auto PL';
  }, [preferences.selectedPolishVoiceURI]);

  const pickNextCoachPrompt = useCallback(
    (item: PhraseItem, isRecallRetry: boolean, cardIdx: number): string => {
      const cleanTrans = item.translation.trim().replace(/[.!?]+$/, '');
      if (isRecallRetry) {
        const nextRetryIdx = (lastTemplateIdxRef.current + 1) % RECALL_RETRY_TEMPLATES.length;
        lastTemplateIdxRef.current = nextRetryIdx;
        return RECALL_RETRY_TEMPLATES[nextRetryIdx](cleanTrans);
      }

      // Refill and shuffle prompt deck when empty so prompts never repeat back-to-back
      if (promptDeckRef.current.length === 0) {
        const indices = NATURAL_POLISH_COACH_TEMPLATES.map((_, i) => i);
        for (let i = indices.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [indices[i], indices[j]] = [indices[j], indices[i]];
        }
        if (indices[0] === lastTemplateIdxRef.current && indices.length > 1) {
          [indices[0], indices[indices.length - 1]] = [indices[indices.length - 1], indices[0]];
        }
        promptDeckRef.current = indices;
      }

      const templateIdx = promptDeckRef.current.shift() ?? 0;
      lastTemplateIdxRef.current = templateIdx;
      const contextHint = buildShortContextHint(item, cardIdx);
      return NATURAL_POLISH_COACH_TEMPLATES[templateIdx](cleanTrans, contextHint);
    },
    []
  );

  const pickNextPositiveFeedbackPl = useCallback((): string => {
    const nextIdx = (lastFeedbackIdxRef.current + 1) % POSITIVE_FEEDBACK_PHRASES_PL.length;
    lastFeedbackIdxRef.current = nextIdx;
    return POSITIVE_FEEDBACK_PHRASES_PL[nextIdx];
  }, []);

  const markPhraseAsSeen = useCallback((phraseId: string) => {
    setSeenIds(prev => {
      if (prev.includes(phraseId)) return prev;
      const next = [...prev, phraseId];
      saveSeenPhraseIds(next);
      return next;
    });
  }, []);

  const handleResetSeenHistory = () => {
    const levelIds = new Set(levelPool.map(p => p.id));
    setSeenIds(prev => {
      const next = prev.filter(id => !levelIds.has(id));
      saveSeenPhraseIds(next);
      return next;
    });
  };

  const stopMic = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
  }, []);

  const stopAllAudio = useCallback(() => {
    isRunningRef.current = false;
    stopMic();
    stopSpeaking();
  }, [stopMic]);

  useEffect(() => {
    if (!isOpen) {
      stopAllAudio();
      setStage('idle');
    }
    return () => {
      stopAllAudio();
    };
  }, [isOpen, stopAllAudio]);

  const startBackgroundMicForTarget = useCallback(
    (targetPhrase: string, phraseId: string) => {
      if (!listenWithMic) return;
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) return;

      stopMic();
      try {
        const rec = new SpeechRecognition();
        recognitionRef.current = rec;
        rec.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
        rec.continuous = true;
        rec.interimResults = true;

        const targetWords = targetPhrase
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean);

        rec.onresult = (event: any) => {
          let text = '';
          for (let i = 0; i < event.results.length; i++) {
            text += ' ' + String(event.results[i][0]?.transcript || '');
          }
          const clean = text.trim();
          setSpokenTranscript(clean);

          const spokenWords = new Set(
            clean
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter(Boolean)
          );
          const hits = targetWords.filter(w => spokenWords.has(w)).length;
          const ratio = targetWords.length > 0 ? hits / targetWords.length : 0;

          if (ratio >= 0.68 && !matchedCurrentRef.current) {
            matchedCurrentRef.current = true;
            setMatchedCurrent(true);
            playAudioCoachChime('ding');
            onPracticePhraseSuccess?.(phraseId, targetPhrase);
          }
        };

        rec.start();
      } catch {}
    },
    [listenWithMic, preferences.accent, stopMic, onPracticePhraseSuccess]
  );

  /**
   * Waits for `seconds`, supporting Pause/Resume AND smoothly shortening the remaining wait
   * to ~0.75s once the user successfully speaks the target phrase (`earlyFinishOnMatch`).
   */
  const waitSecondsWithPauseSupport = async (
    seconds: number,
    earlyFinishOnMatch: boolean = false
  ) => {
    let remainingHalfSteps = seconds * 2;
    let postMatchStepsLeft: number | null = null;
    setCountdownSec(seconds);

    while (remainingHalfSteps > 0 && isRunningRef.current) {
      await new Promise(r => setTimeout(r, 450));
      if (!isRunningRef.current) return;
      if (isPausedRef.current) continue;

      if (earlyFinishOnMatch && matchedCurrentRef.current) {
        if (postMatchStepsLeft === null) {
          postMatchStepsLeft = 1; // ~0.45s breath after match instead of waiting full 4-6s
        } else if (postMatchStepsLeft <= 0) {
          setCountdownSec(0);
          return;
        } else {
          postMatchStepsLeft -= 1;
        }
      }

      remainingHalfSteps -= 1;
      setCountdownSec(Math.ceil(remainingHalfSteps / 2));
    }
  };

  /**
   * Builds a strictly deduplicated queue of fresh phrases that have NOT been played in previous
   * Audio Coach loops. Automatically resets the level's seen cycle only when all phrases in the
   * level have been practiced.
   */
  const buildInitialQueue = () => {
    const baseLevelPool = levelPool.length > 0 ? levelPool : phrases;
    const currentSeenIds = loadSeenPhraseIds();
    const seenSet = new Set(currentSeenIds);

    // Filter out already-seen phrases
    let unseenPool = baseLevelPool.filter(p => !seenSet.has(p.id));

    // If fewer than sessionSize unseen phrases remain at this level, take them first,
    // reset seen history for this level, and top up with fresh ones
    const picked: PhraseItem[] = [];
    const pickedIds = new Set<string>();
    const pickedNormalizedTexts = new Set<string>();

    const tryPickFrom = (candidates: PhraseItem[]) => {
      // Shuffle candidates before picking
      const copy = [...candidates];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      for (const item of copy) {
        if (picked.length >= sessionSize) break;
        const normText = item.phrase.trim().toLowerCase();
        if (pickedIds.has(item.id) || pickedNormalizedTexts.has(normText)) continue;
        picked.push(item);
        pickedIds.add(item.id);
        pickedNormalizedTexts.add(normText);
      }
    };

    // 1. Prioritize unseen unmastered due phrases
    const unseenDue = unseenPool.filter(p => isPhraseDueToday(p) && p.status !== 'Mastered');
    tryPickFrom(unseenDue);

    // 2. Then unseen unmastered phrases
    if (picked.length < sessionSize) {
      const unseenUnmastered = unseenPool.filter(p => p.status !== 'Mastered');
      tryPickFrom(unseenUnmastered);
    }

    // 3. Then any remaining unseen phrases at this level
    if (picked.length < sessionSize) {
      tryPickFrom(unseenPool);
    }

    // 4. If we exhausted all unseen phrases at this level, reset the cycle for this level and fill remaining slots
    if (picked.length < sessionSize) {
      const levelIds = new Set(baseLevelPool.map(p => p.id));
      const clearedForLevel = currentSeenIds.filter(id => !levelIds.has(id));
      saveSeenPhraseIds(clearedForLevel);
      setSeenIds(clearedForLevel);

      const unmasteredAll = baseLevelPool.filter(p => p.status !== 'Mastered');
      tryPickFrom(unmasteredAll);
      if (picked.length < sessionSize) {
        tryPickFrom(baseLevelPool);
      }
    }

    return picked.map(item => ({ item, isRecallRetry: false }));
  };

  const runLoopFromIndex = useCallback(
    async (
      currentQueue: Array<{ item: PhraseItem; isRecallRetry?: boolean }>,
      startIdx: number
    ) => {
      let workingQueue = [...currentQueue];
      let idx = startIdx;

      while (idx < workingQueue.length && isRunningRef.current) {
        if (isPausedRef.current) {
          await new Promise(r => setTimeout(r, 350));
          continue;
        }

        const entry = workingQueue[idx];
        const phraseItem = entry.item;
        setCurrentIndex(idx);
        setSpokenTranscript('');
        setMatchedCurrent(false);
        matchedCurrentRef.current = false;

        // Mark phrase as seen immediately so it won't repeat in the next session
        markPhraseAsSeen(phraseItem.id);

        // STEP 1: Natural Polish coaching prompt (using user's Lektor PL)
        setStage('speaking_pl');
        stopMic();
        const plPromptText = pickNextCoachPrompt(
          phraseItem,
          Boolean(entry.isRecallRetry),
          idx
        );
        await speakPolishCoachLine(plPromptText, preferences);
        if (!isRunningRef.current) return;

        // STEP 2: User Turn (pause + continuous mic, finishes early if user answers!)
        setStage('user_turn');
        playAudioCoachChime('prompt');
        startBackgroundMicForTarget(phraseItem.phrase, phraseItem.id);
        await waitSecondsWithPauseSupport(pauseSeconds, true);
        if (!isRunningRef.current) return;

        const userMatchedInStep2 = matchedCurrentRef.current;

        // Pillar 3 (5-25-120 Intra-Session Recall): Only re-insert once if user missed AND hasn't seen it twice
        const retriesSoFar = recallCountMapRef.current[phraseItem.id] || 0;
        if (
          appearance.enablePillar3IntraSessionRecall &&
          listenWithMic &&
          !userMatchedInStep2 &&
          retriesSoFar < 1 &&
          idx + 2 < workingQueue.length
        ) {
          recallCountMapRef.current[phraseItem.id] = retriesSoFar + 1;
          const insertPos = Math.min(workingQueue.length, idx + 3);
          workingQueue = [
            ...workingQueue.slice(0, insertPos),
            { item: phraseItem, isRecallRetry: true },
            ...workingQueue.slice(insertPos)
          ];
          setQueue(workingQueue);
        }

        // STEP 3: Native English model (with brief Polish affirmation if user matched!)
        setStage('speaking_en');
        stopMic();
        if (userMatchedInStep2) {
          await speakPolishCoachLine(pickNextPositiveFeedbackPl(), preferences);
          if (!isRunningRef.current) return;
        }
        await speakEnglishModel(phraseItem.phrase, preferences);
        if (!isRunningRef.current) return;

        if (readExampleToo && phraseItem.example) {
          await speakEnglishModel(phraseItem.example, preferences);
          if (!isRunningRef.current) return;
        }

        // STEP 4: Echo / Shadowing pause (2.5s–3s) so user repeats after native speaker
        setStage('echo_turn');
        startBackgroundMicForTarget(phraseItem.phrase, phraseItem.id);
        await waitSecondsWithPauseSupport(3, true);
        stopMic();
        if (!isRunningRef.current) return;

        setCompletedCount(c => c + 1);
        idx += 1;
      }

      if (isRunningRef.current) {
        isRunningRef.current = false;
        setStage('completed');
        const elapsedMin = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 60000));
        onFinishAudioSession?.(elapsedMin);
      }
    },
    [
      pauseSeconds,
      readExampleToo,
      listenWithMic,
      preferences,
      appearance.enablePillar3IntraSessionRecall,
      markPhraseAsSeen,
      pickNextCoachPrompt,
      pickNextPositiveFeedbackPl,
      startBackgroundMicForTarget,
      stopMic,
      onFinishAudioSession
    ]
  );

  const handleStartAudioCoach = () => {
    stopAllAudio();
    const initialQ = buildInitialQueue();
    recallCountMapRef.current = {};
    promptDeckRef.current = [];
    setQueue(initialQ);
    setCurrentIndex(0);
    setCompletedCount(0);
    setIsPaused(false);
    isPausedRef.current = false;
    startTimeRef.current = Date.now();
    isRunningRef.current = true;
    void runLoopFromIndex(initialQ, 0);
  };

  const handleSkipNext = () => {
    if (!isRunningRef.current || currentIndex + 1 >= queue.length) return;
    stopAllAudio();
    isRunningRef.current = true;
    void runLoopFromIndex(queue, currentIndex + 1);
  };

  if (!isOpen) return null;

  const activeEntry = queue[currentIndex];
  const activePhrase = activeEntry?.item;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white flex items-center justify-center shadow-md shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {isEn
                    ? '🎧 Pocket Audio Coach (Natural Conversational Mode)'
                    : '🎧 Słuchawki w Kieszeni (Naturalny Trener Audio)'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Zero-repetition phrase rotation · Natural Polish coach prompts → pause → Native English model.'
                  : 'Zero powtarzania tych samych zwrotów · Naturalny Lektor PL → czas na odpowiedź → Lektor EN.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopAllAudio();
              onClose();
            }}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Setup screen */}
        {stage === 'idle' && (
          <div className="space-y-4">
            {/* Active Voices & Non-Repeating Pool Info Bar */}
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
                <span className="px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-bold">
                  🇵🇱 PL: {activePlVoiceLabel}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-bold">
                  🇬🇧 EN: {activeEnVoiceLabel}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                  · Świeże zwroty w cyklu ({preferences.level}): {unseenInLevelCount}/{levelPool.length}
                </span>
              </div>
              {seenIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetSeenHistory}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  title="Wyczyść historię już odtworzonych zwrotów"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Resetuj pulę</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isEn ? '1. Number of Phrases' : '1. Liczba nowych zwrotów w sesji'}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([5, 8, 10, 15] as const).map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSessionSize(n)}
                      className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                        sessionSize === n
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isEn ? '2. Time for Your Answer' : '2. Czas na Twoją odpowiedź (pauza)'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([3, 4, 6] as const).map(sec => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setPauseSeconds(sec)}
                      className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                        pauseSeconds === sec
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                  <Mic className="w-4 h-4 text-emerald-500" />
                  <span>
                    {isEn
                      ? 'Always-On Background Mic + Smart Early Advance on Match'
                      : 'Ciągły mikrofon w tle + natychmiastowe przejście po trafieniu'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setListenWithMic(v => !v)}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                    listenWithMic
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {listenWithMic ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-indigo-500" />
                  <span>
                    {isEn
                      ? 'Also read full example sentence'
                      : 'Czytaj także pełne zdanie przykładowe po angielsku'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setReadExampleToo(v => !v)}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                    readExampleToo
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {readExampleToo ? 'ON' : 'OFF'}
                </button>
              </div>

              {appearance.enablePillar3IntraSessionRecall && (
                <div className="text-[11px] text-teal-700 dark:text-teal-300 font-semibold flex items-center gap-1.5 pt-1">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isEn
                      ? 'Smart Recall Active: Only phrases you skip return once later in the session.'
                      : 'Inteligentne utrwalanie: Tylko pominięty zwrot wróci raz po kilku kartach.'}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleStartAudioCoach}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-teal-500 hover:opacity-95 text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-lg cursor-pointer"
            >
              <Play className="w-5 h-5" />
              <span>
                {isEn
                  ? 'Start Natural Audio Coach (Zero Screen Needed)'
                  : 'Uruchom Słuchawki w Kieszeni (Nowe zwroty bez powtórzeń)'}
              </span>
            </button>
          </div>
        )}

        {/* Active Audio Loop Screen */}
        {stage !== 'idle' && stage !== 'completed' && activePhrase && (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
              <span>
                {isEn ? 'Phrase' : 'Zwrot'} {currentIndex + 1} / {queue.length}
              </span>
              {activeEntry?.isRecallRetry && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold">
                  🔄 {isEn ? 'Recall Check' : 'Szybkie utrwalenie'}
                </span>
              )}
              <span>
                {isEn ? 'Level' : 'Poziom'} {activePhrase.level || preferences.level} · {activePhrase.category}
              </span>
            </div>

            {/* Stage Indicator */}
            <div className="p-6 rounded-3xl bg-slate-950 text-white text-center space-y-4 border border-slate-800">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                {stage === 'speaking_pl' && (
                  <>
                    <Volume2 className="w-4 h-4 animate-pulse" />
                    <span>
                      {isEn
                        ? `1/4 Polish Coach (${activePlVoiceLabel})...`
                        : `1/4 Lektor PL (${activePlVoiceLabel}) wprowadza zwrot...`}
                    </span>
                  </>
                )}
                {stage === 'user_turn' && (
                  <>
                    <Mic className="w-4 h-4 text-emerald-400 animate-ping" />
                    <span>
                      {isEn
                        ? `2/4 YOUR TURN! Speak in English (${countdownSec}s)`
                        : `2/4 TWOJA KOLEJ! Powiedz po angielsku (${countdownSec}s)`}
                    </span>
                  </>
                )}
                {stage === 'speaking_en' && (
                  <>
                    <Volume2 className="w-4 h-4 text-teal-400 animate-pulse" />
                    <span>
                      {isEn
                        ? `3/4 Native English (${activeEnVoiceLabel})...`
                        : `3/4 Lektor EN (${activeEnVoiceLabel}) podaje wzorzec...`}
                    </span>
                  </>
                )}
                {stage === 'echo_turn' && (
                  <>
                    <Headphones className="w-4 h-4 text-amber-400 animate-bounce" />
                    <span>
                      {isEn
                        ? `4/4 ECHO: Repeat after the speaker (${countdownSec}s)`
                        : `4/4 ECHO: Powtórz na głos za lektorem (${countdownSec}s)`}
                    </span>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-lg sm:text-xl font-bold text-amber-300">
                  "{activePhrase.translation}"
                </div>
                {(stage === 'speaking_en' || stage === 'echo_turn' || matchedCurrent) && (
                  <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 pt-1">
                    "{activePhrase.phrase}"
                  </div>
                )}
              </div>

              {listenWithMic && (
                <div className="pt-2 text-xs text-slate-300 flex items-center justify-center gap-2">
                  {matchedCurrent ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      {isEn ? 'Matched! Advancing smoothly...' : 'Zaliczone głosem! Płynnie przechodzimy dalej'}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {spokenTranscript
                        ? `🎙️ "${spokenTranscript}"`
                        : isEn
                        ? '🎙️ Microphone listening hands-free...'
                        : '🎙️ Mikrofon słucha w tle bez klikania...'}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Hands-Free Controls */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsPaused(p => !p)}
                className="flex-1 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                <span>{isPaused ? (isEn ? 'Resume' : 'Wznów') : isEn ? 'Pause' : 'Pauza'}</span>
              </button>
              <button
                type="button"
                onClick={handleSkipNext}
                className="flex-1 py-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
                <span>{isEn ? 'Next Phrase' : 'Następny zwrot'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  setStage('idle');
                }}
                className="py-3 px-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Square className="w-4 h-4" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        )}

        {/* Completed Screen */}
        {stage === 'completed' && (
          <div className="text-center space-y-4 py-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h4 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {isEn ? 'Audio Coach Session Complete!' : 'Sesja Słuchawki w Kieszeni Ukończona!'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isEn
                ? `You practiced ${completedCount} fresh spoken phrases hands-free. The next loop will automatically pick brand-new phrases!`
                : `Przećwiczono ${completedCount} świeżych zwrotów głosem. Kolejna pętla automatycznie wybierze zupełnie nowe zwroty bez powtórzeń!`}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleStartAudioCoach}
                className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isEn ? 'Next Fresh Loop' : 'Kolejna porcja nowych zwrotów'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                {isEn ? 'Close' : 'Zamknij'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
