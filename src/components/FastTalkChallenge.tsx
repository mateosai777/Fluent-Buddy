import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Zap,
  Mic,
  MicOff,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Volume2,
  RotateCcw,
  ArrowRight,
  Pause,
  Play,
  Sparkles,
  Flame,
  Loader2,
  Check,
  VolumeX
} from 'lucide-react';
import { EnglishLevel, PhraseItem, UserPreferences } from '../types';
import { getPhraseLevel, matchesActivePhraseLevel, matchesCefrBand } from '../data';
import { isPhraseDueToday } from '../utils/storage';
import {
  evaluateAnswerScore,
  mapExaminerToScoringStrictness
} from '../utils/answerScore';
import {
  speakText,
  stopSpeaking,
  playAppFeedbackSound,
  isAppAudioMuted,
  setAppAudioMuted,
  subscribeAppAudioMute
} from '../services/aiService';
import { VoiceCaptureSession } from '../services/voiceCapture';
import {
  evaluateFastTalkWithAI,
  FastTalkAiReport,
  transcribeBilingualAudio
} from '../services/buddyApi';
import { useLanguage } from '../i18n/LanguageContext';

export type FastTalkCount = 5 | 10 | 15 | 20;
export type FastTalkTimerSec = 3 | 5 | 10;
export type FastTalkChallengeMode = 'pl_to_en' | 'en_speed' | 'cloze';
export type FastTalkPoolMode =
  | 'active_level'
  | 'unmastered'
  | 'all_levels'
  | 'level_A0'
  | 'level_A1'
  | 'level_A2'
  | 'level_B1'
  | 'level_B2'
  | 'level_C1_C2';

export interface FastTalkAttemptResult {
  phraseItem: PhraseItem;
  userSpoken: string;
  reactionTimeSec: number;
  localScorePercent: number;
  localStatus: 'perfect' | 'partial' | 'missed';
  aiScore?: number;
  aiStatus?: 'perfect' | 'synonym' | 'partial' | 'missed';
  aiFeedback?: string;
  aiNaturalAlternative?: string;
}

import { getResolvedAppearance } from '../utils/appearance';

interface FastTalkChallengeProps {
  preferences: UserPreferences;
  phrases: PhraseItem[];
  initialPresetSubset?: PhraseItem[] | null;
  autoStartPreset?: boolean;
  onClearPresetSubset?: () => void;
  onUpdatePhraseStatus: (phraseId: string, status: PhraseItem['status']) => void;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onPracticePhraseFailure?: (phraseId: string, englishPhrase: string) => void;
  onFinishFastTalkSession?: (durationMinutes: number, scorePercent: number) => void;
}

function evaluateLocalPhraseMatch(
  targetPhrase: string,
  spoken: string,
  preferences?: Pick<UserPreferences, 'scoringStrictness' | 'strictNegationFail' | 'examinerLevel'>
): {
  passed: boolean;
  scorePercent: number;
  status: 'perfect' | 'partial' | 'missed';
  failureMessagePl: string;
  failureMessageEn: string;
} {
  const strictness =
    preferences?.scoringStrictness || mapExaminerToScoringStrictness(preferences?.examinerLevel);
  const res = evaluateAnswerScore(targetPhrase, spoken, {
    strictness,
    strictNegationFail: preferences?.strictNegationFail ?? true
  });
  return {
    passed: res.passed,
    scorePercent: res.scorePercent,
    status: res.status,
    failureMessagePl: res.failureMessagePl,
    failureMessageEn: res.failureMessageEn
  };
}

function maskPhraseForCloze(phrase: string): string {
  return phrase
    .split(/\s+/)
    .map(word => {
      const clean = word.replace(/[^a-zA-Z]/g, '');
      if (clean.length <= 2) return word;
      return `${word[0]}${'_'.repeat(Math.min(5, clean.length - 1))}`;
    })
    .join(' ');
}

function extractFirstWordHint(phrase: string): string {
  const variants = phrase
    .split('/')
    .map(v => v.trim())
    .filter(Boolean);
  const firstWords = variants
    .map(v => {
      const firstToken = v.split(/\s+/)[0] || '';
      return firstToken.replace(/[.,!?;:]+$/g, '');
    })
    .filter(Boolean);
  const uniqueFirst = Array.from(new Set(firstWords));
  if (uniqueFirst.length === 0) return '';
  return `${uniqueFirst.join(' / ')} ...`;
}

function filterPhrasesForPoolMode(
  phrases: PhraseItem[],
  poolMode: FastTalkPoolMode,
  effectiveLevel: EnglishLevel
): PhraseItem[] {
  switch (poolMode) {
    case 'level_A0':
      return phrases.filter(p => matchesCefrBand(p, 'A0'));
    case 'level_A1':
      return phrases.filter(p => matchesCefrBand(p, 'A1'));
    case 'level_A2':
      return phrases.filter(p => matchesCefrBand(p, 'A2'));
    case 'level_B1':
      return phrases.filter(p => matchesCefrBand(p, 'B1'));
    case 'level_B2':
      return phrases.filter(p => matchesCefrBand(p, 'B2'));
    case 'level_C1_C2':
      return phrases.filter(p => matchesCefrBand(p, 'C1_C2'));
    case 'all_levels':
      return phrases.filter(p => getPhraseLevel(p) !== 'A0');
    case 'unmastered': {
      const levelPool = phrases.filter(p => matchesActivePhraseLevel(p, effectiveLevel));
      const unmasteredOrDue = levelPool.filter(p => p.status !== 'Mastered' || isPhraseDueToday(p));
      return unmasteredOrDue.length > 0 ? unmasteredOrDue : levelPool;
    }
    case 'active_level':
    default: {
      const levelPool = phrases.filter(p => matchesActivePhraseLevel(p, effectiveLevel));
      return levelPool.length > 0
        ? levelPool
        : phrases.filter(p => getPhraseLevel(p) !== 'A0');
    }
  }
}

const MAX_FAST_TALK_RETRIES_PER_PHRASE = 3;

function playFeedbackTone(type: 'tick' | 'success' | 'next', enabled: boolean = true) {
  playAppFeedbackSound(type, enabled);
}

