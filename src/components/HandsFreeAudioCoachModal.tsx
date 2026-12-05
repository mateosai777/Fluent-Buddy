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
  RefreshCw,
  AlertCircle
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

type AudioStepStage =
  | 'idle'
  | 'speaking_pl'
  | 'user_turn'
  | 'speaking_en'
  | 'echo_turn'
  | 'evaluating'
  | 'completed';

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

const CONTRACTIONS_NORMALIZER: Record<string, string> = {
  "i'm": 'i am',
  "you're": 'you are',
  "we're": 'we are',
  "they're": 'they are',
  "he's": 'he is',
  "she's": 'she is',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "what's": 'what is',
  "let's": 'let us',
  "i've": 'i have',
  "you've": 'you have',
  "we've": 'we have',
  "i'll": 'i will',
  "you'll": 'you will',
  "we'll": 'we will',
  "i'd": 'i would',
  "you'd": 'you would',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "can't": 'cannot',
  "won't": 'will not',
  "wouldn't": 'would not',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "gonna": 'going to',
  "wanna": 'want to'
};

function normalizeTokensForSpeechMatch(input: string): string[] {
  let text = (input || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:"()[\]{}/–—-]/g, ' ');
  for (const [shortForm, expanded] of Object.entries(CONTRACTIONS_NORMALIZER)) {
    text = text.replace(new RegExp(`\\b${shortForm}\\b`, 'g'), expanded);
  }
  return text
    .replace(/'/g, '')
    .split(/\s+/)
    .filter(Boolean);
}

function computeSpeechMatchRatio(targetPhrase: string, spokenText: string): number {
  const spokenTokens = normalizeTokensForSpeechMatch(spokenText);
  if (spokenTokens.length === 0) return 0;

  const variants = targetPhrase.split('/').map(v => v.trim()).filter(Boolean);
  let best = 0;

  for (const variant of variants) {
    const targetTokens = normalizeTokensForSpeechMatch(variant);
    if (targetTokens.length === 0) continue;

    const spokenSet = new Set(spokenTokens);
    const hits = targetTokens.filter(w => spokenSet.has(w)).length;
    const ratio = hits / targetTokens.length;
    if (ratio > best) best = ratio;
  }

  return Math.max(0, Math.min(1, best));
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

const FIRST_TRY_SUCCESS_FEEDBACK_PL = [
  'Jest OK! Świetnie powiedziane. Posłuchaj jeszcze wzorca.',
  'Brawo, jest OK! Dokładnie tak to brzmi po angielsku.',
  'Super wymowa, zaliczone! Posłuchaj native speakera.',
  'Znakomicie, odpowiedź poprawna! Oto wzorzec.'
];

const REPEAT_AFTER_ME_WHEN_WRONG_PL = [
  'Nie do końca tak. Powtórz za mną po angielsku.',
  'Blisko, ale poprawmy wymowę. Posłuchaj uważnie i powtórz za mną.',
  'Jeszcze drobny błąd. Powtórz teraz głośno za mną.',
  'Spróbujmy razem — posłuchaj wzorca i powtórz za mną.'
];

const REPEAT_AFTER_ME_WHEN_SILENT_PL = [
  'Posłuchaj poprawnego zwrotu i powtórz za mną.',
  'Powtórz teraz głośno za mną po angielsku.',
  'Posłuchaj wzorca i odpowiedz, powtarzając za mną.',
  'Przećwiczmy ten zwrot — powtórz za mną.'
];

const ECHO_EVAL_OK_FEEDBACK_PL = [
  'Jest OK! Bardzo dobrze powtórzone.',
  'Super, teraz jest OK! Świetna wymowa.',
  'Brawo, zaliczone! Dokładnie tak.',
  'Jest OK! Brzmiało bardzo naturalnie.'
];

const ECHO_EVAL_SECOND_CHANCE_PL = [
  'Prawie dobrze! Posłuchaj jeszcze raz wolniej i powtórz za mną.',
  'Jeszcze jedno słowo uciekło — posłuchaj wolniej i powtórz za mną.',
  'Blisko! Powiem to nieco wolniej, powtórz za mną jeszcze raz.'
];

const ECHO_EVAL_FINAL_MISS_PL = [
  'Jeszcze nie było idealnie, ale spokojnie — wrócimy do tego zwrotu za chwilę.',
  'Zostawmy ten zwrot do krótkiej powtórki za moment. Idziemy dalej!'
];

function buildShortContextHint(item: PhraseItem, index: number): string | undefined {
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
  preferences: UserPreferences,
  customRateMultiplier: number = 1.0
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
    const baseRate = preferences.speechRate || 0.95;
    const effectiveRate = Math.max(0.65, Math.min(1.3, baseRate * customRateMultiplier));
    speakText(
      textEn,
      preferences.accent,
      effectiveRate,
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

function playAudioCoachChime(kind: 'prompt' | 'ding' | 'retry') {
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
      osc.frequency.setValueAtTime(293.66, now + 0.09);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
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
  const [matchScorePct, setMatchScorePct] = useState<number>(0);
  const [coachStatusBanner, setCoachStatusBanner] = useState<string>('');
  const [completedCount, setCompletedCount] = useState<number>(0);

  const isRunningRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  isPausedRef.current = isPaused;
  const recognitionRef = useRef<any>(null);
  const micShouldBeOpenRef = useRef<boolean>(false);
  const startTimeRef = useRef<number>(Date.now());
  const recallCountMapRef = useRef<Record<string, number>>({});
  const matchedCurrentRef = useRef<boolean>(false);
  const spokenTranscriptRef = useRef<string>('');
  const bestMatchRatioRef = useRef<number>(0);
  const lastSpeechTimestampRef = useRef<number>(0);

  const promptDeckRef = useRef<number[]>([]);
  const lastTemplateIdxRef = useRef<number>(-1);
  const rotatingCounterRef = useRef<number>(0);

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

  const pickFromBank = useCallback((bank: string[]): string => {
    rotatingCounterRef.current = (rotatingCounterRef.current + 1) % 10000;
    return bank[rotatingCounterRef.current % bank.length];
  }, []);

  const pickNextCoachPrompt = useCallback(
    (item: PhraseItem, isRecallRetry: boolean, cardIdx: number): string => {
      const cleanTrans = item.translation.trim().replace(/[.!?]+$/, '');
      if (isRecallRetry) {
        const nextRetryIdx = (lastTemplateIdxRef.current + 1) % RECALL_RETRY_TEMPLATES.length;
        lastTemplateIdxRef.current = nextRetryIdx;
        return RECALL_RETRY_TEMPLATES[nextRetryIdx](cleanTrans);
      }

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
    micShouldBeOpenRef.current = false;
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

  const resetCurrentTurnSpeechState = useCallback(() => {
    matchedCurrentRef.current = false;
    spokenTranscriptRef.current = '';
    bestMatchRatioRef.current = 0;
    lastSpeechTimestampRef.current = 0;
    setMatchedCurrent(false);
    setSpokenTranscript('');
    setMatchScorePct(0);
  }, []);

  const startBackgroundMicForTarget = useCallback(
    (targetPhrase: string, phraseId: string) => {
      if (!listenWithMic) return;
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) return;

      stopMic();
      micShouldBeOpenRef.current = true;

      let accumulatedTranscript = '';

      const launchRecognizer = () => {
        if (!micShouldBeOpenRef.current || !isRunningRef.current) return;
        try {
          const rec = new SpeechRecognition();
          recognitionRef.current = rec;
          rec.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
          rec.continuous = true;
          rec.interimResults = true;

          rec.onresult = (event: any) => {
            lastSpeechTimestampRef.current = Date.now();
            let currentSessionText = '';
            for (let i = 0; i < event.results.length; i++) {
              currentSessionText += ' ' + String(event.results[i][0]?.transcript || '');
            }
            const combined = `${accumulatedTranscript} ${currentSessionText}`.replace(/\s+/g, ' ').trim();
            spokenTranscriptRef.current = combined;
            setSpokenTranscript(combined);

            const ratio = computeSpeechMatchRatio(targetPhrase, combined);
            if (ratio > bestMatchRatioRef.current) {
              bestMatchRatioRef.current = ratio;
              setMatchScorePct(Math.round(ratio * 100));
            }

            if (ratio >= 0.68 && !matchedCurrentRef.current) {
              matchedCurrentRef.current = true;
              setMatchedCurrent(true);
              playAudioCoachChime('ding');
              onPracticePhraseSuccess?.(phraseId, targetPhrase);
            }
          };

          rec.onend = () => {
            // Preserve transcript if mobile browser closed SpeechRecognition mid-pause and restart seamlessly
            if (spokenTranscriptRef.current) {
              accumulatedTranscript = spokenTranscriptRef.current;
            }
            if (micShouldBeOpenRef.current && isRunningRef.current && !matchedCurrentRef.current) {
              setTimeout(() => {
                if (micShouldBeOpenRef.current && isRunningRef.current && !matchedCurrentRef.current) {
                  launchRecognizer();
                }
              }, 120);
            }
          };

          rec.onerror = () => {
            // Ignore transient no-speech errors during hands-free listening
          };

          rec.start();
        } catch {}
      };

      launchRecognizer();
    },
    [listenWithMic, preferences.accent, stopMic, onPracticePhraseSuccess]
  );

  /**
   * Waits for user response with smart speech-aware extension:
   * - Finishes ~0.55s after a successful match (`matchedCurrentRef.current === true`).
   * - If the user is actively speaking when the timer is about to expire (`Date.now() - lastSpeechTimestampRef.current < 1300`),
   *   extends the listening window by up to 2.5s so the user can finish their sentence before evaluation!
   */
  const waitForUserAnswerAndEvaluate = async (
    seconds: number,
    earlyFinishOnMatch: boolean = true
  ) => {
    let remainingHalfSteps = seconds * 2;
    let postMatchStepsLeft: number | null = null;
    let speechExtensionsUsed = 0;
    setCountdownSec(seconds);

    while (remainingHalfSteps > 0 && isRunningRef.current) {
      await new Promise(r => setTimeout(r, 450));
      if (!isRunningRef.current) return;
      if (isPausedRef.current) continue;

      if (earlyFinishOnMatch && matchedCurrentRef.current) {
        if (postMatchStepsLeft === null) {
          postMatchStepsLeft = 1; // ~0.45s breath after match
        } else if (postMatchStepsLeft <= 0) {
          setCountdownSec(0);
          return;
        } else {
          postMatchStepsLeft -= 1;
        }
      }

      // If countdown is about to end (<= 1 step left), but user was speaking within the last 1.3s,
      // grant extra time so we never cut off their sentence mid-word!
      if (
        remainingHalfSteps <= 2 &&
        !matchedCurrentRef.current &&
        speechExtensionsUsed < 5 &&
        lastSpeechTimestampRef.current > 0 &&
        Date.now() - lastSpeechTimestampRef.current < 1300
      ) {
        remainingHalfSteps += 2;
        speechExtensionsUsed += 1;
      } else {
        remainingHalfSteps -= 1;
      }

      setCountdownSec(Math.max(1, Math.ceil(remainingHalfSteps / 2)));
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

    const unseenPool = baseLevelPool.filter(p => !seenSet.has(p.id));
    const picked: PhraseItem[] = [];
    const pickedIds = new Set<string>();
    const pickedNormalizedTexts = new Set<string>();

    const tryPickFrom = (candidates: PhraseItem[]) => {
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

    const unseenDue = unseenPool.filter(p => isPhraseDueToday(p) && p.status !== 'Mastered');
    tryPickFrom(unseenDue);

    if (picked.length < sessionSize) {
      const unseenUnmastered = unseenPool.filter(p => p.status !== 'Mastered');
      tryPickFrom(unseenUnmastered);
    }

    if (picked.length < sessionSize) {
      tryPickFrom(unseenPool);
    }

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
        setCoachStatusBanner('');
        resetCurrentTurnSpeechState();

        // Mark phrase as seen immediately so it won't repeat in future loops
        markPhraseAsSeen(phraseItem.id);

        // =====================================================================
        // STEP 1: Natural Polish coaching prompt (Lektor PL)
        // =====================================================================
        setStage('speaking_pl');
        stopMic();
        const plPromptText = pickNextCoachPrompt(
          phraseItem,
          Boolean(entry.isRecallRetry),
          idx
        );
        await speakPolishCoachLine(plPromptText, preferences);
        if (!isRunningRef.current) return;

        // =====================================================================
        // STEP 2: User Turn — Wait for user to translate/say it in English
        // =====================================================================
        setStage('user_turn');
        playAudioCoachChime('prompt');
        startBackgroundMicForTarget(phraseItem.phrase, phraseItem.id);
        await waitForUserAnswerAndEvaluate(pauseSeconds, true);
        stopMic();
        if (!isRunningRef.current) return;

        const userMatchedInStep2 = matchedCurrentRef.current;
        const userSpokeSomethingInStep2 = spokenTranscriptRef.current.trim().length > 0;

        if (userMatchedInStep2) {
          // ===================================================================
          // CASE A: User answered correctly right away!
          // Confirm it's OK, play the native model for reinforcement, and advance.
          // ===================================================================
          setStage('evaluating');
          const praiseLine = pickFromBank(FIRST_TRY_SUCCESS_FEEDBACK_PL);
          setCoachStatusBanner(`✅ ${praiseLine}`);
          await speakPolishCoachLine(praiseLine, preferences);
          if (!isRunningRef.current) return;

          setStage('speaking_en');
          await speakEnglishModel(phraseItem.phrase, preferences, 1.0);
          if (!isRunningRef.current) return;

          if (readExampleToo && phraseItem.example) {
            await speakEnglishModel(phraseItem.example, preferences, 1.0);
            if (!isRunningRef.current) return;
          }
        } else {
          // ===================================================================
          // CASE B: User said it wrong (or didn't answer) in Step 2!
          // 1) Tell user in Polish: "Powtórz za mną..."
          // 2) Speak the English phrase model
          // 3) Wait for the user to repeat it back
          // 4) Evaluate whether the repeat is OK and announce the verdict out loud!
          // ===================================================================
          setStage('speaking_en');
          playAudioCoachChime('retry');
          const repeatInstructionPl = userSpokeSomethingInStep2
            ? pickFromBank(REPEAT_AFTER_ME_WHEN_WRONG_PL)
            : pickFromBank(REPEAT_AFTER_ME_WHEN_SILENT_PL);

          setCoachStatusBanner(`🔄 ${repeatInstructionPl}`);
          await speakPolishCoachLine(repeatInstructionPl, preferences);
          if (!isRunningRef.current) return;

          // Speak the target English phrase clearly
          await speakEnglishModel(phraseItem.phrase, preferences, 0.96);
          if (!isRunningRef.current) return;

          // Now wait for the user to repeat after the speaker and evaluate if it's OK!
          setStage('echo_turn');
          resetCurrentTurnSpeechState();
          setCoachStatusBanner(
            isEn
              ? '🎙️ Repeat after me now — listening and evaluating...'
              : '🎙️ Powtórz teraz za mną — słucham i oceniam czy jest OK...'
          );
          playAudioCoachChime('prompt');
          startBackgroundMicForTarget(phraseItem.phrase, phraseItem.id);
          await waitForUserAnswerAndEvaluate(Math.max(4, pauseSeconds + 1), true);
          stopMic();
          if (!isRunningRef.current) return;

          let echoPassed = matchedCurrentRef.current || bestMatchRatioRef.current >= 0.65;
          if (echoPassed && !matchedCurrentRef.current) {
            matchedCurrentRef.current = true;
            setMatchedCurrent(true);
            playAudioCoachChime('ding');
            onPracticePhraseSuccess?.(phraseItem.id, phraseItem.phrase);
          }

          if (echoPassed) {
            setStage('evaluating');
            const okLine = pickFromBank(ECHO_EVAL_OK_FEEDBACK_PL);
            setCoachStatusBanner(`✅ ${okLine}`);
            await speakPolishCoachLine(okLine, preferences);
            if (!isRunningRef.current) return;
          } else {
            // Give 1 guided slower repeat attempt so the user can nail it!
            setStage('speaking_en');
            playAudioCoachChime('retry');
            const secondChanceLine = pickFromBank(ECHO_EVAL_SECOND_CHANCE_PL);
            setCoachStatusBanner(`🔄 ${secondChanceLine}`);
            await speakPolishCoachLine(secondChanceLine, preferences);
            if (!isRunningRef.current) return;

            // Speak English model slower (0.85x)
            await speakEnglishModel(phraseItem.phrase, preferences, 0.85);
            if (!isRunningRef.current) return;

            setStage('echo_turn');
            resetCurrentTurnSpeechState();
            setCoachStatusBanner(
              isEn
                ? '🎙️ Second try — repeat after me...'
                : '🎙️ Druga próba — powtórz za mną, czekam na Twoją odpowiedź...'
            );
            playAudioCoachChime('prompt');
            startBackgroundMicForTarget(phraseItem.phrase, phraseItem.id);
            await waitForUserAnswerAndEvaluate(Math.max(4, pauseSeconds + 1), true);
            stopMic();
            if (!isRunningRef.current) return;

            echoPassed = matchedCurrentRef.current || bestMatchRatioRef.current >= 0.62;
            if (echoPassed && !matchedCurrentRef.current) {
              matchedCurrentRef.current = true;
              setMatchedCurrent(true);
              playAudioCoachChime('ding');
              onPracticePhraseSuccess?.(phraseItem.id, phraseItem.phrase);
            }

            setStage('evaluating');
            if (echoPassed) {
              const okLine = pickFromBank(ECHO_EVAL_OK_FEEDBACK_PL);
              setCoachStatusBanner(`✅ ${okLine}`);
              await speakPolishCoachLine(okLine, preferences);
              if (!isRunningRef.current) return;
            } else {
              const missLine = pickFromBank(ECHO_EVAL_FINAL_MISS_PL);
              setCoachStatusBanner(`ℹ️ ${missLine}`);
              await speakPolishCoachLine(missLine, preferences);
              if (!isRunningRef.current) return;

              // Schedule phrase to return once 2 cards later if Intra-Session Recall is enabled
              const retriesSoFar = recallCountMapRef.current[phraseItem.id] || 0;
              if (
                appearance.enablePillar3IntraSessionRecall &&
                retriesSoFar < 1 &&
                idx + 1 < workingQueue.length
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
            }
          }

          if (readExampleToo && phraseItem.example) {
            setStage('speaking_en');
            await speakEnglishModel(phraseItem.example, preferences, 1.0);
            if (!isRunningRef.current) return;
          }
        }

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
      isEn,
      preferences,
      appearance.enablePillar3IntraSessionRecall,
      markPhraseAsSeen,
      pickFromBank,
      pickNextCoachPrompt,
      resetCurrentTurnSpeechState,
      startBackgroundMicForTarget,
      stopMic,
      onPracticePhraseSuccess,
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
                    ? '🎧 Pocket Audio Coach (Interactive Repeat & Evaluate)'
                    : '🎧 Słuchawki w Kieszeni (Interaktywny Trener Wymowy)'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'If you make a mistake: coach says "Repeat after me", plays the model, waits for your answer, and evaluates if it is OK!'
                  : 'Gdy powiesz źle: lektor mówi „Powtórz za mną”, podaje wzorzec, czeka aż odpowiesz i głosowo ocenia czy jest OK!'}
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
                  · Świeże zwroty ({preferences.level}): {unseenInLevelCount}/{levelPool.length}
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
                      ? 'Interactive Evaluation ("Repeat after me" → Wait → Check OK)'
                      : 'Interaktywna korekta („Powtórz za mną” → czekanie na odpowiedź → ocena czy jest OK)'}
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
                      ? 'Smart Recall Active: If a phrase needs more practice, it automatically returns later in the session.'
                      : 'Inteligentne utrwalanie: Gdy powiesz źle, lektor poprosi „Powtórz za mną”, zaczeka aż odpowiesz i oceni czy jest OK!'}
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
                  ? 'Start Interactive Audio Coach'
                  : 'Uruchom Słuchawki w Kieszeni (Z oceną wymowy na żywo)'}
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
                  🔄 {isEn ? 'Recall Check' : 'Powtórka utrwalająca'}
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
                        ? `1. Polish Coach (${activePlVoiceLabel})...`
                        : `1. Lektor PL (${activePlVoiceLabel}) zadaje zwrot...`}
                    </span>
                  </>
                )}
                {stage === 'user_turn' && (
                  <>
                    <Mic className="w-4 h-4 text-emerald-400 animate-ping" />
                    <span>
                      {isEn
                        ? `2. YOUR TURN! Speak in English (${countdownSec}s)`
                        : `2. TWOJA KOLEJ! Powiedz po angielsku (${countdownSec}s)`}
                    </span>
                  </>
                )}
                {stage === 'speaking_en' && (
                  <>
                    <Volume2 className="w-4 h-4 text-teal-400 animate-pulse" />
                    <span>
                      {isEn
                        ? `3. Native English Model (${activeEnVoiceLabel})...`
                        : `3. Wzorzec Lektora EN (${activeEnVoiceLabel}) — posłuchaj...`}
                    </span>
                  </>
                )}
                {stage === 'echo_turn' && (
                  <>
                    <Mic className="w-4 h-4 text-amber-400 animate-ping" />
                    <span>
                      {isEn
                        ? `4. REPEAT AFTER ME! Waiting for your answer (${countdownSec}s)`
                        : `4. POWTÓRZ ZA MNĄ! Czekam na Twoją odpowiedź (${countdownSec}s)`}
                    </span>
                  </>
                )}
                {stage === 'evaluating' && (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>
                      {isEn ? 'Coach Evaluation...' : 'Ocena trenera...'}
                    </span>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-lg sm:text-xl font-bold text-amber-300">
                  "{activePhrase.translation}"
                </div>
                {(stage === 'speaking_en' || stage === 'echo_turn' || stage === 'evaluating' || matchedCurrent) && (
                  <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 pt-1">
                    "{activePhrase.phrase}"
                  </div>
                )}
              </div>

              {coachStatusBanner && (
                <div className="px-3.5 py-2 rounded-2xl bg-white/10 text-xs font-bold text-indigo-200 border border-white/10">
                  {coachStatusBanner}
                </div>
              )}

              {listenWithMic && (
                <div className="pt-1 text-xs text-slate-300 flex flex-col items-center justify-center gap-1.5">
                  {matchedCurrent ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 font-extrabold border border-emerald-500/30">
                      <CheckCircle2 className="w-4 h-4" />
                      {isEn
                        ? `Evaluation: OK! (${Math.max(matchScorePct, 85)}%)`
                        : `Ocena: Jest OK! Zaliczone (${Math.max(matchScorePct, 85)}%)`}
                    </span>
                  ) : (
                    <div className="space-y-1">
                      <span className="text-slate-300 font-medium block">
                        {spokenTranscript
                          ? `🎙️ Usłyszano: "${spokenTranscript}" (${matchScorePct}%)`
                          : isEn
                          ? '🎙️ Microphone listening — waiting for you to speak...'
                          : '🎙️ Mikrofon słucha — czekam aż odpowiesz...'}
                      </span>
                      {spokenTranscript && matchScorePct > 0 && matchScorePct < 68 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>
                            {isEn
                              ? 'Not quite accurate yet — repeat clearly after the speaker'
                              : 'Wymaga poprawy — powtórz wyraźnie za lektorem'}
                          </span>
                        </span>
                      )}
                    </div>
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
                : `Przećwiczono ${completedCount} świeżych zwrotów głosem z pełną oceną wymowy. Kolejna pętla wybierze zupełnie nowe zwroty bez powtórzeń!`}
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
