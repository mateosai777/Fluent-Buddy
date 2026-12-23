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
  AlertCircle,
  Loader2
} from 'lucide-react';
import { PhraseItem, UserPreferences } from '../types';
import { matchesActivePhraseLevel } from '../data';
import { speakText, speakPolishText, stopSpeaking, playAppFeedbackSound } from '../services/aiService';
import { findPresetById, findPolishPresetById } from '../services/voiceCatalog';
import { VoiceCaptureSession, CapturedUtterance } from '../services/voiceCapture';
import { transcribeBilingualAudio } from '../services/buddyApi';
import { getResolvedAppearance } from '../utils/appearance';
import { isPhraseDueToday } from '../utils/storage';
import {
  evaluateAnswerScore,
  mapExaminerToScoringStrictness
} from '../utils/answerScore';
import { useLanguage } from '../i18n/LanguageContext';

interface HandsFreeAudioCoachModalProps {
  isOpen: boolean;
  onClose: () => void;
  phrases: PhraseItem[];
  preferences: UserPreferences;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onPracticePhraseFailure?: (phraseId: string, englishPhrase: string) => void;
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

interface SpeechAttemptResult {
  passed: boolean;
  transcript: string;
  scorePct: number;
  hadSpeech: boolean;
}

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

function isNearWordMatch(targetWord: string, spokenWord: string): boolean {
  if (targetWord === spokenWord) return true;
  if (targetWord.length < 5 || spokenWord.length < 5) return false;
  if (Math.abs(targetWord.length - spokenWord.length) > 1) return false;

  let edits = 0;
  let i = 0;
  let j = 0;
  while (i < targetWord.length && j < spokenWord.length) {
    if (targetWord[i] === spokenWord[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (targetWord.length > spokenWord.length) i++;
      else if (targetWord.length < spokenWord.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < targetWord.length || j < spokenWord.length) edits++;
  return edits <= 1;
}

function evaluateAudioCoachSpeech(
  targetPhrase: string,
  spokenText: string,
  preferences?: Pick<UserPreferences, 'scoringStrictness' | 'strictNegationFail' | 'examinerLevel'>
) {
  const strictness =
    preferences?.scoringStrictness || mapExaminerToScoringStrictness(preferences?.examinerLevel);
  return evaluateAnswerScore(targetPhrase, spokenText, {
    strictness,
    strictNegationFail: preferences?.strictNegationFail ?? true
  });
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
  'Świetnie! Bardzo naturalnie powiedziane. Posłuchaj jeszcze wzorca.',
  'Doskonale! Dokładnie tak to brzmi po angielsku.',
  'Super wymowa, zaliczone! Posłuchaj native speakera.',
  'Znakomicie, odpowiedź bezbłędna! Oto wzorzec.',
  'Brawo! Trafione w punkt. Posłuchaj potwierdzenia lektora.',
  'Rewelacja! Bardzo płynna odpowiedź.'
];

const REPEAT_AFTER_ME_WHEN_WRONG_PL = [
  'Nie do końca tak. Posłuchaj wzorcowej wymowy i powtórz za mną.',
  'Blisko, ale poprawmy wymowę. Posłuchaj uważnie wzorca i powtórz za mną.',
  'Jeszcze drobny błąd w odpowiedzi. Posłuchaj wzorca i powtórz teraz za mną.',
  'Spróbujmy razem — odtworzę wzorcową wymowę, a Ty powtórz za mną.'
];

const REPEAT_AFTER_ME_WHEN_SILENT_PL = [
  'Nie usłyszałem pełnej odpowiedzi. Posłuchaj wzorcowej wymowy i powtórz za mną.',
  'Posłuchaj teraz wzorca po angielsku i powtórz głośno za mną.',
  'Odtwarzam wzorcową wymowę — po sygnale powtórz za mną.',
  'Przećwiczmy ten zwrot — posłuchaj wzorca i powtórz za mną.'
];

const ECHO_EVAL_OK_FEEDBACK_PL = [
  'Świetnie! Bardzo dobrze powtórzone. Przechodzimy dalej.',
  'Doskonale! Teraz wymowa brzmi bardzo naturalnie.',
  'Brawo, powtórzenie zaliczone! Dokładnie tak.',
  'Znakomicie! Brzmiało bardzo czysto i naturalnie.',
  'Super! Bardzo ładnie powtórzony zwrot.'
];

const ECHO_EVAL_NEXT_RETRY_PL = [
  'Jeszcze nie do końca. Posłuchaj wzorcowej wymowy nieco wolniej i powtórz za mną jeszcze raz.',
  'Prawie dobrze, ale brakowało dokładności — posłuchaj wzorca wolniej i powtórz za mną.',
  'Spróbujmy jeszcze jedno nagranie — posłuchaj wzorcowej wymowy i powtórz wyraźnie za mną.'
];

const ECHO_EVAL_FINAL_MISS_PL = [
  'Idziemy do kolejnego zwrotu, a ten powtórzymy jeszcze za chwilę.',
  'Zostawmy ten zwrot do krótkiej powtórki za moment. Przechodzimy dalej!'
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
    const words = Math.max(1, textPl.trim().split(/\s+/).length);
    const maxTimeoutMs = Math.max(15000, words * 1300 + 6000);
    const safety = setTimeout(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        setTimeout(finish, 4000);
      } else {
        finish();
      }
    }, maxTimeoutMs);
    const sanitized = textPl.replace(/[.!?]+$/, '');
    speakPolishText(
      sanitized,
      preferences.speechRate || 0.98,
      preferences.selectedPolishVoiceURI || '',
      preferences.speechPitch,
      {
        onEnd: () => {
          clearTimeout(safety);
          setTimeout(finish, 340);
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
    const words = Math.max(1, textEn.trim().split(/\s+/).length);
    const maxTimeoutMs = Math.max(15000, words * 1300 + 6000);
    const safety = setTimeout(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        setTimeout(finish, 4000);
      } else {
        finish();
      }
    }, maxTimeoutMs);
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
          setTimeout(finish, 360);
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
  playAppFeedbackSound(kind === 'ding' ? 'success' : kind, true);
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
  const [pauseSeconds, setPauseSeconds] = useState<5 | 7 | 10>(7);
  const [readExampleToo, setReadExampleToo] = useState<boolean>(false);
  const [listenWithMic, setListenWithMic] = useState<boolean>(true);
  const [seenIds, setSeenIds] = useState<string[]>(() => loadSeenPhraseIds());

  const [queue, setQueue] = useState<Array<{ item: PhraseItem; isRecallRetry?: boolean }>>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [activeCardEntry, setActiveCardEntry] = useState<{ item: PhraseItem; isRecallRetry?: boolean } | null>(null);
  const [stage, setStage] = useState<AudioStepStage>('idle');
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [spokenTranscript, setSpokenTranscript] = useState<string>('');
  const [matchedCurrent, setMatchedCurrent] = useState<boolean>(false);
  const [matchScorePct, setMatchScorePct] = useState<number>(0);
  const [coachStatusBanner, setCoachStatusBanner] = useState<string>('');
  const [currentlySpokenLine, setCurrentlySpokenLine] = useState<{
    lang: 'PL' | 'EN';
    text: string;
  } | null>(null);
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [repeatAttemptNum, setRepeatAttemptNum] = useState<number>(0);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [isVoiceActive, setIsVoiceActive] = useState<boolean>(false);
  const [isTranscribingRecording, setIsTranscribingRecording] = useState<boolean>(false);

  const isRunningRef = useRef<boolean>(false);
  const runIdRef = useRef<number>(0);
  const skipCurrentPhraseRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  isPausedRef.current = isPaused;
  const recognitionRef = useRef<any>(null);
  const voiceCaptureRef = useRef<VoiceCaptureSession | null>(null);
  const manualFinishAttemptRef = useRef<(() => void) | null>(null);
  const isReplayingModelRef = useRef<boolean>(false);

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
    (item: PhraseItem, isRecallRetry: boolean): string => {
      const cleanTrans = item.translation
        .trim()
        .replace(/\s*\/\s*/g, ', lub ')
        .replace(/[.!?]+$/, '');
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
      return NATURAL_POLISH_COACH_TEMPLATES[templateIdx](cleanTrans, undefined);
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
    manualFinishAttemptRef.current = null;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    if (voiceCaptureRef.current) {
      try {
        voiceCaptureRef.current.destroy();
      } catch {}
      voiceCaptureRef.current = null;
    }
    setMicLevel(0);
    setIsVoiceActive(false);
    setIsTranscribingRecording(false);
  }, []);

  const stopAllAudio = useCallback(() => {
    runIdRef.current += 1;
    isRunningRef.current = false;
    skipCurrentPhraseRef.current = false;
    isReplayingModelRef.current = false;
    stopMic();
    stopSpeaking();
    setCurrentlySpokenLine(null);
  }, [stopMic]);

  useEffect(() => {
    if (!isOpen) {
      stopAllAudio();
      setActiveCardEntry(null);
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
    setMicLevel(0);
    setIsVoiceActive(false);
  }, []);

  /**
   * Dual-engine voice recording & evaluation (`VoiceCaptureSession` + `SpeechRecognition` + AI STT fallback).
   * - Never cuts the user off prematurely: `onUtteranceReady` only stores the captured WAV without aborting
   *   the user's countdown timer, giving the user the full response window to think and speak.
   */
  const captureAndEvaluateUserAttempt = useCallback(
    async (
      targetPhrase: string,
      phraseId: string,
      baseWaitSeconds: number,
      passThreshold: number,
      isRepeatAttempt: boolean,
      myRunId: number
    ): Promise<SpeechAttemptResult> => {
      const isCurrentRun = () => isRunningRef.current && runIdRef.current === myRunId;

      resetCurrentTurnSpeechState();

      const initialWaitSec = isRepeatAttempt ? Math.max(7, baseWaitSeconds + 1) : Math.max(5, baseWaitSeconds);
      setCountdownSec(initialWaitSec);

      if (!listenWithMic) {
        let steps = initialWaitSec * 2;
        while (steps > 0 && isCurrentRun() && !skipCurrentPhraseRef.current) {
          await new Promise(r => setTimeout(r, 500));
          if (!isPausedRef.current) {
            steps -= 1;
            setCountdownSec(Math.max(1, Math.ceil(steps / 2)));
          }
        }
        return { passed: true, transcript: '', scorePct: 100, hadSpeech: false };
      }

      // Play prompt chime BEFORE opening the microphone so the mic never records the chime sound
      playAudioCoachChime('prompt');
      await new Promise(r => setTimeout(r, 280));
      if (!isCurrentRun() || skipCurrentPhraseRef.current) {
        return { passed: false, transcript: '', scorePct: 0, hadSpeech: false };
      }

      let finished = false;
      let capturedWav = null as CapturedUtterance | null;
      let vadDetectedVoice = false;
      let vadCurrentlySpeaking = false;
      let accumulatedSpeechRec = '';
      let dingPlayedForMatch = false;
      let recRestartTimer: ReturnType<typeof setTimeout> | null = null;

      const triggerFinish = () => {
        if (!finished) {
          finished = true;
        }
      };

      manualFinishAttemptRef.current = () => {
        if (voiceCaptureRef.current && !capturedWav) {
          const flushed = voiceCaptureRef.current.flushCurrentUtterance();
          if (flushed) {
            capturedWav = flushed;
          }
        }
        triggerFinish();
      };

      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const isNativeAndroidStt = Boolean((window as any).AndroidSTT && SpeechRecognition);

      // 1. Start Web Audio API VoiceCaptureSession when not using native Android SpeechRecognizer
      //    (prevents hardware microphone contention on Android while providing full WAV + VAD in browser)
      if (!isNativeAndroidStt) {
        const vc = new VoiceCaptureSession({
          getSilenceTimeoutMs: () => (isRepeatAttempt ? 1900 : 1750),
          isPaused: () => isPausedRef.current || isReplayingModelRef.current,
          onLevel: level => {
            if (finished || !isCurrentRun()) return;
            setMicLevel(level);
            if (level >= 14) {
              vadDetectedVoice = true;
              lastSpeechTimestampRef.current = Date.now();
            }
          },
          onPhaseChange: phase => {
            if (finished || !isCurrentRun()) return;
            const active = phase === 'speaking';
            vadCurrentlySpeaking = active;
            setIsVoiceActive(active);
            if (active) {
              vadDetectedVoice = true;
              lastSpeechTimestampRef.current = Date.now();
            }
          },
          onUtteranceReady: utterance => {
            // Keep the longest/latest genuine utterance without aborting the user's countdown window early!
            if (!capturedWav || utterance.durationMs >= capturedWav.durationMs) {
              capturedWav = utterance;
            }
            if (utterance.durationMs >= 260) {
              vadDetectedVoice = true;
            }
          }
        });
        voiceCaptureRef.current = vc;
        void vc.start();
      }

      // 2. Start live SpeechRecognition for instant zero-latency matching & live transcript preview
      const launchSpeechRecognizer = () => {
        if (!SpeechRecognition || finished || !isCurrentRun() || skipCurrentPhraseRef.current) return;
        try {
          const rec = new SpeechRecognition();
          recognitionRef.current = rec;
          rec.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
          rec.continuous = true;
          rec.interimResults = true;

          rec.onstart = () => {
            if (finished || !isCurrentRun()) return;
            if (isNativeAndroidStt) {
              setIsVoiceActive(true);
              setMicLevel(45);
            }
          };

          rec.onresult = (event: any) => {
            if (finished || !isCurrentRun() || isReplayingModelRef.current) return;
            lastSpeechTimestampRef.current = Date.now();
            vadDetectedVoice = true;
            if (isNativeAndroidStt) {
              setIsVoiceActive(true);
              setMicLevel(78);
            }
            let sessionTranscript = '';
            for (let i = 0; i < event.results.length; i++) {
              sessionTranscript += ' ' + String(event.results[i][0]?.transcript || '');
            }
            const combined = `${accumulatedSpeechRec} ${sessionTranscript}`.replace(/\s+/g, ' ').trim();
            if (!combined) return;

            spokenTranscriptRef.current = combined;
            setSpokenTranscript(combined);

            const evalRes = evaluateAudioCoachSpeech(targetPhrase, combined, preferences);
            const ratio = evalRes.scorePercent / 100;
            if (ratio > bestMatchRatioRef.current) {
              bestMatchRatioRef.current = ratio;
              setMatchScorePct(evalRes.scorePercent);
            }

            if (evalRes.passed && !matchedCurrentRef.current) {
              matchedCurrentRef.current = true;
              setMatchedCurrent(true);
              if (!dingPlayedForMatch) {
                dingPlayedForMatch = true;
                playAudioCoachChime('ding');
              }
            }
          };

          rec.onend = () => {
            if (spokenTranscriptRef.current) {
              accumulatedSpeechRec = spokenTranscriptRef.current;
            }
            if (
              !finished &&
              isCurrentRun() &&
              !isPausedRef.current &&
              !isReplayingModelRef.current &&
              !matchedCurrentRef.current &&
              !skipCurrentPhraseRef.current
            ) {
              recRestartTimer = setTimeout(() => {
                if (
                  !finished &&
                  isCurrentRun() &&
                  !isPausedRef.current &&
                  !isReplayingModelRef.current &&
                  !matchedCurrentRef.current &&
                  !skipCurrentPhraseRef.current
                ) {
                  launchSpeechRecognizer();
                }
              }, 160);
            }
          };

          rec.onerror = () => {};
          rec.start();
        } catch {}
      };

      launchSpeechRecognizer();

      // 3. Wait loop:
      // Gives the user the full `initialWaitSec` window to answer (never cutting them off after 1.5s),
      // extends automatically while the user is actively speaking, and finishes cleanly ~1s after a verified match.
      let remainingHalfSteps = initialWaitSec * 2;
      let postMatchStepsLeft: number | null = null;
      let speechExtensionsUsed = 0;
      const maxSpeechExtensions = isRepeatAttempt ? 16 : 10;

      while (remainingHalfSteps > 0 && !finished && isCurrentRun() && !skipCurrentPhraseRef.current) {
        await new Promise(r => setTimeout(r, 500));
        if (!isCurrentRun() || finished || skipCurrentPhraseRef.current) break;
        if (isPausedRef.current || isReplayingModelRef.current) continue;

        if (matchedCurrentRef.current) {
          if (postMatchStepsLeft === null) {
            postMatchStepsLeft = 2; // Hold ~1.0s on green highlight so user sees & hears success
          } else if (postMatchStepsLeft <= 0) {
            break;
          } else {
            postMatchStepsLeft -= 1;
          }
        }

        const recentlySpoke =
          vadCurrentlySpeaking ||
          (lastSpeechTimestampRef.current > 0 && Date.now() - lastSpeechTimestampRef.current < 1800);

        if (
          remainingHalfSteps <= 3 &&
          !matchedCurrentRef.current &&
          recentlySpoke &&
          speechExtensionsUsed < maxSpeechExtensions
        ) {
          // Hold recording open while the user is actively speaking their attempt
          remainingHalfSteps += 2;
          speechExtensionsUsed += 1;
        } else {
          remainingHalfSteps -= 1;
        }

        setCountdownSec(Math.max(1, Math.ceil(remainingHalfSteps / 2)));
      }

      // Immediately mark turn finished and cancel any pending recRestartTimer so STT never restarts during TTS!
      finished = true;
      if (recRestartTimer) {
        clearTimeout(recRestartTimer);
        recRestartTimer = null;
      }

      // 4. Flush any recorded audio from VoiceCaptureSession if it hasn't emitted yet
      if (voiceCaptureRef.current && (vadDetectedVoice || spokenTranscriptRef.current)) {
        try {
          const flushed = voiceCaptureRef.current.flushCurrentUtterance();
          if (flushed && (!capturedWav || flushed.durationMs >= capturedWav.durationMs)) {
            capturedWav = flushed;
          }
        } catch {}
      }

      // Stop active microphone streams before transcription/evaluation
      stopMic();

      if (!isCurrentRun() || skipCurrentPhraseRef.current) {
        return { passed: false, transcript: '', scorePct: 0, hadSpeech: false };
      }

      // Brief audio-focus settle delay after stopping SpeechRecognizer before TTS speaks next
      await new Promise(r => setTimeout(r, 140));
      if (!isCurrentRun() || skipCurrentPhraseRef.current) {
        return { passed: false, transcript: '', scorePct: 0, hadSpeech: false };
      }

      // 5. If browser SpeechRecognition didn't already pass AND we have a real WAV recording from VoiceCaptureSession,
      //    transcribe the user's recording via `transcribeBilingualAudio` (Whisper / Gemini STT)!
      let finalTranscript = spokenTranscriptRef.current.trim();
      let finalRatio = bestMatchRatioRef.current;

      if (!matchedCurrentRef.current && capturedWav && capturedWav.wavBase64 && capturedWav.durationMs >= 260) {
        setIsTranscribingRecording(true);
        try {
          const sttResult = await transcribeBilingualAudio({
            audioBase64: capturedWav.wavBase64,
            mimeType: capturedWav.mimeType,
            timeoutMs: 9000
          });
          if (!isCurrentRun() || skipCurrentPhraseRef.current) {
            return { passed: false, transcript: '', scorePct: 0, hadSpeech: false };
          }
          const sttText = (sttResult.transcript || '').trim();
          if (sttText) {
            const sttEval = evaluateAudioCoachSpeech(targetPhrase, sttText, preferences);
            const sttRatio = sttEval.scorePercent / 100;
            if (!finalTranscript || sttRatio >= finalRatio) {
              finalTranscript = sttText;
              spokenTranscriptRef.current = sttText;
              setSpokenTranscript(sttText);
            }
            if (sttRatio > finalRatio) {
              finalRatio = sttRatio;
              bestMatchRatioRef.current = sttRatio;
              setMatchScorePct(sttEval.scorePercent);
            }
          }
        } catch {
          // keep SpeechRecognition result if STT fails
        } finally {
          setIsTranscribingRecording(false);
        }
      }

      const finalEval = evaluateAudioCoachSpeech(targetPhrase, finalTranscript, preferences);
      const scorePct = Math.max(Math.round(finalRatio * 100), finalEval.scorePercent);
      const passed = matchedCurrentRef.current || finalEval.passed;
      const hadSpeech = Boolean(
        finalTranscript.length > 0 || (capturedWav && capturedWav.durationMs >= 260) || vadDetectedVoice
      );

      if (passed) {
        matchedCurrentRef.current = true;
        setMatchedCurrent(true);
        setMatchScorePct(Math.max(scorePct, Math.round(passThreshold * 100)));
        if (!dingPlayedForMatch) {
          playAudioCoachChime('ding');
        }
        onPracticePhraseSuccess?.(phraseId, targetPhrase);
      }

      return {
        passed,
        transcript: finalTranscript,
        scorePct,
        hadSpeech
      };
    },
    [
      listenWithMic,
      preferences.accent,
      resetCurrentTurnSpeechState,
      stopMic,
      onPracticePhraseSuccess
    ]
  );

  /**
   * Replay the model English pronunciation on demand during `echo_turn` or `user_turn`
   * without losing the user's current recording turn.
   */
  const handleReplayModelDuringTurn = async () => {
    const activeEntry = activeCardEntry ?? queue[currentIndex];
    if (!activeEntry || isReplayingModelRef.current) return;
    isReplayingModelRef.current = true;
    setCurrentlySpokenLine({ lang: 'EN', text: activeEntry.item.phrase });
    try {
      await speakEnglishModel(activeEntry.item.phrase, preferences, 0.9);
    } finally {
      setCurrentlySpokenLine(null);
      isReplayingModelRef.current = false;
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

    const unseenDue = unseenPool.filter(p => isPhraseDueToday(p));
    tryPickFrom(unseenDue);

    if (picked.length < sessionSize) {
      const unseenUnmastered = unseenPool.filter(p => p.status !== 'Mastered' || isPhraseDueToday(p));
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

      const unmasteredAll = baseLevelPool.filter(p => p.status !== 'Mastered' || isPhraseDueToday(p));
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
      const myRunId = ++runIdRef.current;
      isRunningRef.current = true;
      skipCurrentPhraseRef.current = false;
      const isCurrentRun = () => isRunningRef.current && runIdRef.current === myRunId;

      let workingQueue = [...currentQueue];
      let idx = startIdx;

      while (idx < workingQueue.length && isCurrentRun()) {
        if (isPausedRef.current) {
          await new Promise(r => setTimeout(r, 350));
          continue;
        }
        if (!isCurrentRun()) return;

        const entry = workingQueue[idx];
        const phraseItem = entry.item;

        // Atomically bind displayed card state to the exact phrase item that will now be spoken
        skipCurrentPhraseRef.current = false;
        setActiveCardEntry(entry);
        setQueue([...workingQueue]);
        setCurrentIndex(idx);
        setRepeatAttemptNum(0);
        setCoachStatusBanner('');
        setCurrentlySpokenLine(null);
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
          Boolean(entry.isRecallRetry)
        );
        setCurrentlySpokenLine({ lang: 'PL', text: plPromptText });
        await speakPolishCoachLine(plPromptText, preferences);
        setCurrentlySpokenLine(null);
        if (!isCurrentRun()) return;

        if (skipCurrentPhraseRef.current) {
          skipCurrentPhraseRef.current = false;
          setCompletedCount(c => c + 1);
          idx += 1;
          continue;
        }

        // =====================================================================
        // STEP 2: User Turn — Record and evaluate user's initial answer
        // =====================================================================
        setStage('user_turn');
        const initialAttempt = await captureAndEvaluateUserAttempt(
          phraseItem.phrase,
          phraseItem.id,
          pauseSeconds,
          0.68,
          false,
          myRunId
        );
        if (!isCurrentRun()) return;

        if (skipCurrentPhraseRef.current) {
          skipCurrentPhraseRef.current = false;
          setCompletedCount(c => c + 1);
          idx += 1;
          continue;
        }

        if (initialAttempt.passed) {
          // ===================================================================
          // CASE A: User answered correctly on the first try!
          // Confirm it's OK, play the native model for reinforcement, and advance.
          // ===================================================================
          setStage('evaluating');
          const praiseLine = pickFromBank(FIRST_TRY_SUCCESS_FEEDBACK_PL);
          setCoachStatusBanner(`✅ ${praiseLine}`);
          setCurrentlySpokenLine({ lang: 'PL', text: praiseLine });
          await speakPolishCoachLine(praiseLine, preferences);
          setCurrentlySpokenLine(null);
          if (!isCurrentRun()) return;

          if (skipCurrentPhraseRef.current) {
            skipCurrentPhraseRef.current = false;
            setCompletedCount(c => c + 1);
            idx += 1;
            continue;
          }

          setStage('speaking_en');
          setCurrentlySpokenLine({ lang: 'EN', text: phraseItem.phrase });
          await speakEnglishModel(phraseItem.phrase, preferences, 1.0);
          setCurrentlySpokenLine(null);
          if (!isCurrentRun()) return;

          if (readExampleToo && phraseItem.example && !skipCurrentPhraseRef.current) {
            setCurrentlySpokenLine({ lang: 'EN', text: phraseItem.example });
            await speakEnglishModel(phraseItem.example, preferences, 1.0);
            setCurrentlySpokenLine(null);
            if (!isCurrentRun()) return;
          }
        } else {
          // ===================================================================
          // CASE B: User gave a wrong answer (or didn't pass) in Step 2!
          // 1) Ask the user in Polish to repeat ("Powtórz za mną...") while keeping stage on evaluating/PL
          // 2) Switch stage to `speaking_en` at the EXACT moment the English lector says `phraseItem.phrase`
          // 3) Wait for the user's new recording attempt (`echo_turn`) before advancing
          // ===================================================================
          let repeatPassed = false;
          let lastAttemptHadSpeech = initialAttempt.hadSpeech;
          let lastAttemptTranscript = initialAttempt.transcript;
          const maxRepeatAttempts = 3;

          for (let attemptIdx = 1; attemptIdx <= maxRepeatAttempts; attemptIdx++) {
            if (!isCurrentRun() || skipCurrentPhraseRef.current) break;
            setRepeatAttemptNum(attemptIdx);

            // 1. Ask the user in Polish to repeat after the model (stage stays evaluating so screen matches voice!)
            setStage('evaluating');
            playAudioCoachChime('retry');

            const repeatPromptPl =
              attemptIdx === 1
                ? lastAttemptHadSpeech
                  ? pickFromBank(REPEAT_AFTER_ME_WHEN_WRONG_PL)
                  : pickFromBank(REPEAT_AFTER_ME_WHEN_SILENT_PL)
                : pickFromBank(ECHO_EVAL_NEXT_RETRY_PL);

            const heardPrefix =
              lastAttemptTranscript && lastAttemptTranscript.length > 0
                ? isEn
                  ? `Heard: "${lastAttemptTranscript}". `
                  : `Usłyszano: "${lastAttemptTranscript}". `
                : '';

            setCoachStatusBanner(`🔄 ${heardPrefix}${repeatPromptPl}`);
            setCurrentlySpokenLine({ lang: 'PL', text: repeatPromptPl });
            await speakPolishCoachLine(repeatPromptPl, preferences);
            setCurrentlySpokenLine(null);
            if (!isCurrentRun()) return;
            if (skipCurrentPhraseRef.current) break;

            // 2. NOW switch stage to `speaking_en` and play the exact English phrase shown on screen!
            setStage('speaking_en');
            const modelSpeedMultiplier = attemptIdx === 1 ? 0.94 : 0.84;
            setCurrentlySpokenLine({ lang: 'EN', text: phraseItem.phrase });
            await speakEnglishModel(phraseItem.phrase, preferences, modelSpeedMultiplier);
            setCurrentlySpokenLine(null);
            if (!isCurrentRun()) return;
            if (skipCurrentPhraseRef.current) break;

            // 3. Wait for the user's new recording attempt (`echo_turn`)
            setStage('echo_turn');
            setCoachStatusBanner(
              isEn
                ? `🎙️ Repeat Attempt ${attemptIdx}/${maxRepeatAttempts} — speak now, waiting for your recording...`
                : `🎙️ Próba powtórzenia ${attemptIdx}/${maxRepeatAttempts} — powtórz za mną, oczekuję na Twoje nagranie...`
            );

            const repeatResult = await captureAndEvaluateUserAttempt(
              phraseItem.phrase,
              phraseItem.id,
              Math.max(6, pauseSeconds + 2),
              attemptIdx === 1 ? 0.65 : 0.6,
              true,
              myRunId
            );
            if (!isCurrentRun()) return;
            if (skipCurrentPhraseRef.current) break;

            lastAttemptHadSpeech = repeatResult.hadSpeech;
            lastAttemptTranscript = repeatResult.transcript;

            // 4. Evaluate the user's repeat recording
            if (repeatResult.passed) {
              repeatPassed = true;
              setStage('evaluating');
              const okLine = pickFromBank(ECHO_EVAL_OK_FEEDBACK_PL);
              setCoachStatusBanner(`✅ ${okLine}`);
              setCurrentlySpokenLine({ lang: 'PL', text: okLine });
              await speakPolishCoachLine(okLine, preferences);
              setCurrentlySpokenLine(null);
              if (!isCurrentRun()) return;
              break;
            }

            // If user stayed completely silent twice in a row (e.g., phone in pocket and user cannot speak right now),
            // don't block beyond 2 silent attempts so hands-free pocket mode remains smooth.
            if (!repeatResult.hadSpeech && attemptIdx >= 2) {
              break;
            }
          }

          if (!repeatPassed && !skipCurrentPhraseRef.current) {
            setStage('evaluating');
            const missLine = pickFromBank(ECHO_EVAL_FINAL_MISS_PL);
            setCoachStatusBanner(`ℹ️ ${missLine}`);
            setCurrentlySpokenLine({ lang: 'PL', text: missLine });
            await speakPolishCoachLine(missLine, preferences);
            setCurrentlySpokenLine(null);
            if (!isCurrentRun()) return;

            // Schedule phrase to return 2 cards later so it gets reinforced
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

          if (readExampleToo && phraseItem.example && !skipCurrentPhraseRef.current) {
            setStage('speaking_en');
            setCurrentlySpokenLine({ lang: 'EN', text: phraseItem.example });
            await speakEnglishModel(phraseItem.example, preferences, 1.0);
            setCurrentlySpokenLine(null);
            if (!isCurrentRun()) return;
          }
        }

        skipCurrentPhraseRef.current = false;

        // Brief pause before transitioning to the next phrase window so the user sees the final state clearly
        await new Promise(r => setTimeout(r, 550));
        if (!isCurrentRun()) return;

        setCompletedCount(c => c + 1);
        idx += 1;
      }

      if (isCurrentRun()) {
        isRunningRef.current = false;
        setActiveCardEntry(null);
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
      captureAndEvaluateUserAttempt,
      stopMic,
      onFinishAudioSession
    ]
  );

  const handleStartAudioCoach = () => {
    stopAllAudio();
    const initialQ = buildInitialQueue();
    if (initialQ.length === 0) return;
    recallCountMapRef.current = {};
    promptDeckRef.current = [];
    setQueue(initialQ);
    setActiveCardEntry(initialQ[0]);
    setCurrentIndex(0);
    setCompletedCount(0);
    setRepeatAttemptNum(0);
    setIsPaused(false);
    isPausedRef.current = false;
    startTimeRef.current = Date.now();
    void runLoopFromIndex(initialQ, 0);
  };

  const handleSkipNext = () => {
    if (!isRunningRef.current || currentIndex + 1 >= queue.length) return;
    skipCurrentPhraseRef.current = true;
    stopSpeaking();
    manualFinishAttemptRef.current?.();
  };

  if (!isOpen) return null;

  const activeEntry = activeCardEntry ?? queue[currentIndex];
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
                  ? 'After an incorrect answer, the coach asks you to repeat, plays the model pronunciation, and waits for your new recording before moving on.'
                  : 'Po błędnej odpowiedzi trener prosi o powtórzenie, odtwarza wzorcową wymowę i oczekuje na ponowną próbę nagrania przed przejściem dalej.'}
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
                  {([5, 7, 10] as const).map(sec => (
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
                      ? 'Interactive Correction ("Repeat after me" → Model → Wait for Recording)'
                      : 'Korekta błędów („Powtórz za mną” → wzorzec → czekanie na ponowne nagranie)'}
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
                      ? 'Smart Recall Active: If you make an error, the coach plays the model and waits for your new recording before moving on.'
                      : 'Tryb aktywnej korekty: Po błędnej odpowiedzi lektor prosi o powtórzenie, odtwarza wzorzec i czeka na Twoje ponowne nagranie przed przejściem dalej.'}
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
                        ? `2. YOUR TURN! Record your English answer (${countdownSec}s)`
                        : `2. TWOJA KOLEJ! Nagraj odpowiedź po angielsku (${countdownSec}s)`}
                    </span>
                  </>
                )}
                {stage === 'speaking_en' && (
                  <>
                    <Volume2 className="w-4 h-4 text-teal-400 animate-pulse" />
                    <span>
                      {isEn
                        ? `3. Native English Model (${activeEnVoiceLabel})...`
                        : `3. Wzorcowa wymowa Lektora EN (${activeEnVoiceLabel})...`}
                    </span>
                  </>
                )}
                {stage === 'echo_turn' && (
                  <>
                    <Mic className="w-4 h-4 text-amber-400 animate-ping" />
                    <span>
                      {isEn
                        ? `4. REPEAT AFTER ME (Attempt ${Math.max(1, repeatAttemptNum)}) — Waiting for your recording (${countdownSec}s)`
                        : `4. POWTÓRZ ZA MNĄ (Próba ${Math.max(1, repeatAttemptNum)}) — Oczekuję na Twoje nagranie (${countdownSec}s)`}
                    </span>
                  </>
                )}
                {stage === 'evaluating' && (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>
                      {isEn ? 'Coach Guidance & Evaluation...' : 'Komentarz i ocena trenera (Lektor PL)...'}
                    </span>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-lg sm:text-xl font-bold text-amber-300">
                  "{activePhrase.translation}"
                </div>
                {(stage === 'speaking_en' || stage === 'echo_turn' || stage === 'evaluating' || matchedCurrent) && (
                  <div
                    className={`text-xl sm:text-2xl font-extrabold pt-1 transition-all duration-300 ${
                      matchedCurrent
                        ? 'text-emerald-300 bg-emerald-500/20 border border-emerald-400/70 px-4 py-1.5 rounded-2xl inline-block shadow-lg shadow-emerald-500/25 scale-[1.03]'
                        : 'text-teal-300'
                    }`}
                  >
                    "{activePhrase.phrase}"
                  </div>
                )}
              </div>

              {currentlySpokenLine && (
                <div className="px-3.5 py-2 rounded-2xl bg-indigo-500/15 border border-indigo-400/40 text-xs font-bold text-indigo-100 flex items-center justify-center gap-2">
                  <Volume2 className="w-3.5 h-3.5 text-teal-300 shrink-0 animate-pulse" />
                  <span>
                    {currentlySpokenLine.lang === 'EN' ? '🇬🇧 Lektor EN mówi:' : '🇵🇱 Lektor PL mówi:'}{' '}
                    <span className="text-white font-extrabold">"{currentlySpokenLine.text}"</span>
                  </span>
                </div>
              )}

              {coachStatusBanner && !currentlySpokenLine && (
                <div className="px-3.5 py-2 rounded-2xl bg-white/10 text-xs font-bold text-indigo-200 border border-white/10">
                  {coachStatusBanner}
                </div>
              )}

              {/* Live Microphone Recording & Evaluation Status */}
              {listenWithMic && (
                <div className="pt-1 text-xs text-slate-300 flex flex-col items-center justify-center gap-2">
                  {(stage === 'user_turn' || stage === 'echo_turn') && (
                    <div className="w-full max-w-xs space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isVoiceActive
                                ? 'bg-emerald-400 animate-ping'
                                : 'bg-amber-400 animate-pulse'
                            }`}
                          />
                          {isVoiceActive
                            ? isEn
                              ? 'Recording your voice...'
                              : 'Wykryto głos — nagrywam Twoją wymowę...'
                            : stage === 'echo_turn'
                            ? isEn
                              ? 'Waiting for your repeat recording...'
                              : 'Oczekuję na ponowną próbę nagrania...'
                            : isEn
                            ? 'Microphone active — speak now...'
                            : 'Mikrofon aktywny — powiedz zwrot...'}
                        </span>
                        <span>{micLevel}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-100 ${
                            isVoiceActive ? 'bg-emerald-400' : 'bg-indigo-400'
                          }`}
                          style={{ width: `${Math.max(6, micLevel)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {isTranscribingRecording && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 font-bold text-xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {isEn
                        ? 'Analyzing your recorded pronunciation...'
                        : 'Weryfikuję Twoje nagranie...'}
                    </span>
                  )}

                  {matchedCurrent ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 font-extrabold border border-emerald-500/30">
                      <CheckCircle2 className="w-4 h-4" />
                      {isEn
                        ? `Evaluation: Excellent! (${Math.max(matchScorePct, 85)}%)`
                        : `Ocena: Świetnie! Doskonała wymowa (${Math.max(matchScorePct, 85)}%)`}
                    </span>
                  ) : (
                    <div className="space-y-1">
                      <span className="text-slate-300 font-medium block">
                        {spokenTranscript
                          ? `🎙️ Usłyszano: "${spokenTranscript}" (${matchScorePct}%)`
                          : isEn
                          ? '🎙️ Microphone listening — waiting for your voice...'
                          : '🎙️ Mikrofon słucha — czekam aż odpowiesz...'}
                      </span>
                      {spokenTranscript && matchScorePct > 0 && matchScorePct < 65 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>
                            {isEn
                              ? 'Not accurate enough yet — listen to the model and repeat clearly'
                              : 'Wymaga poprawy — posłuchaj wzorca i powtórz wyraźnie za lektorem'}
                          </span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Interactive buttons during user_turn and echo_turn */}
                  {(stage === 'user_turn' || stage === 'echo_turn') && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => manualFinishAttemptRef.current?.()}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isEn
                            ? 'Finish recording & evaluate now'
                            : 'Zakończ nagrywanie i oceń teraz'}
                        </span>
                      </button>

                      {stage === 'echo_turn' && (
                        <button
                          type="button"
                          onClick={() => void handleReplayModelDuringTurn()}
                          className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-teal-300 font-bold text-xs inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>
                            {isEn ? 'Replay model pronunciation' : 'Odtwórz wzorzec jeszcze raz'}
                          </span>
                        </button>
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