export const FastTalkChallenge: React.FC<FastTalkChallengeProps> = ({
  preferences,
  phrases,
  initialPresetSubset,
  autoStartPreset = false,
  onClearPresetSubset,
  onUpdatePhraseStatus,
  onPracticePhraseSuccess,
  onPracticePhraseFailure,
  onFinishFastTalkSession
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const appearance = getResolvedAppearance(preferences.appearance);

  // Configuration state
  const [phraseCount, setPhraseCount] = useState<FastTalkCount>(10);
  const [timerSec, setTimerSec] = useState<FastTalkTimerSec>(5);
  const [challengeMode, setChallengeMode] = useState<FastTalkChallengeMode>('pl_to_en');
  const [poolMode, setPoolMode] = useState<FastTalkPoolMode>('active_level');
  const [showFirstWordHint, setShowFirstWordHint] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fluent_buddy_fast_talk_show_first_word_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [autoAdvanceOnMatch, setAutoAdvanceOnMatch] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => !isAppAudioMuted());
  const soundEnabledRef = useRef<boolean>(!isAppAudioMuted());
  soundEnabledRef.current = soundEnabled && !isAppAudioMuted();

  const handleToggleShowFirstWord = useCallback(() => {
    setShowFirstWordHint(prev => {
      const next = !prev;
      try {
        localStorage.setItem('fluent_buddy_fast_talk_show_first_word_v1', String(next));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    return subscribeAppAudioMute(muted => {
      soundEnabledRef.current = !muted;
      setSoundEnabled(!muted);
    });
  }, []);

  const handleToggleSoundMute = useCallback(() => {
    const nextEnabled = !soundEnabledRef.current;
    soundEnabledRef.current = nextEnabled;
    setSoundEnabled(nextEnabled);
    setAppAudioMuted(!nextEnabled);
    if (!nextEnabled) {
      stopSpeaking();
    }
  }, []);

  const [alwaysOnMic, setAlwaysOnMic] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('fluent_buddy_always_on_mic_v1');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Runtime state
  const [phase, setPhase] = useState<'setup' | 'countdown_321' | 'running' | 'report'>('setup');
  const [preStartCount, setPreStartCount] = useState<number>(3);
  const [roundPhrases, setRoundPhrases] = useState<PhraseItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [timeLeftMs, setTimeLeftMs] = useState<number>(5000);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [liveSpoken, setLiveSpoken] = useState<string>('');
  const [manualInput, setManualInput] = useState<string>('');
  const [micActive, setMicActive] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [micPermissionPrewarmed, setMicPermissionPrewarmed] = useState<boolean>(false);
  const [instantMatchFlash, setInstantMatchFlash] = useState<boolean>(false);
  const [isFinalizingGrace, setIsFinalizingGrace] = useState<boolean>(false);
  const playedSuccessSoundForCardRef = useRef<boolean>(false);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoAdvanceCardIdxRef = useRef<number>(-1);
  const recordCurrentAndAdvanceRef = useRef<(overrideSpoken?: string) => Promise<void>>(async () => {});

  // Results & AI Report state
  const [attempts, setAttempts] = useState<FastTalkAttemptResult[]>([]);
  const [isEvaluatingAi, setIsEvaluatingAi] = useState<boolean>(false);
  const [aiReport, setAiReport] = useState<FastTalkAiReport | null>(null);

  // Refs for accurate timer & continuous speech recognition across rapid card transitions
  const recognitionRef = useRef<any>(null);
  const recognitionGenRef = useRef<number>(0);
  const isRecognitionRunningRef = useRef<boolean>(false);
  const shouldKeepListeningRef = useRef<boolean>(false);
  const restartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const voiceSessionRef = useRef<VoiceCaptureSession | null>(null);

  const fullTranscriptRef = useRef<string>('');
  const cardTranscriptOffsetRef = useRef<number>(0);
  const cardResultStartIndexRef = useRef<number>(0);
  const lastSeenResultCountRef = useRef<number>(0);
  const hasInterimResultRef = useRef<boolean>(false);
  const lastSpeechActivityAtRef = useRef<number>(0);
  const lastAudioVoiceAtRef = useRef<number>(0);
  const lastCardRawSliceRef = useRef<string>('');
  const graceStartedAtRef = useRef<number>(0);
  const gracePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const carriedCardSpokenRef = useRef<string>('');
  const currentSpokenRef = useRef<string>('');
  const manualInputRef = useRef<string>('');
  const cardStartTimeRef = useRef<number>(Date.now());
  const roundStartTimeRef = useRef<number>(Date.now());
  const advancingLockRef = useRef<boolean>(false);
  const attemptsRef = useRef<FastTalkAttemptResult[]>([]);
  attemptsRef.current = attempts;
  // Track how many times an incorrect phrase has been returned to (strictly capped at MAX_FAST_TALK_RETRIES_PER_PHRASE = 3)
  const intraSessionRetriesRef = useRef<Record<string, number>>({});
  const [recallIndices, setRecallIndices] = useState<Record<number, number>>({});

  const toggleAlwaysOnMic = (nextVal?: boolean) => {
    const resolved = typeof nextVal === 'boolean' ? nextVal : !alwaysOnMic;
    setAlwaysOnMic(resolved);
    try {
      localStorage.setItem('fluent_buddy_always_on_mic_v1', String(resolved));
    } catch {}
    if (resolved) {
      startContinuousRecognition(true);
    } else if (phase === 'setup' || phase === 'report') {
      stopContinuousRecognition(true);
    }
  };

  const effectiveLevel: EnglishLevel = preferences.level || 'B1';

  const availablePoolCount = useMemo(() => {
    return filterPhrasesForPoolMode(phrases, poolMode, effectiveLevel).length;
  }, [phrases, poolMode, effectiveLevel]);

  const levelBandCounts = useMemo(() => {
    return {
      A0: phrases.filter(p => matchesCefrBand(p, 'A0')).length,
      A1: phrases.filter(p => matchesCefrBand(p, 'A1')).length,
      A2: phrases.filter(p => matchesCefrBand(p, 'A2')).length,
      B1: phrases.filter(p => matchesCefrBand(p, 'B1')).length,
      B2: phrases.filter(p => matchesCefrBand(p, 'B2')).length,
      C1_C2: phrases.filter(p => matchesCefrBand(p, 'C1_C2')).length
    };
  }, [phrases]);

  const stopAudioMeter = useCallback(() => {
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        void audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach(t => t.stop());
      } catch {}
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const ensurePersistentAudioStream = useCallback(async () => {
    if (mediaStreamRef.current && mediaStreamRef.current.active) {
      setMicPermissionPrewarmed(true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      try {
        (window as any).AndroidNativeApp?.enforceMediaVolumeStream?.();
      } catch {}
      mediaStreamRef.current = stream;
      setMicPermissionPrewarmed(true);

      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx: AudioContext = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          if (!mediaStreamRef.current || !shouldKeepListeningRef.current) {
            setMicLevel(0);
            return;
          }
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          const normalized = Math.min(100, Math.round((avg / 65) * 100));
          if (normalized >= 20) {
            lastAudioVoiceAtRef.current = Date.now();
          }
          setMicLevel(normalized);
          levelRafRef.current = requestAnimationFrame(updateMeter);
        };
        levelRafRef.current = requestAnimationFrame(updateMeter);
      }
    } catch {
      // Ignore if getUserMedia is handled solely by SpeechRecognition
    }
  }, []);

  const clearGraceTimer = useCallback(() => {
    if (gracePollRef.current) {
      clearInterval(gracePollRef.current);
      gracePollRef.current = null;
    }
    graceStartedAtRef.current = 0;
    setIsFinalizingGrace(false);
  }, []);

  const stopContinuousRecognition = useCallback(
    (forceReleaseStream = false) => {
      shouldKeepListeningRef.current = false;
      isRecognitionRunningRef.current = false;
      recognitionGenRef.current += 1;
      clearGraceTimer();
      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current);
        restartTimeoutRef.current = null;
      }
      setMicActive(false);
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onstart = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          if (typeof recognitionRef.current.abort === 'function') {
            recognitionRef.current.abort();
          } else {
            recognitionRef.current.stop();
          }
        } catch {}
        recognitionRef.current = null;
      }
      cardResultStartIndexRef.current = 0;
      lastSeenResultCountRef.current = 0;
      hasInterimResultRef.current = false;
      lastSpeechActivityAtRef.current = 0;
      lastCardRawSliceRef.current = '';
      if (forceReleaseStream) {
        stopAudioMeter();
        if (voiceSessionRef.current) {
          voiceSessionRef.current.destroy();
          voiceSessionRef.current = null;
        }
      }
    },
    [stopAudioMeter, clearGraceTimer]
  );

  useEffect(() => {
    return () => {
      stopContinuousRecognition(true);
    };
  }, [stopContinuousRecognition]);

  const startContinuousRecognition = useCallback(
    (resetTranscripts = true) => {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) {
        setMicActive(false);
        return;
      }

      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current);
        restartTimeoutRef.current = null;
      }

      shouldKeepListeningRef.current = true;
      void ensurePersistentAudioStream();

      if (resetTranscripts) {
        fullTranscriptRef.current = '';
        cardTranscriptOffsetRef.current = 0;
        cardResultStartIndexRef.current = 0;
        lastSeenResultCountRef.current = 0;
        hasInterimResultRef.current = false;
        lastSpeechActivityAtRef.current = 0;
        lastCardRawSliceRef.current = '';
        carriedCardSpokenRef.current = '';
        currentSpokenRef.current = '';
      }

      // If already actively listening, just keep the existing instance running smoothly
      if (isRecognitionRunningRef.current && recognitionRef.current) {
        setMicActive(true);
        return;
      }

      const launchInstance = () => {
        if (!shouldKeepListeningRef.current) return;
        if (isRecognitionRunningRef.current) return;

        try {
          if (recognitionRef.current) {
            try {
              recognitionRef.current.onstart = null;
              recognitionRef.current.onend = null;
              recognitionRef.current.onerror = null;
              recognitionRef.current.onresult = null;
              if (typeof recognitionRef.current.abort === 'function') {
                recognitionRef.current.abort();
              } else {
                recognitionRef.current.stop();
              }
            } catch {}
            recognitionRef.current = null;
          }

          const myRecGen = ++recognitionGenRef.current;
          const recognition = new SpeechRecognition();
          recognitionRef.current = recognition;
          recognition.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.maxAlternatives = 3;

          recognition.onstart = () => {
            if (myRecGen !== recognitionGenRef.current) return;
            isRecognitionRunningRef.current = true;
            setMicActive(true);
            setMicPermissionPrewarmed(true);
          };

          recognition.onresult = (event: any) => {
            if (myRecGen !== recognitionGenRef.current) return;
            const totalResults = event.results?.length || 0;
            lastSeenResultCountRef.current = totalResults;

            // Clamp start index if browser/Android reset the results buffer
            if (totalResults < cardResultStartIndexRef.current) {
              cardResultStartIndexRef.current = 0;
            }

            let cardCombined = '';
            let anyInterim = false;
            for (let i = cardResultStartIndexRef.current; i < totalResults; i++) {
              const res = event.results[i];
              if (!res) continue;
              if (!res.isFinal) {
                anyInterim = true;
              }
              const transcript = String(res[0]?.transcript || '');
              if (transcript) {
                cardCombined += ' ' + transcript;
              }
            }

            const newSlice = cardCombined.trim();
            hasInterimResultRef.current = anyInterim;
            if (newSlice && newSlice !== lastCardRawSliceRef.current) {
              lastCardRawSliceRef.current = newSlice;
              lastSpeechActivityAtRef.current = Date.now();
            }

            const mergedCardText = [carriedCardSpokenRef.current, newSlice]
              .filter(Boolean)
              .join(' ')
              .trim();
            fullTranscriptRef.current = mergedCardText;
            currentSpokenRef.current = mergedCardText;
            setLiveSpoken(mergedCardText);
          };

          recognition.onerror = (event: any) => {
            if (myRecGen !== recognitionGenRef.current) return;
            const errCode = String(event?.error || '');
            if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
              shouldKeepListeningRef.current = false;
              isRecognitionRunningRef.current = false;
              setMicActive(false);
            }
            // For 'no-speech', 'aborted', 'network', 'audio-capture', onend will auto-restart
          };

          recognition.onend = () => {
            if (myRecGen !== recognitionGenRef.current) return;
            isRecognitionRunningRef.current = false;
            cardResultStartIndexRef.current = 0;
            lastSeenResultCountRef.current = 0;
            hasInterimResultRef.current = false;
            lastCardRawSliceRef.current = '';
            if (shouldKeepListeningRef.current) {
              // Preserve any words already spoken on the current card before restarting
              carriedCardSpokenRef.current = currentSpokenRef.current;
              fullTranscriptRef.current = '';
              cardTranscriptOffsetRef.current = 0;
              restartTimeoutRef.current = setTimeout(() => {
                if (
                  myRecGen === recognitionGenRef.current &&
                  shouldKeepListeningRef.current &&
                  !isRecognitionRunningRef.current
                ) {
                  launchInstance();
                }
              }, 90);
            } else {
              setMicActive(false);
            }
          };

          recognition.start();
          isRecognitionRunningRef.current = true;
          setMicActive(true);
        } catch {
          isRecognitionRunningRef.current = false;
          if (shouldKeepListeningRef.current) {
            restartTimeoutRef.current = setTimeout(() => {
              if (shouldKeepListeningRef.current && !isRecognitionRunningRef.current) {
                launchInstance();
              }
            }, 250);
          } else {
            setMicActive(false);
          }
        }
      };

      launchInstance();
    },
    [preferences.accent, ensurePersistentAudioStream]
  );

  /**
   * Flushes any in-flight SpeechRecognition buffer when moving between cards so
   * trailing words from the previous card NEVER leak into the next card.
   */
  const resetRecognitionForNextCard = useCallback(
    (forceHardFlush: boolean) => {
      clearGraceTimer();
      const shouldFlush =
        forceHardFlush ||
        hasInterimResultRef.current ||
        Boolean(currentSpokenRef.current) ||
        (lastSpeechActivityAtRef.current > 0 &&
          Date.now() - lastSpeechActivityAtRef.current < 1500);

      carriedCardSpokenRef.current = '';
      currentSpokenRef.current = '';
      fullTranscriptRef.current = '';
      cardTranscriptOffsetRef.current = 0;
      hasInterimResultRef.current = false;
      lastSpeechActivityAtRef.current = 0;
      lastAudioVoiceAtRef.current = 0;
      lastCardRawSliceRef.current = '';
      manualInputRef.current = '';
      setLiveSpoken('');
      setManualInput('');

      if (!shouldKeepListeningRef.current) {
        cardResultStartIndexRef.current = 0;
        lastSeenResultCountRef.current = 0;
        return;
      }

      if (shouldFlush && recognitionRef.current) {
        // Invalidate current recognition instance immediately so stale trailing
        // syllables from the previous sentence can never fire into the next card.
        recognitionGenRef.current += 1;
        if (restartTimeoutRef.current) {
          clearTimeout(restartTimeoutRef.current);
          restartTimeoutRef.current = null;
        }
        try {
          recognitionRef.current.onstart = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          if (typeof recognitionRef.current.abort === 'function') {
            recognitionRef.current.abort();
          } else {
            recognitionRef.current.stop();
          }
        } catch {}
        recognitionRef.current = null;
        isRecognitionRunningRef.current = false;
        cardResultStartIndexRef.current = 0;
        lastSeenResultCountRef.current = 0;

        restartTimeoutRef.current = setTimeout(() => {
          restartTimeoutRef.current = null;
          if (shouldKeepListeningRef.current && !isRecognitionRunningRef.current) {
            startContinuousRecognition(true);
          }
        }, 55);
      } else {
        cardResultStartIndexRef.current = lastSeenResultCountRef.current;
        if (!isRecognitionRunningRef.current) {
          startContinuousRecognition(true);
        }
      }
    },
    [clearGraceTimer, startContinuousRecognition]
  );

  // Automatic Watchdog: if Always-On Mic is enabled or round is active, ensure mic never stays dead
  useEffect(() => {
    const shouldBeActive =
      phase === 'running' ||
      phase === 'countdown_321' ||
      (alwaysOnMic && micPermissionPrewarmed && phase === 'setup');

    if (!shouldBeActive) return;

    const watchdog = setInterval(() => {
      if (shouldKeepListeningRef.current && !isRecognitionRunningRef.current) {
        startContinuousRecognition(false);
      }
    }, 650);

    return () => clearInterval(watchdog);
  }, [phase, alwaysOnMic, micPermissionPrewarmed, startContinuousRecognition]);

  const triggerAiEvaluation = useCallback(
    async (finalAttempts: FastTalkAttemptResult[]) => {
      setIsEvaluatingAi(true);
      try {
        const report = await evaluateFastTalkWithAI({
          items: finalAttempts.map(a => ({
            targetEnglish: a.phraseItem.phrase,
            polishTranslation: a.phraseItem.translation,
            userSpoken: a.userSpoken,
            reactionTimeSec: a.reactionTimeSec,
            localScorePercent: a.localScorePercent
          })),
          challengeMode,
          secondsPerPhrase: timerSec,
          cefrLevel: effectiveLevel,
          uiLanguage: isEn ? 'en' : 'pl',
          apiKey: preferences.apiKey,
          primaryModel: preferences.primaryModel,
          fallbackModel: preferences.fallbackModel,
          aiProvider: preferences.aiProvider,
          groqApiKey: preferences.groqApiKey,
          groqModel: preferences.groqModel
        });

        if (report) {
          setAiReport(report);
          if (Array.isArray(report.evaluations) && report.evaluations.length > 0) {
            setAttempts(prev =>
              prev.map((att, idx) => {
                const found =
                  report.evaluations.find(e => e.index === idx) || report.evaluations[idx];
                if (!found) return att;
                const mergedScore =
                  typeof found.score === 'number'
                    ? Math.max(att.localScorePercent, Math.min(100, Math.round(found.score)))
                    : att.localScorePercent;

                if (mergedScore >= 75) {
                  onPracticePhraseSuccess?.(att.phraseItem.id, att.phraseItem.phrase);
                }

                return {
                  ...att,
                  aiScore: mergedScore,
                  aiStatus: found.status || att.localStatus,
                  aiFeedback: found.feedback,
                  aiNaturalAlternative: found.naturalAlternative
                };
              })
            );
          }
        }
      } finally {
        setIsEvaluatingAi(false);
      }
    },
    [
      challengeMode,
      timerSec,
      effectiveLevel,
      isEn,
      preferences,
      onPracticePhraseSuccess
    ]
  );

  const finishRound = useCallback(
    (finalAttempts: FastTalkAttemptResult[]) => {
      if (!alwaysOnMic) {
        stopContinuousRecognition(true);
      } else {
        // Pause SpeechRecognition during report view unless user keeps talking, or stop STT while keeping permission warm
        stopContinuousRecognition(false);
      }
      setPhase('report');

      const durationMinutes = Math.max(
        1,
        Math.round((Date.now() - roundStartTimeRef.current) / 60000)
      );
      const avgScore =
        finalAttempts.length > 0
          ? Math.round(
              finalAttempts.reduce((acc, item) => acc + item.localScorePercent, 0) /
                finalAttempts.length
            )
          : 0;

      // Update SRS immediately for locally passed phrases
      finalAttempts.forEach(att => {
        if (att.localScorePercent >= 75) {
          onPracticePhraseSuccess?.(att.phraseItem.id, att.phraseItem.phrase);
        }
      });

      onFinishFastTalkSession?.(durationMinutes, avgScore);
      triggerAiEvaluation(finalAttempts);
    },
    [
      alwaysOnMic,
      stopContinuousRecognition,
      onPracticePhraseSuccess,
      onFinishFastTalkSession,
      triggerAiEvaluation
    ]
  );

  const recordCurrentAndAdvance = useCallback(
    async (overrideSpoken?: string) => {
      if (advancingLockRef.current) return;
      advancingLockRef.current = true;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      autoAdvanceCardIdxRef.current = -1;

      const currentItem = roundPhrases[currentIndex];
      if (!currentItem) {
        advancingLockRef.current = false;
        return;
      }

      clearGraceTimer();
      const hadActivityOnCard =
        hasInterimResultRef.current ||
        Boolean(currentSpokenRef.current || liveSpoken) ||
        (lastSpeechActivityAtRef.current > 0 &&
          Date.now() - lastSpeechActivityAtRef.current < 1500);

      let rawSpoken = (
        overrideSpoken !== undefined
          ? overrideSpoken
          : liveSpoken || currentSpokenRef.current || carriedCardSpokenRef.current || manualInput || manualInputRef.current || ''
      ).trim();

      if (!rawSpoken && voiceSessionRef.current) {
        const utterance = voiceSessionRef.current.flushCurrentUtterance();
        if (utterance && utterance.wavBase64) {
          try {
            const trRes = await transcribeBilingualAudio({
              audioBase64: utterance.wavBase64,
              mimeType: utterance.mimeType,
              apiKey: preferences.apiKey,
              aiProvider: preferences.aiProvider,
              groqApiKey: preferences.groqApiKey
            });
            if (trRes && trRes.transcript) {
              rawSpoken = trRes.transcript.trim();
            }
          } catch {}
        }
      }

      const elapsedSec = Math.min(
        timerSec,
        Math.max(0.4, Math.round(((Date.now() - cardStartTimeRef.current) / 1000) * 10) / 10)
      );

      const { passed, scorePercent, status } = evaluateLocalPhraseMatch(
        currentItem.phrase,
        rawSpoken,
        preferences
      );
      const isCorrectSuccess = passed;

      // If the user answered correctly and the green highlight hasn't flashed yet,
      // play the distinct success sound and light up the English phrase in green for ~620ms before advancing!
      if (isCorrectSuccess && !playedSuccessSoundForCardRef.current) {
        playedSuccessSoundForCardRef.current = true;
        setInstantMatchFlash(true);
        playFeedbackTone('success', soundEnabledRef.current);
        await new Promise(r => setTimeout(r, 620));
      } else if (!isCorrectSuccess) {
        playFeedbackTone('next', soundEnabledRef.current);
      }

      const newAttempt: FastTalkAttemptResult = {
        phraseItem: currentItem,
        userSpoken: rawSpoken,
        reactionTimeSec: elapsedSec,
        localScorePercent: scorePercent,
        localStatus: status
      };

      const updatedAttempts = [...attemptsRef.current, newAttempt];
      setAttempts(updatedAttempts);

      // Flush and isolate speech recognition buffer so no trailing words bleed into the next card
      playedSuccessSoundForCardRef.current = false;
      setInstantMatchFlash(false);
      resetRecognitionForNextCard(hadActivityOnCard);

      // Return to an incorrect word/phrase at most MAX_FAST_TALK_RETRIES_PER_PHRASE (3) times!
      let workingPhrases = roundPhrases;
      const retriesForPhrase = intraSessionRetriesRef.current[currentItem.id] || 0;
      if (
        !isCorrectSuccess &&
        retriesForPhrase < MAX_FAST_TALK_RETRIES_PER_PHRASE
      ) {
        const nextRetryNum = retriesForPhrase + 1;
        intraSessionRetriesRef.current[currentItem.id] = nextRetryNum;
        const insertAt =
          nextRetryNum < MAX_FAST_TALK_RETRIES_PER_PHRASE
            ? Math.min(roundPhrases.length, currentIndex + 3)
            : roundPhrases.length;
        workingPhrases = [
          ...roundPhrases.slice(0, insertAt),
          currentItem,
          ...roundPhrases.slice(insertAt)
        ];
        setRoundPhrases(workingPhrases);
        setRecallIndices(prev => ({ ...prev, [insertAt]: nextRetryNum }));
      } else if (!isCorrectSuccess && retriesForPhrase >= MAX_FAST_TALK_RETRIES_PER_PHRASE) {
        onPracticePhraseFailure?.(currentItem.id, currentItem.phrase);
      }

      if (currentIndex + 1 < workingPhrases.length) {
        setCurrentIndex(prev => prev + 1);
        setTimeLeftMs(timerSec * 1000);
        cardStartTimeRef.current = Date.now();
        setTimeout(() => {
          advancingLockRef.current = false;
        }, 80);
      } else {
        advancingLockRef.current = false;
        finishRound(updatedAttempts);
      }
    },
    [
      roundPhrases,
      currentIndex,
      timerSec,
      liveSpoken,
      manualInput,
      preferences.apiKey,
      preferences.aiProvider,
      preferences.groqApiKey,
      finishRound,
      clearGraceTimer,
      resetRecognitionForNextCard
    ]
  );

  recordCurrentAndAdvanceRef.current = recordCurrentAndAdvance;

  // Auto-advance early when user speaks the target phrase accurately:
  // Lock the card immediately so interim SpeechRecognition updates NEVER cancel the pending advance!
  useEffect(() => {
    if (phase !== 'running' || isPaused || !autoAdvanceOnMatch || advancingLockRef.current) return;
    if (autoAdvanceCardIdxRef.current === currentIndex) return;
    const currentItem = roundPhrases[currentIndex];
    if (!currentItem) return;

    const candidate = (liveSpoken || currentSpokenRef.current || manualInput).trim();
    if (!candidate) return;

    const { passed } = evaluateLocalPhraseMatch(currentItem.phrase, candidate, preferences);
    if (passed) {
      autoAdvanceCardIdxRef.current = currentIndex;
      if (!playedSuccessSoundForCardRef.current) {
        playedSuccessSoundForCardRef.current = true;
        playFeedbackTone('success', soundEnabledRef.current);
      }
      setInstantMatchFlash(true);
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
      const matchedText = candidate;
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        void recordCurrentAndAdvanceRef.current(matchedText);
      }, 420);
    }
  }, [
    liveSpoken,
    manualInput,
    phase,
    isPaused,
    autoAdvanceOnMatch,
    roundPhrases,
    currentIndex
  ]);

  // Cancel any pending auto-advance / grace timer if user pauses or leaves the running phase
  useEffect(() => {
    if (phase !== 'running' || isPaused) {
      clearGraceTimer();
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      if (phase !== 'running') {
        autoAdvanceCardIdxRef.current = -1;
      }
    }
  }, [phase, isPaused, clearGraceTimer]);

  // 3-2-1 Pre-start countdown
  useEffect(() => {
    if (phase !== 'countdown_321') return;
    if (preStartCount <= 0) {
      roundStartTimeRef.current = Date.now();
      cardStartTimeRef.current = Date.now();
      playedSuccessSoundForCardRef.current = false;
      resetRecognitionForNextCard(true);
      setTimeLeftMs(timerSec * 1000);
      setPhase('running');
      return;
    }
    playFeedbackTone('tick', soundEnabledRef.current);
    const timer = setTimeout(() => {
      setPreStartCount(c => c - 1);
    }, 750);
    return () => clearTimeout(timer);
  }, [phase, preStartCount, timerSec, resetRecognitionForNextCard]);

  // Per-phrase high-precision countdown timer (3s / 5s / 10s), paused during green success flash
  useEffect(() => {
    if (phase !== 'running' || isPaused || instantMatchFlash) return;

    const interval = setInterval(() => {
      setTimeLeftMs(prev => {
        if (prev <= 60) {
          return 0;
        }
        return prev - 50;
      });
    }, 50);

    return () => clearInterval(interval);
  }, [phase, isPaused, instantMatchFlash]);

  // When timeLeftMs hits 0: wait briefly (up to 2.2s) if the user is actively finishing
  // speaking or SpeechRecognition still has unfinalized interim results, then advance.
  useEffect(() => {
    if (phase !== 'running' || isPaused || instantMatchFlash || timeLeftMs > 0) {
      if (gracePollRef.current && (phase !== 'running' || isPaused || instantMatchFlash || timeLeftMs > 0)) {
        clearGraceTimer();
      }
      return;
    }
    if (advancingLockRef.current || gracePollRef.current) return;

    const MAX_SPEECH_GRACE_MS = 2200;
    const SPEECH_SETTLE_QUIET_MS = 650;
    const RECENT_SPEECH_TRIGGER_MS = 1000;

    const now = Date.now();
    const hasInterim = hasInterimResultRef.current;
    const spokeRecently =
      lastSpeechActivityAtRef.current > 0 && now - lastSpeechActivityAtRef.current < RECENT_SPEECH_TRIGGER_MS;
    const voiceActiveNow =
      lastSpeechActivityAtRef.current > 0 && now - lastAudioVoiceAtRef.current < 450;

    if (!hasInterim && !spokeRecently && !voiceActiveNow) {
      void recordCurrentAndAdvance();
      return;
    }

    graceStartedAtRef.current = now;
    setIsFinalizingGrace(true);
    gracePollRef.current = setInterval(() => {
      if (advancingLockRef.current) {
        clearGraceTimer();
        return;
      }
      const checkNow = Date.now();
      const elapsedGrace = checkNow - graceStartedAtRef.current;
      const latestActivity = Math.max(lastSpeechActivityAtRef.current, lastAudioVoiceAtRef.current);
      const quietForMs = latestActivity > 0 ? checkNow - latestActivity : SPEECH_SETTLE_QUIET_MS;
      if ((!hasInterimResultRef.current && quietForMs >= SPEECH_SETTLE_QUIET_MS) || elapsedGrace >= MAX_SPEECH_GRACE_MS) {
        clearGraceTimer();
        void recordCurrentAndAdvanceRef.current();
      }
    }, 80);
  }, [timeLeftMs, phase, isPaused, instantMatchFlash, recordCurrentAndAdvance, clearGraceTimer]);

  const startNewFastTalkRound = (customSubset?: PhraseItem[], preserveRetryCounts: boolean = false) => {
    let sourcePool: PhraseItem[] = [];

    if (customSubset && customSubset.length > 0) {
      const uniqueSubsetMap = new Map<string, PhraseItem>();
      customSubset.forEach(p => {
        const retriesSoFar = preserveRetryCounts ? (intraSessionRetriesRef.current[p.id] || 0) : 0;
        if (retriesSoFar < MAX_FAST_TALK_RETRIES_PER_PHRASE) {
          uniqueSubsetMap.set(p.id, p);
        }
      });
      sourcePool = Array.from(uniqueSubsetMap.values());
      if (sourcePool.length === 0) {
        sourcePool = Array.from(new Map(customSubset.map(p => [p.id, p])).values());
        intraSessionRetriesRef.current = {};
      }
    } else {
      const filteredPool = filterPhrasesForPoolMode(phrases, poolMode, effectiveLevel);
      sourcePool = filteredPool.length > 0 ? filteredPool : [...phrases];

      // Deduplicate and Fisher-Yates shuffle
      const uniqueMap = new Map<string, PhraseItem>();
      sourcePool.forEach(p => uniqueMap.set(p.id, p));
      const shuffled = Array.from(uniqueMap.values());
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      sourcePool = shuffled.slice(0, phraseCount);
      intraSessionRetriesRef.current = {};
    }

    // Start microphone IMMEDIATELY inside the user's click gesture so the browser never blocks it!
    startContinuousRecognition(true);

    if (voiceSessionRef.current) {
      voiceSessionRef.current.destroy();
      voiceSessionRef.current = null;
    }
    const vSession = new VoiceCaptureSession({
      getSilenceTimeoutMs: () => timerSec * 1000,
      onUtteranceReady: () => {}
    });
    voiceSessionRef.current = vSession;
    void vSession.start().catch(() => {});

    if (!preserveRetryCounts) {
      intraSessionRetriesRef.current = {};
    }
    setRecallIndices({});
    setRoundPhrases(sourcePool);
    setCurrentIndex(0);
    setAttempts([]);
    setAiReport(null);
    setLiveSpoken('');
    setManualInput('');
    setIsPaused(false);
    setInstantMatchFlash(false);
    playedSuccessSoundForCardRef.current = false;
    autoAdvanceCardIdxRef.current = -1;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    advancingLockRef.current = false;
    setPreStartCount(3);
    setPhase('countdown_321');
  };

  // Pillar 5 ("Espresso 90s"): Auto-launch 5-phrase round immediately when triggered from Dashboard
  useEffect(() => {
    if (autoStartPreset && initialPresetSubset && initialPresetSubset.length > 0) {
      setPhraseCount(5);
      setTimerSec(5);
      startNewFastTalkRound(initialPresetSubset);
      onClearPresetSubset?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartPreset, initialPresetSubset]);

  // Compute summary metrics for report view (deduplicating missed phrases and filtering out those already retried 3 times or passed on retry)
  const reportStats = useMemo(() => {
    if (attempts.length === 0) {
      return {
        finalScore: 0,
        passedCount: 0,
        avgReactionSec: 0,
        maxStreak: 0,
        grade: 'C',
        missedPhrases: [] as PhraseItem[]
      };
    }

    let totalScore = 0;
    let passedCount = 0;
    let totalReaction = 0;
    let curStreak = 0;
    let maxStreak = 0;
    const passedIds = new Set<string>();
    const missedMap = new Map<string, PhraseItem>();

    for (const att of attempts) {
      const effScore = att.aiScore ?? att.localScorePercent;
      const effStatus = att.aiStatus ?? att.localStatus;
      totalScore += effScore;
      totalReaction += att.reactionTimeSec;

      if (effScore >= 70 || effStatus === 'perfect' || effStatus === 'synonym') {
        passedCount++;
        curStreak++;
        if (curStreak > maxStreak) maxStreak = curStreak;
        passedIds.add(att.phraseItem.id);
        missedMap.delete(att.phraseItem.id);
      } else {
        curStreak = 0;
        if (!passedIds.has(att.phraseItem.id)) {
          missedMap.set(att.phraseItem.id, att.phraseItem);
        }
      }
    }

    const avgLocalOrMerged = Math.round(totalScore / attempts.length);
    const finalScore = aiReport?.overallAiScore ?? avgLocalOrMerged;
    const avgReactionSec = Math.round((totalReaction / attempts.length) * 10) / 10;

    const grade =
      aiReport?.reflexGrade ||
      (finalScore >= 92
        ? 'A+'
        : finalScore >= 82
        ? 'A'
        : finalScore >= 70
        ? 'B'
        : finalScore >= 55
        ? 'C'
        : 'D');

    return {
      finalScore,
      passedCount,
      avgReactionSec,
      maxStreak,
      grade,
      missedPhrases: Array.from(missedMap.values())
    };
  }, [attempts, aiReport]);

  const currentPhrase = roundPhrases[currentIndex];
  const progressRatio = Math.max(0, Math.min(1, timeLeftMs / (timerSec * 1000)));
  const secondsDisplay = (timeLeftMs / 1000).toFixed(1);

  return (
    <div className="space-y-6">
      {/* PHASE 1: SETUP SCREEN */}
      {phase === 'setup' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-md shrink-0">
                <Zap className="w-6 h-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {isEn ? 'Fast-Talk Reflex Challenge' : 'Fast-Talk — Trening Refleksu na Czas'}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                    {isEn ? `Level ${effectiveLevel}` : `Poziom ${effectiveLevel}`}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {isEn
                    ? 'Random phrases appear with a strict countdown timer (3s, 5s, or 10s). Speak each phrase in English before time runs out — AI evaluates your accuracy, synonyms, and reflex speed!'
                    : 'Losowe zwroty pojawiają się z zegarem odliczającym czas (3s, 5s lub 10s). Powiedz każdy zwrot po angielsku przed upływem czasu — na koniec AI oceni Twoją poprawność, synonimy i czas reakcji!'}
                </p>
              </div>
            </div>

            {/* Persistent Always-On Microphone Toggle Button in Header */}
            <button
              type="button"
              onClick={() => toggleAlwaysOnMic()}
              className={`px-3.5 py-2.5 rounded-2xl border text-xs font-extrabold flex items-center gap-2 shrink-0 transition-all cursor-pointer ${
                alwaysOnMic
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-emerald-400'
              }`}
            >
              {alwaysOnMic ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                  <Mic className="w-4 h-4" />
                  <span>
                    {isEn
                      ? 'Always-On Mic: ACTIVE (Hands-Free)'
                      : 'Mikrofon na stałe: WŁĄCZONY (Bez klikania)'}
                  </span>
                </>
              ) : (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>
                    {isEn ? 'Enable Always-On Mic' : 'Włącz mikrofon na stałe'}
                  </span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Number of Phrases: 5, 10, 15, 20 */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? '1. Number of Phrases in Round' : '1. Liczba zwrotów w serii'}
                </span>
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                  {phraseCount} {isEn ? 'phrases' : 'zwrotów'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {([5, 10, 15, 20] as FastTalkCount[]).map(cnt => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPhraseCount(cnt)}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      phraseCount === cnt
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Seconds per Phrase: 3s, 5s, 10s */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? '2. Time Limit per Phrase' : '2. Czas na wypowiedzenie zwrotu'}
                </span>
                <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
                  {timerSec}s / {isEn ? 'phrase' : 'zwrot'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { sec: 3 as FastTalkTimerSec, labelPl: '3s (Turbo)', labelEn: '3s (Turbo)' },
                    { sec: 5 as FastTalkTimerSec, labelPl: '5s (Standard)', labelEn: '5s (Standard)' },
                    { sec: 10 as FastTalkTimerSec, labelPl: '10s (Spokojny)', labelEn: '10s (Relaxed)' }
                  ]
                ).map(item => (
                  <button
                    key={item.sec}
                    type="button"
                    onClick={() => setTimerSec(item.sec)}
                    className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      timerSec === item.sec
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-400'
                    }`}
                  >
                    {isEn ? item.labelEn : item.labelPl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Challenge Mode Selector */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              {isEn
                ? '3. Reflex Training Mode'
                : '3. Tryb wyzwania Fast-Talk (Wybierz jak chcesz ćwiczyć refleks)'}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'pl_to_en' as FastTalkChallengeMode,
                    titlePl: '🇵🇱 → 🇬🇧 Polskie znaczenie → Powiedz po angielsku',
                    titleEn: '🇵🇱 → 🇬🇧 Polish Prompt → Speak English',
                    descPl:
                      'Widzisz tylko polskie tłumaczenie i kontekst — musisz błyskawicznie powiedzieć zwrot po angielsku (AI akceptuje też synonimy!)',
                    descEn:
                      'See the Polish meaning and say it in English before time expires (AI also accepts natural synonyms!)'
                  },
                  {
                    id: 'en_speed' as FastTalkChallengeMode,
                    titlePl: '🇬🇧 → 🇬🇧 Angielski zwrot → Szybka wymowa na czas',
                    titleEn: '🇬🇧 → 🇬🇧 English Phrase → Speed Pronunciation',
                    descPl:
                      'Widzisz angielski zwrot i tłumaczenie — ćwicz płynność, dykcję i brak zawahania pod presją czasu',
                    descEn:
                      'See the English phrase and speak it clearly and fluently without hesitation'
                  },
                  {
                    id: 'cloze' as FastTalkChallengeMode,
                    titlePl: '🧩 Podpowiedź pierwszych liter (Memory Reflex)',
                    titleEn: '🧩 First-Letters Hint (Memory Reflex)',
                    descPl:
                      'Widzisz polskie tłumaczenie oraz pierwsze litery angielskich słów (np. L___ t____ b___)',
                    descEn:
                      'See the Polish translation plus first-letter hints of each English word'
                  }
                ]
              ).map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChallengeMode(m.id)}
                  className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                    challengeMode === m.id
                      ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40 ring-2 ring-indigo-600/20'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {isEn ? m.titleEn : m.titlePl}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {isEn ? m.descEn : m.descPl}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Phrase Pool & Smart Hands-Free Options */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? '4. Phrase Source Pool' : '4. Pula losowanych zwrotów'}
                </span>
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                  {isEn ? `In pool: ${availablePoolCount}` : `W wybranej puli: ${availablePoolCount}`}
                </span>
              </div>

              {/* Explicit CEFR Level Selector: A0, A1, A2, B1, B2, C1-C2 */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {(
                  [
                    { id: 'level_A0' as FastTalkPoolMode, label: 'A0', count: levelBandCounts.A0 },
                    { id: 'level_A1' as FastTalkPoolMode, label: 'A1', count: levelBandCounts.A1 },
                    { id: 'level_A2' as FastTalkPoolMode, label: 'A2', count: levelBandCounts.A2 },
                    { id: 'level_B1' as FastTalkPoolMode, label: 'B1', count: levelBandCounts.B1 },
                    { id: 'level_B2' as FastTalkPoolMode, label: 'B2', count: levelBandCounts.B2 },
                    { id: 'level_C1_C2' as FastTalkPoolMode, label: 'C1–C2', count: levelBandCounts.C1_C2 }
                  ]
                ).map(lvl => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setPoolMode(lvl.id)}
                    className={`py-2 px-1 rounded-xl text-[11px] font-extrabold border transition-all flex flex-col items-center justify-center leading-tight cursor-pointer ${
                      poolMode === lvl.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    <span>{lvl.label}</span>
                    <span
                      className={`text-[9px] font-semibold ${
                        poolMode === lvl.id ? 'text-indigo-100' : 'text-slate-400'
                      }`}
                    >
                      ({lvl.count})
                    </span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {
                      id: 'active_level' as FastTalkPoolMode,
                      labelPl: `Twój (${effectiveLevel})`,
                      labelEn: `My (${effectiveLevel})`
                    },
                    {
                      id: 'unmastered' as FastTalkPoolMode,
                      labelPl: 'Nieopanowane',
                      labelEn: 'Unmastered'
                    },
                    {
                      id: 'all_levels' as FastTalkPoolMode,
                      labelPl: 'Wszystkie A1–C2',
                      labelEn: 'All A1–C2'
                    }
                  ]
                ).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPoolMode(p.id)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                      poolMode === p.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    {isEn ? p.labelEn : p.labelPl}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex flex-col justify-between gap-2.5">
              {/* Show First Word Option (checkbox/toggle) */}
              <label className="flex items-center justify-between gap-2 cursor-pointer select-none p-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showFirstWordHint}
                    onChange={handleToggleShowFirstWord}
                    className="w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {isEn
                      ? 'Show first word (starting hint on screen)'
                      : 'Pokaż pierwsze słowo (podpowiedź na ekranie)'}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                    showFirstWordHint
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {showFirstWordHint ? 'ON' : 'OFF'}
                </span>
              </label>

              {/* Permanent Always-On Microphone Option */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {isEn
                      ? 'Always-On Microphone (Hands-Free)'
                      : 'Włącz mikrofon na stałe (bez klikania w mikrofon)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleAlwaysOnMic()}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    alwaysOnMic
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {alwaysOnMic ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? 'Auto-jump when spoken early'
                    : 'Auto-przejście od razu po poprawnej wypowiedzi'}
                </span>
                <button
                  type="button"
                  onClick={() => setAutoAdvanceOnMatch(v => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    autoAdvanceOnMatch
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {autoAdvanceOnMatch ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isEn ? 'App sounds & audio cues' : 'Dźwięki aplikacji i sygnał poprawności'}
                </span>
                <button
                  type="button"
                  onClick={handleToggleSoundMute}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    soundEnabled
                      ? 'bg-indigo-600 text-white'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  {soundEnabled ? 'ON' : isEn ? 'MUTED' : 'WYCISZONO'}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => startNewFastTalkRound()}
            className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-indigo-600 hover:opacity-95 text-white font-extrabold text-sm shadow-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer"
          >
            <Zap className="w-5 h-5" />
            <span>
              {isEn
                ? `Start Fast-Talk (${phraseCount} phrases · ${timerSec}s each · Mic Always-On)`
                : `Rozpocznij Fast-Talk (${phraseCount} zwrotów · po ${timerSec}s · Mikrofon na stałe)`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* PHASE 2: 3-2-1 COUNTDOWN SCREEN */}
      {phase === 'countdown_321' && (
        <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-950 rounded-3xl p-12 text-center text-white border border-indigo-800/60 shadow-xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <Mic className="w-3.5 h-3.5" />
            <span>
              {isEn
                ? 'Always-On Microphone Active — Hands-Free Mode (no clicking needed)'
                : 'Mikrofon włączony na stałe — tryb Hands-Free (mów bez klikania)'}
            </span>
          </div>
          <div className="text-7xl font-black text-white tabular-nums animate-pulse">
            {preStartCount > 0 ? preStartCount : 'GO!'}
          </div>
          <p className="text-xs text-indigo-200">
            {isEn
              ? `${roundPhrases.length} phrases · ${timerSec} seconds per phrase`
              : `${roundPhrases.length} zwrotów · ${timerSec} sekundy na każdy zwrot`}
          </p>
        </div>
      )}

      {/* PHASE 3: ACTIVE FAST-TALK TIMED CHALLENGE */}
      {phase === 'running' && currentPhrase && (
        <div
          className={`rounded-3xl p-6 sm:p-8 border shadow-md space-y-6 transition-all duration-200 ${
            instantMatchFlash
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-2 border-emerald-500 shadow-emerald-500/25 shadow-xl'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
          }`}
        >
          {/* Top Bar: Progress & Countdown Timer */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 text-xs font-extrabold tabular-nums">
                {isEn
                  ? `Phrase ${currentIndex + 1} / ${roundPhrases.length}`
                  : `Zwrot ${currentIndex + 1} z ${roundPhrases.length}`}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {currentPhrase.category} · {getPhraseLevel(currentPhrase)}
              </span>
              <button
                type="button"
                onClick={handleToggleShowFirstWord}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                  showFirstWordHint
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                💡 {isEn ? 'Show first word' : 'Pokaż pierwsze słowo'}: {showFirstWordHint ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* Countdown Badge */}
              <div
                className={`px-3.5 py-1.5 rounded-xl font-black text-sm flex items-center gap-1.5 tabular-nums transition-colors ${
                  instantMatchFlash
                    ? 'bg-emerald-600 text-white'
                    : isFinalizingGrace
                    ? 'bg-indigo-600 text-white animate-pulse'
                    : timeLeftMs <= 1200
                    ? 'bg-rose-600 text-white animate-pulse'
                    : timeLeftMs <= 2200
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-900 dark:bg-indigo-600 text-white'
                }`}
              >
                {instantMatchFlash ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isEn ? 'CORRECT!' : 'POPRAWNIE!'}</span>
                  </>
                ) : isFinalizingGrace ? (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>{isEn ? 'Listening…' : 'Dokańczam…'}</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>{secondsDisplay}s</span>
                  </>
                )}
              </div>

              {/* Pause / Resume */}
              <button
                type="button"
                onClick={() => setIsPaused(p => !p)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 text-xs font-bold cursor-pointer"
                title={isPaused ? (isEn ? 'Resume' : 'Wznów') : isEn ? 'Pause' : 'Pauza'}
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>

              {/* Global App Mute toggle */}
              <button
                type="button"
                onClick={handleToggleSoundMute}
                title={
                  soundEnabled
                    ? isEn
                      ? 'Mute application sounds'
                      : 'Wycisz dźwięki aplikacji'
                    : isEn
                    ? 'Unmute application sounds'
                    : 'Włącz dźwięki aplikacji'
                }
                className={`p-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  soundEnabled
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                    : 'bg-rose-600 text-white hover:bg-rose-700'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Smooth Time Remaining Bar */}
          <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-75 ${
                instantMatchFlash
                  ? 'bg-emerald-500'
                  : timeLeftMs <= 1200
                  ? 'bg-rose-600'
                  : timeLeftMs <= 2200
                  ? 'bg-amber-500'
                  : 'bg-indigo-600'
              }`}
              style={{ width: `${instantMatchFlash ? 100 : progressRatio * 100}%` }}
            />
          </div>

          {/* Prompt Card Content based on Challenge Mode */}
          <div className="py-4 text-center space-y-3">
            {Boolean(recallIndices[currentIndex]) && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold">
                <span>🔄</span>
                <span>
                  {isEn
                    ? `Retry Missed Phrase (${recallIndices[currentIndex]}/${MAX_FAST_TALK_RETRIES_PER_PHRASE})`
                    : `Powtórka błędnego zwrotu (${recallIndices[currentIndex]}/${MAX_FAST_TALK_RETRIES_PER_PHRASE})`}
                </span>
              </div>
            )}

            {challengeMode === 'pl_to_en' && (
              <>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  {isEn
                    ? 'Say this in English before time runs out!'
                    : 'Powiedz to po angielsku zanim minie czas!'}
                </div>
                <h2 className="fb-phrase-pl text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-snug">
                  „{currentPhrase.translation}”
                </h2>
                {showFirstWordHint && !instantMatchFlash && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-2xl bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-sm font-extrabold shadow-xs">
                    <span>💡 {isEn ? 'First word:' : 'Pierwsze słowo:'}</span>
                    <span className="font-mono text-base text-indigo-700 dark:text-indigo-300">
                      "{extractFirstWordHint(currentPhrase.phrase)}"
                    </span>
                  </div>
                )}
                {instantMatchFlash && (
                  <div className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-500/20 border-2 border-emerald-500 text-emerald-600 dark:text-emerald-300 shadow-lg shadow-emerald-500/20 transition-all animate-pulse">
                    <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
                    <span className="fb-phrase-en text-xl sm:text-2xl font-extrabold">
                      "{currentPhrase.phrase}"
                    </span>
                  </div>
                )}
                <p className="fb-phrase-example text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                  {isEn ? 'Context:' : 'Kontekst:'} {currentPhrase.context}
                </p>
              </>
            )}

            {challengeMode === 'en_speed' && (
              <>
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {isEn
                    ? 'Speak this English phrase clearly & fast!'
                    : 'Wypowiedz błyskawicznie po angielsku!'}
                </div>
                <h2
                  className={`fb-phrase-en text-2xl sm:text-3xl font-extrabold leading-snug transition-all duration-200 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl ${
                    instantMatchFlash
                      ? 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/20 border-2 border-emerald-500 shadow-lg shadow-emerald-500/20 scale-[1.03]'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {instantMatchFlash && (
                    <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
                  )}
                  <span>"{currentPhrase.phrase}"</span>
                </h2>
                <p className="fb-phrase-pl text-sm font-medium text-slate-500 dark:text-slate-400">
                  {currentPhrase.translation}
                </p>
              </>
            )}

            {challengeMode === 'cloze' && (
              <>
                <div className="text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                  {isEn
                    ? 'Complete & speak the English phrase from first-letter hints!'
                    : 'Odgadnij z pierwszych liter i powiedz po angielsku!'}
                </div>
                <h2 className="fb-phrase-pl text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  „{currentPhrase.translation}”
                </h2>
                {showFirstWordHint && !instantMatchFlash && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-2xl bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-sm font-extrabold shadow-xs">
                    <span>💡 {isEn ? 'First word:' : 'Pierwsze słowo:'}</span>
                    <span className="font-mono text-base text-indigo-700 dark:text-indigo-300">
                      "{extractFirstWordHint(currentPhrase.phrase)}"
                    </span>
                  </div>
                )}
                <div
                  className={`fb-phrase-en text-lg sm:text-2xl font-extrabold tracking-wide transition-all duration-200 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl ${
                    instantMatchFlash
                      ? 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/20 border-2 border-emerald-500 shadow-lg shadow-emerald-500/20 scale-[1.03]'
                      : 'font-mono text-indigo-600 dark:text-indigo-400'
                  }`}
                >
                  {instantMatchFlash && (
                    <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
                  )}
                  <span>
                    {instantMatchFlash
                      ? `"${currentPhrase.phrase}"`
                      : maskPhraseForCloze(currentPhrase.phrase)}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Live Always-On Microphone Recognition Box */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs font-bold">
                {micActive ? (
                  <span className="inline-flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                    <Mic className="w-4 h-4" />
                    <span>
                      {isEn
                        ? 'Always-On Microphone listening live (Hands-Free)...'
                        : 'Mikrofon włączony na stałe — nasłuchuje ciągle (bez klikania)...'}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <Mic className="w-4 h-4 animate-pulse" />
                    <span>
                      {isEn
                        ? 'Auto-reconnecting microphone...'
                        : 'Automatyczne wznawianie mikrofonu...'}
                    </span>
                  </span>
                )}

                {/* Live 5-Bar Equalizer */}
                <div className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                  {[0.4, 0.75, 1.0, 0.8, 0.5].map((weight, idx) => {
                    const barHeight = Math.max(
                      3,
                      Math.min(14, Math.round((micLevel / 100) * 14 * weight) + (micActive ? 4 : 3))
                    );
                    return (
                      <span
                        key={idx}
                        style={{ height: `${barHeight}px` }}
                        className={`w-1 rounded-full transition-[height] duration-75 ${
                          micActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  toggleAlwaysOnMic(true);
                  startContinuousRecognition(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                  alwaysOnMic && micActive
                    ? 'bg-emerald-600 text-white'
                    : 'bg-indigo-600 text-white'
                }`}
              >
                <Mic className="w-3 h-3" />
                <span>
                  {alwaysOnMic && micActive
                    ? isEn
                      ? 'Always-On: ACTIVE'
                      : 'Mikrofon na stałe: AKTYWNY'
                    : isEn
                    ? 'Lock Mic Always-On'
                    : 'Włącz mikrofon na stałe'}
                </span>
              </button>
            </div>

            <div className="min-h-[36px] flex items-center justify-center text-center">
              {liveSpoken ? (
                <div
                  className={`fb-phrase-en text-base font-bold px-3 py-1 rounded-xl transition-colors ${
                    instantMatchFlash
                      ? 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/20 border border-emerald-500/50'
                      : 'text-indigo-600 dark:text-indigo-300'
                  }`}
                >
                  "{liveSpoken}"
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic">
                  {isEn
                    ? 'Just speak in English — microphone is permanently open...'
                    : 'Po prostu mów po angielsku — mikrofon jest cały czas włączony...'}
                </div>
              )}
            </div>

            {/* Optional quick keyboard input fallback */}
            <input
              type="text"
              value={manualInput}
              onChange={e => {
                setManualInput(e.target.value);
                manualInputRef.current = e.target.value;
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  recordCurrentAndAdvance();
                }
              }}
              placeholder={
                isEn
                  ? 'Or type your English answer rapidly and press Enter...'
                  : 'Lub wpisz błyskawicznie odpowiedź z klawiatury i naciśnij Enter...'
              }
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
            />
          </div>

          {/* Bottom Controls: Skip / Got It Next / Finish Early */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => finishRound(attempts)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              {isEn ? 'End & Generate Report Now' : 'Zakończ i generuj raport'}
            </button>

            <button
              type="button"
              onClick={() => recordCurrentAndAdvance()}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <span>{isEn ? 'Next Phrase Now' : 'Gotowe / Następny zwrot'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* PHASE 4: DETAILED AI & REFLEX FINAL REPORT */}
      {phase === 'report' && (
        <div className="space-y-6">
          {/* Hero Score & Reflex Summary Banner */}
          <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-xs font-bold">
                  <Zap className="w-3.5 h-3.5" />
                  <span>
                    {isEn
                      ? `Fast-Talk Report (${attempts.length} phrases · ${timerSec}s limit)`
                      : `Raport Końcowy Fast-Talk (${attempts.length} zwrotów · limit ${timerSec}s)`}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold">
                  {isEn ? 'Your Speaking Reflex Score' : 'Twój Wynik Refleksu Językowego'}
                </h2>
                {isEvaluatingAi ? (
                  <div className="flex items-center gap-2 text-xs text-teal-300 font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {isEn
                        ? 'AI Coach is analyzing your synonyms, grammar, and reaction speed...'
                        : 'Trener AI analizuje Twoje odpowiedzi, synonimy i czas reakcji...'}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm text-indigo-100/90 max-w-2xl leading-relaxed">
                    {aiReport?.coachSummary ||
                      (isEn
                        ? `You answered ${reportStats.passedCount} out of ${attempts.length} phrases with an average reflex time of ${reportStats.avgReactionSec}s.`
                        : `Zaliczono ${reportStats.passedCount} z ${attempts.length} zwrotów przy średnim czasie reakcji ${reportStats.avgReactionSec}s na zwrot.`)}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 self-start sm:self-center shrink-0">
                <div className="bg-white/10 border border-white/15 rounded-2xl px-5 py-3.5 text-center">
                  <div className="text-[11px] text-indigo-200 font-semibold">
                    {isEn ? 'Accuracy' : 'Skuteczność'}
                  </div>
                  <div className="text-3xl font-black text-teal-400 tabular-nums">
                    {reportStats.finalScore}%
                  </div>
                </div>
                <div className="bg-amber-500/20 border border-amber-400/40 rounded-2xl px-5 py-3.5 text-center">
                  <div className="text-[11px] text-amber-200 font-semibold">
                    {isEn ? 'Reflex Grade' : 'Klasa Refleksu'}
                  </div>
                  <div className="text-3xl font-black text-amber-300 tabular-nums">
                    {reportStats.grade}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Reflex KPI Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10">
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-[11px] text-indigo-200">
                  {isEn ? 'Passed Phrases' : 'Zaliczone zwroty'}
                </div>
                <div className="text-lg font-extrabold text-white tabular-nums">
                  {reportStats.passedCount} / {attempts.length}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-[11px] text-indigo-200">
                  {isEn ? 'Avg Reaction Time' : 'Średni czas reakcji'}
                </div>
                <div className="text-lg font-extrabold text-teal-300 tabular-nums">
                  {reportStats.avgReactionSec}s / {timerSec}s
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-[11px] text-indigo-200">
                  {isEn ? 'Best Streak' : 'Najlepsza seria z rzędu'}
                </div>
                <div className="text-lg font-extrabold text-amber-300 flex items-center gap-1 tabular-nums">
                  <Flame className="w-4 h-4" />
                  <span>{reportStats.maxStreak}x</span>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="text-[11px] text-indigo-200">
                  {isEn ? 'AI Engine' : 'Silnik Oceny AI'}
                </div>
                <div className="text-xs font-bold text-indigo-200 truncate pt-1">
                  {aiReport?.usedModel || (isEvaluatingAi ? 'Analyzing...' : 'Hybrid AI + STT')}
                </div>
              </div>
            </div>

            {/* AI Strengths & Focus Areas */}
            {aiReport && (aiReport.strengths.length > 0 || aiReport.focusAreas.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                {aiReport.strengths.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30 space-y-1.5">
                    <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Reflex Strengths' : 'Mocne strony w tej serii'}</span>
                    </div>
                    <ul className="text-xs text-emerald-100/90 space-y-1">
                      {aiReport.strengths.map((s, i) => (
                        <li key={i}>• {s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {aiReport.focusAreas.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 space-y-1.5">
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isEn ? 'What to Practice Next' : 'Na co zwrócić uwagę'}</span>
                    </div>
                    <ul className="text-xs text-amber-100/90 space-y-1">
                      {aiReport.focusAreas.map((f, i) => (
                        <li key={i}>• {f}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons: Retry Missed vs New Round vs Back to Setup */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isEn ? 'Change Settings (5/10/15/20 · 3s/5s/10s)' : 'Zmień ustawienia (5/10/15/20 · 3s/5s/10s)'}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {reportStats.missedPhrases.length > 0 && (
                  <button
                    type="button"
                    onClick={() => startNewFastTalkRound(reportStats.missedPhrases)}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {isEn
                        ? `Retry Missed Phrases Only (${reportStats.missedPhrases.length})`
                        : `Powtórz tylko pominięte / błędne (${reportStats.missedPhrases.length})`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => startNewFastTalkRound()}
                  className="px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{isEn ? 'New Random Fast-Talk' : 'Nowa losowa seria Fast-Talk'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Phrase-by-Phrase Breakdown List */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn
                ? 'Phrase-by-Phrase AI Verification & Breakdown'
                : 'Szczegółowa analiza każdego zwrotu przez AI'}
            </h3>

            <div className="space-y-3">
              {attempts.map((att, idx) => {
                const effScore = att.aiScore ?? att.localScorePercent;
                const effStatus = att.aiStatus ?? att.localStatus;
                const isGood = effScore >= 75 || effStatus === 'perfect' || effStatus === 'synonym';
                const isPartial = !isGood && effScore >= 40;

                return (
                  <div
                    key={`${att.phraseItem.id}-${idx}`}
                    className={`p-4 rounded-2xl border transition-colors space-y-2.5 ${
                      isGood
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60'
                        : isPartial
                        ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60'
                        : 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-800/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold text-slate-400 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="fb-phrase-en font-bold text-slate-900 dark:text-white">
                            "{att.phraseItem.phrase}"
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-lg inline-flex items-center gap-1 ${
                              isGood
                                ? 'bg-emerald-600 text-white'
                                : isPartial
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {isGood ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : isPartial ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            <span>
                              {effStatus === 'synonym'
                                ? isEn
                                  ? `Synonym Accepted (${effScore}%)`
                                  : `Synonim zaliczony (${effScore}%)`
                                : `${effScore}%`}
                            </span>
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                            ⏱ {att.reactionTimeSec}s
                          </span>
                        </div>

                        <div className="fb-phrase-pl text-xs text-slate-600 dark:text-slate-300">
                          PL: {att.phraseItem.translation}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            speakText(
                              att.phraseItem.phrase,
                              preferences.accent,
                              preferences.speechRate || 0.95,
                              preferences.selectedVoiceURI,
                              preferences.speechPitch
                            )
                          }
                          className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 cursor-pointer"
                          title={isEn ? 'Listen' : 'Posłuchaj wzorca'}
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePhraseStatus(
                              att.phraseItem.id,
                              att.phraseItem.status === 'Mastered' ? 'Learning' : 'Mastered'
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
                            att.phraseItem.status === 'Mastered'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>{isEn ? 'Mastered' : 'Już umiem'}</span>
                        </button>
                      </div>
                    </div>

                    {/* What the user said */}
                    <div className="text-xs flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="font-semibold text-slate-500">
                        {isEn ? 'Your answer:' : 'Twoja wypowiedź:'}
                      </span>
                      {att.userSpoken ? (
                        <span className="font-bold text-slate-900 dark:text-white">
                          "{att.userSpoken}"
                        </span>
                      ) : (
                        <span className="italic text-rose-600 dark:text-rose-400">
                          {isEn
                            ? '(Time expired — no speech detected)'
                            : '(Upłynął czas — brak wypowiedzi)'}
                        </span>
                      )}
                    </div>

                    {/* AI Coach Feedback per Phrase */}
                    {att.aiFeedback && (
                      <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <div>{att.aiFeedback}</div>
                          {att.aiNaturalAlternative && (
                            <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                              {isEn ? 'Natural alternative:' : 'Alternatywa:'} "
                              {att.aiNaturalAlternative}"
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
