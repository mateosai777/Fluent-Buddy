import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Car,
  Play,
  Pause,
  SkipForward,
  Mic,
  Volume2,
  CheckCircle2,
  RotateCcw,
  Lightbulb,
  Bluetooth,
  ShieldCheck,
  Radio,
  Flag,
  Sparkles,
  Loader2,
  Award,
  AlertTriangle,
  Gauge
} from 'lucide-react';
import { PhraseItem, UserPreferences } from '../types';
import { matchesCefrBand } from '../data';
import { speakText, speakPolishText, stopSpeaking, playAppFeedbackSound } from '../services/aiService';
import { findPresetById, findPolishPresetById } from '../services/voiceCatalog';
import { VoiceCaptureSession, CapturedUtterance } from '../services/voiceCapture';
import { transcribeBilingualAudio } from '../services/buddyApi';
import { isPhraseDueToday } from '../utils/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface CarDriverViewProps {
  phrases: PhraseItem[];
  preferences: UserPreferences;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onFinishDriveSession?: (durationMinutes: number) => void;
}

type DriverStage =
  | 'setup'
  | 'speaking_pl'
  | 'user_turn'
  | 'speaking_en'
  | 'echo_turn'
  | 'evaluating'
  | 'completed';

type CefrBandCode = 'A1' | 'A2' | 'B1' | 'B2' | 'C1_C2';
type DriverLevelFilter = 'ALL' | CefrBandCode;
type DriverCategoryFilter = 'All' | PhraseItem['category'];
type DriverPoolStatusFilter = 'all' | 'unmastered' | 'due_today';

type DriverVoiceCommand = 'skip' | 'repeat' | 'hint' | 'pause' | null;

interface SpeechEvalOutcome {
  passed: boolean;
  transcript: string;
  scorePct: number;
  hadSpeech: boolean;
  voiceCommand: DriverVoiceCommand;
}

interface DriveQueueEntry {
  item: PhraseItem;
  isRecallRetry?: boolean;
}

const CAR_MODE_SEEN_STORAGE_KEY = 'fluent_buddy_car_mode_seen_ids_v1';

function loadCarSeenIds(): string[] {
  try {
    const raw = localStorage.getItem(CAR_MODE_SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveCarSeenIds(ids: string[]): void {
  try {
    localStorage.setItem(CAR_MODE_SEEN_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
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

function computeSpeechMatchRatio(targetPhrase: string, spokenText: string): number {
  const spokenTokens = normalizeTokensForSpeechMatch(spokenText);
  if (spokenTokens.length === 0) return 0;

  const variants = targetPhrase.split('/').map(v => v.trim()).filter(Boolean);
  let best = 0;

  for (const variant of variants) {
    const targetTokens = normalizeTokensForSpeechMatch(variant);
    if (targetTokens.length === 0) continue;

    let scoreHits = 0;
    for (const targetWord of targetTokens) {
      if (spokenTokens.includes(targetWord)) {
        scoreHits += 1;
      } else if (spokenTokens.some(sw => isNearWordMatch(targetWord, sw))) {
        scoreHits += 0.85;
      }
    }
    const ratio = scoreHits / targetTokens.length;
    if (ratio > best) best = ratio;
  }

  return Math.max(0, Math.min(1, best));
}

function extractFirstEnglishWord(phrase: string): string {
  const primary = phrase.split('/')[0]?.trim() || phrase.trim();
  const firstWord = primary.split(/\s+/)[0]?.replace(/[.,!?;:]+$/, '') || '';
  return firstWord;
}

function detectDriverVoiceCommand(transcript: string, targetPhrase: string): DriverVoiceCommand {
  const clean = (transcript || '')
    .toLowerCase()
    .replace(/[.,!?;:"()[\]{}/–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;

  const words = clean.split(' ');
  // Avoid false positives if user spoke a long English sentence that actually matches the target phrase
  if (words.length > 4) return null;
  if (computeSpeechMatchRatio(targetPhrase, transcript) >= 0.55) return null;

  if (
    clean === 'dalej' ||
    clean === 'pomiń' ||
    clean === 'pomin' ||
    clean === 'następny' ||
    clean === 'nastepny' ||
    clean === 'skip' ||
    clean === 'next' ||
    clean.includes('następny zwrot') ||
    clean.includes('kolejny zwrot')
  ) {
    return 'skip';
  }

  if (
    clean === 'powtórz' ||
    clean === 'powtorz' ||
    clean === 'jeszcze raz' ||
    clean === 'repeat' ||
    clean === 'again' ||
    clean.includes('powtórz proszę')
  ) {
    return 'repeat';
  }

  if (
    clean === 'podpowiedź' ||
    clean === 'podpowiedz' ||
    clean === 'pierwsze słowo' ||
    clean === 'pierwsze slowo' ||
    clean === 'hint' ||
    clean === 'help' ||
    clean === 'pomoc'
  ) {
    return 'hint';
  }

  if (
    clean === 'pauza' ||
    clean === 'zatrzymaj' ||
    clean === 'czekaj' ||
    clean === 'pause' ||
    clean === 'stop'
  ) {
    return 'pause';
  }

  return null;
}

const DRIVER_PL_PROMPT_TEMPLATES: Array<(cleanTrans: string) => string> = [
  t => `Jak powiesz po angielsku: ${t}`,
  t => `Twoja kolej za kierownicą — powiedz po angielsku: ${t}`,
  t => `Jedziemy dalej. Przełóż na angielski: ${t}`,
  t => `Odpowiedz głośno po angielsku: ${t}`,
  t => `Jak brzmi po angielsku zwrot: ${t}`,
  t => `Wyraź teraz po angielsku: ${t}`,
  t => `Kolejny zwrot na trasie — powiedz po angielsku: ${t}`,
  t => `Jak przekażesz po angielsku: ${t}`
];

const DRIVER_RECALL_TEMPLATES: Array<(cleanTrans: string) => string> = [
  t => `Wróćmy na moment do wcześniejszego zwrotu z trasy. Jak powiesz: ${t}`,
  t => `Szybka powtórka w trasie — przypomnij sobie jak brzmi: ${t}`,
  t => `Sprawdźmy czy ten zwrot już został w pamięci. Powiedz po angielsku: ${t}`
];

const DRIVER_FIRST_TRY_OK_PL = [
  'Świetnie! Bardzo naturalna odpowiedź. Posłuchaj jeszcze wzorca.',
  'Doskonale! Dokładnie tak to brzmi po angielsku.',
  'Znakomicie! Zaliczone od razu za pierwszym razem. Oto wzorzec.',
  'Brawo! Bardzo ładna wymowa. Posłuchaj potwierdzenia lektora.',
  'Rewelacja! Trafione w sam punkt. Posłuchaj native speakera.',
  'Perfekcyjnie! Właśnie o ten zwrot chodziło.'
];

const DRIVER_RETRY_1_WRONG_PL = [
  'Nie do końca tak. Posłuchaj poprawnego zwrotu i powtórz za mną.',
  'Blisko, ale poprawmy ten zwrot. Posłuchaj wzorca i powtórz za mną.',
  'Posłuchaj teraz poprawnej wersji po angielsku i powtórz za mną.'
];

const DRIVER_RETRY_1_SILENT_PL = [
  'Nie usłyszałem odpowiedzi. Posłuchaj poprawnego zwrotu i powtórz za mną.',
  'Posłuchaj wzorcowej wymowy po angielsku i po sygnale powtórz za mną.'
];

const DRIVER_RETRY_SLOWER_PL = [
  'Jeszcze drobny problem z wymową. Odtworzę wzorzec wolniej — powtórz wyraźnie za mną.',
  'Spróbujmy wolniej, słowo po słowie. Posłuchaj wzorca i powtórz za mną.',
  'Posłuchaj wzorcowej wymowy w wolniejszym tempie i powtórz jeszcze raz za mną.'
];

const DRIVER_ECHO_OK_PL = [
  'Świetnie! Bardzo dobrze powtórzone. Jedziemy dalej.',
  'Doskonale! Teraz wymowa brzmi bardzo naturalnie. Kolejny zwrot.',
  'Brawo, powtórzenie zaliczone! Ruszamy do następnego zwrotu.',
  'Znakomicie! Dokładnie o taką wymowę chodziło. Jedziemy dalej.',
  'Super! Bardzo czysto i wyraźnie powtórzone.'
];

const DRIVER_FINAL_MOVE_ON_PL = [
  'Przechodzimy teraz do kolejnego zwrotu na trasie.',
  'Zostawmy ten zwrot na później i jedźmy dalej do kolejnego przykładu.'
];

function formatPolishTranslationForSpeech(rawTranslation: string): string {
  return rawTranslation
    .trim()
    .replace(/\s*\/\s*/g, ', lub ')
    .replace(/[.!?]+$/, '');
}

function speakPolishDriverLine(textPl: string, preferences: UserPreferences): Promise<void> {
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
          setTimeout(finish, 260);
        },
        onError: () => {
          clearTimeout(safety);
          finish();
        }
      }
    );
  });
}

function speakEnglishDriverModel(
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
    const maxTimeoutMs = Math.max(15000, words * 1400 + 6000);
    const safety = setTimeout(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        setTimeout(finish, 4000);
      } else {
        finish();
      }
    }, maxTimeoutMs);

    const baseRate = preferences.speechRate || 0.95;
    const effectiveRate = Math.max(0.65, Math.min(1.25, baseRate * customRateMultiplier));
    speakText(
      textEn,
      preferences.accent,
      effectiveRate,
      preferences.selectedVoiceURI,
      preferences.speechPitch,
      {
        onEnd: () => {
          clearTimeout(safety);
          setTimeout(finish, 280);
        },
        onError: () => {
          clearTimeout(safety);
          finish();
        }
      }
    );
  });
}

