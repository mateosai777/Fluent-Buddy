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
  Gauge,
  GraduationCap,
  ChevronDown,
  ChevronUp,
  Info,
  X,
  FileText
} from 'lucide-react';
import {
  CarDriveAttemptReport,
  CarDrivePhraseReportItem,
  ConversationMessage,
  ConversationSession,
  ExaminerLevel,
  ExaminerThresholdsMap,
  PhraseItem,
  SessionMistake,
  UserPreferences
} from '../types';
import { matchesCefrBand } from '../data';
import { speakText, speakPolishText, stopSpeaking, playAppFeedbackSound } from '../services/aiService';
import { findPresetById, findPolishPresetById } from '../services/voiceCatalog';
import { VoiceCaptureSession, CapturedUtterance } from '../services/voiceCapture';
import {
  transcribeBilingualAudio,
  checkCarPhraseSynonymWithAI,
  generateAiMemoryHookAndPatterns
} from '../services/buddyApi';
import { calculateSpeakingRate } from '../services/analysis';
import {
  buildSpokenCarMemoryCuePl,
  hasSpecificPolishTrapRule
} from '../utils/lowFrictionEngine';
import { getResolvedExaminerThresholds, isPhraseDueToday } from '../utils/storage';
import { useLanguage } from '../i18n/LanguageContext';
import {
  backgroundSafeTimeout,
  clearBackgroundSafeTimeout,
  backgroundSafeSleep,
  startBackgroundAudioHeartbeat,
  stopBackgroundAudioHeartbeat
} from '../utils/backgroundTimer';

interface CarDriverViewProps {
  phrases: PhraseItem[];
  preferences: UserPreferences;
  onUpdatePreferences?: (prefs: Partial<UserPreferences>) => void;
  onUpdatePhraseStatus?: (phraseId: string, status: PhraseItem['status']) => void;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onPassiveExposure?: (phraseId: string, englishPhrase: string) => void;
  onFinishDriveSession?: (durationMinutes: number) => void;
  onSaveDriveSessionReport?: (session: ConversationSession) => void;
  onOpenDriveReport?: (sessionId: string) => void;
}

type DriverStage =
  | 'setup'
  | 'speaking_pl'
  | 'thinking_pause'
  | 'user_turn'
  | 'speaking_en'
  | 'echo_turn'
  | 'evaluating'
  | 'completed';

export type DriveTrainingMode = 'interactive' | 'radio';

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
  isSynonymMatch?: boolean;
  synonymPraisePl?: string;
  speakingDurationMs?: number;
  speechConfidence?: number;
}

interface DriveQueueEntry {
  item: PhraseItem;
  isRecallRetry?: boolean;
}

interface CachedCarMemoryHook {
  mentalImagePl?: string;
  polishTrapExplanationPl?: string;
}

const CAR_MEMORY_HOOK_CACHE_KEY = 'fluent_buddy_car_memory_hooks_v1';

function loadCarMemoryHookCache(): Record<string, CachedCarMemoryHook> {
  try {
    const raw = localStorage.getItem(CAR_MEMORY_HOOK_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCarMemoryHookCache(cache: Record<string, CachedCarMemoryHook>): void {
  try {
    localStorage.setItem(CAR_MEMORY_HOOK_CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

export type DriverPlIntroId =
  | 'translate_in_mind'
  | 'how_to_say'
  | 'next_phrase'
  | 'how_in_english'
  | 'translate_to_en'
  | 'how_sounds'
  | 'say_in_en'
  | 'your_turn_driver'
  | 'drive_on_translate'
  | 'answer_in_en';

export interface DriverPlIntroTemplateDef {
  id: DriverPlIntroId;
  label: string;
  preview: string;
  build: (cleanTrans: string) => string;
}

export const DRIVER_PL_INTRO_CATALOG: DriverPlIntroTemplateDef[] = [
  {
    id: 'translate_in_mind',
    label: '„Przetłumacz w myślach: ...”',
    preview: 'Przetłumacz w myślach:',
    build: t => `Przetłumacz w myślach: ${t}`
  },
  {
    id: 'how_to_say',
    label: '„Jak powiesz: ...”',
    preview: 'Jak powiesz:',
    build: t => `Jak powiesz: ${t}`
  },
  {
    id: 'next_phrase',
    label: '„Kolejny zwrot: ...”',
    preview: 'Kolejny zwrot:',
    build: t => `Kolejny zwrot: ${t}`
  },
  {
    id: 'how_in_english',
    label: '„Jak powiesz po angielsku: ...”',
    preview: 'Jak powiesz po angielsku:',
    build: t => `Jak powiesz po angielsku: ${t}`
  },
  {
    id: 'translate_to_en',
    label: '„Przełóż na angielski: ...”',
    preview: 'Przełóż na angielski:',
    build: t => `Przełóż na angielski: ${t}`
  },
  {
    id: 'how_sounds',
    label: '„Jak brzmi po angielsku: ...”',
    preview: 'Jak brzmi po angielsku:',
    build: t => `Jak brzmi po angielsku: ${t}`
  },
  {
    id: 'say_in_en',
    label: '„Powiedz po angielsku: ...”',
    preview: 'Powiedz po angielsku:',
    build: t => `Powiedz po angielsku: ${t}`
  },
  {
    id: 'your_turn_driver',
    label: '„Twoja kolej za kierownicą — powiedz po angielsku: ...”',
    preview: 'Twoja kolej za kierownicą — powiedz po angielsku:',
    build: t => `Twoja kolej za kierownicą — powiedz po angielsku: ${t}`
  },
  {
    id: 'drive_on_translate',
    label: '„Jedziemy dalej. Przełóż na angielski: ...”',
    preview: 'Jedziemy dalej. Przełóż na angielski:',
    build: t => `Jedziemy dalej. Przełóż na angielski: ${t}`
  },
  {
    id: 'answer_in_en',
    label: '„Odpowiedz głośno po angielsku: ...”',
    preview: 'Odpowiedz głośno po angielsku:',
    build: t => `Odpowiedz głośno po angielsku: ${t}`
  }
];

export type RadioThinkingPauseOption = 2 | 3 | 4 | 5 | 7 | 'auto';
export type RadioEnRepeatCount = 1 | 2 | 3;
export type RadioEnSingleSpeed = 0.8 | 0.85 | 1.0 | 1.15;
export type RadioSecondRepeatSpeed = 'normal' | 'slower_085';
export type RadioIntroFrequency = 'every_phrase' | 'every_3rd';

export type VirtualCockpitLayoutVariant = 'variant_a' | 'variant_b';

export interface CarRadioPersonalizationSettings {
  enRepeatCount: RadioEnRepeatCount;
  enSingleSpeed: RadioEnSingleSpeed;
  secondRepeatSpeed: RadioSecondRepeatSpeed;
  thinkingPauseSec: RadioThinkingPauseOption;
  extraIntrosEnabled: boolean;
  introFrequency: RadioIntroFrequency;
  enabledIntroIds: DriverPlIntroId[];
  customIntroPrefix: string;
  applyIntrosToInteractive: boolean;
  betweenPhrasesGapMs: 500 | 1000 | 2000;
  chimeBeforeEn: boolean;
  autoMuteCarRadioOnConnect: boolean;
  virtualCockpitLayoutVariant: VirtualCockpitLayoutVariant;
  disableScreenBacklight: boolean;
  lastDriveTrainingMode: DriveTrainingMode;
  lastSelectedLevelBand?: DriverLevelFilter;
  lastSelectedCategory: DriverCategoryFilter;
  lastPoolStatusFilter: DriverPoolStatusFilter;
  lastRoutePhraseCount: 10 | 15 | 25 | 50;
  lastResponseWindowSec: 6 | 8 | 10;
  lastBluetoothCompensation: boolean;
  lastVoiceCommandsEnabled: boolean;
  lastSpacedRecallInDrive: boolean;
}

const DEFAULT_CAR_RADIO_PERSONALIZATION: CarRadioPersonalizationSettings = {
  enRepeatCount: 1,
  enSingleSpeed: 1.0,
  secondRepeatSpeed: 'slower_085',
  thinkingPauseSec: 3,
  extraIntrosEnabled: true,
  introFrequency: 'every_phrase',
  enabledIntroIds: ['translate_in_mind', 'how_to_say', 'next_phrase'],
  customIntroPrefix: '',
  applyIntrosToInteractive: true,
  betweenPhrasesGapMs: 1000,
  chimeBeforeEn: false,
  autoMuteCarRadioOnConnect: true,
  virtualCockpitLayoutVariant: 'variant_b',
  disableScreenBacklight: false,
  lastDriveTrainingMode: 'interactive',
  lastSelectedCategory: 'All',
  lastPoolStatusFilter: 'unmastered',
  lastRoutePhraseCount: 15,
  lastResponseWindowSec: 8,
  lastBluetoothCompensation: true,
  lastVoiceCommandsEnabled: true,
  lastSpacedRecallInDrive: true
};

const CAR_RADIO_PERSONALIZATION_STORAGE_KEY = 'fluent_buddy_car_radio_personalization_v1';

function loadCarRadioPersonalization(): CarRadioPersonalizationSettings {
  try {
    const raw = localStorage.getItem(CAR_RADIO_PERSONALIZATION_STORAGE_KEY);
    if (!raw) return DEFAULT_CAR_RADIO_PERSONALIZATION;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_CAR_RADIO_PERSONALIZATION;
    const validSingleSpeed: RadioEnSingleSpeed =
      parsed.enSingleSpeed === 0.8 ||
      parsed.enSingleSpeed === 0.85 ||
      parsed.enSingleSpeed === 1.0 ||
      parsed.enSingleSpeed === 1.15
        ? parsed.enSingleSpeed
        : 1.0;
    return {
      ...DEFAULT_CAR_RADIO_PERSONALIZATION,
      ...parsed,
      enSingleSpeed: validSingleSpeed,
      virtualCockpitLayoutVariant:
        parsed.virtualCockpitLayoutVariant === 'variant_a' && parsed._userSelectedVariantA
          ? 'variant_a'
          : parsed.virtualCockpitLayoutVariant === 'variant_b'
          ? 'variant_b'
          : 'variant_b',
      enabledIntroIds: Array.isArray(parsed.enabledIntroIds)
        ? parsed.enabledIntroIds
        : DEFAULT_CAR_RADIO_PERSONALIZATION.enabledIntroIds
    };
  } catch {
    return DEFAULT_CAR_RADIO_PERSONALIZATION;
  }
}

function saveCarRadioPersonalization(cfg: CarRadioPersonalizationSettings): void {
  try {
    localStorage.setItem(CAR_RADIO_PERSONALIZATION_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function computeEffectiveThinkingPauseSec(
  option: RadioThinkingPauseOption,
  englishPhrase: string
): number {
  if (option !== 'auto') return option;
  const wordCount = Math.max(1, englishPhrase.trim().split(/\s+/).length);
  if (wordCount <= 3) return 3;
  if (wordCount <= 6) return 4;
  if (wordCount <= 9) return 5;
  return 6;
}

function buildPersonalizedPolishPrompt(
  cleanTrans: string,
  phraseIndex: number,
  isRecallRetry: boolean | undefined,
  mode: DriveTrainingMode,
  cfg: CarRadioPersonalizationSettings
): string {
  // When user sets "Wstępy PL: WYŁ. (Tylko sam zwrot PL)" (extraIntrosEnabled = false),
  // ALWAYS return ONLY the pure Polish phrase — never speak "Twoja kolej za kierownicą...",
  // "Jedziemy dalej...", "Odpowiedz po angielsku...", etc., in either Radio or Interactive mode!
  if (!cfg.extraIntrosEnabled) {
    return cleanTrans;
  }

  if (cfg.introFrequency === 'every_3rd' && phraseIndex % 3 !== 0) {
    return cleanTrans;
  }

  const usePersonalizedIntros = mode === 'radio' || cfg.applyIntrosToInteractive;

  if (usePersonalizedIntros) {
    const customPrefix = (cfg.customIntroPrefix || '').trim().replace(/[:.!?]+$/, '');
    const activeDefs = DRIVER_PL_INTRO_CATALOG.filter(d => cfg.enabledIntroIds.includes(d.id));
    const builders: Array<(t: string) => string> = [
      ...(customPrefix ? [(t: string) => `${customPrefix}: ${t}`] : []),
      ...activeDefs.map(d => d.build),
      ...(mode === 'interactive' ? DRIVER_PL_PROMPT_TEMPLATES : [])
    ];
    if (builders.length === 0) {
      return cleanTrans;
    }
    return builders[phraseIndex % builders.length](cleanTrans);
  }

  const bank = isRecallRetry ? DRIVER_RECALL_TEMPLATES : DRIVER_PL_PROMPT_TEMPLATES;
  return bank[phraseIndex % bank.length](cleanTrans);
}

function cleanPhraseForCockpitDisplay(raw: string): string {
  const primary = (raw || '').split(' / ')[0].trim();
  return primary.replace(/\s+/g, ' ');
}

function wrapSinglePhraseForVirtualCockpit(
  flag: '🇵🇱' | '🇺🇸',
  rawPhrase: string,
  statusHint: string,
  trackIndex: number,
  totalTracks: number,
  variant: VirtualCockpitLayoutVariant = 'variant_b'
): { title: string; subtitle: string; album: string } {
  const clean = cleanPhraseForCockpitDisplay(rawPhrase);
  const words = clean.split(' ').filter(Boolean);
  const counterBadge = `[${trackIndex}/${totalTracks}]`;

  // Exact hardware character limits measured from the real Audi A4 B9.5 Virtual Cockpit photo:
  // - Line 1 (Title, large bold font between gauges): max 14 chars after flag + space
  // - Line 2 (Artist, lower left-aligned): max 23 chars
  // - Line 3 (Album, lower left-aligned directly under Line 2): max 23 chars
  const MAX_LINE1_TEXT = 14;
  const MAX_LOWER_LINE_TEXT = 23;

  if (variant === 'variant_b') {
    // Variant B (DEFAULT): Line 1 shows flag + "Zwrot [9/18]" in the standard Line 1 font size,
    // and the full phrase is kept together as a cohesive 2-line block in the adjacent lower Lines 2 and 3!
    const line2Words: string[] = [];
    let idx = 0;
    while (idx < words.length) {
      const candidate =
        line2Words.length > 0 ? `${line2Words.join(' ')} ${words[idx]}` : words[idx];
      if (candidate.length <= MAX_LOWER_LINE_TEXT || line2Words.length === 0) {
        line2Words.push(words[idx]);
        idx++;
      } else {
        break;
      }
    }
    const line3Words = words.slice(idx);

    return {
      title: `${flag} Zwrot ${counterBadge}`,
      subtitle: line2Words.join(' '),
      album: line3Words.length > 0 ? line3Words.join(' ') : statusHint
    };
  }

  // Variant A: Continuous 3-line sentence flow (Line 1 [max 14 chars] -> Line 2 [max 23 chars] -> Line 3)
  const line1Words: string[] = [];
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1Words.length > 0 ? `${line1Words.join(' ')} ${words[idx]}` : words[idx];
    if (candidate.length <= MAX_LINE1_TEXT || line1Words.length === 0) {
      line1Words.push(words[idx]);
      idx++;
    } else {
      break;
    }
  }

  const line2Words: string[] = [];
  while (idx < words.length) {
    const candidate = line2Words.length > 0 ? `${line2Words.join(' ')} ${words[idx]}` : words[idx];
    if (candidate.length <= MAX_LOWER_LINE_TEXT || line2Words.length === 0) {
      line2Words.push(words[idx]);
      idx++;
    } else {
      break;
    }
  }

  const line3Words = words.slice(idx);

  const title = `${flag} ${line1Words.join(' ')}`;

  if (line2Words.length === 0) {
    return {
      title,
      subtitle: `${counterBadge} ${statusHint}`,
      album: 'Fluent Buddy • Kierowca'
    };
  }

  if (line3Words.length === 0) {
    const l2 = line2Words.join(' ');
    if (`${l2} ${counterBadge}`.length <= MAX_LOWER_LINE_TEXT) {
      return {
        title,
        subtitle: l2,
        album: `${counterBadge} ${statusHint}`
      };
    }
    return {
      title,
      subtitle: l2,
      album: `${counterBadge} ${statusHint}`
    };
  }

  const l3 = line3Words.join(' ');
  const l3WithCounter =
    `${l3} ${counterBadge}`.length <= MAX_LOWER_LINE_TEXT ? `${l3} ${counterBadge}` : l3;

  return {
    title,
    subtitle: line2Words.join(' '),
    album: l3WithCounter
  };
}

const CAR_MODE_SEEN_STORAGE_KEY = 'fluent_buddy_car_mode_seen_ids_v1';
const CAR_INTERACTIVE_SEEN_STORAGE_KEY = 'fluent_buddy_car_interactive_seen_ids_v1';
const CAR_RADIO_SEEN_STORAGE_KEY = 'fluent_buddy_car_radio_seen_ids_v1';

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

function getModeSeenStorageKey(mode: DriveTrainingMode): string {
  return mode === 'radio' ? CAR_RADIO_SEEN_STORAGE_KEY : CAR_INTERACTIVE_SEEN_STORAGE_KEY;
}

function loadCarModeSeenIds(mode: DriveTrainingMode): string[] {
  try {
    const raw = localStorage.getItem(getModeSeenStorageKey(mode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveCarModeSeenIds(mode: DriveTrainingMode, ids: string[]): void {
  try {
    localStorage.setItem(getModeSeenStorageKey(mode), JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage errors
  }
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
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

function computeLcsWordOrderCount(targetTokens: string[], spokenTokens: string[]): number {
  const m = targetTokens.length;
  const n = spokenTokens.length;
  if (m === 0 || n === 0) return 0;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (
        targetTokens[i - 1] === spokenTokens[j - 1] ||
        isNearWordMatch(targetTokens[i - 1], spokenTokens[j - 1])
      ) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return dp[m][n];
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

/**
 * Evaluates driver speech according to the active Examiner Strictness Mode:
 * - `low` (Łagodny): Communicative match (bag-of-words + near-word tolerance), threshold ~60–65% (`resolvedThresholds.low.greenMin`).
 * - `medium` (Standardowy): Balanced word-order LCS (65%) + bag-of-words recall (35%), threshold ~75–80% (`resolvedThresholds.medium.greenMin`).
 * - `high` (Surowy): Strict word-order LCS + F1 across the full sentence, threshold ~88–95% (`resolvedThresholds.high.greenMin`) and strict missing-word check.
 */
function evaluateDriverSpeechByExaminer(
  targetPhrase: string,
  spokenText: string,
  examinerLevel: ExaminerLevel,
  thresholds: ExaminerThresholdsMap
): {
  ratio: number;
  requiredRatio: number;
  passed: boolean;
} {
  const spokenTokens = normalizeTokensForSpeechMatch(spokenText);
  const modeCfg = thresholds[examinerLevel] || thresholds.medium;
  const configuredGreenRatio = Math.max(0.45, Math.min(0.98, (modeCfg?.greenMin || 80) / 100));

  if (spokenTokens.length === 0) {
    return {
      ratio: 0,
      requiredRatio: configuredGreenRatio,
      passed: false
    };
  }

  const variants = targetPhrase.split('/').map(v => v.trim()).filter(Boolean);
  let bestRatio = 0;
  let bestPassed = false;
  let effectiveRequired = configuredGreenRatio;

  for (const variant of variants.length > 0 ? variants : [targetPhrase]) {
    const targetTokens = normalizeTokensForSpeechMatch(variant);
    if (targetTokens.length === 0) continue;

    let bagHits = 0;
    let missingCount = 0;
    for (const targetWord of targetTokens) {
      if (spokenTokens.includes(targetWord)) {
        bagHits += 1;
      } else if (spokenTokens.some(sw => isNearWordMatch(targetWord, sw))) {
        bagHits += 0.88;
      } else {
        missingCount += 1;
      }
    }
    const bagRecall = Math.min(1, bagHits / targetTokens.length);
    const lcsCount = computeLcsWordOrderCount(targetTokens, spokenTokens);
    const orderRecall = Math.min(1, lcsCount / targetTokens.length);
    const orderPrecision = Math.min(1, lcsCount / spokenTokens.length);
    const f1Order =
      orderRecall + orderPrecision > 0
        ? (2 * orderRecall * orderPrecision) / (orderRecall + orderPrecision)
        : 0;

    let variantRatio = 0;
    let variantReq = configuredGreenRatio;
    let variantPassed = false;

    if (examinerLevel === 'low') {
      // Łagodny: priorytet komunikatywności w szumie kabiny
      variantReq = targetTokens.length <= 3 ? Math.min(0.62, configuredGreenRatio) : Math.min(0.65, configuredGreenRatio);
      variantRatio = Math.max(bagRecall, orderRecall * 0.5 + bagRecall * 0.5);
      variantPassed = variantRatio >= variantReq;
    } else if (examinerLevel === 'high') {
      // Surowy: pełny szyk zdania (LCS & F1) i wysoki próg
      variantReq = Math.max(0.88, configuredGreenRatio);
      variantRatio = Math.min(orderRecall, f1Order * 0.65 + orderRecall * 0.35);
      const maxMissing = targetTokens.length <= 5 ? 0 : 1;
      variantPassed =
        variantRatio >= variantReq &&
        missingCount <= maxMissing &&
        lcsCount >= targetTokens.length - maxMissing;
    } else {
      // Standardowy: zbalansowany szyk słów (LCS) + słownictwo
      variantReq = targetTokens.length <= 3 ? Math.min(0.75, configuredGreenRatio) : configuredGreenRatio;
      variantRatio = orderRecall * 0.65 + bagRecall * 0.35;
      const maxMissing = Math.max(1, Math.floor(targetTokens.length * 0.25));
      variantPassed = variantRatio >= variantReq && missingCount <= maxMissing;
    }

    if (variantRatio > bestRatio || (variantPassed && !bestPassed)) {
      bestRatio = Math.max(bestRatio, variantRatio);
      bestPassed = bestPassed || variantPassed;
      effectiveRequired = variantReq;
    }
  }

  return {
    ratio: Math.max(0, Math.min(1, bestRatio)),
    requiredRatio: effectiveRequired,
    passed: bestPassed
  };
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

const DRIVER_RADIO_PL_TEMPLATES: Array<(cleanTrans: string) => string> = [
  t => `${t}`,
  t => `Przetłumacz w myślach: ${t}`,
  t => `Jak powiesz: ${t}`,
  t => `Kolejny zwrot: ${t}`
];

// Near-silent 1-second mono PCM WAV data URI with +/-2 LSB inaudible dither (-84 dBFS).
// Non-zero PCM samples prevent Android's zero-sample audio gate from suspending the Media A2DP stream,
// ensuring Audi A4 B9.5 MIB3 mutes the car's FM/DAB radio and keeps the Media channel locked during pauses.
function createSilentKeepAliveWavDataUri(): string {
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i++) {
    view.setInt16(44 + i * 2, (i & 1) === 0 ? 2 : -2, true);
  }
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${typeof btoa !== 'undefined' ? btoa(binary) : ''}`;
}

const DRIVER_FIRST_TRY_OK_PL = [
  'Świetnie! Bardzo naturalna odpowiedź. Posłuchaj jeszcze wzorca.',
  'Doskonale! Dokładnie tak to brzmi po angielsku.',
  'Znakomicie! Zaliczone od razu za pierwszym razem. Oto wzorzec.',
  'Brawo! Bardzo ładna wymowa. Posłuchaj potwierdzenia lektora.',
  'Rewelacja! Trafione w sam punkt. Posłuchaj native speakera.',
  'Perfekcyjnie! Właśnie o ten zwrot chodziło.'
];

const DRIVER_SHORT_OK_MINIMAL_PL = [
  'Świetnie.',
  'Doskonale.',
  'Znakomicie.',
  'Brawo.',
  'Perfekcyjnie.'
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
    const maxTimeoutMs = Math.max(6000, words * 950 + 3500);
    const safety = backgroundSafeTimeout(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        backgroundSafeTimeout(finish, 2200);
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
          clearBackgroundSafeTimeout(safety);
          backgroundSafeTimeout(finish, 180);
        },
        onError: () => {
          clearBackgroundSafeTimeout(safety);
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
    const maxTimeoutMs = Math.max(6000, words * 1050 + 3500);
    const safety = backgroundSafeTimeout(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        backgroundSafeTimeout(finish, 2200);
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
          clearBackgroundSafeTimeout(safety);
          backgroundSafeTimeout(finish, 180);
        },
        onError: () => {
          clearBackgroundSafeTimeout(safety);
          finish();
        }
      }
    );
  });
}

export const CarDriverView: React.FC<CarDriverViewProps> = ({
  phrases,
  preferences,
  onUpdatePreferences,
  onUpdatePhraseStatus,
  onPracticePhraseSuccess,
  onPassiveExposure,
  onFinishDriveSession,
  onSaveDriveSessionReport,
  onOpenDriveReport
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const activeExaminerLevel: ExaminerLevel = preferences.examinerLevel || 'medium';
  const activeExaminerLevelRef = useRef<ExaminerLevel>(activeExaminerLevel);
  activeExaminerLevelRef.current = activeExaminerLevel;

  const resolvedExaminerThresholds = useMemo(
    () => getResolvedExaminerThresholds(preferences.examinerThresholds),
    [preferences.examinerThresholds]
  );
  const resolvedExaminerThresholdsRef = useRef<ExaminerThresholdsMap>(resolvedExaminerThresholds);
  resolvedExaminerThresholdsRef.current = resolvedExaminerThresholds;

  const handleSelectDriverExaminerLevel = useCallback(
    (nextLevel: ExaminerLevel) => {
      activeExaminerLevelRef.current = nextLevel;
      onUpdatePreferences?.({ examinerLevel: nextLevel });
    },
    [onUpdatePreferences]
  );

  // 1. Pre-Drive Configuration States (all restored from persisted localStorage settings)
  const [radioPersonalization, setRadioPersonalization] = useState<CarRadioPersonalizationSettings>(
    () => loadCarRadioPersonalization()
  );
  const radioPersonalizationRef = useRef<CarRadioPersonalizationSettings>(radioPersonalization);
  radioPersonalizationRef.current = radioPersonalization;

  const [driveTrainingMode, setDriveTrainingMode] = useState<DriveTrainingMode>(() =>
    radioPersonalization.lastDriveTrainingMode === 'radio' ? 'radio' : 'interactive'
  );
  const driveTrainingModeRef = useRef<DriveTrainingMode>(driveTrainingMode);
  driveTrainingModeRef.current = driveTrainingMode;

  const updateRadioPersonalization = useCallback(
    (patch: Partial<CarRadioPersonalizationSettings>) => {
      setRadioPersonalization(prev => {
        const next: CarRadioPersonalizationSettings = { ...prev, ...patch };
        radioPersonalizationRef.current = next;
        saveCarRadioPersonalization(next);
        return next;
      });
    },
    []
  );

  const toggleIntroTemplateId = useCallback((id: DriverPlIntroId) => {
    setRadioPersonalization(prev => {
      const exists = prev.enabledIntroIds.includes(id);
      const nextIds = exists
        ? prev.enabledIntroIds.filter(x => x !== id)
        : [...prev.enabledIntroIds, id];
      const next: CarRadioPersonalizationSettings = {
        ...prev,
        enabledIntroIds: nextIds
      };
      radioPersonalizationRef.current = next;
      saveCarRadioPersonalization(next);
      return next;
    });
  }, []);

  const [activeEnRepeatStep, setActiveEnRepeatStep] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [showModeInfoModal, setShowModeInfoModal] = useState(false);

  const [selectedLevelBand, setSelectedLevelBand] = useState<DriverLevelFilter>(() => {
    if (radioPersonalization.lastSelectedLevelBand) {
      return radioPersonalization.lastSelectedLevelBand;
    }
    return preferences.level === 'C1' || preferences.level === 'C2' ? 'C1_C2' : preferences.level;
  });
  const [selectedCategory, setSelectedCategory] = useState<DriverCategoryFilter>(
    () => radioPersonalization.lastSelectedCategory || 'All'
  );
  const [poolStatusFilter, setPoolStatusFilter] = useState<DriverPoolStatusFilter>(
    () => radioPersonalization.lastPoolStatusFilter || 'unmastered'
  );
  const [routePhraseCount, setRoutePhraseCount] = useState<10 | 15 | 25 | 50>(
    () => radioPersonalization.lastRoutePhraseCount || 15
  );
  const [responseWindowSec, setResponseWindowSec] = useState<6 | 8 | 10>(
    () => radioPersonalization.lastResponseWindowSec || 8
  );
  const [bluetoothCompensation, setBluetoothCompensation] = useState<boolean>(
    () => radioPersonalization.lastBluetoothCompensation ?? true
  );
  const [voiceCommandsEnabled, setVoiceCommandsEnabled] = useState<boolean>(
    () => radioPersonalization.lastVoiceCommandsEnabled ?? true
  );
  const [spacedRecallInDrive, setSpacedRecallInDrive] = useState<boolean>(
    () => radioPersonalization.lastSpacedRecallInDrive ?? true
  );
  const [seenIds, setSeenIds] = useState<string[]>(() => loadCarSeenIds());

  // Automatically persist all pre-drive & driver settings whenever any of them changes
  useEffect(() => {
    updateRadioPersonalization({
      lastDriveTrainingMode: driveTrainingMode,
      lastSelectedLevelBand: selectedLevelBand,
      lastSelectedCategory: selectedCategory,
      lastPoolStatusFilter: poolStatusFilter,
      lastRoutePhraseCount: routePhraseCount,
      lastResponseWindowSec: responseWindowSec,
      lastBluetoothCompensation: bluetoothCompensation,
      lastVoiceCommandsEnabled: voiceCommandsEnabled,
      lastSpacedRecallInDrive: spacedRecallInDrive
    });
  }, [
    driveTrainingMode,
    selectedLevelBand,
    selectedCategory,
    poolStatusFilter,
    routePhraseCount,
    responseWindowSec,
    bluetoothCompensation,
    voiceCommandsEnabled,
    spacedRecallInDrive,
    updateRadioPersonalization
  ]);

  // 2. Active Drive Cockpit States
  const [stage, setStage] = useState<DriverStage>('setup');
  const stageRef = useRef<DriverStage>('setup');
  stageRef.current = stage;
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
  const [lastSteeringWheelCmdBanner, setLastSteeringWheelCmdBanner] = useState<string>('');
  const [currentlySpokenLine, setCurrentlySpokenLine] = useState<{
    lang: 'PL' | 'EN';
    text: string;
    speedLabel?: string;
  } | null>(null);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [isVoiceActive, setIsVoiceActive] = useState<boolean>(false);
  const [isTranscribingRecording, setIsTranscribingRecording] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [oledBlackoutActive, setOledBlackoutActive] = useState<boolean>(false);

  // 3. Drive Session Metrics for Post-Drive Voice Summary
  const [passedFirstTryIds, setPassedFirstTryIds] = useState<string[]>([]);
  const [passedAfterRetryIds, setPassedAfterRetryIds] = useState<string[]>([]);
  const [radioListenedIds, setRadioListenedIds] = useState<string[]>([]);
  const [needsReviewPhrases, setNeedsReviewPhrases] = useState<PhraseItem[]>([]);
  const [isReadingSummaryAloud, setIsReadingSummaryAloud] = useState<boolean>(false);
  const [synonymNote, setSynonymNote] = useState<{ spoken: string; hintPl?: string } | null>(null);
  const [spokenMemoryCueBanner, setSpokenMemoryCueBanner] = useState<string>('');
  const [lastSavedReportSession, setLastSavedReportSession] = useState<ConversationSession | null>(null);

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
  const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const steeringBannerTimeoutRef = useRef<any>(null);

  const startTimeRef = useRef<number>(Date.now());
  const recallCountMapRef = useRef<Record<string, number>>({});
  const matchedCurrentRef = useRef<boolean>(false);
  const spokenTranscriptRef = useRef<string>('');
  const bestMatchRatioRef = useRef<number>(0);
  const bestConfidenceRef = useRef<number>(0);
  const detectedCommandRef = useRef<DriverVoiceCommand>(null);
  const rotatingCounterRef = useRef<number>(0);

  const passedFirstTryRef = useRef<Set<string>>(new Set());
  const passedAfterRetryRef = useRef<Set<string>>(new Set());
  const radioListenedRef = useRef<Set<string>>(new Set());
  const needsReviewMapRef = useRef<Map<string, PhraseItem>>(new Map());
  const driveReportEntriesRef = useRef<CarDrivePhraseReportItem[]>([]);
  const sessionSavedForRunRef = useRef<boolean>(false);
  const saveInteractiveDriveReportRef = useRef<((elapsedMin: number) => void) | null>(null);
  const lastSessionIdsRef = useRef<Set<string>>(new Set());
  const carMemoryHookCacheRef = useRef<Record<string, CachedCarMemoryHook>>(
    loadCarMemoryHookCache()
  );
  const hookPrefetchInFlightRef = useRef<Set<string>>(new Set());

  const prefetchCarMemoryHook = useCallback(
    (item: PhraseItem) => {
      if (!item?.id) return;
      if (carMemoryHookCacheRef.current[item.id] || hookPrefetchInFlightRef.current.has(item.id)) {
        return;
      }
      if (hasSpecificPolishTrapRule(item.phrase)) return;
      hookPrefetchInFlightRef.current.add(item.id);
      void generateAiMemoryHookAndPatterns({
        phrase: item.phrase,
        translation: item.translation,
        context: item.context,
        cefrLevel: item.level || preferences.level,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel,
        fallbackModel: preferences.fallbackModel,
        aiProvider: preferences.aiProvider,
        groqApiKey: preferences.groqApiKey,
        groqModel: preferences.groqModel
      })
        .then(res => {
          if (res && (res.polishTrapExplanationPl || res.mentalImagePl)) {
            const nextCache = {
              ...carMemoryHookCacheRef.current,
              [item.id]: {
                polishTrapExplanationPl: res.polishTrapExplanationPl,
                mentalImagePl: res.mentalImagePl
              }
            };
            carMemoryHookCacheRef.current = nextCache;
            saveCarMemoryHookCache(nextCache);
          }
        })
        .catch(() => {})
        .finally(() => {
          hookPrefetchInFlightRef.current.delete(item.id);
        });
    },
    [
      preferences.level,
      preferences.apiKey,
      preferences.primaryModel,
      preferences.fallbackModel,
      preferences.aiProvider,
      preferences.groqApiKey,
      preferences.groqModel
    ]
  );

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

  const isAllInPoolMasteredFallback = useMemo(
    () =>
      poolStatusFilter === 'unmastered' &&
      categoryAndLevelPool.length > 0 &&
      categoryAndLevelPool.every(p => p.status === 'Mastered'),
    [categoryAndLevelPool, poolStatusFilter]
  );

  // Screen Wake Lock & OLED Zero-Backlight Background Execution Management during active driving
  // CRITICAL: Even when disableScreenBacklight ("Wyłącz podświetlanie ekranu: WŁ.") is enabled,
  // we MUST keep the WakeLock active so Android OS never suspends the CPU, WebView, or Microphone,
  // while simultaneously turning the screen 100% pure black (OLED 0-nit blackout + native 0.1% hardware brightness)!
  const acquireWakeLock = useCallback(async () => {
    const shouldDimBacklight = Boolean(radioPersonalizationRef.current.disableScreenBacklight);
    try {
      window.AndroidNativeApp?.keepScreenOn?.(true);
      window.AndroidNativeApp?.setScreenBacklightDimmed?.(shouldDimBacklight);
    } catch {}
    startBackgroundAudioHeartbeat();
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && (navigator as any).wakeLock) {
        if (!wakeLockSentinelRef.current) {
          const sentinel = await (navigator as any).wakeLock.request('screen');
          wakeLockSentinelRef.current = sentinel;
          sentinel.addEventListener?.('release', () => {
            wakeLockSentinelRef.current = null;
            setWakeLockActive(false);
          });
        }
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      window.AndroidNativeApp?.setScreenBacklightDimmed?.(false);
      window.AndroidNativeApp?.keepScreenOn?.(false);
    } catch {}
    stopBackgroundAudioHeartbeat();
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

  const handleToggleDisableScreenBacklight = useCallback(
    (disableBacklight: boolean) => {
      updateRadioPersonalization({ disableScreenBacklight: disableBacklight });
      try {
        window.AndroidNativeApp?.setScreenBacklightDimmed?.(
          disableBacklight && stageRef.current !== 'setup' && stageRef.current !== 'completed'
        );
      } catch {}
      if (stageRef.current !== 'setup' && stageRef.current !== 'completed' && isRunningRef.current) {
        setOledBlackoutActive(disableBacklight);
        void acquireWakeLock();
      }
    },
    [updateRadioPersonalization, acquireWakeLock]
  );

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (stage !== 'setup' && stage !== 'completed' && isRunningRef.current) {
        startBackgroundAudioHeartbeat();
        if (document.visibilityState === 'visible') {
          void acquireWakeLock();
        } else {
          // Phone screen turned off / locked with physical power button:
          // Keep both the Web Audio heartbeat and the MediaSession carrier playing
          // so Android OS and Chromium treat the session as active foreground media playback!
          try {
            window.AndroidCarMedia?.engageCarRadioMute?.(true);
          } catch {}
          try {
            if (!isPausedRef.current && keepAliveAudioRef.current) {
              keepAliveAudioRef.current.play().catch(() => {});
            }
          } catch {}
        }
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

  const markCarPhraseSeen = useCallback((phraseId: string, mode?: DriveTrainingMode) => {
    const activeMode = mode || driveTrainingModeRef.current;
    const modePrev = loadCarModeSeenIds(activeMode);
    if (!modePrev.includes(phraseId)) {
      saveCarModeSeenIds(activeMode, [...modePrev, phraseId]);
    }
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

  const [carRadioMuteActive, setCarRadioMuteActive] = useState<boolean>(true);
  const [showAndroidAutoGuide, setShowAndroidAutoGuide] = useState<boolean>(false);

  const startSilentMediaSessionCarrier = useCallback(() => {
    try {
      if (typeof window === 'undefined') return;
      try {
        window.AndroidCarMedia?.engageCarRadioMute?.(true);
      } catch {}
      setCarRadioMuteActive(true);
      if (!keepAliveAudioRef.current) {
        const audio = new Audio(createSilentKeepAliveWavDataUri());
        audio.loop = true;
        audio.volume = 0.03;
        keepAliveAudioRef.current = audio;
      }
      keepAliveAudioRef.current.play().catch(() => {});
    } catch {
      // ignore carrier audio errors
    }
  }, []);

  const stopSilentMediaSessionCarrier = useCallback(() => {
    try {
      if (keepAliveAudioRef.current) {
        keepAliveAudioRef.current.pause();
      }
    } catch {}
  }, []);

  const setExclusiveAudiRadioMute = useCallback(
    (enable: boolean) => {
      updateRadioPersonalization({ autoMuteCarRadioOnConnect: enable });
      setCarRadioMuteActive(enable);
      try {
        window.AndroidCarMedia?.engageCarRadioMute?.(enable);
      } catch {}
      if (enable) {
        startSilentMediaSessionCarrier();
      } else {
        stopSilentMediaSessionCarrier();
      }
    },
    [updateRadioPersonalization, startSilentMediaSessionCarrier, stopSilentMediaSessionCarrier]
  );

  // Automatically mute Audi A4 B9.5 MIB3 FM/DAB radio when the Car Driver view opens / connects
  useEffect(() => {
    if (radioPersonalizationRef.current.autoMuteCarRadioOnConnect) {
      try {
        window.AndroidCarMedia?.engageCarRadioMute?.(true);
      } catch {}
      startSilentMediaSessionCarrier();
      setCarRadioMuteActive(true);
    }
  }, [startSilentMediaSessionCarrier]);

  const virtualCockpitTickerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopVirtualCockpitTicker = useCallback(() => {
    if (virtualCockpitTickerRef.current) {
      clearInterval(virtualCockpitTickerRef.current);
      virtualCockpitTickerRef.current = null;
    }
  }, []);

  // Synchronizes active phrase & playback state with Android Auto (CarMediaBrowserService) and Audi A4 B9.5 MIB3 Bluetooth AVRCP 1.6
  const syncAudiMib3MediaSession = useCallback(
    (params: {
      title: string;
      subtitle: string;
      album?: string;
      isPlaying: boolean;
      trackIndex: number;
      totalTracks: number;
    }) => {
      const albumName =
        params.album ||
        `[${params.trackIndex}/${params.totalTracks}] Fluent Buddy`;

      // 1. Native Android Auto MediaBrowserService & MediaSession bridge (FluentBuddy-Android.apk)
      try {
        if (typeof window !== 'undefined' && window.AndroidCarMedia?.updateMediaSession) {
          window.AndroidCarMedia.updateMediaSession(
            params.title,
            params.subtitle,
            albumName,
            params.isPlaying,
            params.trackIndex,
            params.totalTracks
          );
        }
      } catch {}

      // 2. Web MediaSession API (for Bluetooth AVRCP 1.6 & Chrome/WebView media controller in Audi A4 B9.5)
      try {
        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && navigator.mediaSession) {
          if (typeof MediaMetadata !== 'undefined') {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: params.title,
              artist: params.subtitle,
              album: albumName
            });
          }
          navigator.mediaSession.playbackState = params.isPlaying ? 'playing' : 'paused';
        }
      } catch {}
    },
    []
  );

  /**
   * Displays ONLY ONE language at a time on Audi A4 B9.5 MMI & Virtual Cockpit,
   * preserving the 🇵🇱 and 🇺🇸 flag emojis and wrapping longer phrases across
   * Line 1 (Title) -> Line 2 (Artist) -> Line 3 (Album) so the ENTIRE phrase
   * is displayed without cutting off after 23 characters ("🇺🇸 I sent you a message on ...").
   *
   * Rules:
   * - When the app asks a question: ONLY the Polish phrase (🇵🇱) is displayed.
   * - When the user did not answer correctly and the lector speaks the correct English phrase
   *   for repetition (or when Lektor EN speaks the English answer in Radio mode):
   *   ONLY the US English phrase (🇺🇸) is displayed.
   */
  const syncSingleLangVirtualCockpit = useCallback(
    (params: {
      lang: 'PL' | 'US';
      rawText: string;
      statusHint: string;
      isPlaying: boolean;
      trackIndex: number;
      totalTracks: number;
    }) => {
      stopVirtualCockpitTicker();

      const flag: '🇵🇱' | '🇺🇸' = params.lang === 'PL' ? '🇵🇱' : '🇺🇸';
      const wrapped = wrapSinglePhraseForVirtualCockpit(
        flag,
        params.rawText,
        params.statusHint,
        params.trackIndex,
        params.totalTracks,
        radioPersonalizationRef.current.virtualCockpitLayoutVariant || 'variant_b'
      );

      syncAudiMib3MediaSession({
        title: wrapped.title,
        subtitle: wrapped.subtitle,
        album: wrapped.album,
        isPlaying: params.isPlaying,
        trackIndex: params.trackIndex,
        totalTracks: params.totalTracks
      });
    },
    [stopVirtualCockpitTicker, syncAudiMib3MediaSession]
  );

  const stopAllCarAudio = useCallback(() => {
    runIdRef.current += 1;
    isRunningRef.current = false;
    pendingManualCommandRef.current = null;
    isReplayingModelRef.current = false;
    stopVirtualCockpitTicker();
    stopMic();
    stopSpeaking();
    stopSilentMediaSessionCarrier();
    setCurrentlySpokenLine(null);
    try {
      window.AndroidCarMedia?.clearMediaSession?.();
    } catch {}
  }, [stopVirtualCockpitTicker, stopMic, stopSilentMediaSessionCarrier]);

  useEffect(() => {
    return () => {
      if (
        driveReportEntriesRef.current.length > 0 &&
        !sessionSavedForRunRef.current &&
        driveTrainingModeRef.current === 'interactive'
      ) {
        const elapsedMin = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 60000));
        saveInteractiveDriveReportRef.current?.(elapsedMin);
      }
      stopAllCarAudio();
      releaseWakeLock();
      if (steeringBannerTimeoutRef.current) {
        clearTimeout(steeringBannerTimeoutRef.current);
      }
    };
  }, [stopAllCarAudio, releaseWakeLock]);

  const buildDriveQueue = useCallback(
    (customSource?: PhraseItem[], forcedMode?: DriveTrainingMode): DriveQueueEntry[] => {
      const targetMode = forcedMode || driveTrainingModeRef.current;

      if (customSource && customSource.length > 0) {
        const shuffledCustom = shuffleArray(customSource);
        const picked: PhraseItem[] = [];
        const pickedIds = new Set<string>();
        const pickedNorm = new Set<string>();
        for (const item of shuffledCustom) {
          if (picked.length >= routePhraseCount) break;
          const norm = item.phrase.trim().toLowerCase();
          if (!pickedIds.has(item.id) && !pickedNorm.has(norm)) {
            picked.push(item);
            pickedIds.add(item.id);
            pickedNorm.add(norm);
          }
        }
        return picked.map(item => ({ item, isRecallRetry: false }));
      }

      const basePool =
        matchingCandidatePool.length > 0 ? matchingCandidatePool : phrases;

      const modeSeenIds = loadCarModeSeenIds(targetMode);
      const modeSeenSet = new Set(modeSeenIds);
      const lastIdsSet = lastSessionIdsRef.current;

      // Priority 1: Phrases neither seen in this mode nor played in the immediately preceding series
      const tier1Unseen = shuffleArray(
        basePool.filter(p => !modeSeenSet.has(p.id) && !lastIdsSet.has(p.id))
      );
      // Priority 2: Phrases seen earlier in this mode, but NOT in the immediately preceding series
      const tier2PreviouslySeen = shuffleArray(
        basePool.filter(p => modeSeenSet.has(p.id) && !lastIdsSet.has(p.id))
      );
      // Priority 3 (only if entire pool <= routePhraseCount): shuffled phrases from the immediately preceding series
      const tier3LastSession = shuffleArray(
        basePool.filter(p => lastIdsSet.has(p.id))
      );

      // If all items in basePool have now been seen in this mode, reset this mode's seen markers for basePool
      // so future routes begin a fresh randomized cycle instead of getting stuck in fallback
      if (tier1Unseen.length === 0 && basePool.length > 0) {
        const baseIdSet = new Set(basePool.map(p => p.id));
        const remainingOtherPoolSeen = modeSeenIds.filter(id => !baseIdSet.has(id));
        saveCarModeSeenIds(targetMode, remainingOtherPoolSeen);
      }

      const selected: PhraseItem[] = [];
      const pickedIds = new Set<string>();
      const pickedNormPhrases = new Set<string>();

      const pushFromTier = (tier: PhraseItem[]) => {
        for (const item of tier) {
          if (selected.length >= routePhraseCount) break;
          const norm = item.phrase.trim().toLowerCase();
          if (!pickedIds.has(item.id) && !pickedNormPhrases.has(norm)) {
            selected.push(item);
            pickedIds.add(item.id);
            pickedNormPhrases.add(norm);
          }
        }
      };

      pushFromTier(tier1Unseen);
      if (selected.length < routePhraseCount) {
        pushFromTier(tier2PreviouslySeen);
      }
      if (selected.length < routePhraseCount) {
        pushFromTier(tier3LastSession);
      }

      // Final Fisher-Yates shuffle so phrases from different tiers mix randomly within the route
      return shuffleArray(selected).map(item => ({ item, isRecallRetry: false }));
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
      bestConfidenceRef.current = 0;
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
      let recRestartTimer: number | null = null;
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
              const alt = event.results[i]?.[0];
              sessionText += ' ' + String(alt?.transcript || '');
              if (typeof alt?.confidence === 'number' && alt.confidence > bestConfidenceRef.current) {
                bestConfidenceRef.current = alt.confidence;
              }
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

              const evalNow = evaluateDriverSpeechByExaminer(
                targetItem.phrase,
                cleaned,
                activeExaminerLevelRef.current,
                resolvedExaminerThresholdsRef.current
              );
              if (evalNow.ratio > bestMatchRatioRef.current) {
                bestMatchRatioRef.current = evalNow.ratio;
              }
              const pct = Math.round(bestMatchRatioRef.current * 100);
              setMatchScorePct(pct);

              if (evalNow.passed && !matchedCurrentRef.current) {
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
              recRestartTimer = backgroundSafeTimeout(() => {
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

      // 3. Wait across the driver's response window using background-safe Web Worker timers + real wall-clock deltas
      const totalSliceMs = windowSeconds * 1000;
      const stepMs = 150;
      let elapsed = 0;
      let lastTickTime = Date.now();

      while (elapsed < totalSliceMs && isCurrentRun() && !forceEndNow) {
        if (!isPausedRef.current && !isReplayingModelRef.current) {
          await backgroundSafeSleep(stepMs);
          if (!isCurrentRun() || forceEndNow) break;
          const now = Date.now();
          const delta = Math.max(stepMs, now - lastTickTime);
          lastTickTime = now;
          elapsed += delta;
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
            await backgroundSafeSleep(450);
            break;
          }
        } else {
          await backgroundSafeSleep(250);
          lastTickTime = Date.now();
        }
      }

      // Immediately mark turn inactive and clear any pending recognizer restart timer
      turnActive = false;
      if (recRestartTimer !== null) {
        clearBackgroundSafeTimeout(recRestartTimer);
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
      await backgroundSafeSleep(140);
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
      const initialEval = evaluateDriverSpeechByExaminer(
        targetItem.phrase,
        spokenTranscriptRef.current,
        activeExaminerLevelRef.current,
        resolvedExaminerThresholdsRef.current
      );
      const passThreshold = initialEval.requiredRatio;

      if (
        !detectedCommandRef.current &&
        !matchedCurrentRef.current &&
        capturedWav &&
        capturedWav.wavBase64 &&
        capturedWav.durationMs >= 260 &&
        (!spokenTranscriptRef.current || !initialEval.passed)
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
            bestConfidenceRef.current = Math.max(bestConfidenceRef.current, 0.88);
            if (voiceCommandsEnabled) {
              const cmd = detectDriverVoiceCommand(serverText, targetItem.phrase);
              if (cmd) {
                detectedCommandRef.current = cmd;
              }
            }

            if (!detectedCommandRef.current) {
              const serverEval = evaluateDriverSpeechByExaminer(
                targetItem.phrase,
                serverText,
                activeExaminerLevelRef.current,
                resolvedExaminerThresholdsRef.current
              );
              if (!spokenTranscriptRef.current || serverEval.ratio >= bestMatchRatioRef.current) {
                spokenTranscriptRef.current = serverText;
                setSpokenTranscript(serverText);
              }
              if (serverEval.ratio > bestMatchRatioRef.current) {
                bestMatchRatioRef.current = serverEval.ratio;
              }
              const pct = Math.round(bestMatchRatioRef.current * 100);
              setMatchScorePct(pct);

              if (serverEval.passed || bestMatchRatioRef.current >= passThreshold) {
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

      const finalEval = evaluateDriverSpeechByExaminer(
        targetItem.phrase,
        spokenTranscriptRef.current,
        activeExaminerLevelRef.current,
        resolvedExaminerThresholdsRef.current
      );
      let finalScorePct = Math.round(Math.max(bestMatchRatioRef.current, finalEval.ratio) * 100);
      let passed = matchedCurrentRef.current || finalEval.passed;
      const cleanSpokenText = spokenTranscriptRef.current.trim();
      const hadSpeech =
        cleanSpokenText.length > 0 || Boolean(capturedWav && capturedWav.durationMs >= 280);
      let isSynonymMatch = false;
      let synonymPraisePl = '';

      // Quick Win #2: If local word-matching missed on user_turn, run fast semantic synonym check
      if (
        turnStage === 'user_turn' &&
        !passed &&
        !detectedCommandRef.current &&
        cleanSpokenText.length >= 3
      ) {
        setCockpitStatusBanner(
          isEn
            ? '🧠 Checking if your answer is a valid synonym...'
            : '🧠 Sprawdzam, czy Twój zwrot to poprawny synonim o tym samym sensie...'
        );
        const synResult = await checkCarPhraseSynonymWithAI({
          targetPhrase: targetItem.phrase,
          polishTranslation: targetItem.translation,
          userSpoken: cleanSpokenText,
          examinerLevel: activeExaminerLevelRef.current,
          cefrLevel: targetItem.level || preferences.level,
          apiKey: preferences.apiKey,
          primaryModel: preferences.primaryModel,
          fallbackModel: preferences.fallbackModel,
          aiProvider: preferences.aiProvider,
          groqApiKey: preferences.groqApiKey,
          groqModel: preferences.groqModel,
          timeoutMs: 4500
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
        if (synResult?.accepted) {
          passed = true;
          isSynonymMatch = true;
          synonymPraisePl = synResult.praiseHintPl || '';
          finalScorePct = Math.max(85, Math.min(100, synResult.scorePct || 90));
          matchedCurrentRef.current = true;
          setMatchedCurrent(true);
          setMatchScorePct(finalScorePct);
          playAppFeedbackSound('success', true);
        }
      }

      const speakingDurationMs =
        capturedWav && capturedWav.durationMs > 0
          ? capturedWav.durationMs
          : cleanSpokenText
          ? Math.max(1100, Math.min(windowSeconds * 1000, Math.round(elapsed)))
          : 0;
      const speechConfidence =
        bestConfidenceRef.current > 0
          ? Number(Math.min(1, bestConfidenceRef.current).toFixed(2))
          : cleanSpokenText
          ? Number(Math.max(0.55, Math.min(0.97, finalScorePct / 100)).toFixed(2))
          : undefined;

      return {
        passed,
        transcript: cleanSpokenText,
        scorePct: finalScorePct,
        hadSpeech,
        voiceCommand: detectedCommandRef.current,
        isSynonymMatch,
        synonymPraisePl,
        speakingDurationMs,
        speechConfidence
      };
    },
    [
      bluetoothCompensation,
      voiceCommandsEnabled,
      preferences.accent,
      preferences.level,
      preferences.apiKey,
      preferences.primaryModel,
      preferences.fallbackModel,
      preferences.aiProvider,
      preferences.groqApiKey,
      preferences.groqModel,
      stopMic,
      isEn
    ]
  );

  // Spoken Polish Summary at the end of the drive
  const playSpokenDriveSummary = useCallback(
    async (
      totalDone: number,
      firstTryCount: number,
      retryPassedCount: number,
      reviewCount: number,
      radioListenedCount: number = 0
    ) => {
      setIsReadingSummaryAloud(true);
      let summaryLinePl = '';
      if (totalDone === 0) {
        summaryLinePl = 'Jazda zakończona. Do zobaczenia na kolejnej trasie!';
      } else if (
        radioListenedCount > 0 &&
        firstTryCount === 0 &&
        retryPassedCount === 0 &&
        reviewCount === 0
      ) {
        summaryLinePl = `Radio w trasie zakończone! Osłuchałeś ${radioListenedCount} zwrotów. Pamiętaj, że bierne słuchanie zapisuje samo osłuchanie — aby zaliczyć je w kalendarzu powtórek jako opanowane, wypowiedz je na głos w Trenerze Interaktywnym.`;
      } else {
        const radioExtra =
          radioListenedCount > 0
            ? ` Dodatkowo w trybie Radio w trasie osłuchałeś ${radioListenedCount} zwrotów.`
            : '';
        summaryLinePl = `Trasa zakończona! W Trenerze Interaktywnym zaliczyłeś za pierwszym razem ${firstTryCount}, a po powtórzeniu z lektorem opanowałeś kolejne ${retryPassedCount}.${radioExtra} ${
          reviewCount > 0
            ? `Do powtórki na kolejnej trasie zostało ${reviewCount} zwrotów.`
            : 'Wszystkie aktywnie przećwiczone zwroty z tej trasy zostały zaliczone!'
        } Świetna robota za kierownicą!`;
      }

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

  const upsertDriveReportItem = useCallback((nextItem: CarDrivePhraseReportItem) => {
    const existingIdx = driveReportEntriesRef.current.findIndex(
      e => e.phraseId === nextItem.phraseId
    );
    if (existingIdx >= 0) {
      const prev = driveReportEntriesRef.current[existingIdx];
      const mergedAttempts = [...prev.attempts, ...nextItem.attempts].map((a, i) => ({
        ...a,
        attemptNumber: i + 1
      }));
      const bestScorePct = Math.max(prev.bestScorePct, nextItem.bestScorePct);
      const bestAttempt = mergedAttempts.reduce(
        (best, cur) => (cur.scorePct >= best.scorePct && cur.transcript ? cur : best),
        mergedAttempts[0]
      );
      driveReportEntriesRef.current[existingIdx] = {
        ...prev,
        outcome:
          nextItem.outcome === 'first_try' || nextItem.outcome === 'synonym'
            ? prev.outcome === 'needs_review'
              ? 'after_retry'
              : nextItem.outcome
            : nextItem.outcome,
        bestScorePct,
        bestTranscript: bestAttempt?.transcript || nextItem.bestTranscript || prev.bestTranscript,
        wpm: nextItem.wpm || prev.wpm,
        speechConfidence: nextItem.speechConfidence ?? prev.speechConfidence,
        attempts: mergedAttempts,
        memoryCuePl: nextItem.memoryCuePl || prev.memoryCuePl
      };
    } else {
      driveReportEntriesRef.current.push(nextItem);
    }
  }, []);

  const saveInteractiveDriveReport = useCallback(
    (elapsedMin: number) => {
      if (sessionSavedForRunRef.current) return;
      if (driveTrainingModeRef.current !== 'interactive') return;
      const entries = driveReportEntriesRef.current;
      if (!entries || entries.length === 0) return;

      sessionSavedForRunRef.current = true;
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
        now.getHours()
      )}:${pad(now.getMinutes())}`;
      const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const messages: ConversationMessage[] = [];
      const mistakes: SessionMistake[] = [];
      const wpms: number[] = [];
      const confidences: number[] = [];
      let scoreSum = 0;

      entries.forEach((entry, idx) => {
        const promptMsgId = `car-m-${idx}`;
        const userMsgId = `car-u-${idx}`;
        const firstAttempt = entry.attempts[0];
        const passedRetryAttempt = entry.attempts.find(a => a.stage === 'retry' && a.passed);

        messages.push({
          id: promptMsgId,
          role: 'model',
          content: `🇵🇱 ${entry.translation}\n🎯 Wzorzec EN: „${entry.phrase}”`,
          timestamp: timeStr
        });

        const userDisplayedText =
          entry.outcome === 'first_try' || entry.outcome === 'synonym'
            ? firstAttempt?.transcript || entry.bestTranscript || entry.phrase
            : firstAttempt?.transcript?.trim() ||
              entry.bestTranscript?.trim() ||
              '(Brak wykrytej mowy / cisza)';

        if (typeof entry.wpm === 'number' && entry.wpm > 0) wpms.push(entry.wpm);
        if (typeof entry.speechConfidence === 'number') {
          confidences.push(Math.round(entry.speechConfidence * 100));
        }

        let mistakeExplanation: string | undefined;
        if (entry.outcome === 'after_retry') {
          const retryIdx = entry.attempts.findIndex(a => a.stage === 'retry' && a.passed);
          const initialHeard = firstAttempt?.transcript
            ? `„${firstAttempt.transcript}” (${firstAttempt.scorePct}%)`
            : 'brak wyraźnej mowy';
          const retryHeard = passedRetryAttempt?.transcript
            ? `„${passedRetryAttempt.transcript}” (${passedRetryAttempt.scorePct}%)`
            : `${entry.bestScorePct}%`;
          mistakeExplanation = `1. próba: ${initialHeard}. Zaliczone po korekcie (próba ${Math.max(
            1,
            retryIdx
          )}): ${retryHeard}.${entry.memoryCuePl ? ` Wskazówka: ${entry.memoryCuePl}` : ''}`;
          scoreSum += Math.min(82, Math.max(58, entry.bestScorePct - Math.max(0, retryIdx - 1) * 8));
        } else if (entry.outcome === 'needs_review') {
          const heard = entry.bestTranscript
            ? `„${entry.bestTranscript}” (najlepsze dopasowanie: ${entry.bestScorePct}%)`
            : 'brak rozpoznanej mowy (cisza)';
          mistakeExplanation = `System usłyszał: ${heard} zamiast „${entry.phrase}”.${
            entry.memoryCuePl ? ` Wskazówka: ${entry.memoryCuePl}` : ''
          }`;
          scoreSum += Math.min(45, entry.bestScorePct);
        } else {
          scoreSum += Math.max(85, entry.bestScorePct);
        }

        if (mistakeExplanation) {
          const cat: SessionMistake['category'] =
            entry.memoryCuePl && /przyim|czasown|gramat|tenses|forma/i.test(entry.memoryCuePl)
              ? 'grammar'
              : 'vocabulary';
          mistakes.push({
            id: `car-err-${idx}`,
            original: userDisplayedText,
            correction: entry.phrase,
            category: cat,
            explanation: mistakeExplanation,
            messageId: userMsgId
          });
        }

        messages.push({
          id: userMsgId,
          role: 'user',
          content: userDisplayedText,
          timestamp: timeStr,
          wpm: entry.wpm,
          speechConfidence: entry.speechConfidence,
          correction: mistakeExplanation
            ? {
                original: userDisplayedText,
                natural: entry.phrase,
                explanation: mistakeExplanation
              }
            : undefined
        });
      });

      const firstCount = entries.filter(e => e.outcome === 'first_try').length;
      const synCount = entries.filter(e => e.outcome === 'synonym').length;
      const retryCount = entries.filter(e => e.outcome === 'after_retry').length;
      const reviewCount = entries.filter(e => e.outcome === 'needs_review').length;

      const avgWpm =
        wpms.length > 0 ? Math.round(wpms.reduce((acc, v) => acc + v, 0) / wpms.length) : 0;
      const avgConfidence =
        confidences.length > 0
          ? Math.round(confidences.reduce((acc, v) => acc + v, 0) / confidences.length)
          : 0;
      const overallScore = Math.max(0, Math.min(100, Math.round(scoreSum / entries.length)));
      const levelLabel = selectedLevelBand === 'ALL' ? 'A1–C2' : selectedLevelBand.replace('_', '–');
      const catLabel = selectedCategory === 'All' ? 'Wszystkie' : selectedCategory;

      const newSession: ConversationSession = {
        id: `car-drive-${Date.now()}`,
        title: `Tryb Samochodowy (${levelLabel} · ${catLabel}) — ${entries.length} zwrotów`,
        category: 'Tryb Samochodowy',
        date: dateStr,
        durationMinutes: elapsedMin,
        examinerLevel: activeExaminerLevelRef.current,
        messages,
        mistakes,
        avgWpm,
        avgConfidence,
        fluencyMarkersDetected: [],
        overallScore,
        summary: `Trener Interaktywny: przećwiczono ${entries.length} zwrotów (${firstCount} w 1. próbie, ${synCount} synonimem, ${retryCount} po korekcie, ${reviewCount} do powtórki). Średnia pewność STT: ${avgConfidence}%.`,
        carDriveBreakdown: entries.map(e => ({ ...e }))
      };

      setLastSavedReportSession(newSession);
      onSaveDriveSessionReport?.(newSession);
    },
    [selectedLevelBand, selectedCategory, onSaveDriveSessionReport]
  );
  saveInteractiveDriveReportRef.current = saveInteractiveDriveReport;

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

        // If this phrase was already answered flawlessly on the 1st try (or heard in Radio) during this session, skip it!
        if (passedFirstTryRef.current.has(item.id) || radioListenedRef.current.has(item.id)) {
          idx += 1;
          continue;
        }

        // Atomically lock HUD card state to the exact phrase item that will now be spoken
        setActiveHudEntry(currentEntry);
        setQueue([...workingQueue]);
        setCurrentIndex(idx);
        setSpokenTranscript('');
        setMatchedCurrent(false);
        setMatchScorePct(0);
        setRepeatAttemptNum(0);
        setShowFirstWordHintOnHud(false);
        setSynonymNote(null);
        setSpokenMemoryCueBanner('');
        setCockpitStatusBanner('');
        stopMic();

        // STEP 1: Lektor PL speaks the Polish phrase prompt (personalized intros or pure phrase)
        setStage('speaking_pl');
        setActiveEnRepeatStep(null);
        const isRadioModeNow = driveTrainingModeRef.current === 'radio';
        const radioCfgNow = radioPersonalizationRef.current;
        const cleanTransForTts = formatPolishTranslationForSpeech(item.translation);
        const promptPl = buildPersonalizedPolishPrompt(
          cleanTransForTts,
          idx,
          currentEntry.isRecallRetry,
          driveTrainingModeRef.current,
          radioCfgNow
        );

        // When asking the question, display ONLY the Polish phrase (🇵🇱) in full across Virtual Cockpit lines
        syncSingleLangVirtualCockpit({
          lang: 'PL',
          rawText: item.translation,
          statusHint: isRadioModeNow ? 'Przetłumacz w myślach' : 'Odpowiedz po angielsku',
          isPlaying: true,
          trackIndex: idx + 1,
          totalTracks: workingQueue.length
        });

        setCurrentlySpokenLine({ lang: 'PL', text: promptPl });
        await speakPolishDriverLine(promptPl, preferences);
        if (!isCurrentRun()) break;

        // Check if driver pressed Skip (>>|) or Repeat (|<<) on steering wheel while Polish prompt was speaking
        if (pendingManualCommandRef.current === 'skip') {
          pendingManualCommandRef.current = null;
          setCurrentlySpokenLine(null);
          idx += 1;
          continue;
        }
        if (pendingManualCommandRef.current === 'repeat') {
          pendingManualCommandRef.current = null;
          setCurrentlySpokenLine(null);
          continue;
        }

        while (isPausedRef.current && isCurrentRun()) {
          await new Promise(r => setTimeout(r, 250));
        }
        if (!isCurrentRun()) break;

        // ====================================================================
        // BRANCH A: „RADIO W TRASIE” (Lektor PL -> Pauza w myślach -> 1x/2x/3x Lektor EN)
        // ====================================================================
        if (driveTrainingModeRef.current === 'radio') {
          setCurrentlySpokenLine(null);
          setStage('thinking_pause');
          const effectivePauseSec = computeEffectiveThinkingPauseSec(
            radioPersonalizationRef.current.thinkingPauseSec,
            item.phrase
          );

          // Wall-clock countdown driven by Web Worker timer so turning off/locking the phone screen never slows down or stalls the thinking pause
          let pauseRemainingMs = effectivePauseSec * 1000;
          let lastPauseTick = Date.now();

          while (pauseRemainingMs > 0 && isCurrentRun()) {
            if (
              pendingManualCommandRef.current === 'skip' ||
              pendingManualCommandRef.current === 'repeat'
            ) {
              break;
            }
            while (isPausedRef.current && isCurrentRun()) {
              await backgroundSafeSleep(150);
              lastPauseTick = Date.now();
            }
            const secLeft = Math.max(1, Math.ceil(pauseRemainingMs / 1000));
            setCountdownSec(secLeft);
            const targetRepeatsNow = radioPersonalizationRef.current.enRepeatCount;
            setCockpitStatusBanner(
              isEn
                ? `🧠 Translate in your head... (${secLeft}s / ${effectivePauseSec}s) — Lektor EN (${targetRepeatsNow}x) in a moment`
                : `🧠 Przetłumacz zwrot w myślach... (${secLeft} s / ${effectivePauseSec} s) — za chwilę Lektor EN (${targetRepeatsNow}x)`
            );

            await backgroundSafeSleep(100);
            const now = Date.now();
            pauseRemainingMs -= Math.max(100, now - lastPauseTick);
            lastPauseTick = now;
          }

          if (!isCurrentRun()) break;

          if (pendingManualCommandRef.current === 'skip') {
            pendingManualCommandRef.current = null;
            idx += 1;
            continue;
          }
          if (pendingManualCommandRef.current === 'repeat') {
            pendingManualCommandRef.current = null;
            continue;
          }

          // Optional subtle chime before English answer
          if (radioPersonalizationRef.current.chimeBeforeEn) {
            playAppFeedbackSound('prompt', true);
            await backgroundSafeSleep(180);
            if (!isCurrentRun()) break;
          }

          // Play English response 1x, 2x, or 3x according to personalized setting & speed
          setStage('speaking_en');
          setCountdownSec(0);
          const totalEnRepeats = radioPersonalizationRef.current.enRepeatCount;
          let interruptedDuringEnRepeats = false;

          // Now that Lektor EN speaks the answer in Radio mode, display ONLY the full US English phrase (🇺🇸)
          syncSingleLangVirtualCockpit({
            lang: 'US',
            rawText: item.phrase,
            statusHint: 'Odpowiedź Lektora EN',
            isPlaying: true,
            trackIndex: idx + 1,
            totalTracks: workingQueue.length
          });

          for (let rep = 1; rep <= totalEnRepeats; rep++) {
            if (!isCurrentRun()) break;
            while (isPausedRef.current && isCurrentRun()) {
              await backgroundSafeSleep(200);
            }
            if (!isCurrentRun()) break;

            const primarySingleSpeed = radioPersonalizationRef.current.enSingleSpeed || 1.0;
            const useSlowerSecond =
              rep === 2 &&
              totalEnRepeats >= 2 &&
              radioPersonalizationRef.current.secondRepeatSpeed === 'slower_085';
            const rateMultiplier = useSlowerSecond ? 0.85 : primarySingleSpeed;
            const speedTag =
              totalEnRepeats === 1
                ? `1x EN (${rateMultiplier}x)`
                : `${rep}/${totalEnRepeats} EN (${useSlowerSecond ? '0.85x WOLNIEJ' : `${rateMultiplier}x`})`;

            setActiveEnRepeatStep({ current: rep, total: totalEnRepeats });
            setCockpitStatusBanner(
              totalEnRepeats === 1
                ? `🔊 Odpowiedź Lektora EN (1x · ${rateMultiplier}x): „${item.phrase}”`
                : `🔊 Odpowiedź Lektora EN (${rep}/${totalEnRepeats} · ${useSlowerSecond ? '0.85x wolniej' : `${rateMultiplier}x`}): „${item.phrase}”`
            );

            setCurrentlySpokenLine({
              lang: 'EN',
              text: item.phrase,
              speedLabel: speedTag
            });
            await speakEnglishDriverModel(item.phrase, preferences, rateMultiplier);
            if (!isCurrentRun()) break;
            setCurrentlySpokenLine(null);

            if (
              pendingManualCommandRef.current === 'skip' ||
              pendingManualCommandRef.current === 'repeat'
            ) {
              interruptedDuringEnRepeats = true;
              break;
            }

            if (rep < totalEnRepeats) {
              await backgroundSafeSleep(520);
              if (!isCurrentRun()) break;
              if (
                pendingManualCommandRef.current === 'skip' ||
                pendingManualCommandRef.current === 'repeat'
              ) {
                interruptedDuringEnRepeats = true;
                break;
              }
            }
          }

          setActiveEnRepeatStep(null);
          if (!isCurrentRun()) break;

          if (pendingManualCommandRef.current === 'repeat') {
            pendingManualCommandRef.current = null;
            continue;
          }
          if (pendingManualCommandRef.current === 'skip') {
            pendingManualCommandRef.current = null;
            idx += 1;
            continue;
          }
          if (interruptedDuringEnRepeats) {
            continue;
          }

          // Quick Win #1: Record passive Radio exposure ONLY (never advance SRS intervals or mark as Mastered!)
          onPassiveExposure?.(item.id, item.phrase);
          markCarPhraseSeen(item.id, 'radio');
          radioListenedRef.current.add(item.id);
          setRadioListenedIds(Array.from(radioListenedRef.current));
          pendingManualCommandRef.current = null;

          const gapMs = radioPersonalizationRef.current.betweenPhrasesGapMs || 1000;
          await backgroundSafeSleep(gapMs);
          if (!isCurrentRun()) break;
          idx += 1;
          continue;
        }

        // ====================================================================
        // BRANCH B: INTERACTIVE HANDS-FREE COACH (Microphone + 3x Correction Loop)
        // ====================================================================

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

        // STEP 3A: Driver answered CORRECTLY (or via valid semantic synonym) on the first try!
        // -> Immediately mark phrase as "Już umiem" (status: 'Mastered') and remove any remaining occurrences from the session queue!
        if (effectiveResult.passed) {
          onPracticePhraseSuccess?.(item.id, item.phrase);
          onUpdatePhraseStatus?.(item.id, 'Mastered');
          markCarPhraseSeen(item.id, 'interactive');
          passedFirstTryRef.current.add(item.id);
          setPassedFirstTryIds(Array.from(passedFirstTryRef.current));

          upsertDriveReportItem({
            phraseId: item.id,
            phrase: item.phrase,
            translation: item.translation,
            level: item.level,
            category: item.category,
            outcome: effectiveResult.isSynonymMatch ? 'synonym' : 'first_try',
            bestScorePct: effectiveResult.scorePct,
            bestTranscript: effectiveResult.transcript,
            wpm: effectiveResult.transcript
              ? calculateSpeakingRate(effectiveResult.transcript, effectiveResult.speakingDurationMs)
              : undefined,
            speechConfidence: effectiveResult.speechConfidence,
            attempts: [
              {
                attemptNumber: 1,
                stage: 'initial',
                transcript: effectiveResult.transcript,
                scorePct: effectiveResult.scorePct,
                passed: true,
                hadSpeech: effectiveResult.hadSpeech,
                isSynonymMatch: effectiveResult.isSynonymMatch,
                synonymPraisePl: effectiveResult.synonymPraisePl
              }
            ]
          });

          // Remove any subsequent occurrences of this phrase from workingQueue so the session never returns to it
          const normCompleted = item.phrase.trim().toLowerCase();
          for (let k = workingQueue.length - 1; k > idx; k--) {
            if (
              workingQueue[k].item.id === item.id ||
              workingQueue[k].item.phrase.trim().toLowerCase() === normCompleted
            ) {
              workingQueue.splice(k, 1);
            }
          }
          setQueue([...workingQueue]);

          if (effectiveResult.isSynonymMatch) {
            setSynonymNote({
              spoken: effectiveResult.transcript,
              hintPl: effectiveResult.synonymPraisePl
            });
            syncSingleLangVirtualCockpit({
              lang: 'US',
              rawText: item.phrase,
              statusHint: 'Synonim OK · Ciekawostka',
              isPlaying: true,
              trackIndex: idx + 1,
              totalTracks: workingQueue.length
            });
            const synPraisePl = radioPersonalizationRef.current.extraIntrosEnabled
              ? 'Świetnie! Użyłeś poprawnego synonimu o tym samym znaczeniu. Posłuchaj jeszcze wariantu z fiszki jako ciekawostki.'
              : 'Świetny synonim! Wariant z fiszki to:';
            setCockpitStatusBanner(
              `✨ Zaliczone synonimem (${effectiveResult.scorePct}%): „${effectiveResult.transcript}” — ten sam sens! Wariant z fiszki jako ciekawostka:`
            );
            setStage('speaking_pl');
            setCurrentlySpokenLine({ lang: 'PL', text: synPraisePl });
            await speakPolishDriverLine(synPraisePl, preferences);
            if (!isCurrentRun()) break;
          } else {
            const praisePl = radioPersonalizationRef.current.extraIntrosEnabled
              ? pickFromBank(DRIVER_FIRST_TRY_OK_PL)
              : pickFromBank(DRIVER_SHORT_OK_MINIMAL_PL);
            setCockpitStatusBanner(
              `✅ ${praisePl.split('.')[0]} (${effectiveResult.scorePct}%) — oznaczono jako „Już umiem” ✓ (nie wracamy w tej sesji)`
            );
            setStage('speaking_pl');
            setCurrentlySpokenLine({ lang: 'PL', text: praisePl });
            await speakPolishDriverLine(praisePl, preferences);
            if (!isCurrentRun()) break;
          }

          if (pendingManualCommandRef.current === 'skip') {
            pendingManualCommandRef.current = null;
            setCurrentlySpokenLine(null);
            idx += 1;
            continue;
          }

          const singleSpeed = radioPersonalizationRef.current.enSingleSpeed || 1.0;
          setStage('speaking_en');
          setCurrentlySpokenLine({
            lang: 'EN',
            text: item.phrase,
            speedLabel: `${singleSpeed}x`
          });
          await speakEnglishDriverModel(item.phrase, preferences, singleSpeed);
          if (!isCurrentRun()) break;
          setCurrentlySpokenLine(null);
        } else {
          // STEP 3B: Driver answered INCORRECTLY or was silent -> 3-Attempt Correction Loop with 0.80x slowdown
          // Prefetch an AI memory anchor / Polish trap silently during retry 1 in case retry 2 is needed
          prefetchCarMemoryHook(item);

          const MAX_CAR_RETRIES = 3;
          let attempt = 1;
          let lastAttemptHadSpeech = effectiveResult.hadSpeech;
          let passedInRetry = false;
          let skippedDuringRetry = false;
          let capturedMemoryCuePl = '';
          const retryAttemptLogs: CarDriveAttemptReport[] = [
            {
              attemptNumber: 1,
              stage: 'initial',
              transcript: effectiveResult.transcript,
              scorePct: effectiveResult.scorePct,
              passed: false,
              hadSpeech: effectiveResult.hadSpeech
            }
          ];
          let bestRetryDurationMs = effectiveResult.speakingDurationMs || 0;
          let bestRetryConfidence = effectiveResult.speechConfidence;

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

            // Quick Win #3: Right after the 2nd failed attempt (entering slow 0.80x retry 2),
            // speak ONE crisp 4-6s Polish Memory Anchor / Polish Trap before playing 0.80x EN!
            if (attempt === 2) {
              const memoryCuePl = buildSpokenCarMemoryCuePl(
                item,
                carMemoryHookCacheRef.current[item.id]
              );
              capturedMemoryCuePl = memoryCuePl;
              setSpokenMemoryCueBanner(memoryCuePl);
              setCockpitStatusBanner(`🧠 Kotwica pamięciowa (przed wzorcem 0.80x): ${memoryCuePl}`);
              setStage('speaking_pl');
              setCurrentlySpokenLine({ lang: 'PL', text: memoryCuePl });
              await speakPolishDriverLine(memoryCuePl, preferences);
              if (!isCurrentRun()) break;

              if (pendingManualCommandRef.current === 'skip') {
                pendingManualCommandRef.current = null;
                skippedDuringRetry = true;
                break;
              }
            } else {
              setCockpitStatusBanner(
                attempt === 1
                  ? `🔄 Próba korekty 1/${MAX_CAR_RETRIES}: Posłuchaj wzorca EN i powtórz za lektorem`
                  : `🐢 Próba korekty ${attempt}/${MAX_CAR_RETRIES} (Tempo 0.8x): Posłuchaj wolniej i powtórz za mną`
              );

              setStage('speaking_pl');
              setCurrentlySpokenLine({ lang: 'PL', text: askRepeatPl });
              await speakPolishDriverLine(askRepeatPl, preferences);
              if (!isCurrentRun()) break;
            }

            if (pendingManualCommandRef.current === 'skip') {
              pendingManualCommandRef.current = null;
              skippedDuringRetry = true;
              break;
            }

            // Play the correct English phrase (0.95x on attempt 1, 0.80x on attempts 2 & 3)
            // User did not answer correctly -> display ONLY the full US English phrase (🇺🇸) for repetition!
            setStage('speaking_en');
            syncSingleLangVirtualCockpit({
              lang: 'US',
              rawText: item.phrase,
              statusHint: `Powtórz zwrot (${attempt}/${MAX_CAR_RETRIES})`,
              isPlaying: true,
              trackIndex: idx + 1,
              totalTracks: workingQueue.length
            });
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
            if (pendingManualCommandRef.current === 'repeat') {
              pendingManualCommandRef.current = null;
              continue;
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

            retryAttemptLogs.push({
              attemptNumber: retryAttemptLogs.length + 1,
              stage: 'retry',
              transcript: echoResult.transcript,
              scorePct: echoResult.scorePct,
              passed: echoResult.passed,
              hadSpeech: echoResult.hadSpeech,
              memoryCuePl: attempt === 2 ? capturedMemoryCuePl || undefined : undefined
            });
            if (echoResult.speakingDurationMs && echoResult.speakingDurationMs > bestRetryDurationMs) {
              bestRetryDurationMs = echoResult.speakingDurationMs;
            }
            if (
              typeof echoResult.speechConfidence === 'number' &&
              (bestRetryConfidence === undefined || echoResult.speechConfidence > bestRetryConfidence)
            ) {
              bestRetryConfidence = echoResult.speechConfidence;
            }

            if (echoResult.passed) {
              passedInRetry = true;
              onPracticePhraseSuccess?.(item.id, item.phrase);
              markCarPhraseSeen(item.id, 'interactive');
              passedAfterRetryRef.current.add(item.id);
              setPassedAfterRetryIds(Array.from(passedAfterRetryRef.current));

              const echoOkPl = radioPersonalizationRef.current.extraIntrosEnabled
                ? pickFromBank(DRIVER_ECHO_OK_PL)
                : pickFromBank(DRIVER_SHORT_OK_MINIMAL_PL);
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
              markCarPhraseSeen(item.id, 'interactive');
              needsReviewMapRef.current.set(item.id, item);
              setNeedsReviewPhrases(Array.from(needsReviewMapRef.current.values()));

              setCockpitStatusBanner(
                '⏭️ Po 3 próbach przechodzimy płynnie do kolejnego zwrotu na trasie.'
              );
              if (radioPersonalizationRef.current.extraIntrosEnabled) {
                const moveOnPl = pickFromBank(DRIVER_FINAL_MOVE_ON_PL);
                setStage('speaking_pl');
                setCurrentlySpokenLine({ lang: 'PL', text: moveOnPl });
                await speakPolishDriverLine(moveOnPl, preferences);
                if (!isCurrentRun()) break;
                setCurrentlySpokenLine(null);
              }
              break;
            }
          }

          if (retryAttemptLogs.some(a => a.hadSpeech || a.transcript) || !skippedDuringRetry) {
            const bestAttempt = retryAttemptLogs.reduce(
              (best, cur) => (cur.scorePct >= best.scorePct ? cur : best),
              retryAttemptLogs[0]
            );
            upsertDriveReportItem({
              phraseId: item.id,
              phrase: item.phrase,
              translation: item.translation,
              level: item.level,
              category: item.category,
              outcome: passedInRetry ? 'after_retry' : 'needs_review',
              bestScorePct: bestAttempt?.scorePct ?? 0,
              bestTranscript:
                bestAttempt?.transcript ||
                retryAttemptLogs.find(a => a.transcript)?.transcript ||
                '',
              wpm: bestAttempt?.transcript
                ? calculateSpeakingRate(bestAttempt.transcript, bestRetryDurationMs)
                : undefined,
              speechConfidence: bestRetryConfidence,
              attempts: retryAttemptLogs,
              memoryCuePl: capturedMemoryCuePl || undefined
            });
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

        if (pendingManualCommandRef.current === 'repeat') {
          pendingManualCommandRef.current = null;
          continue;
        }
        pendingManualCommandRef.current = null;
        await backgroundSafeSleep(480);
        if (!isCurrentRun()) break;
        idx += 1;
      }

      if (isCurrentRun()) {
        isRunningRef.current = false;
        stopVirtualCockpitTicker();
        stopMic();
        stopSilentMediaSessionCarrier();
        setCurrentlySpokenLine(null);
        setActiveHudEntry(null);
        setOledBlackoutActive(false);
        setStage('completed');
        releaseWakeLock();

        const elapsedMin = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 60000));
        onFinishDriveSession?.(elapsedMin);
        saveInteractiveDriveReport(elapsedMin);

        const firstTryTotal = passedFirstTryRef.current.size;
        const retryTotal = passedAfterRetryRef.current.size;
        const radioTotal = radioListenedRef.current.size;
        const reviewTotal = needsReviewMapRef.current.size;
        const totalPracticed = firstTryTotal + retryTotal + reviewTotal + radioTotal;

        await playSpokenDriveSummary(
          totalPracticed,
          firstTryTotal,
          retryTotal,
          reviewTotal,
          radioTotal
        );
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
      prefetchCarMemoryHook,
      onUpdatePhraseStatus,
      onPracticePhraseSuccess,
      onPassiveExposure,
      onFinishDriveSession,
      saveInteractiveDriveReport,
      upsertDriveReportItem,
      stopVirtualCockpitTicker,
      stopMic,
      stopSilentMediaSessionCarrier,
      syncSingleLangVirtualCockpit,
      releaseWakeLock,
      playSpokenDriveSummary
    ]
  );

  const handleStartDrive = useCallback(
    (customPhrases?: PhraseItem[], forcedMode?: DriveTrainingMode) => {
      if (forcedMode) {
        setDriveTrainingMode(forcedMode);
        driveTrainingModeRef.current = forcedMode;
      }
      stopAllCarAudio();
      const freshQueue = buildDriveQueue(customPhrases, forcedMode);
      if (freshQueue.length === 0) return;

      lastSessionIdsRef.current = new Set(freshQueue.map(entry => entry.item.id));
      driveReportEntriesRef.current = [];
      sessionSavedForRunRef.current = false;
      setLastSavedReportSession(null);
      recallCountMapRef.current = {};
      passedFirstTryRef.current = new Set();
      passedAfterRetryRef.current = new Set();
      radioListenedRef.current = new Set();
      needsReviewMapRef.current = new Map();
      setPassedFirstTryIds([]);
      setPassedAfterRetryIds([]);
      setRadioListenedIds([]);
      setNeedsReviewPhrases([]);
      setSynonymNote(null);
      setSpokenMemoryCueBanner('');

      setQueue(freshQueue);
      setActiveHudEntry(freshQueue[0]);
      setCurrentIndex(0);
      setIsPaused(false);
      isPausedRef.current = false;
      startTimeRef.current = Date.now();

      // Always acquire WakeLock so Android OS never suspends CPU/WebView/Mic,
      // and if "Wyłącz podświetlanie ekranu: WŁ." is active, immediately engage pure black OLED zero-backlight screen!
      setOledBlackoutActive(Boolean(radioPersonalizationRef.current.disableScreenBacklight));
      void acquireWakeLock();
      startSilentMediaSessionCarrier();
      void runCarDriveLoop(freshQueue);
    },
    [
      stopAllCarAudio,
      buildDriveQueue,
      acquireWakeLock,
      startSilentMediaSessionCarrier,
      runCarDriveLoop
    ]
  );

  const handleFinishDriveEarlyAndSummarize = useCallback(async () => {
    stopAllCarAudio();
    setOledBlackoutActive(false);
    releaseWakeLock();
    setActiveHudEntry(null);
    setStage('completed');

    const elapsedMin = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 60000));
    onFinishDriveSession?.(elapsedMin);
    saveInteractiveDriveReport(elapsedMin);

    const firstTryTotal = passedFirstTryRef.current.size;
    const retryTotal = passedAfterRetryRef.current.size;
    const radioTotal = radioListenedRef.current.size;
    const reviewTotal = needsReviewMapRef.current.size;
    const totalPracticed = Math.max(
      currentIndex,
      firstTryTotal + retryTotal + reviewTotal + radioTotal
    );

    await playSpokenDriveSummary(
      totalPracticed,
      firstTryTotal,
      retryTotal,
      reviewTotal,
      radioTotal
    );
  }, [
    stopAllCarAudio,
    releaseWakeLock,
    onFinishDriveSession,
    saveInteractiveDriveReport,
    currentIndex,
    playSpokenDriveSummary
  ]);

  const flashSteeringWheelCommandBanner = useCallback((label: string) => {
    setLastSteeringWheelCmdBanner(label);
    if (steeringBannerTimeoutRef.current) {
      clearTimeout(steeringBannerTimeoutRef.current);
    }
    steeringBannerTimeoutRef.current = setTimeout(() => {
      setLastSteeringWheelCmdBanner('');
    }, 3400);
  }, []);

  const handleTogglePause = useCallback(() => {
    const next = !isPausedRef.current;
    setIsPaused(next);
    isPausedRef.current = next;
    const activeItem = (activeHudEntry ?? queue[currentIndex])?.item;
    if (activeItem) {
      syncAudiMib3MediaSession({
        title: next ? `⏸️ [PAUZA] ${activeItem.translation}` : `🇵🇱 ${activeItem.translation}`,
        subtitle: `🇬🇧 ${activeItem.phrase}`,
        isPlaying: !next,
        trackIndex: currentIndex + 1,
        totalTracks: Math.max(1, queue.length)
      });
    }
    if (next) {
      stopSpeaking();
      stopMic();
      stopSilentMediaSessionCarrier();
    } else {
      startSilentMediaSessionCarrier();
    }
  }, [
    activeHudEntry,
    queue,
    currentIndex,
    syncAudiMib3MediaSession,
    stopMic,
    stopSilentMediaSessionCarrier,
    startSilentMediaSessionCarrier
  ]);

  const handleCockpitSkip = useCallback(() => {
    if (!isRunningRef.current) return;
    pendingManualCommandRef.current = 'skip';
    if (stageRef.current === 'user_turn' || stageRef.current === 'echo_turn') {
      manualActionTriggerRef.current?.('skip');
    } else {
      stopSpeaking();
    }
  }, []);

  const handleCockpitRepeatCurrent = useCallback(() => {
    if (!isRunningRef.current) return;
    pendingManualCommandRef.current = 'repeat';
    if (stageRef.current === 'user_turn' || stageRef.current === 'echo_turn') {
      manualActionTriggerRef.current?.('repeat');
    } else {
      stopSpeaking();
    }
  }, []);

  // Register Android Auto (CarMediaBrowserService), Audi A4 B9.5 MIB3 steering wheel buttons (>>|, |<<, Play/Pause), and Web MediaSession handlers
  useEffect(() => {
    const handleCarMediaCommand = (cmd: string) => {
      if (cmd === 'next') {
        flashSteeringWheelCommandBanner('🎛️ Kierownica Audi MIB3 (>>|): Następny zwrot');
        handleCockpitSkip();
      } else if (cmd === 'prev') {
        flashSteeringWheelCommandBanner('🎛️ Kierownica Audi MIB3 (|<<): Powtórz bieżący zwrot');
        handleCockpitRepeatCurrent();
      } else if (cmd === 'play_pause') {
        if (!isRunningRef.current && stageRef.current === 'setup') {
          flashSteeringWheelCommandBanner('🎛️ Audi MIB3 (Play): Start trasy');
          handleStartDrive();
        } else {
          flashSteeringWheelCommandBanner(
            isPausedRef.current
              ? '🎛️ Kierownica Audi MIB3: Wznowiono trasę'
              : '🎛️ Kierownica Audi MIB3: Wstrzymano trasę (Pauza)'
          );
          handleTogglePause();
        }
      } else if (cmd === 'play') {
        if (!isRunningRef.current && stageRef.current === 'setup') {
          handleStartDrive();
        } else if (isPausedRef.current) {
          handleTogglePause();
        }
      } else if (cmd === 'pause') {
        if (isRunningRef.current && !isPausedRef.current) {
          handleTogglePause();
        }
      } else if (cmd === 'start_radio') {
        flashSteeringWheelCommandBanner('📻 Android Auto (Audi MIB3): „Radio w trasie”');
        setDriveTrainingMode('radio');
        driveTrainingModeRef.current = 'radio';
        if (!isRunningRef.current) {
          handleStartDrive(undefined, 'radio');
        }
      } else if (cmd === 'start_interactive') {
        flashSteeringWheelCommandBanner('🎙️ Android Auto (Audi MIB3): Trener Interaktywny');
        setDriveTrainingMode('interactive');
        driveTrainingModeRef.current = 'interactive';
        if (!isRunningRef.current) {
          handleStartDrive(undefined, 'interactive');
        }
      }
    };

    const onCustomCarEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ command?: string }>).detail;
      if (detail?.command) {
        handleCarMediaCommand(detail.command);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'MediaTrackNext') {
        e.preventDefault();
        handleCarMediaCommand('next');
      } else if (e.key === 'MediaTrackPrevious') {
        e.preventDefault();
        handleCarMediaCommand('prev');
      } else if (e.key === 'MediaPlayPause') {
        e.preventDefault();
        handleCarMediaCommand('play_pause');
      }
    };

    window.addEventListener('fluent-buddy-car-media-command', onCustomCarEvent);
    window.addEventListener('keydown', onKeyDown);

    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && navigator.mediaSession) {
        navigator.mediaSession.setActionHandler('nexttrack', () => handleCarMediaCommand('next'));
        navigator.mediaSession.setActionHandler('previoustrack', () => handleCarMediaCommand('prev'));
        navigator.mediaSession.setActionHandler('seekforward', () => handleCarMediaCommand('next'));
        navigator.mediaSession.setActionHandler('seekbackward', () => handleCarMediaCommand('prev'));
        navigator.mediaSession.setActionHandler('play', () => handleCarMediaCommand('play'));
        navigator.mediaSession.setActionHandler('pause', () => handleCarMediaCommand('pause'));
      }
    } catch {}

    return () => {
      window.removeEventListener('fluent-buddy-car-media-command', onCustomCarEvent);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    flashSteeringWheelCommandBanner,
    handleCockpitSkip,
    handleCockpitRepeatCurrent,
    handleTogglePause,
    handleStartDrive
  ]);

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
      <div className="min-h-[calc(100vh-56px)] bg-slate-950 text-white pb-24 px-3 sm:px-6 pt-3 flex flex-col justify-between select-none relative">
        {/* Full-Screen OLED Zero-Backlight Overlay (activates automatically when "Wyłącz podświetlanie ekranu: WŁ." is enabled) */}
        {oledBlackoutActive && (
          <div
            onDoubleClick={() => {
              setOledBlackoutActive(false);
              try {
                window.AndroidNativeApp?.setScreenBacklightDimmed?.(false);
              } catch {}
            }}
            className="fixed inset-0 z-50 bg-black text-neutral-700 flex flex-col items-center justify-center p-6 text-center select-none"
          >
            <div className="max-w-md space-y-4">
              <div className="text-[11px] font-black uppercase tracking-widest text-neutral-700">
                🌑 PODŚWIETLENIE EKRANU WYŁĄCZONE (TRYB KIESZENIOWY OLED 0% JASNOŚCI)
              </div>
              <div className="text-xs font-bold text-neutral-700 leading-relaxed">
                Sesja działa nieprzerwanie ({currentIndex + 1} / {queue.length}) z aktywnym blokowaniem uśpienia procesora (WakeLock + Web Worker + Audio Carrier). Ekran AMOLED emituje 0% światła i jest odporny na przypadkowe dotknięcia w kieszeni.
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setOledBlackoutActive(false);
                    try {
                      window.AndroidNativeApp?.setScreenBacklightDimmed?.(false);
                    } catch {}
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-neutral-800 bg-neutral-950/60 text-xs font-extrabold text-neutral-500 hover:text-neutral-300 cursor-pointer"
                >
                  ☀️ Włącz podświetlenie ekranu (lub stuknij 2x w ekran)
                </button>
              </div>
            </div>
          </div>
        )}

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

            {/* Active Automotive Safety Badges & Live Mode Switch */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Live Mode Toggle inside Cockpit: Interactive vs Radio w trasie */}
              <div className="inline-flex rounded-xl bg-slate-950 border border-slate-700 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setDriveTrainingMode('interactive');
                    driveTrainingModeRef.current = 'interactive';
                    flashSteeringWheelCommandBanner('🎙️ Przełączono na: Trener Interaktywny (Mikrofon)');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center gap-1 ${
                    driveTrainingMode === 'interactive'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Mic className="w-3 h-3" />
                  <span>INTERAKTYWNY</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDriveTrainingMode('radio');
                    driveTrainingModeRef.current = 'radio';
                    if (stage === 'user_turn' || stage === 'echo_turn') {
                      stopMic();
                      manualActionTriggerRef.current?.('repeat');
                    }
                    flashSteeringWheelCommandBanner('📻 Przełączono na: „Radio w trasie” (PL ➔ 3s ➔ 1x EN)');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center gap-1 ${
                    driveTrainingMode === 'radio'
                      ? 'bg-teal-400 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  <span>RADIO 3s</span>
                </button>
              </div>

              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-950/90 border border-indigo-500/40 text-indigo-200">
                <Car className="w-3.5 h-3.5 text-amber-300" />
                <span>AUDI A4 B9.5 MIB3 · AA / AVRCP</span>
              </span>

              <button
                type="button"
                onClick={() =>
                  handleToggleDisableScreenBacklight(!radioPersonalization.disableScreenBacklight)
                }
                title="Kliknij, aby włączyć lub wyłączyć podświetlanie ekranu telefonu podczas sesji"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all ${
                  radioPersonalization.disableScreenBacklight
                    ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                    : wakeLockActive
                    ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {radioPersonalization.disableScreenBacklight
                    ? '🌑 PODŚWIETLANIE: WYŁ. (DZIAŁA W TLE)'
                    : '☀️ PODŚWIETLANIE: WŁ. (NIE WYGASA)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleToggleDisableScreenBacklight(true);
                  setOledBlackoutActive(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                <span>🌑 Wygaś ekran teraz</span>
              </button>

              {bluetoothCompensation && driveTrainingMode === 'interactive' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-950/80 border border-sky-500/40 text-sky-300">
                  <Bluetooth className="w-3.5 h-3.5" />
                  <span>BT +450ms</span>
                </span>
              )}

              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-black bg-slate-800 border border-slate-700 text-white tabular-nums">
                {currentIndex + 1} / {queue.length}
              </span>
            </div>
          </div>

          {/* Audi A4 B9.5 Steering Wheel Command Live Confirmation Toast */}
          {lastSteeringWheelCmdBanner && (
            <div className="rounded-xl bg-amber-500/20 border border-amber-400/70 px-3.5 py-2 text-xs sm:text-sm font-black text-amber-200 flex items-center justify-center gap-2 shadow-md">
              <span>{lastSteeringWheelCmdBanner}</span>
            </div>
          )}

          {/* Route Progress Bar */}
          <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-amber-500 via-teal-400 to-emerald-400 transition-all duration-500"
              style={{
                width: `${Math.min(100, Math.round(((currentIndex + 1) / Math.max(1, queue.length)) * 100))}%`
              }}
            />
          </div>

          {/* Live Personalization Quick-Bar inside Active Cockpit (1-tap adjustments during drive) */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-slate-800 rounded-2xl px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 mr-0.5 flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Egzaminator:</span>
              </span>
              {(
                [
                  { id: 'low' as ExaminerLevel, label: 'Łagodny' },
                  { id: 'medium' as ExaminerLevel, label: 'Standard' },
                  { id: 'high' as ExaminerLevel, label: 'Surowy' }
                ]
              ).map(ex => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => handleSelectDriverExaminerLevel(ex.id)}
                  className={`px-2 py-1 rounded-lg font-black text-[11px] transition-all cursor-pointer ${
                    activeExaminerLevel === ex.id
                      ? ex.id === 'low'
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : ex.id === 'high'
                        ? 'bg-rose-500 text-white shadow'
                        : 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {ex.label} (≥{resolvedExaminerThresholds[ex.id].greenMin}%)
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-teal-300 mr-1">
                📻 Lektor EN:
              </span>
              {([1, 2, 3] as RadioEnRepeatCount[]).map(cnt => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => updateRadioPersonalization({ enRepeatCount: cnt })}
                  className={`px-2.5 py-1 rounded-lg font-black text-[11px] transition-all cursor-pointer ${
                    radioPersonalization.enRepeatCount === cnt
                      ? 'bg-teal-400 text-slate-950 shadow'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {cnt}x
                </button>
              ))}
              {radioPersonalization.enRepeatCount === 1 && (
                <div className="inline-flex items-center gap-1 ml-1">
                  <span className="text-[10px] font-bold text-slate-400">Tempo:</span>
                  {([0.8, 0.85, 1.0, 1.15] as RadioEnSingleSpeed[]).map(spd => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => updateRadioPersonalization({ enSingleSpeed: spd })}
                      className={`px-2 py-1 rounded-lg font-black text-[11px] border transition-all cursor-pointer ${
                        (radioPersonalization.enSingleSpeed || 1.0) === spd
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              )}
              {radioPersonalization.enRepeatCount >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    updateRadioPersonalization({
                      secondRepeatSpeed:
                        radioPersonalization.secondRepeatSpeed === 'slower_085'
                          ? 'normal'
                          : 'slower_085'
                    })
                  }
                  className={`px-2 py-1 rounded-lg font-bold text-[11px] border transition-all cursor-pointer ${
                    radioPersonalization.secondRepeatSpeed === 'slower_085'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  {radioPersonalization.secondRepeatSpeed === 'slower_085'
                    ? '2. raz: 0.85x wolniej'
                    : '2. raz: 1.0x'}
                </button>
              )}
            </div>

            {driveTrainingMode === 'radio' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-300 mr-0.5">
                  ⏱️ Czas pauzy na przetłumaczenie w myślach:
                </span>
                {([2, 3, 4, 5, 7, 'auto'] as RadioThinkingPauseOption[]).map(pOpt => (
                  <button
                    key={String(pOpt)}
                    type="button"
                    onClick={() => updateRadioPersonalization({ thinkingPauseSec: pOpt })}
                    className={`px-2 py-1 rounded-lg font-black text-[11px] transition-all cursor-pointer ${
                      radioPersonalization.thinkingPauseSec === pOpt
                        ? 'bg-indigo-500 text-white shadow'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {pOpt === 'auto' ? 'Auto' : `${pOpt}s`}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-300 mr-0.5">
                  ⏱️ Czas na odpowiedź:
                </span>
                {([6, 8, 10] as const).map(sec => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setResponseWindowSec(sec)}
                    className={`px-2.5 py-1 rounded-lg font-black text-[11px] transition-all cursor-pointer ${
                      responseWindowSec === sec
                        ? 'bg-indigo-500 text-white shadow'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                updateRadioPersonalization({
                  extraIntrosEnabled: !radioPersonalization.extraIntrosEnabled
                })
              }
              className={`px-2.5 py-1 rounded-lg font-black text-[11px] border transition-all cursor-pointer ${
                radioPersonalization.extraIntrosEnabled
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-slate-800 border-slate-700 text-amber-300'
              }`}
            >
              {radioPersonalization.extraIntrosEnabled
                ? '🗣️ Wstępy PL: WŁ. („Jak powiesz...”)'
                : '⚡ Wstępy PL: WYŁ. (Tylko zwrot)'}
            </button>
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
                : stage === 'thinking_pause'
                ? 'bg-slate-900/95 border-teal-400/90 shadow-teal-500/15'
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
                    : stage === 'thinking_pause'
                    ? 'bg-teal-500/25 border-teal-400 text-teal-200 animate-pulse'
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
                    <span>
                      {driveTrainingMode === 'radio'
                        ? '1. RADIO W TRASIE: LEKTOR PL CZYTA ZWROT'
                        : '1. LEKTOR PL PODAJE ZWROT'}
                    </span>
                  </>
                )}
                {stage === 'thinking_pause' && (
                  <>
                    <Radio className="w-4 h-4" />
                    <span>
                      2. PRZETŁUMACZ W MYŚLACH ({countdownSec} s /{' '}
                      {computeEffectiveThinkingPauseSec(
                        radioPersonalization.thinkingPauseSec,
                        currentPhrase.phrase
                      )}{' '}
                      s)
                    </span>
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
                      {driveTrainingMode === 'radio'
                        ? activeEnRepeatStep && activeEnRepeatStep.total > 1
                          ? `3. ODPOWIEDŹ LEKTORA EN (${activeEnRepeatStep.current}/${activeEnRepeatStep.total})`
                          : `3. ODPOWIEDŹ LEKTORA EN (${radioPersonalization.enRepeatCount}x)`
                        : repeatAttemptNum >= 2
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
                {driveTrainingMode === 'radio' && (
                  <span className="px-3 py-1 rounded-xl bg-teal-500/20 border border-teal-400/50 text-teal-200 text-xs font-black">
                    📻 RADIO ({radioPersonalization.thinkingPauseSec === 'auto' ? 'Auto' : `${radioPersonalization.thinkingPauseSec}s`} · {radioPersonalization.enRepeatCount}x EN)
                  </span>
                )}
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
                        <span>
                          {synonymNote
                            ? `SYNONIM ZALICZONY (${matchScorePct}%) · WARIANT Z FISZKI:`
                            : `POPRAWNIE WYTWORZONY ZWROT EN (${matchScorePct}%):`}
                        </span>
                      </>
                    ) : (
                      <span>
                        WZORZEC ANGIELSKI{' '}
                        {driveTrainingMode === 'radio' && activeEnRepeatStep
                          ? `(${activeEnRepeatStep.current}/${activeEnRepeatStep.total})`
                          : repeatAttemptNum >= 2
                          ? '(TEMPO 0.80x)'
                          : ''}
                        :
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
                  {synonymNote && (
                    <div className="text-xs font-bold text-emerald-100/90 pt-1">
                      Powiedziałeś: „{synonymNote.spoken}”
                      {synonymNote.hintPl ? ` · ${synonymNote.hintPl}` : ''}
                    </div>
                  )}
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
              ) : stage === 'thinking_pause' ? (
                <div className="space-y-1.5 py-1">
                  <div className="text-lg sm:text-2xl font-black text-teal-300 tabular-nums">
                    🧠 Przetłumacz w myślach... ({countdownSec} s)
                  </div>
                  <div className="text-xs text-slate-400">
                    Za chwilę Lektor EN odtworzy poprawną odpowiedź ({radioPersonalization.enRepeatCount}x)
                  </div>
                </div>
              ) : (
                <div className="space-y-1 py-1">
                  <div className="text-base sm:text-lg font-extrabold text-amber-300">
                    {isListeningTurn
                      ? `🎙️ Mów teraz po angielsku... (${countdownSec}s)`
                      : '⏳ Słuchaj lektora PL...'}
                  </div>
                  {voiceCommandsEnabled && driveTrainingMode === 'interactive' && (
                    <div className="text-xs text-slate-400">
                      Komendy głosowe: powiedz{' '}
                      <span className="text-slate-200 font-bold">„Podpowiedź”</span>,{' '}
                      <span className="text-slate-200 font-bold">„Powtórz”</span>,{' '}
                      <span className="text-slate-200 font-bold">„Dalej”</span> lub{' '}
                      <span className="text-slate-200 font-bold">„Pauza”</span>
                    </div>
                  )}
                  {driveTrainingMode === 'radio' && (
                    <div className="text-xs text-slate-400">
                      Sterowanie z kierownicy Audi MIB3:{' '}
                      <span className="text-slate-200 font-bold">&gt;&gt;| Dalej</span> ·{' '}
                      <span className="text-slate-200 font-bold">|&lt;&lt; Powtórz</span> ·{' '}
                      <span className="text-slate-200 font-bold">Play/Pauza</span>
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

              {spokenMemoryCueBanner && (
                <div className="rounded-xl bg-indigo-950/90 border border-indigo-400/50 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-indigo-100 flex items-start gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>{spokenMemoryCueBanner}</span>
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

          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            {/* Button 1: Repeat (|<< on Audi A4 B9.5 Steering Wheel) */}
            <button
              type="button"
              onClick={handleCockpitRepeatCurrent}
              className="min-h-[78px] rounded-2xl bg-slate-900 hover:bg-slate-800 border-2 border-teal-500/50 text-teal-200 font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <RotateCcw className="w-6 h-6 text-teal-400" />
              <span>POWTÓRZ</span>
              <span className="text-[10px] font-bold text-teal-300/80">|&lt;&lt; Kierownica</span>
            </button>

            {/* Button 2: Hint / Slow 0.8x Model */}
            <button
              type="button"
              onClick={handleCockpitHintOrSlowModel}
              className="min-h-[78px] rounded-2xl bg-slate-900 hover:bg-slate-800 border-2 border-amber-500/50 text-amber-200 font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Lightbulb className="w-6 h-6 text-amber-400" />
              <span>PODPOWIEDŹ</span>
              <span className="text-[10px] font-bold text-amber-300/80">1. słowo / 0.8x</span>
            </button>

            {/* Button 3: Pause / Resume */}
            <button
              type="button"
              onClick={handleTogglePause}
              className={`min-h-[78px] rounded-2xl border-2 font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer ${
                isPaused
                  ? 'bg-emerald-600 border-emerald-400 text-white shadow-lg shadow-emerald-600/30'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-white'
              }`}
            >
              {isPaused ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}
              <span>{isPaused ? 'WZNÓW' : 'PAUZA'}</span>
              <span className="text-[10px] font-bold opacity-75">
                {isPaused ? 'Kontynuuj' : 'Play/Pauza'}
              </span>
            </button>

            {/* Button 4: Next / Skip (>>| on Audi A4 B9.5 Steering Wheel) */}
            <button
              type="button"
              onClick={handleCockpitSkip}
              className="min-h-[78px] rounded-2xl bg-slate-900 hover:bg-slate-800 border-2 border-indigo-500/50 text-indigo-200 font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-1.5 px-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <SkipForward className="w-6 h-6 text-indigo-400" />
              <span>DALEJ</span>
              <span className="text-[10px] font-bold text-indigo-300/80">&gt;&gt;| Kierownica</span>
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
    const radioTotal = radioListenedIds.length;
    const reviewTotal = needsReviewPhrases.length;
    const totalPracticed = firstTryTotal + retryTotal + reviewTotal + radioTotal;
    const radioPhrasesToTest =
      radioTotal > 0 ? phrases.filter(p => radioListenedIds.includes(p.id)) : [];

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

            {/* Large Summary Metric Cards (separating active Trener mastery from passive Radio exposure) */}
            <div className={`grid grid-cols-2 ${radioTotal > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3 pt-2`}>
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {totalPracticed}
                </div>
                <div className="text-xs font-bold text-slate-400 mt-1">Łącznie w trasie</div>
              </div>
              <div className="rounded-2xl bg-emerald-950/60 border border-emerald-500/40 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-emerald-300 tabular-nums">
                  {firstTryTotal}
                </div>
                <div className="text-xs font-bold text-emerald-200/80 mt-1">
                  Trener: 1. próba („Już umiem” ✓)
                </div>
              </div>
              <div className="rounded-2xl bg-teal-950/60 border border-teal-500/40 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-teal-300 tabular-nums">
                  {retryTotal}
                </div>
                <div className="text-xs font-bold text-teal-200/80 mt-1">
                  Trener: po korekcie
                </div>
              </div>
              {radioTotal > 0 && (
                <div className="rounded-2xl bg-sky-950/60 border border-sky-500/40 p-4 text-center">
                  <div className="text-2xl sm:text-3xl font-black text-sky-300 tabular-nums">
                    {radioTotal}
                  </div>
                  <div className="text-xs font-bold text-sky-200/80 mt-1">
                    Radio: osłuchano (bez SRS)
                  </div>
                </div>
              )}
              <div className="rounded-2xl bg-amber-950/60 border border-amber-500/40 p-4 text-center">
                <div className="text-2xl sm:text-3xl font-black text-amber-300 tabular-nums">
                  {reviewTotal}
                </div>
                <div className="text-xs font-bold text-amber-200/80 mt-1">Do powtórki</div>
              </div>
            </div>

            {radioTotal > 0 && (
              <div className="rounded-xl bg-sky-950/50 border border-sky-500/35 px-4 py-2.5 text-xs text-sky-100/90 leading-relaxed">
                <strong>Rozdzielenie SRS:</strong> Zwroty z <strong>Radia w trasie</strong> zapisały wyłącznie licznik osłuchania — nie przesunęły terminu powtórek SRS ani statusu „Już umiem”. Prawdziwy awans wymaga wypowiedzenia na głos w Trenerze Interaktywnym.
              </div>
            )}

            {lastSavedReportSession && (
              <div className="rounded-2xl bg-emerald-950/60 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>Raport z trasy został zapisany w zakładce „Raporty”.</strong> Możesz w każdej chwili sprawdzić, co wykrył mikrofon i jakie były błędy.
                  </span>
                </div>
                {onOpenDriveReport && (
                  <button
                    type="button"
                    onClick={() => onOpenDriveReport(lastSavedReportSession.id)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>OTWÓRZ W „RAPORTACH”</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch justify-center gap-3 pt-3">
              <button
                type="button"
                disabled={isReadingSummaryAloud}
                onClick={() =>
                  playSpokenDriveSummary(
                    totalPracticed,
                    firstTryTotal,
                    retryTotal,
                    reviewTotal,
                    radioTotal
                  )
                }
                className="min-h-[58px] px-5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-black text-sm flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>ODSŁUCHAJ PODSUMOWANIE LEKTORA PL PONOWNIE</span>
              </button>

              {radioPhrasesToTest.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleStartDrive(radioPhrasesToTest, 'interactive')}
                  className="min-h-[58px] px-5 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <Mic className="w-5 h-5" />
                  <span>ZALICZ TERAZ GŁOSEM W TRENERZE ({radioPhrasesToTest.length})</span>
                </button>
              )}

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

          {lastSavedReportSession?.carDriveBreakdown &&
            lastSavedReportSession.carDriveBreakdown.length > 0 && (
              <div className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                    <Mic className="w-4 h-4" />
                    <span>
                      Co wykrył mikrofon w tej trasie ({lastSavedReportSession.carDriveBreakdown.length} zwrotów):
                    </span>
                  </h3>
                  {onOpenDriveReport && (
                    <button
                      type="button"
                      onClick={() => onOpenDriveReport(lastSavedReportSession.id)}
                      className="text-xs font-extrabold text-teal-300 hover:underline cursor-pointer"
                    >
                      Pełna analiza w Raportach →
                    </button>
                  )}
                </div>
                <div className="space-y-2.5">
                  {lastSavedReportSession.carDriveBreakdown.map((entry, eIdx) => {
                    const statusBadge =
                      entry.outcome === 'first_try'
                        ? { text: '1. próba ✓', cls: 'bg-emerald-500/20 text-emerald-300' }
                        : entry.outcome === 'synonym'
                        ? { text: 'Synonim ✓', cls: 'bg-teal-500/20 text-teal-300' }
                        : entry.outcome === 'after_retry'
                        ? { text: 'Po korekcie', cls: 'bg-amber-500/20 text-amber-300' }
                        : { text: 'Do powtórki', cls: 'bg-rose-500/20 text-rose-300' };

                    return (
                      <div
                        key={`${entry.phraseId}-${eIdx}`}
                        className="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className={`px-2 py-0.5 rounded-md font-black ${statusBadge.cls}`}>
                                {statusBadge.text}
                              </span>
                              <span className="font-bold text-slate-400 tabular-nums">
                                {entry.bestScorePct}%
                              </span>
                            </div>
                            <div className="text-sm font-bold text-white">{entry.translation}</div>
                            <div className="text-sm font-extrabold text-indigo-300">
                              Wzorzec: „{entry.phrase}”
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakEnglishDriverModel(entry.phrase, preferences, 0.85)}
                            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-teal-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>0.85x</span>
                          </button>
                        </div>

                        <div className="space-y-1 pt-1.5 border-t border-slate-800/80 text-xs">
                          {entry.attempts.map((att, aIdx) => (
                            <div
                              key={aIdx}
                              className="flex items-center justify-between gap-2 text-slate-300"
                            >
                              <span>
                                <strong className={att.passed ? 'text-emerald-400' : 'text-rose-400'}>
                                  {att.stage === 'initial'
                                    ? '1. próba:'
                                    : `Korekta ${att.attemptNumber - 1}:`}
                                </strong>{' '}
                                {att.transcript
                                  ? `„${att.transcript}”`
                                  : att.hadSpeech
                                  ? '(dźwięk bez wyraźnych słów)'
                                  : '(cisza)'}
                              </span>
                              <span className="font-bold tabular-nums text-slate-400 shrink-0">
                                {att.scorePct}%
                              </span>
                            </div>
                          ))}
                          {entry.memoryCuePl && (
                            <div className="text-[11px] text-amber-300/90 pt-0.5">
                              🧠 {entry.memoryCuePl}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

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
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-black uppercase tracking-wider">
                <Car className="w-4 h-4" />
                <span>TRYB SAMOCHODOWY</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/20 border border-teal-400/40 text-teal-200 text-xs font-black">
                <Bluetooth className="w-3.5 h-3.5" />
                <span>AUDI A4 B9.5 (2023 MIB3) · ANDROID AUTO & KIEROWNICA</span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                Tryb samochodowy
              </h2>
              <button
                type="button"
                onClick={() => setShowModeInfoModal(prev => !prev)}
                aria-expanded={showModeInfoModal}
                aria-label="Informacje i dokładny opis funkcji trybów samochodowych"
                title="Kliknij, aby zobaczyć dokładny opis funkcji i ustawień każdego trybu"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                  showModeInfoModal
                    ? 'bg-sky-400 text-slate-950 border-sky-300 shadow-md'
                    : 'bg-white/10 hover:bg-white/20 text-sky-200 border-white/25'
                }`}
              >
                <Info className="w-4 h-4 shrink-0" />
                <span>Info o trybach</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleStartDrive()}
            className="min-h-[68px] px-7 py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-emerald-500 text-slate-950 font-black text-base flex items-center justify-center gap-3 shadow-xl shadow-amber-500/25 hover:opacity-95 active:scale-[0.98] transition-all shrink-0 cursor-pointer"
          >
            <Car className="w-6 h-6" />
            <span>
              {driveTrainingMode === 'radio'
                ? 'START — RADIO W TRASIE'
                : 'RUSZAMY — START TRASY'}
            </span>
          </button>
        </div>

        {/* Expandable Info Panel: Detailed description of every mode, function & setting */}
        {showModeInfoModal && (
          <div className="mt-5 pt-5 border-t border-white/15 space-y-4 text-xs text-slate-100 animate-in fade-in">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-black text-sm text-sky-300">
                <Info className="w-4 h-4 shrink-0" />
                <span>Dokładny opis funkcji i ustawień w Trybie samochodowym</span>
              </div>
              <button
                type="button"
                onClick={() => setShowModeInfoModal(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
                aria-label="Zamknij opis trybów"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Mode 1: Trener Interaktywny */}
              <div className="rounded-2xl bg-slate-900/90 border border-amber-400/40 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-black text-amber-300">
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>1. Trener Interaktywny (z mikrofonem)</span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Aktywna rozmowa głosowa z oceną Twojej wymowy na żywo. Lektor PL podaje polski zwrot,
                  a aplikacja otwiera mikrofon i sprawdza Twoją odpowiedź po angielsku.
                </p>
                <ul className="space-y-1.5 text-slate-300 list-disc pl-4 leading-snug">
                  <li>
                    <strong className="text-white">„Już umiem” i akceptacja synonimów:</strong> jeśli odpowiesz bezbłędnie w pierwszej próbie — także poprawnym synonimem o tym samym sensie — zwrot od razu awansuje w SRS i nie wraca już w tej sesji (przy synonimie usłyszysz wersję z fiszki jako ciekawostkę).
                  </li>
                  <li>
                    <strong className="text-white">Korekta do 3 prób (0.80x) + Kotwica Pamięciowa:</strong> przy błędzie lektor EN odtwarza poprawny wzorzec, a przed wolniejszym tempem 0.80x po 2. błędzie lektor PL podpowiada 4–6-sekundowe skojarzenie lub „Polską Pułapkę”.
                  </li>
                  <li>
                    <strong className="text-white">1. Odtwarzanie Lektora EN:</strong> liczba powtórzeń wzorca (1x–3x) oraz jego prędkość (0.80x–1.15x).
                  </li>
                  <li>
                    <strong className="text-white">2. Czas na odpowiedź (6 s / 8 s / 10 s):</strong> maksymalne okno oczekiwania mikrofonu na Twoją odpowiedź.
                  </li>
                  <li>
                    <strong className="text-white">3. Długość trasy:</strong> liczba zwrotów w jednej sesji (10, 15, 25 lub 50).
                  </li>
                  <li>
                    <strong className="text-white">Tryb Egzaminatora (Łagodny / Standardowy / Surowy):</strong> próg zaliczenia wymowy w hałasie kabiny auta.
                  </li>
                  <li>
                    <strong className="text-white">Bluetooth + Filtr Kabiny:</strong> kompensacja +450 ms opóźnienia HFP w samochodzie i odszumianie silnika/opony.
                  </li>
                  <li>
                    <strong className="text-white">Komendy głosowe:</strong> mów <em>„Dalej”</em>, <em>„Powtórz”</em>, <em>„Podpowiedź”</em> lub <em>„Pauza”</em> zamiast dotykać ekranu.
                  </li>
                  <li>
                    <strong className="text-white">Powtórka w trasie (Spaced Recall):</strong> trudniejsze zwroty wracają jeszcze raz po 3–4 kolejnych pytaniach.
                  </li>
                </ul>
              </div>

              {/* Mode 2: Radio w trasie */}
              <div className="rounded-2xl bg-slate-900/90 border border-teal-400/40 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-black text-teal-300">
                  <Radio className="w-4 h-4 shrink-0" />
                  <span>2. „Radio w trasie” (bez mikrofonu)</span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Pasywny trening słuchowy w stylu Pimsleur — idealny, gdy jedziesz z pasażerami, w głośnym aucie lub nie chcesz mówić do mikrofonu. Zapisuje wyłącznie statystykę osłuchania w trasie (nie przesuwa kalendarza SRS ani nie oznacza zwrotu jako „Już umiem”).
                </p>
                <ul className="space-y-1.5 text-slate-300 list-disc pl-4 leading-snug">
                  <li>
                    <strong className="text-white">Przebieg cyklu:</strong> Lektor PL czyta zwrot → zapada cisza na ułożenie odpowiedzi w myślach → Lektor EN odtwarza poprawną wersję.
                  </li>
                  <li>
                    <strong className="text-white">1. Odtwarzanie przez Lektora EN (1x / 2x / 3x):</strong> ile razy usłyszysz poprawny zwrot; przy 1x wybierasz tempo (0.80x–1.15x), a przy 2x/3x możesz zwolnić powtórzenie do 0.85x.
                  </li>
                  <li>
                    <strong className="text-white">2. Czas pauzy na przetłumaczenie w myślach:</strong> stałe 2 s, 3 s, 4 s, 5 s, 7 s lub tryb <em>Auto</em> dopasowany do długości zdania (3–6 s).
                  </li>
                  <li>
                    <strong className="text-white">3. Długość trasy:</strong> liczba zwrotów do odtworzenia podczas przejazdu (10, 15, 25 lub 50).
                  </li>
                  <li>
                    <strong className="text-white">4. Dodatkowe zwroty prowadzące Lektora PL:</strong> włącz lub wyłącz zapowiedzi typu <em>„Przetłumacz w myślach:”</em>, wybierz własny tekst oraz częstotliwość (co zwrot lub co 3. zwrot).
                  </li>
                  <li>
                    <strong className="text-white">Odstęp i sygnał dźwiękowy:</strong> regulowana przerwa przed kolejnym zwrotem PL (0.5 s / 1.0 s / 2.0 s) oraz opcjonalny gong przed odpowiedzią EN.
                  </li>
                  <li>
                    <strong className="text-white">Osobny licznik „Osłuchano w Radiu” i szybka weryfikacja po jeździe:</strong> w <em>Moich Zwrotach</em> zobaczysz liczbę biernych odsłuchań (<em>Osłuchano w Radiu: X×</em>), a po zakończeniu trasy możesz jednym kliknięciem użyć przycisku <em>„ZALICZ TERAZ GŁOSEM W TRENERZE”</em>, aby od razu potwierdzić te zwroty mówieniem.
                  </li>
                </ul>
              </div>
            </div>

            {/* Common car & screen settings */}
            <div className="rounded-2xl bg-slate-900/80 border border-indigo-400/35 p-3.5 text-slate-200 leading-relaxed">
              <strong className="text-indigo-300">Wspólne funkcje w aucie (Audi A4 B9.5 MIB3 / Android Auto / Telefon):</strong>{' '}
              przyciski na kierownicy obsługują <strong>&gt;&gt;|</strong> (następny zwrot), <strong>|&lt;&lt;</strong> (powtórz bieżący lub wróć) oraz <strong>Play/Pauza</strong>;{' '}
              wybierz układ wyświetlania tekstu na zegarach Virtual Cockpit (<strong>Wariant A</strong> lub <strong>Wariant B</strong>);{' '}
              opcja <strong>Wygaszenie ekranu OLED (0 nitów)</strong> utrzymuje aktywną sesję przy całkowicie czarnym ekranie i nie rozłącza po zablokowaniu telefonu.
              Wszystkie ustawienia są automatycznie zapamiętywane.
            </div>
          </div>
        )}
      </div>

      {/* Step 0: Select Driving Mode (Trener Interaktywny vs „Radio w trasie” 3s) & Audi A4 B9.5 MIB3 Integration */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-indigo-500/40 dark:border-indigo-500/40 p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Radio className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>Tryb pracy w trasie oraz integracja z Audi A4 B9.5 (2023 MIB3 / Android Auto)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Wszystkie wybrane poniżej ustawienia są automatycznie zapamiętywane. Możesz również przełączać tryb w dowolnym momencie podczas jazdy.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Option 1: Interactive Microphone Coach */}
          <button
            type="button"
            onClick={() => {
              setDriveTrainingMode('interactive');
              driveTrainingModeRef.current = 'interactive';
            }}
            className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 cursor-pointer ${
              driveTrainingMode === 'interactive'
                ? 'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500 text-slate-900 dark:text-white shadow-md'
                : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-400'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm sm:text-base font-black">
                <Mic className="w-5 h-5 text-amber-500 shrink-0" />
                <span>1. Trener Interaktywny (Mikrofon)</span>
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                  driveTrainingMode === 'interactive'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {driveTrainingMode === 'interactive' ? 'AKTYWNY' : 'WYBIERZ'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Lektor PL podaje zwrot → odpowiadasz na głos po angielsku → poprawna odpowiedź (także synonim o tym samym sensie) oznacza zwrot jako <strong>„Już umiem”</strong>; przy 2. błędzie przed wzorcem <strong>0.80x</strong> usłyszysz krótką kotwicę pamięciową.
            </p>
          </button>

          {/* Option 2: Passive "Radio w trasie" (PL -> 3s thinking -> 1x EN) */}
          <button
            type="button"
            onClick={() => {
              setDriveTrainingMode('radio');
              driveTrainingModeRef.current = 'radio';
            }}
            className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 cursor-pointer ${
              driveTrainingMode === 'radio'
                ? 'bg-teal-500/15 dark:bg-teal-500/20 border-teal-500 text-slate-900 dark:text-white shadow-md'
                : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-400'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm sm:text-base font-black">
                <Radio className="w-5 h-5 text-teal-500 shrink-0" />
                <span>2. „Radio w trasie” (PL ➔ 3s ➔ 1x EN)</span>
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                  driveTrainingMode === 'radio'
                    ? 'bg-teal-400 text-slate-950'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {driveTrainingMode === 'radio' ? 'AKTYWNY' : 'WYBIERZ'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Bez mikrofonu: Lektor PL czyta zwrot, daje pauzę w myślach (<strong>{radioPersonalization.thinkingPauseSec === 'auto' ? 'Auto 3–6 s' : `${radioPersonalization.thinkingPauseSec} s`}</strong>) i odtwarza wzorzec EN (<strong>{radioPersonalization.enRepeatCount}x · {radioPersonalization.enSingleSpeed || 1.0}x</strong>). Zapisuje tylko <strong>osłuchanie w trasie</strong> (nie przesuwa SRS).
            </p>
          </button>
        </div>

        {/* ====================================================================
            STUDIO PERSONALIZACJI „RADIO W TRASIE” I WSTĘPÓW LEKTORA PL
           ==================================================================== */}
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/90 border border-teal-500/40 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-teal-600 dark:text-teal-300">
                <Sparkles className="w-4 h-4" />
                <span>Personalizacja „Radio w trasie” &amp; Wstępów Lektora PL</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dopasuj liczbę powtórzeń i prędkość Lektora EN, czas pauzy w myślach oraz włącz lub wyłącz dodatkowe zwroty prowadzące (ostatnie ustawienia są automatycznie zapamiętywane).
              </p>
            </div>
          </div>

          {/* Row 1: Lektor EN Repeat Count (1x / 2x / 3x) + Speed Choice & Thinking Pause Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* 1. Liczba odtworzeń odpowiedzi Lektora EN + Wybór prędkości przy 1x */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-slate-800 dark:text-slate-100">
                  1. Odtwarzanie odpowiedzi przez Lektora EN:
                </label>
                <span className="px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-600 dark:text-teal-300 text-[11px] font-black">
                  {radioPersonalization.enRepeatCount}x · {radioPersonalization.enSingleSpeed || 1.0}x
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { cnt: 1, title: '1x', desc: 'Jednokrotnie' },
                    { cnt: 2, title: '2x', desc: 'Dwukrotnie' },
                    { cnt: 3, title: '3x', desc: 'Trzykrotnie' }
                  ] as Array<{ cnt: RadioEnRepeatCount; title: string; desc: string }>
                ).map(opt => {
                  const active = radioPersonalization.enRepeatCount === opt.cnt;
                  return (
                    <button
                      key={opt.cnt}
                      type="button"
                      onClick={() => updateRadioPersonalization({ enRepeatCount: opt.cnt })}
                      className={`p-2.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                        active
                          ? 'bg-teal-500 border-teal-400 text-slate-950 font-black shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:border-teal-400'
                      }`}
                    >
                      <div className="text-base font-black">{opt.title}</div>
                      <div className="text-[10px] opacity-85">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Wybór prędkości lektora EN przy odtwarzaniu 1x (oraz jako bazowe tempo 1. odtworzenia) */}
              <div className="pt-1 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  Prędkość Lektora EN (przy wyborze 1x):
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { spd: 0.8 as RadioEnSingleSpeed, label: '0.80x', sub: 'Wolno' },
                      { spd: 0.85 as RadioEnSingleSpeed, label: '0.85x', sub: 'Wyraźnie' },
                      { spd: 1.0 as RadioEnSingleSpeed, label: '1.0x', sub: 'Normalnie' },
                      { spd: 1.15 as RadioEnSingleSpeed, label: '1.15x', sub: 'Szybko' }
                    ]
                  ).map(sOpt => {
                    const activeSpd = (radioPersonalization.enSingleSpeed || 1.0) === sOpt.spd;
                    return (
                      <button
                        key={sOpt.spd}
                        type="button"
                        onClick={() => updateRadioPersonalization({ enSingleSpeed: sOpt.spd })}
                        className={`px-2 py-2 rounded-xl border-2 text-center transition-all cursor-pointer ${
                          activeSpd
                            ? 'bg-amber-500/20 border-amber-500 text-amber-900 dark:text-amber-200 font-black shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:border-amber-400'
                        }`}
                      >
                        <div className="text-xs font-black">{sOpt.label}</div>
                        <div className="text-[10px] opacity-80">{sOpt.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {radioPersonalization.enRepeatCount >= 2 && (
                <div className="pt-1 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Tempo przy drugim odtworzeniu ({radioPersonalization.enRepeatCount}x):
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateRadioPersonalization({ secondRepeatSpeed: 'slower_085' })}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                        radioPersonalization.secondRepeatSpeed === 'slower_085'
                          ? 'bg-amber-500/20 border-amber-500 text-amber-900 dark:text-amber-200'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      🐢 1. raz {radioPersonalization.enSingleSpeed || 1.0}x + 2. raz 0.85x wolniej
                    </button>
                    <button
                      type="button"
                      onClick={() => updateRadioPersonalization({ secondRepeatSpeed: 'normal' })}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                        radioPersonalization.secondRepeatSpeed === 'normal'
                          ? 'bg-teal-500/20 border-teal-500 text-teal-900 dark:text-teal-200'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      ⚡ Wszystkie w tempie {radioPersonalization.enSingleSpeed || 1.0}x
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Czas pauzy na przetłumaczenie w myślach (Tryb Radio w trasie) LUB Czas na odpowiedź (Trener Interaktywny) */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
              {driveTrainingMode === 'radio' ? (
                <>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-800 dark:text-slate-100">
                      2. Czas pauzy na przetłumaczenie w myślach:
                    </label>
                    <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-black">
                      {radioPersonalization.thinkingPauseSec === 'auto'
                        ? 'Auto (3–6 s wg długości)'
                        : `${radioPersonalization.thinkingPauseSec} sekundy`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {(
                      [
                        { val: 2, label: '2 s' },
                        { val: 3, label: '3 s' },
                        { val: 4, label: '4 s' },
                        { val: 5, label: '5 s' },
                        { val: 7, label: '7 s' },
                        { val: 'auto', label: 'Auto' }
                      ] as Array<{ val: RadioThinkingPauseOption; label: string }>
                    ).map(opt => {
                      const active = radioPersonalization.thinkingPauseSec === opt.val;
                      return (
                        <button
                          key={String(opt.val)}
                          type="button"
                          onClick={() => updateRadioPersonalization({ thinkingPauseSec: opt.val })}
                          className={`min-h-[42px] rounded-xl border-2 text-xs font-black transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-800 dark:text-slate-100">
                      2. Czas na odpowiedź:
                    </label>
                    <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-black">
                      {responseWindowSec} sekund
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { sec: 6, label: '6 s (Szybko)' },
                        { sec: 8, label: '8 s (Optymalnie)' },
                        { sec: 10, label: '10 s (Spokojnie)' }
                      ] as const
                    ).map(opt => {
                      const active = responseWindowSec === opt.sec;
                      return (
                        <button
                          key={opt.sec}
                          type="button"
                          onClick={() => setResponseWindowSec(opt.sec)}
                          className={`min-h-[42px] rounded-xl border-2 text-xs font-black transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-slate-500 dark:text-slate-400">
                  Odstęp przed kolejnym zwrotem PL:
                </span>
                <div className="inline-flex gap-1.5">
                  {(
                    [
                      { ms: 500, label: '0.5 s (Szybko)' },
                      { ms: 1000, label: '1.0 s (Standard)' },
                      { ms: 2000, label: '2.0 s (Spokojnie)' }
                    ] as const
                  ).map(g => (
                    <button
                      key={g.ms}
                      type="button"
                      onClick={() => updateRadioPersonalization({ betweenPhrasesGapMs: g.ms })}
                      className={`px-2 py-1 rounded-lg font-extrabold border cursor-pointer ${
                        radioPersonalization.betweenPhrasesGapMs === g.ms
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 3. Długość trasy (liczba zwrotów) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                3. Długość trasy (liczba zwrotów):
              </label>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-black">
                {routePhraseCount} zwrotów
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([10, 15, 25, 50] as const).map(cnt => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setRoutePhraseCount(cnt)}
                  className={`min-h-[46px] rounded-xl font-black text-xs sm:text-sm border-2 transition-all cursor-pointer ${
                    routePhraseCount === cnt
                      ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-400'
                  }`}
                >
                  {cnt} zwrotów
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: Extra Polish Intro Phrases ON/OFF & Individual Phrase Selection */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>4. Dodatkowe zwroty prowadzące Lektora PL („Przetłumacz w myślach...”, „Jak powiesz...”, „Kolejny zwrot...”)</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Gdy wyłączysz tę opcję, Lektor PL czyta <strong>wyłącznie sam polski zwrot</strong> bez żadnych dodatkowych słów przed nim.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateRadioPersonalization({ extraIntrosEnabled: false })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                    !radioPersonalization.extraIntrosEnabled
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ⚡ WYŁ. (Tylko sam zwrot PL)
                </button>
                <button
                  type="button"
                  onClick={() => updateRadioPersonalization({ extraIntrosEnabled: true })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                    radioPersonalization.extraIntrosEnabled
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  🗣️ WŁ. (Ze zwrotami prowadzącymi)
                </button>
              </div>
            </div>

            {radioPersonalization.extraIntrosEnabled && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                    Wybierz, których zwrotów wprowadzających ma używać Lektor PL (kliknij aby włączyć/wyłączyć):
                  </span>
                  <div className="inline-flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-bold">Częstotliwość:</span>
                    <button
                      type="button"
                      onClick={() => updateRadioPersonalization({ introFrequency: 'every_phrase' })}
                      className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                        radioPersonalization.introFrequency === 'every_phrase'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Przy każdym zwrocie
                    </button>
                    <button
                      type="button"
                      onClick={() => updateRadioPersonalization({ introFrequency: 'every_3rd' })}
                      className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                        radioPersonalization.introFrequency === 'every_3rd'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Co 3. zwrot
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {DRIVER_PL_INTRO_CATALOG.map(itemDef => {
                    const isChecked = radioPersonalization.enabledIntroIds.includes(itemDef.id);
                    return (
                      <button
                        key={itemDef.id}
                        type="button"
                        onClick={() => toggleIntroTemplateId(itemDef.id)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
                          isChecked
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-400 line-through'
                        }`}
                      >
                        <span>{isChecked ? '✓' : '✕'}</span>
                        <span>{itemDef.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom User Intro Input */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                  <label className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">
                    Własny zwrot prowadzący (opcjonalnie):
                  </label>
                  <input
                    type="text"
                    value={radioPersonalization.customIntroPrefix}
                    onChange={e =>
                      updateRadioPersonalization({ customIntroPrefix: e.target.value })
                    }
                    placeholder="np. Uwaga, przetłumacz teraz"
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {/* Apply to Interactive Mode & Chime Toggle + Live Script Preview */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={radioPersonalization.applyIntrosToInteractive}
                    onChange={e =>
                      updateRadioPersonalization({
                        applyIntrosToInteractive: e.target.checked
                      })
                    }
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Stosuj wybrane wstępy PL także w Trenerze Interaktywnym</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={radioPersonalization.chimeBeforeEn}
                    onChange={e =>
                      updateRadioPersonalization({
                        chimeBeforeEn: e.target.checked
                      })
                    }
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Subtelny sygnał dźwiękowy przed odpowiedzią EN</span>
                </label>
              </div>
            </div>

            {/* Live Preview of how the phrase cycle will sound */}
            <div className="rounded-xl bg-slate-950 text-slate-200 px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-2 border border-slate-800">
              <span className="font-black text-amber-300 uppercase tracking-wider">
                🔊 Podgląd cyklu w trasie:
              </span>
              <span className="text-indigo-200 font-bold">
                1. Lektor PL: „
                {buildPersonalizedPolishPrompt(
                  'Wysłałem Ci wiadomość na Slacku',
                  0,
                  false,
                  driveTrainingMode,
                  radioPersonalization
                )}
                ”
              </span>
              <span className="text-slate-500">➔</span>
              <span className="text-teal-300 font-extrabold">
                {driveTrainingMode === 'radio'
                  ? `2. Czas pauzy na przetłumaczenie w myślach (${
                      radioPersonalization.thinkingPauseSec === 'auto'
                        ? 'Auto 3–6 s'
                        : `${radioPersonalization.thinkingPauseSec} s`
                    })`
                  : `2. Czas na odpowiedź (${responseWindowSec} s)`}
              </span>
              <span className="text-slate-500">➔</span>
              <span className="text-emerald-300 font-extrabold">
                3. Lektor EN ({radioPersonalization.enRepeatCount}x
                {radioPersonalization.enRepeatCount >= 2 &&
                radioPersonalization.secondRepeatSpeed === 'slower_085'
                  ? `: ${radioPersonalization.enSingleSpeed || 1.0}x + 0.85x`
                  : `: ${radioPersonalization.enSingleSpeed || 1.0}x`}
                ): „I sent you a message on Slack.”
              </span>
            </div>
          </div>
        </div>

        {/* Audi A4 B9.5 (2023 MIB3): Real-Car Virtual Cockpit Visualization (Wariant A vs Wariant B) + Radio Mute & Android Auto Guide */}
        <div className="rounded-2xl bg-slate-950 text-slate-200 border border-slate-800 p-4 space-y-4 text-xs">
          {/* Sub-row 0: Real-Car Virtual Cockpit Visualizations (Wariant A vs Wariant B) */}
          <div className="rounded-xl bg-slate-900/90 border border-amber-500/40 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="font-black text-amber-300 text-xs sm:text-sm flex items-center gap-2">
                  <span>🖥️ Wygląd zwrotów na zegarach Audi Virtual Cockpit — wybierz układ (Wariant A lub Wariant B):</span>
                </div>
                <p className="text-slate-300 mt-0.5">
                  Realna wizualizacja na Twoich zegarach dla zdania: <strong>„Czy możemy usiąść na zewnątrz na tarasie?”</strong> (kliknij kartę, aby aktywować wybrany wariant).
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 font-black text-[11px] shrink-0">
                Aktywny (Domyślnie Wariant B):{' '}
                {(radioPersonalization.virtualCockpitLayoutVariant || 'variant_b') === 'variant_b'
                  ? 'Wariant B (🇵🇱 Zwrot [9/18] u góry + zdanie razem na dole)'
                  : 'Wariant A (3 linie: 14 zn. u góry)'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Variant A Card */}
              <button
                type="button"
                onClick={() =>
                  updateRadioPersonalization({
                    virtualCockpitLayoutVariant: 'variant_a',
                    ...({ _userSelectedVariantA: true } as any)
                  })
                }
                className={`rounded-2xl border-2 p-3 text-left transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
                  radioPersonalization.virtualCockpitLayoutVariant === 'variant_a'
                    ? 'bg-teal-950/60 border-teal-400 shadow-lg shadow-teal-500/15'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-sm text-teal-300">
                    WARIANT A — Zdanie przez 3 linie (1 ➔ 2 ➔ 3)
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      radioPersonalization.virtualCockpitLayoutVariant === 'variant_a'
                        ? 'bg-teal-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {radioPersonalization.virtualCockpitLayoutVariant === 'variant_a'
                      ? '✓ WYBRANY'
                      : 'Wybierz Wariant A'}
                  </span>
                </div>

                <div className="rounded-xl overflow-hidden border border-slate-700 bg-black">
                  <img
                    src="/assets/aistudio/real_vc_wariant_a.jpg"
                    alt="Audi Virtual Cockpit — Wariant A"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-cover"
                  />
                </div>

                <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5 space-y-1 font-mono text-[11px]">
                  <div className="text-white font-black text-xs">
                    Linia 1 (duża): 🇵🇱 Czy możemy
                  </div>
                  <div className="text-slate-300 pt-1">
                    Linia 2 (dół):  usiąść na zewnątrz
                  </div>
                  <div className="text-slate-300">
                    Linia 3 (dół):  na tarasie? [9/18]
                  </div>
                </div>
              </button>

              {/* Variant B Card (DEFAULT) */}
              <button
                type="button"
                onClick={() =>
                  updateRadioPersonalization({
                    virtualCockpitLayoutVariant: 'variant_b',
                    ...({ _userSelectedVariantA: false } as any)
                  })
                }
                className={`rounded-2xl border-2 p-3 text-left transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
                  (radioPersonalization.virtualCockpitLayoutVariant || 'variant_b') === 'variant_b'
                    ? 'bg-amber-950/60 border-amber-400 shadow-lg shadow-amber-500/15'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-sm text-amber-300">
                    WARIANT B (DOMYŚLNY) — 🇵🇱 Zwrot [9/18] u góry + całe zdanie na dole
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      (radioPersonalization.virtualCockpitLayoutVariant || 'variant_b') ===
                      'variant_b'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {(radioPersonalization.virtualCockpitLayoutVariant || 'variant_b') ===
                    'variant_b'
                      ? '✓ WYBRANY (DOMYŚLNY)'
                      : 'Wybierz Wariant B'}
                  </span>
                </div>

                <div className="rounded-xl overflow-hidden border border-slate-700 bg-black">
                  <img
                    src="/assets/aistudio/real_vc_wariant_b.jpg"
                    alt="Audi Virtual Cockpit — Wariant B"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-cover"
                  />
                </div>

                <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5 space-y-1 font-mono text-[11px]">
                  <div className="text-white font-black text-xs">
                    Linia 1 (duża): 🇵🇱 Zwrot [9/18]
                  </div>
                  <div className="text-slate-300 pt-1">
                    Linia 2 (dół):  Czy możemy usiąść na
                  </div>
                  <div className="text-slate-300">
                    Linia 3 (dół):  zewnątrz na tarasie?
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Sub-row 1: Automatic FM/DAB Car Radio Muting when connected to Audi MMI */}
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-black text-emerald-300 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                <Volume2 className="w-4 h-4 shrink-0" />
                <span>🔇 Automatyczne wyciszanie radia samochodowego FM/DAB w Audi MMI</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                    carRadioMuteActive && radioPersonalization.autoMuteCarRadioOnConnect
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {carRadioMuteActive && radioPersonalization.autoMuteCarRadioOnConnect
                    ? 'AKTYWNE — RADIO WYCISZONE (TYLKO GŁOS APLIKACJI)'
                    : 'WYŁĄCZONE'}
                </span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Po uruchomieniu aplikacji i sparowaniu z Audi MMI aplikacja automatycznie przejmuje główny kanał{' '}
                <strong>Media (CONTENT_TYPE_MUSIC + AUDIOFOCUS_GAIN)</strong> i utrzymuje niesłyszalny sygnał nośny PCM,
                dzięki czemu <strong>radio FM/DAB w samochodzie zostaje natychmiast wyciszone</strong> (także podczas 3-sekundowej ciszy na przetłumaczenie w myślach) i słyszysz wyłącznie głos lektora.
              </p>
            </div>

            <div className="flex flex-wrap sm:flex-col items-stretch gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setExclusiveAudiRadioMute(!radioPersonalization.autoMuteCarRadioOnConnect)
                }
                className={`px-3.5 py-2.5 rounded-xl font-black text-xs transition-all cursor-pointer ${
                  radioPersonalization.autoMuteCarRadioOnConnect
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                }`}
              >
                {radioPersonalization.autoMuteCarRadioOnConnect
                  ? '✓ Auto-wyciszanie radia: WŁĄCZONE'
                  : 'Włącz auto-wyciszanie radia FM/DAB'}
              </button>
              <button
                type="button"
                onClick={() => setExclusiveAudiRadioMute(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-black text-[11px] cursor-pointer"
              >
                🔇 Wymuś wyciszenie radia MMI teraz
              </button>
            </div>
          </div>

          {/* Sub-row 2: How to make Fluent Buddy appear in Android Auto launcher (Collapsed by default under "Rozwiń instrukcję") */}
          <div className="rounded-xl bg-indigo-950/50 border border-indigo-500/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-black text-amber-300 flex items-center gap-2 text-xs sm:text-sm">
                <Car className="w-4 h-4 shrink-0" />
                <span>📲 Instrukcja konfiguracji Android Auto (Audi MMI / Virtual Cockpit) i diagnostyka APK</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAndroidAutoGuide(prev => !prev)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-black text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>{showAndroidAutoGuide ? 'Zwiń instrukcję' : 'Rozwiń instrukcję'}</span>
                {showAndroidAutoGuide ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showAndroidAutoGuide && (() => {
              const isInsideApk =
                typeof window !== 'undefined' &&
                (Boolean(window.AndroidNativeApp) ||
                  Boolean(window.AndroidTTS) ||
                  window.location.hostname === 'fluentbuddy.local');
              const hasCarMediaBridge =
                typeof window !== 'undefined' && Boolean(window.AndroidCarMedia);
              const isServiceRegisteredInOs =
                hasCarMediaBridge &&
                (typeof window.AndroidCarMedia?.isCarMediaServiceRegistered === 'function'
                  ? Boolean(window.AndroidCarMedia.isCarMediaServiceRegistered())
                  : true);
              const nativeApkVer =
                typeof window !== 'undefined' &&
                typeof window.AndroidCarMedia?.getNativeApkVersion === 'function'
                  ? window.AndroidCarMedia.getNativeApkVersion()
                  : hasCarMediaBridge
                  ? '3.25.x'
                  : 'starsza wersja (< 3.25.0 — tylko OTA)';

              const externalApkDownloadUrl =
                typeof window !== 'undefined' && window.location.hostname === 'fluentbuddy.local'
                  ? 'https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app/api/download/android-apk?v=3.25.3'
                  : '/api/download/android-apk?v=3.25.3';

              return (
                <div className="space-y-2.5 text-slate-200 leading-relaxed">
                  {/* Live Diagnostic Box: tells the user immediately whether their phone has the new APK installed or only an OTA update */}
                  {isInsideApk && !hasCarMediaBridge ? (
                    <div className="rounded-xl bg-rose-950/90 border-2 border-rose-500 p-3 space-y-1.5">
                      <div className="font-black text-rose-300 text-xs sm:text-sm flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          ⚠️ PRZYCZYNA WYKRYTA: Twój telefon ma zainstalowany STARY plik .APK (zaktualizowany tylko przez OTA)!
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-100">
                        Aktualizacja <strong>OTA</strong> w aplikacji podmienia tylko interfejs WWW, ale <strong>nie może dodać nowej usługi Android Auto do systemu Android</strong>. Dlatego Android Auto w Kroku 3 w ogóle nie widzi aplikacji.
                        Kliknij żółty przycisk <strong>„📥 Pobierz i zainstaluj nowy plik APK (v3.25.3)”</strong> poniżej — otworzy się przeglądarka Chrome, pobierze plik <code className="text-amber-300">FluentBuddy-Android.apk</code> i zaktualizuje aplikację w systemie Android (Twoje dane i postępy zostaną zachowane).
                      </p>
                    </div>
                  ) : isInsideApk && isServiceRegisteredInOs ? (
                    <div className="rounded-xl bg-emerald-950/80 border border-emerald-500/60 p-3 space-y-1">
                      <div className="font-black text-emerald-300 text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          ✅ DIAGNOSTYKA TELEFONU: Usługa Android Auto (CarMediaBrowserService · APK v{nativeApkVer}) jest zarejestrowana w systemie Android!
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-100/90">
                        Jeśli mimo to nie widzisz Fluent Buddy w „Dostosuj menu aplikacji”, w <strong>Ustawieniach programisty Android Auto</strong> oprócz „Nieznane źródła” zmień też pierwszą opcję na górze: <strong>„Tryb aplikacji” ➔ „Deweloper”</strong> (szczegóły w Kroku 2 poniżej).
                      </p>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="rounded-xl bg-slate-900/90 border border-teal-500/40 p-3 space-y-1">
                      <div className="font-black text-teal-300">
                        KROK 1: Zainstaluj plik APK (nie tylko OTA!)
                      </div>
                      <p className="text-[11px] text-slate-300">
                        Sama aktualizacja OTA wewnątrz aplikacji nie rejestruje usługi <code className="text-amber-300">CarMediaBrowserService</code> w systemie Android. Musisz jednorazowo pobrać i zainstalować nowy plik <strong>FluentBuddy-Android.apk (v3.25.3)</strong> przyciskiem poniżej.
                      </p>
                    </div>

                    <div className="rounded-xl bg-slate-900/90 border-2 border-amber-400/70 p-3 space-y-1">
                      <div className="font-black text-amber-300">
                        KROK 2: W Ustawieniach programisty AA włącz 2 opcje!
                      </div>
                      <p className="text-[11px] text-slate-300">
                        Otwórz <strong>Ustawienia Android Auto</strong> → na dole stuknij <strong>10x w „Wersja”</strong> → menu <strong>⋮</strong> (prawy górny róg) → <strong>Ustawienia programisty</strong> i ustaw <strong>DWIE opcje</strong>:
                        <br />1) <strong>„Tryb aplikacji” (Application mode) ➔ „Deweloper”</strong> (bez tego Android 13/14 ukrywa aplikacje spoza Google Play!)
                        <br />2) Na samym dole zaznacz <strong>„Nieznane źródła” (Unknown sources) ✓</strong>.
                      </p>
                    </div>

                    <div className="rounded-xl bg-slate-900/90 border border-emerald-500/40 p-3 space-y-1">
                      <div className="font-black text-emerald-300">
                        KROK 3: Zrestartuj Android Auto i otwórz „Dostosuj menu”
                      </div>
                      <p className="text-[11px] text-slate-300">
                        Po włączeniu „Tryb aplikacji: Deweloper” oraz „Nieznane źródła”, zamknij okno ustawień Android Auto i otwórz je ponownie → wejdź w <strong>„Dostosuj menu aplikacji”</strong> → na liście pojawi się <strong>Fluent Buddy</strong> (zaznacz <strong>✓</strong>).
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-slate-400">
                      • Przycisk <strong className="text-white">&gt;&gt;|</strong> na kierownicy Audi A4 B9.5 = <strong>Następny zwrot</strong> · Przycisk <strong className="text-white">|&lt;&lt;</strong> = <strong>Powtórz zwrot</strong> · Pokrętło głośności = <strong>Pauza / Wznów</strong>.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            if (window.AndroidCarMedia?.openAndroidAutoSettings) {
                              window.AndroidCarMedia.openAndroidAutoSettings();
                              return;
                            }
                          } catch {}
                          window.location.href =
                            'intent:#Intent;package=com.google.android.projection.gearhead;end';
                        }}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs cursor-pointer shadow"
                      >
                        ⚙️ Otwórz Ustawienia Android Auto w telefonie
                      </button>
                      <a
                        href={externalApkDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download="FluentBuddy-Android.apk"
                        onClick={e => {
                          if (window.AndroidCarMedia?.downloadLatestApkInBrowser) {
                            e.preventDefault();
                            window.AndroidCarMedia.downloadLatestApkInBrowser();
                          }
                        }}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer shadow"
                      >
                        📥 Pobierz i zainstaluj nowy plik APK (v3.25.3)
                      </a>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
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
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold">
              Dostępne w puli: {matchingCandidatePool.length} zwrotów
            </span>
            {isAllInPoolMasteredFallback && (
              <span className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold">
                Wszystkie w tej puli są już opanowane — tryb powtórki
              </span>
            )}
          </div>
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

      {/* Step 3: Route Length, Response Window, Examiner Strictness & Automotive Systems */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Radio className="w-5 h-5 text-amber-500" />
            <span>3. Parametry trasy, Tryb Egzaminatora i systemy samochodowe</span>
          </h3>
          <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold">
            Aktywny rygor wymowy:{' '}
            {activeExaminerLevel === 'low'
              ? `Łagodny (≥${resolvedExaminerThresholds.low.greenMin}%)`
              : activeExaminerLevel === 'high'
              ? `Surowy (≥${resolvedExaminerThresholds.high.greenMin}%)`
              : `Standardowy (≥${resolvedExaminerThresholds.medium.greenMin}%)`}
          </span>
        </div>

        {/* Examiner Strictness Mode Selector for Car Pronunciation Evaluation (Łagodny / Standardowy / Surowy) */}
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Tryb Egzaminatora podczas akceptacji wymowy za kierownicą:</span>
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Zsynchronizowany z globalnym ustawieniem Egzaminatora
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'low' as ExaminerLevel,
                  title: '🟢 Łagodny (Komunikatywny)',
                  badge: `Próg ≥ ${resolvedExaminerThresholds.low.greenMin}%`,
                  desc: 'Akceptuje sens wypowiedzi nawet przy drobnym szumie kabiny lub pominięciu przedimka.'
                },
                {
                  id: 'medium' as ExaminerLevel,
                  title: '🔵 Standardowy (Zbalansowany)',
                  badge: `Próg ≥ ${resolvedExaminerThresholds.medium.greenMin}%`,
                  desc: 'Sprawdza poprawny szyk słów (LCS) i kluczowe słownictwo zwrotu.'
                },
                {
                  id: 'high' as ExaminerLevel,
                  title: '🔴 Surowy (Rygorystyczny)',
                  badge: `Próg ≥ ${resolvedExaminerThresholds.high.greenMin}%`,
                  desc: 'Wymaga pełnego zdania wypowiedzianego we właściwej kolejności słów bez skrótów.'
                }
              ]
            ).map(mode => {
              const isSelected = activeExaminerLevel === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => handleSelectDriverExaminerLevel(mode.id)}
                  className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-1.5 cursor-pointer ${
                    isSelected
                      ? mode.id === 'low'
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 text-emerald-950 dark:text-emerald-100 shadow-sm'
                        : mode.id === 'high'
                        ? 'bg-rose-50/90 dark:bg-rose-950/50 border-rose-500 text-rose-950 dark:text-rose-100 shadow-sm'
                        : 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-600 text-indigo-950 dark:text-indigo-100 shadow-sm'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black">{mode.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                        isSelected
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {mode.badge}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-85 leading-snug">{mode.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Automotive Driver Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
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
              Do 3 prób z wolniejszą wymową 0.8x przy błędzie oraz powrót po 3 zwrotach (nie dotyczy zaliczonych za 1. razem).
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              handleToggleDisableScreenBacklight(!radioPersonalization.disableScreenBacklight)
            }
            className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
              radioPersonalization.disableScreenBacklight
                ? 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-500 text-indigo-950 dark:text-indigo-100'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between font-black text-xs">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-indigo-500" />
                <span>Wyłącz podświetlanie ekranu</span>
              </span>
              <span>{radioPersonalization.disableScreenBacklight ? 'WŁ.' : 'WYŁ.'}</span>
            </div>
            <p className="text-[11px] opacity-80 mt-1 leading-snug">
              Telefon z wygaszonym ekranem nie rozłącza sesji w aplikacji — trening działa nieprzerwanie w tle.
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
            ROZPOCZNIJ TRASĘ TERAZ (
            {driveTrainingMode === 'radio' ? 'RADIO W TRASIE' : 'TRENER Z MIKROFONEM'} ·{' '}
            {selectedLevelBand === 'ALL' ? 'A1–C2' : selectedLevelBand} · {routePhraseCount}{' '}
            ZWROTÓW)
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
                saveCarModeSeenIds('interactive', []);
                saveCarModeSeenIds('radio', []);
                lastSessionIdsRef.current.clear();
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