export const CarDriverView: React.FC<CarDriverViewProps> = ({
  phrases,
  preferences,
  onPracticePhraseSuccess,
  onFinishDriveSession
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  // 1. Pre-Drive Configuration States
  const [selectedLevelBand, setSelectedLevelBand] = useState<DriverLevelFilter>(() =>
    preferences.level === 'C1' || preferences.level === 'C2' ? 'C1_C2' : preferences.level
  );
  const [selectedCategory, setSelectedCategory] = useState<DriverCategoryFilter>('All');
  const [poolStatusFilter, setPoolStatusFilter] = useState<DriverPoolStatusFilter>('unmastered');
  const [routePhraseCount, setRoutePhraseCount] = useState<10 | 15 | 25 | 50>(15);
  const [responseWindowSec, setResponseWindowSec] = useState<6 | 8 | 10>(8);
  const [bluetoothCompensation, setBluetoothCompensation] = useState<boolean>(true);
  const [voiceCommandsEnabled, setVoiceCommandsEnabled] = useState<boolean>(true);
  const [spacedRecallInDrive, setSpacedRecallInDrive] = useState<boolean>(true);
  const [seenIds, setSeenIds] = useState<string[]>(() => loadCarSeenIds());

  // 2. Active Drive Cockpit States
  const [stage, setStage] = useState<DriverStage>('setup');
  const [queue, setQueue] = useState<DriveQueueEntry[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  // Explicit atomic HUD entry state locked to the exact item currently spoken by the active loop
  const [activeHudEntry, setActiveHudEntry] = useState<DriveQueueEntry | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [spokenTranscript, setSpokenTranscript] = useState<string>('');
  const [matchedCurrent, setMatchedCurrent] = useState<boolean>(false);
  const [matchScorePct, setMatchScorePct] = useState<number>(0);
  const [repeatAttemptNum, setRepeatAttemptNum] = useState<number>(0);
  const [showFirstWordHintOnHud, setShowFirstWordHintOnHud] = useState<boolean>(false);
  const [cockpitStatusBanner, setCockpitStatusBanner] = useState<string>('');
  const [currentlySpokenLine, setCurrentlySpokenLine] = useState<{
    lang: 'PL' | 'EN';
    text: string;
    speedLabel?: string;
  } | null>(null);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [isVoiceActive, setIsVoiceActive] = useState<boolean>(false);
  const [isTranscribingRecording, setIsTranscribingRecording] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);

  // 3. Drive Session Metrics for Post-Drive Voice Summary
  const [passedFirstTryIds, setPassedFirstTryIds] = useState<string[]>([]);
  const [passedAfterRetryIds, setPassedAfterRetryIds] = useState<string[]>([]);
  const [needsReviewPhrases, setNeedsReviewPhrases] = useState<PhraseItem[]>([]);
  const [isReadingSummaryAloud, setIsReadingSummaryAloud] = useState<boolean>(false);

  // Refs for async hands-free loop coordination (monotonic runIdRef prevents overlapping loops)
  const isRunningRef = useRef<boolean>(false);
  const runIdRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);
  isPausedRef.current = isPaused;
  const recognitionRef = useRef<any>(null);
  const voiceCaptureRef = useRef<VoiceCaptureSession | null>(null);
  const manualActionTriggerRef = useRef<((command?: DriverVoiceCommand) => void) | null>(null);
  const pendingManualCommandRef = useRef<DriverVoiceCommand>(null);
  const isReplayingModelRef = useRef<boolean>(false);
  const wakeLockSentinelRef = useRef<any>(null);

  const startTimeRef = useRef<number>(Date.now());
  const recallCountMapRef = useRef<Record<string, number>>({});
  const matchedCurrentRef = useRef<boolean>(false);
  const spokenTranscriptRef = useRef<string>('');
  const bestMatchRatioRef = useRef<number>(0);
  const detectedCommandRef = useRef<DriverVoiceCommand>(null);
  const rotatingCounterRef = useRef<number>(0);

  const passedFirstTryRef = useRef<Set<string>>(new Set());
  const passedAfterRetryRef = useRef<Set<string>>(new Set());
  const needsReviewMapRef = useRef<Map<string, PhraseItem>>(new Map());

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

  // Filter pool by CEFR level & category
  const levelFilteredPool = useMemo(() => {
    if (selectedLevelBand === 'ALL') return phrases;
    return phrases.filter(p => matchesCefrBand(p, selectedLevelBand));
  }, [phrases, selectedLevelBand]);

  const categoryAndLevelPool = useMemo(() => {
    if (selectedCategory === 'All') return levelFilteredPool;
    return levelFilteredPool.filter(p => p.category === selectedCategory);
  }, [levelFilteredPool, selectedCategory]);

  const matchingCandidatePool = useMemo(() => {
    if (poolStatusFilter === 'unmastered') {
      const unmastered = categoryAndLevelPool.filter(p => p.status !== 'Mastered');
      return unmastered.length > 0 ? unmastered : categoryAndLevelPool;
    }
    if (poolStatusFilter === 'due_today') {
      const due = categoryAndLevelPool.filter(p => isPhraseDueToday(p));
      return due.length > 0 ? due : categoryAndLevelPool;
    }
    return categoryAndLevelPool;
  }, [categoryAndLevelPool, poolStatusFilter]);

  // Screen Wake Lock Management during active driving
  const acquireWakeLock = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && (navigator as any).wakeLock) {
        const sentinel = await (navigator as any).wakeLock.request('screen');
        wakeLockSentinelRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          setWakeLockActive(false);
        });
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockSentinelRef.current) {
        await wakeLockSentinelRef.current.release();
        wakeLockSentinelRef.current = null;
      }
    } catch {
      // ignore release errors
    }
    setWakeLockActive(false);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        stage !== 'setup' &&
        stage !== 'completed' &&
        isRunningRef.current
      ) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [stage, acquireWakeLock]);

  const pickFromBank = useCallback((bank: string[]): string => {
    rotatingCounterRef.current = (rotatingCounterRef.current + 1) % 10000;
    return bank[rotatingCounterRef.current % bank.length];
  }, []);

  const markCarPhraseSeen = useCallback((phraseId: string) => {
    setSeenIds(prev => {
      if (prev.includes(phraseId)) return prev;
      const next = [...prev, phraseId];
      saveCarSeenIds(next);
      return next;
    });
  }, []);

  const stopMic = useCallback(() => {
    manualActionTriggerRef.current = null;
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

  const stopAllCarAudio = useCallback(() => {
    runIdRef.current += 1;
    isRunningRef.current = false;
    pendingManualCommandRef.current = null;
    isReplayingModelRef.current = false;
    stopMic();
    stopSpeaking();
    setCurrentlySpokenLine(null);
  }, [stopMic]);

  useEffect(() => {
    return () => {
      stopAllCarAudio();
      releaseWakeLock();
    };
  }, [stopAllCarAudio, releaseWakeLock]);

  const buildDriveQueue = useCallback(
    (customSource?: PhraseItem[]): DriveQueueEntry[] => {
      const basePool =
        customSource && customSource.length > 0
          ? customSource
          : matchingCandidatePool.length > 0
          ? matchingCandidatePool
          : phrases;

      const seenSet = new Set(loadCarSeenIds());
      const unseen = basePool.filter(p => !seenSet.has(p.id));
      const primaryPool = unseen.length >= Math.min(5, routePhraseCount) ? unseen : basePool;

      const shuffled = [...primaryPool];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      const selected: PhraseItem[] = [];
      const pickedIds = new Set<string>();
      const pickedNormPhrases = new Set<string>();

      for (const item of shuffled) {
        if (selected.length >= routePhraseCount) break;
        const norm = item.phrase.trim().toLowerCase();
        if (!pickedIds.has(item.id) && !pickedNormPhrases.has(norm)) {
          selected.push(item);
          pickedIds.add(item.id);
          pickedNormPhrases.add(norm);
        }
      }

      if (selected.length < routePhraseCount) {
        for (const item of basePool) {
          if (selected.length >= routePhraseCount) break;
          const norm = item.phrase.trim().toLowerCase();
          if (!pickedIds.has(item.id) && !pickedNormPhrases.has(norm)) {
            selected.push(item);
            pickedIds.add(item.id);
            pickedNormPhrases.add(norm);
          }
        }
      }

      return selected.map(item => ({ item, isRecallRetry: false }));
    },
    [matchingCandidatePool, phrases, routePhraseCount]
  );

  // Dual-engine Car Cabin Voice Capture + Voice Command Detector + Bluetooth HFP Delay Compensation
  const runDriverSpeechTurn = useCallback(
    async (
      targetItem: PhraseItem,
      turnStage: 'user_turn' | 'echo_turn',
      windowSeconds: number,
      myRunId: number
    ): Promise<SpeechEvalOutcome> => {
      const isCurrentRun = () => isRunningRef.current && runIdRef.current === myRunId;

      matchedCurrentRef.current = false;
      spokenTranscriptRef.current = '';
      bestMatchRatioRef.current = 0;
      detectedCommandRef.current = null;
      setMatchedCurrent(false);
      setSpokenTranscript('');
      setMatchScorePct(0);
      setStage(turnStage);
      setCountdownSec(windowSeconds);

      let capturedWav = null as CapturedUtterance | null;
      let forceEndNow = false;
      let turnActive = true;

      // Car Bluetooth HFP/A2DP switching buffer (450ms post-chime delay before opening mic)
      if (bluetoothCompensation) {
        await new Promise(r => setTimeout(r, 450));
      }
      if (!isCurrentRun()) {
        return {
          passed: false,
          transcript: '',
          scorePct: 0,
          hadSpeech: false,
          voiceCommand: null
        };
      }

      if (pendingManualCommandRef.current) {
        const cmd = pendingManualCommandRef.current;
        pendingManualCommandRef.current = null;
        return {
          passed: false,
          transcript: '',
          scorePct: 0,
          hadSpeech: false,
          voiceCommand: cmd
        };
      }

      manualActionTriggerRef.current = (cmd?: DriverVoiceCommand) => {
        if (cmd) {
          detectedCommandRef.current = cmd;
        }
        forceEndNow = true;
        if (voiceCaptureRef.current) {
          const wav = voiceCaptureRef.current.flushCurrentUtterance();
          if (wav) capturedWav = wav;
        }
      };

      const SpeechRec =
        typeof window !== 'undefined'
          ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
          : null;
      const isNativeAndroidStt = Boolean(typeof window !== 'undefined' && (window as any).AndroidSTT && SpeechRec);

      // 1. Start WebAudio VoiceCaptureSession only when not using native Android SpeechRecognizer
      //    (prevents hardware microphone contention on Android phones)
      const cabinLevelMin = bluetoothCompensation ? 22 : 12;
      if (!isNativeAndroidStt) {
        try {
          const vc = new VoiceCaptureSession({
            getSilenceTimeoutMs: () => 2100,
            isPaused: () => isPausedRef.current || isReplayingModelRef.current,
            onPhaseChange: phase => {
              if (!turnActive || !isCurrentRun()) return;
              if (phase === 'speaking') {
                setIsVoiceActive(true);
              } else if (phase === 'idle') {
                setIsVoiceActive(false);
              }
            },
            onLevel: (lvl: number) => {
              if (!turnActive || !isCurrentRun()) return;
              setMicLevel(lvl / 100);
              if (lvl >= cabinLevelMin) {
                setIsVoiceActive(true);
              }
            },
            onUtteranceReady: utterance => {
              if (!capturedWav || utterance.durationMs >= capturedWav.durationMs) {
                capturedWav = utterance;
              }
            }
          });
          const started = await vc.start();
          if (started && turnActive && isCurrentRun()) {
            voiceCaptureRef.current = vc;
          } else if (started) {
            vc.destroy();
          }
        } catch {
          // Fallback to SpeechRecognition if WebAudio getUserMedia is unavailable
        }
      }

      // 2. Start SpeechRecognition for instant transcript & voice command detection
      let recRestartTimer: ReturnType<typeof setTimeout> | null = null;
      let accumulatedRecText = '';

      const launchRecognizer = () => {
        if (!SpeechRec || !turnActive || forceEndNow || !isCurrentRun()) return;
        try {
          const rec = new SpeechRec();
          rec.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
          rec.continuous = true;
          rec.interimResults = true;

          rec.onstart = () => {
            if (!turnActive || !isCurrentRun()) return;
            if (isNativeAndroidStt) {
              setIsVoiceActive(true);
              setMicLevel(0.45);
            }
          };

          rec.onresult = (event: any) => {
            if (!turnActive || !isCurrentRun() || isReplayingModelRef.current) return;
            if (isNativeAndroidStt) {
              setIsVoiceActive(true);
              setMicLevel(0.82);
            }
            let sessionText = '';
            for (let i = 0; i < event.results.length; i++) {
              sessionText += ' ' + String(event.results[i][0]?.transcript || '');
            }
            const cleaned = `${accumulatedRecText} ${sessionText}`.replace(/\s+/g, ' ').trim();
            if (cleaned) {
              spokenTranscriptRef.current = cleaned;
              setSpokenTranscript(cleaned);

              // Check for hands-free driver voice command ("Dalej", "Powtórz", "Podpowiedź", "Pauza")
              if (voiceCommandsEnabled) {
                const cmd = detectDriverVoiceCommand(cleaned, targetItem.phrase);
                if (cmd) {
                  detectedCommandRef.current = cmd;
                  forceEndNow = true;
                  return;
                }
              }

              const ratio = computeSpeechMatchRatio(targetItem.phrase, cleaned);
              if (ratio > bestMatchRatioRef.current) {
                bestMatchRatioRef.current = ratio;
              }
              const pct = Math.round(bestMatchRatioRef.current * 100);
              setMatchScorePct(pct);

              const targetWordCount = normalizeTokensForSpeechMatch(targetItem.phrase).length;
              const passThreshold = targetWordCount <= 3 ? 0.66 : 0.62;
              if (ratio >= passThreshold && !matchedCurrentRef.current) {
                matchedCurrentRef.current = true;
                setMatchedCurrent(true);
                playAppFeedbackSound('success', true);
              }
            }
          };

          rec.onerror = () => {};
          rec.onend = () => {
            if (spokenTranscriptRef.current) {
              accumulatedRecText = spokenTranscriptRef.current;
            }
            if (
              turnActive &&
              isCurrentRun() &&
              !isPausedRef.current &&
              !isReplayingModelRef.current &&
              recognitionRef.current === rec &&
              !forceEndNow &&
              !matchedCurrentRef.current
            ) {
              recRestartTimer = setTimeout(() => {
                if (
                  turnActive &&
                  isCurrentRun() &&
                  !isPausedRef.current &&
                  !forceEndNow &&
                  !matchedCurrentRef.current
                ) {
                  launchRecognizer();
                }
              }, 160);
            }
          };

          recognitionRef.current = rec;
          rec.start();
        } catch {}
      };

      launchRecognizer();

      // 3. Wait across the driver's response window
      const totalSliceMs = windowSeconds * 1000;
      const stepMs = 150;
      let elapsed = 0;

      while (elapsed < totalSliceMs && isCurrentRun() && !forceEndNow) {
        if (!isPausedRef.current && !isReplayingModelRef.current) {
          await new Promise(r => setTimeout(r, stepMs));
          if (!isCurrentRun() || forceEndNow) break;
          elapsed += stepMs;
          const remaining = Math.max(1, Math.ceil((totalSliceMs - elapsed) / 1000));
          setCountdownSec(remaining);

          if (pendingManualCommandRef.current) {
            detectedCommandRef.current = pendingManualCommandRef.current;
            pendingManualCommandRef.current = null;
            break;
          }

          if (detectedCommandRef.current) {
            break;
          }

          // Smooth early advance once the driver has clearly pronounced the full English phrase
          if (matchedCurrentRef.current && bestMatchRatioRef.current >= 0.86 && elapsed >= 1800) {
            await new Promise(r => setTimeout(r, 450));
            break;
          }
        } else {
          await new Promise(r => setTimeout(r, 250));
        }
      }

      // Immediately mark turn inactive and clear any pending recognizer restart timer
      turnActive = false;
      if (recRestartTimer) {
        clearTimeout(recRestartTimer);
        recRestartTimer = null;
      }

      if (voiceCaptureRef.current) {
        try {
          const flushed = voiceCaptureRef.current.flushCurrentUtterance();
          if (flushed && (!capturedWav || flushed.durationMs >= capturedWav.durationMs)) {
            capturedWav = flushed;
          }
        } catch {}
      }

      stopMic();

      if (!isCurrentRun()) {
        return {
          passed: false,
          transcript: '',
          scorePct: 0,
          hadSpeech: false,
          voiceCommand: null
        };
      }

      // Brief audio-focus settle delay after stopping SpeechRecognizer before TTS speaks next
      await new Promise(r => setTimeout(r, 140));
      if (!isCurrentRun()) {
        return {
          passed: false,
          transcript: '',
          scorePct: 0,
          hadSpeech: false,
          voiceCommand: null
        };
      }

      setStage('evaluating');

      // 4. Server-side bilingual STT fallback if browser SpeechRecognition missed or returned low match on a valid recording
      const targetWordCount = normalizeTokensForSpeechMatch(targetItem.phrase).length;
      const passThreshold = targetWordCount <= 3 ? 0.66 : 0.62;

      if (
        !detectedCommandRef.current &&
        !matchedCurrentRef.current &&
        capturedWav &&
        capturedWav.wavBase64 &&
        capturedWav.durationMs >= 260 &&
        (!spokenTranscriptRef.current || bestMatchRatioRef.current < passThreshold)
      ) {
        try {
          setIsTranscribingRecording(true);
          setCockpitStatusBanner(
            isEn
              ? '🎙️ Filtering cabin noise & verifying pronunciation...'
              : '🎙️ Filtr hałasu kabiny: analizuję Twoją wymowę...'
          );
          const sttResult = await transcribeBilingualAudio({
            audioBase64: capturedWav.wavBase64,
            mimeType: capturedWav.mimeType,
            timeoutMs: 9000
          });
          if (!isCurrentRun()) {
            return {
              passed: false,
              transcript: '',
              scorePct: 0,
              hadSpeech: false,
              voiceCommand: null
            };
          }
          const serverText = (sttResult?.transcript || '').trim();
          if (serverText) {
            if (voiceCommandsEnabled) {
              const cmd = detectDriverVoiceCommand(serverText, targetItem.phrase);
              if (cmd) {
                detectedCommandRef.current = cmd;
              }
            }

            if (!detectedCommandRef.current) {
              const serverRatio = computeSpeechMatchRatio(targetItem.phrase, serverText);
              if (!spokenTranscriptRef.current || serverRatio >= bestMatchRatioRef.current) {
                spokenTranscriptRef.current = serverText;
                setSpokenTranscript(serverText);
              }
              if (serverRatio > bestMatchRatioRef.current) {
                bestMatchRatioRef.current = serverRatio;
              }
              const pct = Math.round(bestMatchRatioRef.current * 100);
              setMatchScorePct(pct);

              if (bestMatchRatioRef.current >= passThreshold) {
                matchedCurrentRef.current = true;
                setMatchedCurrent(true);
                playAppFeedbackSound('success', true);
              }
            }
          }
        } catch {
          // keep browser transcript
        } finally {
          setIsTranscribingRecording(false);
        }
      }

      const finalScorePct = Math.round(bestMatchRatioRef.current * 100);
      const passed = matchedCurrentRef.current || bestMatchRatioRef.current >= passThreshold;
      const hadSpeech =
        spokenTranscriptRef.current.trim().length > 0 || Boolean(capturedWav && capturedWav.durationMs >= 280);

      return {
        passed,
        transcript: spokenTranscriptRef.current.trim(),
        scorePct: finalScorePct,
        hadSpeech,
        voiceCommand: detectedCommandRef.current
      };
    },
    [bluetoothCompensation, voiceCommandsEnabled, preferences.accent, stopMic, isEn]
  );

  // Spoken Polish Summary at the end of the drive
  const playSpokenDriveSummary = useCallback(
    async (
      totalDone: number,
      firstTryCount: number,
      retryPassedCount: number,
      reviewCount: number
    ) => {
      setIsReadingSummaryAloud(true);
      const summaryLinePl =
        totalDone === 0
          ? 'Jazda zakończona. Do zobaczenia na kolejnej trasie!'
          : `Trasa zakończona! Przećwiczyłeś łącznie ${totalDone} zwrotów. Od razu za pierwszym razem zaliczyłeś ${firstTryCount}, a po powtórzeniu z lektorem opanowałeś kolejne ${retryPassedCount}. ${
              reviewCount > 0
                ? `Do powtórki na kolejnej trasie zostało ${reviewCount} zwrotów.`
                : 'Wszystkie zwroty z tej trasy zostały zaliczone bezbłędnie!'
            } Świetna robota za kierownicą!`;

      setCurrentlySpokenLine({
        lang: 'PL',
        text: summaryLinePl
      });
      await speakPolishDriverLine(summaryLinePl, preferences);
      setCurrentlySpokenLine(null);
      setIsReadingSummaryAloud(false);
    },
    [preferences]
  );

  // Main Hands-Free Car Driving Loop (strictly single-instance via myRunId)
  const runCarDriveLoop = useCallback(
    async (initialQueue: DriveQueueEntry[]) => {
      const myRunId = ++runIdRef.current;
      isRunningRef.current = true;
      pendingManualCommandRef.current = null;
      const isCurrentRun = () => isRunningRef.current && runIdRef.current === myRunId;

      const workingQueue = [...initialQueue];
      let idx = 0;

      while (idx < workingQueue.length && isCurrentRun()) {
        while (isPausedRef.current && isCurrentRun()) {
          await new Promise(r => setTimeout(r, 250));
        }
        if (!isCurrentRun()) break;

        const currentEntry = workingQueue[idx];
        const item = currentEntry.item;

        // Atomically lock HUD card state to the exact phrase item that will now be spoken
        setActiveHudEntry(currentEntry);
        setQueue([...workingQueue]);
        setCurrentIndex(idx);
        setSpokenTranscript('');
        setMatchedCurrent(false);
        setMatchScorePct(0);
        setRepeatAttemptNum(0);
        setShowFirstWordHintOnHud(false);
        setCockpitStatusBanner('');
        stopMic();
        markCarPhraseSeen(item.id);

        // STEP 1: Lektor PL speaks the Polish phrase prompt
        setStage('speaking_pl');
        const cleanTransForTts = formatPolishTranslationForSpeech(item.translation);
        const templateBank = currentEntry.isRecallRetry
          ? DRIVER_RECALL_TEMPLATES
          : DRIVER_PL_PROMPT_TEMPLATES;
        const promptPl = templateBank[idx % templateBank.length](cleanTransForTts);

        setCurrentlySpokenLine({ lang: 'PL', text: promptPl });
        await speakPolishDriverLine(promptPl, preferences);
        if (!isCurrentRun()) break;

        // Check if driver pressed Skip or Hint while Polish prompt was speaking
        if (pendingManualCommandRef.current === 'skip') {
          pendingManualCommandRef.current = null;
          setCurrentlySpokenLine(null);
          idx += 1;
          continue;
        }

        while (isPausedRef.current && isCurrentRun()) {
          await new Promise(r => setTimeout(r, 250));
        }
        if (!isCurrentRun()) break;

        let firstTurnResult: SpeechEvalOutcome;

        if (pendingManualCommandRef.current === 'hint') {
          pendingManualCommandRef.current = null;
          firstTurnResult = {
            passed: false,
            transcript: '',
            scorePct: 0,
            hadSpeech: false,
            voiceCommand: 'hint'
          };
        } else {
          // STEP 2: Play prompt chime & listen for driver's English answer
          playAppFeedbackSound('prompt', true);
          setCurrentlySpokenLine(null);
          setCockpitStatusBanner(
            isEn
              ? '🎙️ Your turn! Say the phrase in English (or say "Hint", "Repeat", "Skip", "Pause")'
              : '🎙️ Twoja kolej! Powiedz zwrot po angielsku (lub komendę: „Podpowiedź”, „Powtórz”, „Dalej”, „Pauza”)'
          );

          firstTurnResult = await runDriverSpeechTurn(
            item,
            'user_turn',
            responseWindowSec,
            myRunId
          );
          if (!isCurrentRun()) break;
        }

        // Handle Hands-Free Voice Commands or manual buttons if triggered during Step 2
        if (firstTurnResult.voiceCommand === 'skip') {
          const skipLine = 'Pomijam. Przechodzimy do kolejnego zwrotu.';
          setCockpitStatusBanner('⏭️ Pomijam zwrot — przechodzimy dalej');
          setCurrentlySpokenLine({ lang: 'PL', text: skipLine });
          await speakPolishDriverLine(skipLine, preferences);
          if (!isCurrentRun()) break;
          setCurrentlySpokenLine(null);
          idx += 1;
          continue;
        }

        if (firstTurnResult.voiceCommand === 'repeat') {
          setCockpitStatusBanner('🔁 Komenda głosowa: „Powtórz” — odtwarzam zwrot ponownie');
          continue;
        }

        if (firstTurnResult.voiceCommand === 'pause') {
          setIsPaused(true);
          isPausedRef.current = true;
          const pauseLine = 'Tryb kierowcy wstrzymany. Naciśnij Wznów na ekranie, gdy będziesz gotowy.';
          setCockpitStatusBanner('⏸️ Komenda głosowa: „Pauza” — sesja wstrzymana');
          setCurrentlySpokenLine({ lang: 'PL', text: pauseLine });
          await speakPolishDriverLine(pauseLine, preferences);
          if (!isCurrentRun()) break;
          setCurrentlySpokenLine(null);
          while (isPausedRef.current && isCurrentRun()) {
            await new Promise(r => setTimeout(r, 250));
          }
          continue;
        }

        let effectiveResult = firstTurnResult;

        if (firstTurnResult.voiceCommand === 'hint') {
          const firstWord = extractFirstEnglishWord(item.phrase);
          setShowFirstWordHintOnHud(true);
          const hintIntroPl = 'Podpowiedź — pierwsze słowo to:';
          setCockpitStatusBanner(`💡 Podpowiedź: pierwsze słowo to „${firstWord}”`);
          setStage('speaking_pl');
          setCurrentlySpokenLine({ lang: 'PL', text: hintIntroPl });
          await speakPolishDriverLine(hintIntroPl, preferences);
          if (!isCurrentRun()) break;

          if (pendingManualCommandRef.current === 'skip') {
            pendingManualCommandRef.current = null;
            setCurrentlySpokenLine(null);
            idx += 1;
            continue;
          }

          setStage('speaking_en');
          setCurrentlySpokenLine({ lang: 'EN', text: firstWord, speedLabel: '0.85x' });
          await speakEnglishDriverModel(firstWord, preferences, 0.85);
          if (!isCurrentRun()) break;

          if (pendingManualCommandRef.current === 'skip') {
            pendingManualCommandRef.current = null;
            setCurrentlySpokenLine(null);
            idx += 1;
            continue;
          }

          playAppFeedbackSound('prompt', true);
          setCurrentlySpokenLine(null);
          setCockpitStatusBanner(
            `🎙️ Powiedz cały zwrot po angielsku (zaczyna się od: „${firstWord}...”)`
          );
          effectiveResult = await runDriverSpeechTurn(
            item,
            'user_turn',
            responseWindowSec,
            myRunId
          );
          if (!isCurrentRun()) break;

          if (effectiveResult.voiceCommand === 'skip') {
            idx += 1;
            continue;
          }
          if (effectiveResult.voiceCommand === 'repeat') {
            continue;
          }
        }

        // STEP 3A: Driver answered CORRECTLY on the first try!
        if (effectiveResult.passed) {
          onPracticePhraseSuccess?.(item.id, item.phrase);
          passedFirstTryRef.current.add(item.id);
          setPassedFirstTryIds(Array.from(passedFirstTryRef.current));

          const praisePl = pickFromBank(DRIVER_FIRST_TRY_OK_PL);
          setCockpitStatusBanner(
            `✅ ${praisePl.split('.')[0]} (${effectiveResult.scorePct}%) — wymowa zaliczona od razu!`
          );
          setStage('speaking_pl');
          setCurrentlySpokenLine({ lang: 'PL', text: praisePl });
          await speakPolishDriverLine(praisePl, preferences);
          if (!isCurrentRun()) break;

          if (pendingManualCommandRef.current === 'skip') {
            pendingManualCommandRef.current = null;
            setCurrentlySpokenLine(null);
            idx += 1;
            continue;
          }

          setStage('speaking_en');
          setCurrentlySpokenLine({ lang: 'EN', text: item.phrase, speedLabel: '1.0x' });
          await speakEnglishDriverModel(item.phrase, preferences, 1.0);
          if (!isCurrentRun()) break;
          setCurrentlySpokenLine(null);
        } else {
          // STEP 3B: Driver answered INCORRECTLY or was silent -> 3-Attempt Correction Loop with 0.80x slowdown
          const MAX_CAR_RETRIES = 3;
          let attempt = 1;
          let lastAttemptHadSpeech = effectiveResult.hadSpeech;
          let passedInRetry = false;
          let skippedDuringRetry = false;

          while (attempt <= MAX_CAR_RETRIES && isCurrentRun()) {
            if (pendingManualCommandRef.current === 'skip') {
              pendingManualCommandRef.current = null;
              skippedDuringRetry = true;
              break;
            }

            setRepeatAttemptNum(attempt);
            playAppFeedbackSound('retry', true);

            const isSlowerAttempt = attempt >= 2;
            const modelSpeedMultiplier = isSlowerAttempt ? 0.8 : 0.95;
            const speedBadge = isSlowerAttempt ? '0.80x WOLNIEJ' : '0.95x WZORZEC';

            if (isSlowerAttempt) {
              setShowFirstWordHintOnHud(true);
            }

            const askRepeatPl =
              attempt === 1
                ? lastAttemptHadSpeech
                  ? pickFromBank(DRIVER_RETRY_1_WRONG_PL)
                  : pickFromBank(DRIVER_RETRY_1_SILENT_PL)
                : pickFromBank(DRIVER_RETRY_SLOWER_PL);

            setCockpitStatusBanner(
              attempt === 1
                ? `🔄 Próba korekty 1/${MAX_CAR_RETRIES}: Posłuchaj wzorca EN i powtórz za lektorem`
                : `🐢 Próba korekty ${attempt}/${MAX_CAR_RETRIES} (Tempo 0.8x): Posłuchaj wolniej i powtórz za mną`
            );

            setStage('speaking_pl');
            setCurrentlySpokenLine({ lang: 'PL', text: askRepeatPl });
            await speakPolishDriverLine(askRepeatPl, preferences);
            if (!isCurrentRun()) break;

            if (pendingManualCommandRef.current === 'skip') {
              pendingManualCommandRef.current = null;
              skippedDuringRetry = true;
              break;
            }

            // Play the correct English phrase (0.95x on attempt 1, 0.80x on attempts 2 & 3)
            setStage('speaking_en');
            setCurrentlySpokenLine({
              lang: 'EN',
              text: item.phrase,
              speedLabel: speedBadge
            });
            await speakEnglishDriverModel(item.phrase, preferences, modelSpeedMultiplier);
            if (!isCurrentRun()) break;

            if (pendingManualCommandRef.current === 'skip') {
              pendingManualCommandRef.current = null;
              skippedDuringRetry = true;
              break;
            }

            while (isPausedRef.current && isCurrentRun()) {
              await new Promise(r => setTimeout(r, 250));
            }
            if (!isCurrentRun()) break;

            // Prompt chime + Bluetooth buffer + wait for driver's repetition
            playAppFeedbackSound('prompt', true);
            setCurrentlySpokenLine(null);
            setCockpitStatusBanner(
              `🎙️ Powtórz teraz za mną (Próba ${attempt}/${MAX_CAR_RETRIES}): „${item.phrase}”`
            );

            const echoResult = await runDriverSpeechTurn(
              item,
              'echo_turn',
              Math.max(7, responseWindowSec),
              myRunId
            );
            if (!isCurrentRun()) break;

            // Check voice commands during correction loop
            if (echoResult.voiceCommand === 'skip') {
              skippedDuringRetry = true;
              const skipLine = 'Pomijam i przechodzę do następnego zwrotu.';
              setCurrentlySpokenLine({ lang: 'PL', text: skipLine });
              await speakPolishDriverLine(skipLine, preferences);
              if (!isCurrentRun()) break;
              setCurrentlySpokenLine(null);
              break;
            }

            if (echoResult.voiceCommand === 'repeat') {
              continue;
            }

            if (echoResult.voiceCommand === 'pause') {
              setIsPaused(true);
              isPausedRef.current = true;
              const pauseLine = 'Tryb kierowcy wstrzymany.';
              setCurrentlySpokenLine({ lang: 'PL', text: pauseLine });
              await speakPolishDriverLine(pauseLine, preferences);
              if (!isCurrentRun()) break;
              setCurrentlySpokenLine(null);
              while (isPausedRef.current && isCurrentRun()) {
                await new Promise(r => setTimeout(r, 250));
              }
              continue;
            }

            if (echoResult.passed) {
              passedInRetry = true;
              onPracticePhraseSuccess?.(item.id, item.phrase);
              passedAfterRetryRef.current.add(item.id);
              setPassedAfterRetryIds(Array.from(passedAfterRetryRef.current));

              const echoOkPl = pickFromBank(DRIVER_ECHO_OK_PL);
              setCockpitStatusBanner(
                `✅ ${echoOkPl.split('.')[0]} (${echoResult.scorePct}%) — powtórzenie zaliczone w próbie ${attempt}/${MAX_CAR_RETRIES}!`
              );
              setStage('speaking_pl');
              setCurrentlySpokenLine({ lang: 'PL', text: echoOkPl });
              await speakPolishDriverLine(echoOkPl, preferences);
              if (!isCurrentRun()) break;
              setCurrentlySpokenLine(null);
              break;
            }

            lastAttemptHadSpeech = echoResult.hadSpeech;

            if (attempt < MAX_CAR_RETRIES) {
              attempt += 1;
            } else {
              // After 3 attempts, record for review and move on to the next phrase
              needsReviewMapRef.current.set(item.id, item);
              setNeedsReviewPhrases(Array.from(needsReviewMapRef.current.values()));

              const moveOnPl = pickFromBank(DRIVER_FINAL_MOVE_ON_PL);
              setCockpitStatusBanner(
                '⏭️ Po 3 próbach przechodzimy płynnie do kolejnego zwrotu na trasie.'
              );
              setStage('speaking_pl');
              setCurrentlySpokenLine({ lang: 'PL', text: moveOnPl });
              await speakPolishDriverLine(moveOnPl, preferences);
              if (!isCurrentRun()) break;
              setCurrentlySpokenLine(null);
              break;
            }
          }

          // Spaced Recall in Drive: if the phrase required 2+ attempts or wasn't passed, re-insert once 3 phrases later
          const prevRecalls = recallCountMapRef.current[item.id] || 0;
          if (
            !skippedDuringRetry &&
            spacedRecallInDrive &&
            (!passedInRetry || attempt >= 2) &&
            prevRecalls < 1
          ) {
            recallCountMapRef.current[item.id] = prevRecalls + 1;
            const insertAt = Math.min(workingQueue.length, idx + 3);
            workingQueue.splice(insertAt, 0, { item, isRecallRetry: true });
            setQueue([...workingQueue]);
          }
        }

        if (!isCurrentRun()) break;

        pendingManualCommandRef.current = null;
        await new Promise(r => setTimeout(r, 480));
        if (!isCurrentRun()) break;
        idx += 1;
      }

      if (isCurrentRun()) {
        isRunningRef.current = false;
        stopMic();
        setCurrentlySpokenLine(null);
        setActiveHudEntry(null);
        setStage('completed');
        releaseWakeLock();

        const elapsedMin = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 60000));
        onFinishDriveSession?.(elapsedMin);

        const firstTryTotal = passedFirstTryRef.current.size;
        const retryTotal = passedAfterRetryRef.current.size;
        const reviewTotal = needsReviewMapRef.current.size;
        const totalPracticed = firstTryTotal + retryTotal + reviewTotal;

        await playSpokenDriveSummary(totalPracticed, firstTryTotal, retryTotal, reviewTotal);
      }
    },
    [
      preferences,
      responseWindowSec,
      spacedRecallInDrive,
      isEn,
      markCarPhraseSeen,
      pickFromBank,
      runDriverSpeechTurn,
      onPracticePhraseSuccess,
      onFinishDriveSession,
      stopMic,
      releaseWakeLock,
      playSpokenDriveSummary
    ]
  );

  const handleStartDrive = useCallback(
    (customPhrases?: PhraseItem[]) => {
      stopAllCarAudio();
      const freshQueue = buildDriveQueue(customPhrases);
      if (freshQueue.length === 0) return;

      recallCountMapRef.current = {};
      passedFirstTryRef.current = new Set();
      passedAfterRetryRef.current = new Set();
      needsReviewMapRef.current = new Map();
      setPassedFirstTryIds([]);
      setPassedAfterRetryIds([]);
      setNeedsReviewPhrases([]);

      setQueue(freshQueue);
      setActiveHudEntry(freshQueue[0]);
      setCurrentIndex(0);
      setIsPaused(false);
      isPausedRef.current = false;
      startTimeRef.current = Date.now();

      acquireWakeLock();
      void runCarDriveLoop(freshQueue);
    },
    [stopAllCarAudio, buildDriveQueue, acquireWakeLock, runCarDriveLoop]
  );

  const handleFinishDriveEarlyAndSummarize = useCallback(async () => {
    stopAllCarAudio();
    releaseWakeLock();
    setActiveHudEntry(null);
    setStage('completed');

    const elapsedMin = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 60000));
    onFinishDriveSession?.(elapsedMin);

    const firstTryTotal = passedFirstTryRef.current.size;
    const retryTotal = passedAfterRetryRef.current.size;
    const reviewTotal = needsReviewMapRef.current.size;
    const totalPracticed = Math.max(
      currentIndex,
      firstTryTotal + retryTotal + reviewTotal
    );

    await playSpokenDriveSummary(totalPracticed, firstTryTotal, retryTotal, reviewTotal);
  }, [
    stopAllCarAudio,
    releaseWakeLock,
    onFinishDriveSession,
    currentIndex,
    playSpokenDriveSummary
  ]);

  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    isPausedRef.current = next;
    if (next) {
      stopSpeaking();
      stopMic();
    }
  };

  const handleCockpitSkip = () => {
    if (!isRunningRef.current) return;
    pendingManualCommandRef.current = 'skip';
    if (stage === 'user_turn' || stage === 'echo_turn') {
      manualActionTriggerRef.current?.('skip');
    } else {
      stopSpeaking();
    }
  };

  const handleCockpitHintOrSlowModel = async () => {
    const activeItem = (activeHudEntry ?? queue[currentIndex])?.item;
    if (!activeItem) return;

    setShowFirstWordHintOnHud(true);
    if (stage === 'user_turn') {
      manualActionTriggerRef.current?.('hint');
      return;
    }
    if (stage === 'speaking_pl' && repeatAttemptNum === 0) {
      pendingManualCommandRef.current = 'hint';
      stopSpeaking();
      return;
    }

    if (isReplayingModelRef.current) return;
    isReplayingModelRef.current = true;
    const firstWord = extractFirstEnglishWord(activeItem.phrase);
    setCockpitStatusBanner(
      `💡 Pierwsze słowo: „${firstWord}” — odtwarzam wzorzec w wolnym tempie 0.80x`
    );
    setCurrentlySpokenLine({
      lang: 'EN',
      text: activeItem.phrase,
      speedLabel: '0.80x WOLNIEJ'
    });
    try {
      await speakEnglishDriverModel(activeItem.phrase, preferences, 0.8);
    } finally {
      setCurrentlySpokenLine(null);
      isReplayingModelRef.current = false;
    }
  };

  const currentEntry = activeHudEntry ?? queue[currentIndex];
  const currentPhrase = currentEntry?.item;

  const categoriesList: Array<{ id: DriverCategoryFilter; labelPl: string; labelEn: string }> = [
    { id: 'All', labelPl: 'Wszystkie kategorie', labelEn: 'All Categories' },
    { id: 'Everyday', labelPl: 'Codzienne życie', labelEn: 'Everyday Life' },
    { id: 'Travel', labelPl: 'Podróże i Trasa', labelEn: 'Travel & On the Road' },
    { id: 'Work', labelPl: 'Praca', labelEn: 'Work' },
    { id: 'Business', labelPl: 'Biznes', labelEn: 'Business' },
    { id: 'Social', labelPl: 'Towarzyskie', labelEn: 'Social English' },
    { id: 'Personal', labelPl: 'Osobiste', labelEn: 'Personal' },
    { id: 'Custom', labelPl: 'Własne zwroty', labelEn: 'Custom Phrases' }
  ];

  // ============================================================================
  // VIEW 1: ACTIVE AUTOMOTIVE NIGHT COCKPIT (FULL-SCREEN HANDS-FREE HUD)
  // ============================================================================
  if (stage !== 'setup' && stage !== 'completed' && currentPhrase) {
    const isListeningTurn = stage === 'user_turn' || stage === 'echo_turn';
    const showEnglishTarget =
      stage === 'speaking_en' ||
      stage === 'echo_turn' ||
      stage === 'evaluating' ||
      matchedCurrent ||
      repeatAttemptNum > 0;
    const firstWord = extractFirstEnglishWord(currentPhrase.phrase);

    return (
      <div className="min-h-[calc(100vh-56px)] bg-slate-950 text-white pb-24 px-3 sm:px-6 pt-3 flex flex-col justify-between select-none">
        {/* Top Automotive Telemetry & Safety Bar */}
        <div className="max-w-4xl w-full mx-auto space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-2xl px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                <Car className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                    {isEn ? 'CAR HANDS-FREE COCKPIT' : 'KOKPIT KIEROWCY HANDS-FREE'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 text-[11px] font-extrabold">
                    {selectedLevelBand === 'ALL' ? 'A1–C2' : selectedLevelBand}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                  <span>🇺🇲 {activeEnVoiceLabel}</span>
                  <span>·</span>
                  <span>🇵🇱 {activePlVoiceLabel}</span>
                </div>
              </div>
            </div>

            {/* Active Automotive Safety Badges */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  wakeLockActive
                    ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{wakeLockActive ? 'EKRAN: NIE WYGASA' : 'TRYB NOCNY HUD'}</span>
              </span>

              {bluetoothCompensation && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-950/80 border border-sky-500/40 text-sky-300">
                  <Bluetooth className="w-3.5 h-3.5" />
                  <span>BT +450ms & FILTR KABINY</span>
                </span>
              )}

              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-black bg-slate-800 border border-slate-700 text-white tabular-nums">
                {currentIndex + 1} / {queue.length}
              </span>
            </div>
          </div>

          {/* Route Progress Bar */}
          <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-amber-500 via-teal-400 to-emerald-400 transition-all duration-500"
              style={{
                width: `${Math.min(100, Math.round(((currentIndex + 1) / Math.max(1, queue.length)) * 100))}%`
              }}
            />
          </div>

          {/* Live Lektor Subtitle Banner (100% synchronized with spoken audio) */}
          {currentlySpokenLine && (
            <div
              className={`rounded-2xl px-4 py-3 border-2 flex items-center gap-3 shadow-lg transition-all ${
                currentlySpokenLine.lang === 'EN'
                  ? 'bg-teal-950/90 border-teal-400/80 text-teal-100'
                  : 'bg-indigo-950/90 border-indigo-400/70 text-indigo-100'
              }`}
            >
              <Volume2 className="w-6 h-6 shrink-0 animate-pulse text-amber-300" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                    {currentlySpokenLine.lang === 'EN'
                      ? '🔊 TERAZ MÓWI LEKTOR EN:'
                      : '🔊 TERAZ MÓWI LEKTOR PL:'}
                  </span>
                  {currentlySpokenLine.speedLabel && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-black text-amber-200">
                      {currentlySpokenLine.speedLabel}
                    </span>
                  )}
                </div>
                <div className="text-base sm:text-lg font-extrabold leading-snug break-words mt-0.5">
                  „{currentlySpokenLine.text}”
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Center Giant Automotive HUD Card */}
        <div className="max-w-4xl w-full mx-auto my-3 flex-1 flex flex-col justify-center">
          <div
            className={`rounded-3xl p-5 sm:p-8 border-2 transition-all duration-300 shadow-2xl flex flex-col justify-between space-y-5 ${
              matchedCurrent
                ? 'bg-emerald-950/85 border-emerald-400 shadow-emerald-500/20'
                : isListeningTurn
                ? 'bg-slate-900/95 border-amber-400/90 shadow-amber-500/15'
                : 'bg-slate-900/90 border-slate-800'
            }`}
          >
            {/* Stage Indicator Pill + Attempt Counter */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider border ${
                  stage === 'speaking_pl'
                    ? 'bg-indigo-500/25 border-indigo-400/50 text-indigo-200'
                    : isListeningTurn
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200 animate-pulse'
                    : stage === 'evaluating'
                    ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                    : 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                }`}
              >
                {stage === 'speaking_pl' && (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>1. LEKTOR PL PODAJE ZWROT</span>
                  </>
                )}
                {stage === 'user_turn' && (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>2. ODPOWIEDZ PO ANGIELSKU ({countdownSec}s)</span>
                  </>
                )}
                {stage === 'speaking_en' && (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>
                      {repeatAttemptNum >= 2
                        ? `3. WZORZEC EN WOLNIEJ 0.80x (PRÓBA ${repeatAttemptNum}/3)`
                        : repeatAttemptNum === 1
                        ? '3. WZORZEC EN — POSŁUCHAJ I POWTÓRZ (PRÓBA 1/3)'
                        : '3. POTWIERDZENIE WZORCA EN'}
                    </span>
                  </>
                )}
                {stage === 'echo_turn' && (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>
                      POWTÓRZ ZA LEKTOREM (PRÓBA {repeatAttemptNum}/3 · {countdownSec}s)
                    </span>
                  </>
                )}
                {stage === 'evaluating' && (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>SPRAWDZAM WYMOWĘ...</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {currentEntry?.isRecallRetry && (
                  <span className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-extrabold">
                    🔁 POWRÓT W TRASIE
                  </span>
                )}
                <span className="px-3 py-1 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold">
                  {currentPhrase.level || preferences.level} · {currentPhrase.category}
                </span>
              </div>
            </div>

            {/* Polish Target Phrase (Huge high-contrast typography for glanceability) */}
            <div className="text-center space-y-2 py-2">
              <div className="text-xs font-extrabold uppercase tracking-widest text-slate-400">
                {isEn ? 'POLISH PROMPT:' : 'ZWROT PO POLSKU:'}
              </div>
              <div className="text-2xl sm:text-4xl font-black text-white leading-tight tracking-tight [text-wrap:balance]">
                „{currentPhrase.translation}”
              </div>
            </div>

            {/* First-Word Hint or Full English Model Target Display */}
            <div
              className={`rounded-2xl p-4 sm:p-6 border-2 text-center transition-all duration-300 ${
                matchedCurrent
                  ? 'bg-emerald-500/30 border-emerald-400 shadow-lg shadow-emerald-500/25 scale-[1.01]'
                  : showEnglishTarget
                  ? 'bg-teal-950/70 border-teal-500/50'
                  : showFirstWordHintOnHud
                  ? 'bg-amber-950/60 border-amber-500/50'
                  : 'bg-slate-950/70 border-slate-800 border-dashed'
              }`}
            >
              {showEnglishTarget ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-300">
                    {matchedCurrent ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>POPRAWNIE WYTWORZONY ZWROT EN ({matchScorePct}%):</span>
                      </>
                    ) : (
                      <span>
                        WZORZEC ANGIELSKI {repeatAttemptNum >= 2 ? '(TEMPO 0.80x)' : ''}:
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-2xl sm:text-4xl font-black tracking-tight leading-tight ${
                      matchedCurrent ? 'text-emerald-200' : 'text-teal-200'
                    }`}
                  >
                    {currentPhrase.phrase}
                  </div>
                </div>
              ) : showFirstWordHintOnHud ? (
                <div className="space-y-1">
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                    💡 PODPOWIEDŹ PIERWSZEGO SŁOWA:
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-amber-200">
                    „{firstWord}...”
                  </div>
                </div>
              ) : (
                <div className="space-y-1 py-1">
                  <div className="text-base sm:text-lg font-extrabold text-amber-300">
                    {isListeningTurn
                      ? `🎙️ Mów teraz po angielsku... (${countdownSec}s)`
                      : '⏳ Słuchaj lektora PL...'}
                  </div>
                  {voiceCommandsEnabled && (
                    <div className="text-xs text-slate-400">
                      Komendy głosowe: powiedz{' '}
                      <span className="text-slate-200 font-bold">„Podpowiedź”</span>,{' '}
                      <span className="text-slate-200 font-bold">„Powtórz”</span>,{' '}
                      <span className="text-slate-200 font-bold">„Dalej”</span> lub{' '}
                      <span className="text-slate-200 font-bold">„Pauza”</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Microphone Level Bar & Recognized Speech */}
            <div className="space-y-2">
              {(isListeningTurn || isTranscribingRecording) && (
                <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-2 text-amber-300">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          isVoiceActive ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
                        }`}
                      />
                      {isTranscribingRecording
                        ? 'Analizuję nagranie z kabiny...'
                        : isVoiceActive
                        ? 'Wykryto głos kierowcy — nagrywam...'
                        : 'Mikrofon otwarty (filtr szumu kabiny aktywny)'}
                    </span>
                    <span className="text-slate-400 tabular-nums">{countdownSec}s</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-75 ${
                        isVoiceActive ? 'bg-emerald-400' : 'bg-amber-500/70'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(8, Math.round(micLevel * 100)))}%` }}
                    />
                  </div>
                </div>
              )}

              {spokenTranscript && (
                <div
                  className={`rounded-2xl px-4 py-2.5 border flex items-center justify-between gap-2 text-sm font-bold ${
                    matchedCurrent
                      ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950/80 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="truncate">
                    <span className="text-xs uppercase tracking-wider opacity-75 mr-2">
                      Usłyszano:
                    </span>
                    <span>„{spokenTranscript}”</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-lg bg-black/30 text-xs font-black shrink-0">
                    {matchScorePct}%
                  </span>
                </div>
              )}

              {cockpitStatusBanner && (
                <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2 text-xs sm:text-sm font-bold text-center text-amber-200">
                  {cockpitStatusBanner}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Thumb-Zone Giant Automotive Tactile Controls (>= 76px height) */}
        <div className="max-w-4xl w-full mx-auto space-y-2.5">
          {isListeningTurn && (
            <button
              type="button"
              onClick={() => manualActionTriggerRef.current?.()}
              className="w-full min-h-[68px] rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-base sm:text-lg flex items-center justify-center gap-3 shadow-lg shadow-emerald-600/25 active:scale-[0.99] transition-all cursor-pointer"
            >
              <CheckCircle2 className="w-6 h-6" />
              <span>GOTOWE — SPRAWDŹ MOJĄ ODPOWIEDŹ TERAZ</span>
            </button>
          )}

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {/* Button 1: Hint / Slow 0.8x Model */}
            <button
              type="button"
              onClick={handleCockpitHintOrSlowModel}
              className="min-h-[78px] rounded-2xl bg-slate-900 hover:bg-slate-800 border-2 border-amber-500/50 text-amber-200 font-black text-xs sm:text-base flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Lightbulb className="w-6 h-6 text-amber-400" />
              <span>PODPOWIEDŹ</span>
              <span className="text-[10px] font-bold text-amber-300/80">1. słowo / 0.8x</span>
            </button>

            {/* Button 2: Pause / Resume */}
            <button
              type="button"
              onClick={handleTogglePause}
              className={`min-h-[78px] rounded-2xl border-2 font-black text-xs sm:text-base flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer ${
                isPaused
                  ? 'bg-emerald-600 border-emerald-400 text-white shadow-lg shadow-emerald-600/30'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-white'
              }`}
            >
              {isPaused ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}
              <span>{isPaused ? 'WZNÓW JAZDĘ' : 'PAUZA'}</span>
              <span className="text-[10px] font-bold opacity-75">
                {isPaused ? 'Kontynuuj trasę' : 'Wstrzymaj lektora'}
              </span>
            </button>

            {/* Button 3: Next / Skip */}
            <button
              type="button"
              onClick={handleCockpitSkip}
              className="min-h-[78px] rounded-2xl bg-slate-900 hover:bg-slate-800 border-2 border-indigo-500/50 text-indigo-200 font-black text-xs sm:text-base flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <SkipForward className="w-6 h-6 text-indigo-400" />
              <span>DALEJ (POMIŃ)</span>
              <span className="text-[10px] font-bold text-indigo-300/80">Następny zwrot</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleFinishDriveEarlyAndSummarize}
            className="w-full min-h-[54px] rounded-2xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-200 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Flag className="w-4 h-4" />
            <span>ZAKOŃCZ JAZDĘ I ODSŁUCHAJ GŁOSOWE PODSUMOWANIE TRASY</span>
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: POST-DRIVE VOICE SUMMARY SCREEN
  // ============================================================================
  if (stage === 'completed') {
    const firstTryTotal = passedFirstTryIds.length;
    const retryTotal = passedAfterRetryIds.length;
    const reviewTotal = needsReviewPhrases.length;
    const totalPracticed = firstTryTotal + retryTotal + reviewTotal;

    return (
      <div className="min-h-[calc(100vh-56px)] bg-slate-950 text-white pb-24 px-4 sm:px-6 pt-6">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950/80 to-slate-900 border-2 border-emerald-500/40 p-6 sm:p-8 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center mx-auto">
              <Award className="w-9 h-9" />
            </div>
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black uppercase tracking-wider">
              <Car className="w-4 h-4" />
              <span>TRASA ZAKOŃCZONA · RAPORT GŁOSOWY KIEROWCY</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              Podsumowanie Twojej jazdy Hands-Free
            </h2>

            {currentlySpokenLine && (
              <div className="rounded-2xl bg-indigo-950/90 border border-indigo-400/60 p-4 text-sm sm:text-base font-bold text-indigo-100 flex items-center justify-center gap-3">
                <Volume2 className="w-5 h-5 text-amber-300 animate-pulse shrink-0" />
                <span>„{currentlySpokenLine.text}”</span>
              </div>
            )}

            {/* 4 Large Summary Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {totalPracticed}
                </div>
                <div className="text-xs font-bold text-slate-400 mt-1">Przećwiczone zwroty</div>
              </div>
              <div className="rounded-2xl bg-emerald-950/60 border border-emerald-500/40 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-emerald-300 tabular-nums">
                  {firstTryTotal}
                </div>
                <div className="text-xs font-bold text-emerald-200/80 mt-1">
                  Zaliczone za 1. razem
                </div>
              </div>
              <div className="rounded-2xl bg-teal-950/60 border border-teal-500/40 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-teal-300 tabular-nums">
                  {retryTotal}
                </div>
                <div className="text-xs font-bold text-teal-200/80 mt-1">
                  Opanowane po korekcie
                </div>
              </div>
              <div className="rounded-2xl bg-amber-950/60 border border-amber-500/40 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-amber-300 tabular-nums">
                  {reviewTotal}
                </div>
                <div className="text-xs font-bold text-amber-200/80 mt-1">Do powtórki</div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch justify-center gap-3 pt-3">
              <button
                type="button"
                disabled={isReadingSummaryAloud}
                onClick={() =>
                  playSpokenDriveSummary(totalPracticed, firstTryTotal, retryTotal, reviewTotal)
                }
                className="min-h-[58px] px-5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-black text-sm flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>ODSŁUCHAJ PODSUMOWANIE LEKTORA PL PONOWNIE</span>
              </button>

              {needsReviewPhrases.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleStartDrive(needsReviewPhrases)}
                  className="min-h-[58px] px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span>PRZEĆWICZ TERAZ TRUDNIEJSZE ZWROTY ({needsReviewPhrases.length})</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleStartDrive()}
                className="min-h-[60px] rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-base flex items-center justify-center gap-2.5 shadow-lg cursor-pointer"
              >
                <Car className="w-5 h-5" />
                <span>NOWA TRASA Z TYMI USTAWIENIAMI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllCarAudio();
                  setStage('setup');
                }}
                className="min-h-[60px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>WRÓĆ DO KONFIGURACJI PRZED JAZDĄ</span>
              </button>
            </div>
          </div>

          {needsReviewPhrases.length > 0 && (
            <div className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Zwroty wymagające powtórki po tej trasie ({needsReviewPhrases.length}):</span>
              </h3>
              <div className="space-y-2">
                {needsReviewPhrases.map(p => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-base font-extrabold text-emerald-300">{p.phrase}</div>
                      <div className="text-xs text-slate-400">{p.translation}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => speakEnglishDriverModel(p.phrase, preferences, 0.85)}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-teal-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>0.85x</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: PRE-DRIVE CONFIGURATOR ("PRZYGOTOWANIE TRASY PRZED RUSZENIEM")
  // ============================================================================
  return (
    <div className="space-y-5 pb-28 px-4 sm:px-6 max-w-4xl mx-auto pt-4">
      {/* Automotive Hero Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-6 sm:p-7 border border-indigo-500/30 shadow-xl">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-black uppercase tracking-wider">
              <Car className="w-4 h-4" />
              <span>100% HANDS-FREE · TRYB SAMOCHODOWY DLA KIEROWCY</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              Trenuj angielski bezpiecznie podczas jazdy
            </h2>
            <p className="text-sm text-indigo-100/90 max-w-2xl leading-relaxed">
              Lektor PL wypowiada polski zwrot → odpowiadasz po angielsku. W razie błędu lektor
              odtwarza wzorzec EN, prosi o powtórzenie (do <strong>3 prób ze zwolnieniem do 0.8x</strong>)
              i ocenia Twoją wymowę bez dotykania ekranu.
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleStartDrive()}
            className="min-h-[68px] px-7 py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-emerald-500 text-slate-950 font-black text-base flex items-center justify-center gap-3 shadow-xl shadow-amber-500/25 hover:opacity-95 active:scale-[0.98] transition-all shrink-0 cursor-pointer"
          >
            <Car className="w-6 h-6" />
            <span>RUSZAMY — START TRASY</span>
          </button>
        </div>
      </div>

      {/* Step 1: Select CEFR Level Band Before Driving */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Gauge className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <span>1. Wybierz poziom zaawansowania zwrotów na trasę (A1–C2)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zwroty są skrupulatnie dopasowane do wybranego poziomu CEFR.
            </p>
          </div>
          <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold">
            Dostępne w puli: {matchingCandidatePool.length} zwrotów
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {(
            [
              { id: 'A1', label: 'A1', desc: 'Podstawowy' },
              { id: 'A2', label: 'A2', desc: 'Elementarny' },
              { id: 'B1', label: 'B1', desc: 'Średni' },
              { id: 'B2', label: 'B2', desc: 'Zaawansowany' },
              { id: 'C1_C2', label: 'C1–C2', desc: 'Biegły / Idiomy' },
              { id: 'ALL', label: 'Wszystkie', desc: 'A1–C2' }
            ] as Array<{ id: DriverLevelFilter; label: string; desc: string }>
          ).map(opt => {
            const count =
              opt.id === 'ALL'
                ? phrases.length
                : phrases.filter(p => matchesCefrBand(p, opt.id as CefrBandCode)).length;
            const active = selectedLevelBand === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedLevelBand(opt.id)}
                className={`min-h-[68px] p-3 rounded-2xl border-2 text-left transition-all flex flex-col justify-between cursor-pointer ${
                  active
                    ? 'bg-indigo-600 border-indigo-500 text-white shadow-md'
                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-indigo-400'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-base font-black">{opt.label}</span>
                  <span
                    className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {opt.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Select Thematic Category & Status Filter */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-sm">
        <div>
          <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <span>2. Wybierz kategorię tematyczną przed ruszeniem</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Skup się na zwrotach podróżnych, biznesowych, codziennych lub trenuj przekrojowo.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {categoriesList.map(cat => {
            const catCount =
              cat.id === 'All'
                ? levelFilteredPool.length
                : levelFilteredPool.filter(p => p.category === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-teal-600 border-teal-500 text-white font-extrabold shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:border-teal-400'
                }`}
              >
                <span className="text-xs sm:text-sm truncate">
                  {isEn ? cat.labelEn : cat.labelPl}
                </span>
                <span
                  className={`text-[11px] font-black px-2 py-0.5 rounded-lg shrink-0 ${
                    active
                      ? 'bg-black/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {catCount}
                </span>
              </button>
            );
          })}
        </div>

        {/* Status Filter (Unmastered vs All vs Due SRS) */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mr-1">
            Zakres zwrotów:
          </span>
          {(
            [
              { id: 'unmastered', label: 'Tylko nieopanowane (Do nauki)' },
              { id: 'due_today', label: 'Powtórki SRS na dziś' },
              { id: 'all', label: 'Wszystkie z wybranej puli' }
            ] as Array<{ id: DriverPoolStatusFilter; label: string }>
          ).map(st => (
            <button
              key={st.id}
              type="button"
              onClick={() => setPoolStatusFilter(st.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                poolStatusFilter === st.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Step 3: Route Length, Response Window & Automotive Systems */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-sm">
        <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Radio className="w-5 h-5 text-amber-500" />
          <span>3. Parametry trasy, kompensacja Bluetooth i komendy głosowe</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Route Phrase Count */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Długość trasy (liczba zwrotów):
            </label>
            <div className="grid grid-cols-4 gap-2">
              {([10, 15, 25, 50] as const).map(cnt => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setRoutePhraseCount(cnt)}
                  className={`min-h-[48px] rounded-xl font-black text-xs sm:text-sm border transition-all cursor-pointer ${
                    routePhraseCount === cnt
                      ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {cnt} zwrotów
                </button>
              ))}
            </div>
          </div>

          {/* Driver Response Time Window */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Czas na odpowiedź za kierownicą:
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { sec: 6, label: '6 s (Szybko)' },
                  { sec: 8, label: '8 s (Optymalnie)' },
                  { sec: 10, label: '10 s (Spokojnie)' }
                ] as const
              ).map(opt => (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => setResponseWindowSec(opt.sec)}
                  className={`min-h-[48px] rounded-xl font-black text-xs sm:text-sm border transition-all cursor-pointer ${
                    responseWindowSec === opt.sec
                      ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Automotive Driver Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            type="button"
            onClick={() => setBluetoothCompensation(v => !v)}
            className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
              bluetoothCompensation
                ? 'bg-sky-50/90 dark:bg-sky-950/40 border-sky-500 text-sky-950 dark:text-sky-100'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between font-black text-xs">
              <span className="flex items-center gap-1.5">
                <Bluetooth className="w-4 h-4 text-sky-500" />
                <span>Bluetooth + Filtr Kabiny</span>
              </span>
              <span>{bluetoothCompensation ? 'WŁ.' : 'WYŁ.'}</span>
            </div>
            <p className="text-[11px] opacity-80 mt-1 leading-snug">
              Kompensacja +450 ms na przełączenie profilu HFP w aucie i próg szumu drogi 22%.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setVoiceCommandsEnabled(v => !v)}
            className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
              voiceCommandsEnabled
                ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-500 text-emerald-950 dark:text-emerald-100'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between font-black text-xs">
              <span className="flex items-center gap-1.5">
                <Mic className="w-4 h-4 text-emerald-500" />
                <span>Komendy Głosowe</span>
              </span>
              <span>{voiceCommandsEnabled ? 'WŁ.' : 'WYŁ.'}</span>
            </div>
            <p className="text-[11px] opacity-80 mt-1 leading-snug">
              Steruj głosem mówiąc: „Dalej”, „Powtórz”, „Podpowiedź” lub „Pauza”.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSpacedRecallInDrive(v => !v)}
            className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
              spacedRecallInDrive
                ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-500 text-amber-950 dark:text-amber-100'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between font-black text-xs">
              <span className="flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-amber-500" />
                <span>Zwolnienie 0.8x + Powrót</span>
              </span>
              <span>{spacedRecallInDrive ? 'WŁ.' : 'WYŁ.'}</span>
            </div>
            <p className="text-[11px] opacity-80 mt-1 leading-snug">
              Do 3 prób z wolniejszą wymową 0.8x przy błędzie oraz powrót po 3 zwrotach.
            </p>
          </button>
        </div>

        {/* Bottom Big Launch CTA */}
        <button
          type="button"
          onClick={() => handleStartDrive()}
          className="w-full min-h-[72px] rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-emerald-600 hover:opacity-95 text-white font-black text-base sm:text-lg flex items-center justify-center gap-3 shadow-xl shadow-indigo-600/20 active:scale-[0.99] transition-all cursor-pointer"
        >
          <Car className="w-6 h-6" />
          <span>
            URUCHOM NOCNY KOKPIT KIEROWCY ({selectedLevelBand === 'ALL' ? 'A1–C2' : selectedLevelBand}{' '}
            · {routePhraseCount} ZWROTÓW)
          </span>
        </button>

        {seenIds.length > 0 && (
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
            <span>Przećwiczono w Trybie Kierowcy dotychczas: {seenIds.length} unikalnych zwrotów</span>
            <button
              type="button"
              onClick={() => {
                setSeenIds([]);
                saveCarSeenIds([]);
              }}
              className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
            >
              Resetuj historię przejechanych zwrotów
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
