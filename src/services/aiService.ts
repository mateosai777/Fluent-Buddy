import { resolveVoiceForSpeech, resolvePolishVoiceForSpeech } from './voiceCatalog';
import { isStandaloneAndroidApk } from '../utils/androidBridge';
import { verifyGeminiKeyStandalone, verifyGroqKeyStandalone } from './standaloneAiFallback';
import { backgroundSafeTimeout, clearBackgroundSafeTimeout } from '../utils/backgroundTimer';

export const DEFAULT_MODEL_LIST = [
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-pro-preview'
];

export const DEFAULT_GROQ_MODEL_LIST = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'qwen/qwen3-32b',
  'openai/gpt-oss-20b'
];

export interface VerifyKeyResult {
  valid: boolean;
  error?: string;
  warning?: string;
  models?: string[];
}

export async function verifyApiKeyServer(
  apiKey: string,
  primaryModel?: string
): Promise<VerifyKeyResult> {
  if (isStandaloneAndroidApk()) {
    return verifyGeminiKeyStandalone(apiKey);
  }
  try {
    const res = await fetch('/api/verify-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: apiKey.trim(), primaryModel })
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        valid: false,
        error: `Serwer API zwrócił nieprawidłową odpowiedź (HTTP ${res.status}). Odśwież stronę lub uruchom ponownie serwer.`
      };
    }
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        valid: true,
        warning: data.warning,
        models: Array.isArray(data.models) ? data.models : undefined
      };
    }
    return {
      valid: false,
      error: data.error || 'Nieprawidłowy klucz API lub brak dostępu do wybranego modelu Gemini.'
    };
  } catch (e: any) {
    return {
      valid: false,
      error: e?.message || 'Błąd połączenia z serwerem weryfikacji.'
    };
  }
}

export async function fetchAvailableModels(apiKey?: string): Promise<string[]> {
  try {
    const effectiveApiKey = apiKey || localStorage.getItem('fluent_buddy_api_key') || '';
    const res = await fetch('/api/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: effectiveApiKey })
    });
    const data = await res.json();
    if (Array.isArray(data.models) && data.models.length > 0) {
      return data.models;
    }
    return DEFAULT_MODEL_LIST;
  } catch (e) {
    return DEFAULT_MODEL_LIST;
  }
}

export async function verifyGroqKeyServer(
  groqApiKey: string,
  groqModel?: string
): Promise<VerifyKeyResult> {
  if (isStandaloneAndroidApk()) {
    return verifyGroqKeyStandalone(groqApiKey);
  }
  try {
    const res = await fetch('/api/verify-groq-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groqApiKey: groqApiKey.trim(), groqModel })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      return {
        valid: true,
        warning: data.warning,
        models: Array.isArray(data.models) ? data.models : DEFAULT_GROQ_MODEL_LIST
      };
    }
    return {
      valid: false,
      error: data.error || 'Nieprawidłowy klucz Groq API.'
    };
  } catch (e: any) {
    return {
      valid: false,
      error: e?.message || 'Błąd połączenia podczas weryfikacji klucza Groq.'
    };
  }
}

export async function fetchAvailableGroqModels(groqApiKey?: string): Promise<string[]> {
  try {
    const effectiveGroqKey =
      groqApiKey || localStorage.getItem('fluent_buddy_groq_api_key') || '';
    const res = await fetch('/api/groq/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groqApiKey: effectiveGroqKey })
    });
    const data = await res.json().catch(() => ({}));
    if (Array.isArray(data.models) && data.models.length > 0) {
      return data.models;
    }
    return DEFAULT_GROQ_MODEL_LIST;
  } catch {
    return DEFAULT_GROQ_MODEL_LIST;
  }
}

function getStoredSpeechPitch(): number | undefined {
  try {
    const raw = localStorage.getItem('fluent_buddy_preferences');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return typeof parsed?.speechPitch === 'number' ? parsed.speechPitch : undefined;
  } catch {
    return undefined;
  }
}

function getStoredPolishVoiceURI(): string {
  try {
    const raw = localStorage.getItem('fluent_buddy_preferences');
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return typeof parsed?.selectedPolishVoiceURI === 'string' ? parsed.selectedPolishVoiceURI : '';
  } catch {
    return '';
  }
}

export interface SpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

let activeSpeakGeneration = 0;
let activeSafetyTimer: number | null = null;
let activeEndPollTimer: number | null = null;
// Strong module-level reference prevents Chrome/Chromium from garbage-collecting active utterances mid-sentence
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activePendingFinishCallback: (() => void) | null = null;

const APP_MUTE_STORAGE_KEY = 'fluent_buddy_app_muted_v1';
let appAudioMutedCached: boolean | null = null;
const activeAudioContexts = new Set<AudioContext>();

export function isAppAudioMuted(): boolean {
  if (appAudioMutedCached !== null) return appAudioMutedCached;
  try {
    const raw = localStorage.getItem(APP_MUTE_STORAGE_KEY);
    appAudioMutedCached = raw === 'true';
    return appAudioMutedCached;
  } catch {
    return false;
  }
}

export function setAppAudioMuted(muted: boolean): void {
  appAudioMutedCached = muted;
  try {
    localStorage.setItem(APP_MUTE_STORAGE_KEY, String(muted));
  } catch {}
  if (muted) {
    stopSpeaking();
    for (const ctx of Array.from(activeAudioContexts)) {
      try {
        void ctx.close();
      } catch {}
    }
    activeAudioContexts.clear();
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fluent-buddy-mute-change', { detail: { muted } }));
  }
}

export function subscribeAppAudioMute(listener: (muted: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    listener(Boolean(detail?.muted ?? isAppAudioMuted()));
  };
  window.addEventListener('fluent-buddy-mute-change', handler);
  return () => window.removeEventListener('fluent-buddy-mute-change', handler);
}

/**
 * Plays distinct, unmistakable sound cues that strictly respect the global mute button:
 * - 'success': Bright 3-note ascending major arpeggio chime (C5 -> E5 -> G5 + C6 harmonic bell)
 *              clearly different from all other sounds so the user immediately hears correct pronunciation.
 * - 'next' / 'retry': Soft, low, muted descending wood tone (285 Hz -> 215 Hz).
 * - 'tick': Crisp, short countdown click (350 Hz).
 * - 'prompt': Gentle ready-to-speak tone (440 Hz).
 */
export function playAppFeedbackSound(
  type: 'success' | 'next' | 'tick' | 'prompt' | 'retry',
  localSoundEnabled: boolean = true
): void {
  if (!localSoundEnabled || isAppAudioMuted()) return;
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx: AudioContext = new AudioCtx();
    activeAudioContexts.add(ctx);
    const now = ctx.currentTime;

    if (type === 'success') {
      // Distinct, celebratory 3-note ascending C-major chime (C5 -> E5 -> G5 + C6 bell)
      const notes = [
        { freq: 523.25, start: 0.0, dur: 0.11, vol: 0.09, wave: 'triangle' as OscillatorType },
        { freq: 659.25, start: 0.09, dur: 0.11, vol: 0.1, wave: 'triangle' as OscillatorType },
        { freq: 783.99, start: 0.18, dur: 0.28, vol: 0.11, wave: 'triangle' as OscillatorType },
        { freq: 1046.5, start: 0.18, dur: 0.32, vol: 0.07, wave: 'sine' as OscillatorType }
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = n.wave;
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.001, now + n.start);
        gain.gain.linearRampToValueAtTime(n.vol, now + n.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
      setTimeout(() => {
        activeAudioContexts.delete(ctx);
        try {
          void ctx.close();
        } catch {}
      }, 600);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'next' || type === 'retry') {
      // Low, soft descending tone for skipped/missed card — clearly different from success chime
      osc.type = 'sine';
      osc.frequency.setValueAtTime(285, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (type === 'prompt') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.11);
    } else {
      // 'tick'
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    setTimeout(() => {
      activeAudioContexts.delete(ctx);
      try {
        void ctx.close();
      } catch {}
    }, 280);
  } catch {
    // Ignore audio context restrictions
  }
}

function clearActiveTimers() {
  if (activeSafetyTimer !== null) {
    clearBackgroundSafeTimeout(activeSafetyTimer);
    activeSafetyTimer = null;
  }
  if (activeEndPollTimer !== null) {
    clearBackgroundSafeTimeout(activeEndPollTimer);
    activeEndPollTimer = null;
  }
}

export function stopSpeaking() {
  activeSpeakGeneration++;
  clearActiveTimers();
  activeUtterance = null;
  const pendingCb = activePendingFinishCallback;
  activePendingFinishCallback = null;
  if (typeof window !== 'undefined') {
    try {
      (window as any).AndroidTTS?.stop?.();
    } catch {}
    if ('speechSynthesis' in window) {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    }
  }
  if (pendingCb) {
    try {
      pendingCb();
    } catch {}
  }
}

const POLISH_DIACRITIC_REGEX = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;
const COMMON_POLISH_TOKENS = new Set([
  'nie', 'jest', 'czy', 'jak', 'sie', 'się', 'znaczy', 'kiedy', 'dlaczego',
  'czas', 'uzywamy', 'używamy', 'zdaniu', 'czyli', 'poniewaz', 'ponieważ',
  'chodzi', 'przyklad', 'przykład', 'oznacza', 'polsku', 'angielsku', 'mowimy',
  'mówimy', 'czasu', 'czasownik', 'forma', 'krotko', 'krótko', 'wytlumacze',
  'wytłumaczę', 'zrozumiec', 'zrozumieć', 'chodziło', 'chodzilo', 'tutaj',
  'wtedy', 'zawsze', 'przeszlosci', 'przeszłości', 'teraz', 'jesli', 'jeśli',
  'albo', 'bardzo', 'dobrze', 'tylko', 'przez', 'przed', 'ktory', 'który'
]);

/**
 * Automatically detects whether a sentence/segment is in Polish so the TTS engine
 * can seamlessly switch to a native Polish voice (pl-PL) for explanations and
 * return to the selected English voice (en-US / en-GB) for English sentences.
 */
export function isPolishSegment(text: string): boolean {
  if (!text) return false;
  if (POLISH_DIACRITIC_REGEX.test(text)) return true;
  const tokens = text
    .toLowerCase()
    .replace(/[^a-ząćęłńóśźż\s]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return false;
  let polishHits = 0;
  for (const tok of tokens) {
    if (COMMON_POLISH_TOKENS.has(tok)) {
      polishHits++;
      if (polishHits >= 2) return true;
    }
  }
  return tokens.length <= 3 && polishHits >= 1;
}

function resolveBestPolishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const plVoices = voices.filter((v) => /^pl([-_]|$)/i.test((v.lang || '').trim()));
  if (plVoices.length === 0) return null;

  const scorePlVoice = (v: SpeechSynthesisVoice): number => {
    const name = (v.name || '').toLowerCase();
    let score = 0;
    if (name.includes('natural') || name.includes('neural')) score += 60;
    if (name.includes('google') && name.includes('polski')) score += 55;
    if (name.includes('zofia') || name.includes('marek') || name.includes('agnieszka')) score += 50;
    if (name.includes('online') || name.includes('premium') || name.includes('enhanced')) score += 35;
    if (name.includes('paulina') || name.includes('krzysztof') || name.includes('ewa')) score += 25;
    if (!v.localService) score += 10;
    return score;
  };

  return [...plVoices].sort((a, b) => scorePlVoice(b) - scorePlVoice(a))[0] || plVoices[0];
}

function buildUtterance(
  text: string,
  accent: 'american' | 'british' = 'american',
  rate: number = 0.95,
  voiceURI: string = '',
  pitch?: number,
  forcePolish: boolean = false,
  explicitPolishVoiceURI?: string
): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text);
  const safeVoiceURI = voiceURI.startsWith('gemini:') ? '' : voiceURI;
  const voices = window.speechSynthesis.getVoices();
  const isPolish = forcePolish || isPolishSegment(text);

  if (isPolish) {
    const targetPlURI = explicitPolishVoiceURI !== undefined ? explicitPolishVoiceURI : getStoredPolishVoiceURI();
    const { voice: plVoice, preset: plPreset, lang: plLang } = resolvePolishVoiceForSpeech(voices, targetPlURI);
    const storedPitch = getStoredSpeechPitch();
    const effectivePitch =
      typeof pitch === 'number'
        ? pitch
        : plPreset?.defaultPitch !== undefined
        ? plPreset.defaultPitch
        : typeof storedPitch === 'number'
        ? storedPitch
        : 1.0;

    const effectiveRate = rate || plPreset?.defaultRate || 0.98;
    utterance.rate = Math.min(2, Math.max(0.5, effectiveRate));
    utterance.pitch = Math.min(2, Math.max(0.5, effectivePitch));
    utterance.lang = plVoice?.lang || plLang || 'pl-PL';
    if (plVoice) {
      utterance.voice = plVoice;
    }
    return utterance;
  }

  const { voice: selectedVoice, preset, lang } = resolveVoiceForSpeech(voices, safeVoiceURI, accent);

  const storedPitch = getStoredSpeechPitch();
  const effectivePitch =
    typeof pitch === 'number'
      ? pitch
      : typeof storedPitch === 'number'
      ? storedPitch
      : preset?.defaultPitch ?? 1.0;

  utterance.rate = Math.min(2, Math.max(0.5, rate || preset?.defaultRate || 0.95));
  utterance.pitch = Math.min(2, Math.max(0.5, effectivePitch));
  utterance.lang = selectedVoice?.lang || lang;

  if (selectedVoice) {
    utterance.voice = selectedVoice;
  }

  return utterance;
}

/**
 * Splits overly long text (> 180 chars without .!?) at natural pauses so Chromium never hits its ~15s TTS cutoff.
 */
function splitLongChunk(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= 180) return trimmed ? [trimmed] : [];
  const parts: string[] = [];
  let remaining = trimmed;
  while (remaining.length > 180) {
    let splitIdx = -1;
    const windowStr = remaining.slice(0, 180);
    for (const sep of ['. ', '! ', '? ', '; ', ', ', ' ']) {
      const idx = windowStr.lastIndexOf(sep);
      if (idx >= 60) {
        splitIdx = idx + sep.length;
        break;
      }
    }
    if (splitIdx === -1) splitIdx = 180;
    const head = remaining.slice(0, splitIdx).trim();
    if (head) parts.push(head);
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

/**
 * Splits a multi-sentence message into language-homogeneous chunks (PL vs EN)
 * so bilingual responses switch cleanly between Polish and English voices.
 */
function splitBilingualSentences(text: string): string[] {
  const rawSentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSentences.length <= 1) return splitLongChunk(text);
  const hasMixedLangs =
    rawSentences.some((s) => isPolishSegment(s)) &&
    rawSentences.some((s) => !isPolishSegment(s));
  if (!hasMixedLangs) return splitLongChunk(text);
  const result: string[] = [];
  for (const s of rawSentences) {
    result.push(...splitLongChunk(s));
  }
  return result;
}

export function speakText(
  text: string,
  accent: 'american' | 'british' = 'american',
  rate: number = 0.95,
  voiceURI: string = '',
  pitch?: number,
  callbacks?: SpeakCallbacks
) {
  if (isAppAudioMuted()) {
    stopSpeaking();
    callbacks?.onEnd?.();
    return;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onEnd?.();
    return;
  }

  try {
    (window as any).AndroidNativeApp?.enforceMediaVolumeStream?.();
  } catch {}

  const cleanText = text.trim();
  if (!cleanText) {
    callbacks?.onEnd?.();
    return;
  }

  const segments = splitBilingualSentences(cleanText);
  if (segments.length > 1) {
    const streamer = createStreamingSpeaker({
      accent,
      rate,
      voiceURI,
      pitch,
      onStart: callbacks?.onStart,
      onAllEnd: callbacks?.onEnd,
    });
    for (const seg of segments) {
      streamer.pushDelta(seg.endsWith('.') || seg.endsWith('!') || seg.endsWith('?') ? `${seg} ` : `${seg}. `);
    }
    streamer.finish();
    return;
  }

  const wasSpeaking =
    !(window as any).AndroidTTS &&
    Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
  stopSpeaking();
  const myGen = activeSpeakGeneration;
  const utterance = buildUtterance(cleanText, accent, rate, voiceURI, pitch);
  activeUtterance = utterance;

  let finished = false;
  const finishOnce = (isErr = false, forceFromCancel = false) => {
    if (finished) return;
    if (!forceFromCancel && myGen !== activeSpeakGeneration) return;
    finished = true;
    clearActiveTimers();
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
    if (activePendingFinishCallback === cancelHandler) {
      activePendingFinishCallback = null;
    }
    if (isErr && !forceFromCancel) {
      callbacks?.onError?.();
    }
    callbacks?.onEnd?.();
  };
  const cancelHandler = () => finishOnce(false, true);
  activePendingFinishCallback = cancelHandler;

  const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
  const waitUntilNotSpeaking = (pollsRemaining = 24) => {
    if (finished || myGen !== activeSpeakGeneration) return;
    if (window.speechSynthesis.speaking && pollsRemaining > 0) {
      activeSafetyTimer = backgroundSafeTimeout(() => waitUntilNotSpeaking(pollsRemaining - 1), 500);
    } else {
      finishOnce(false);
    }
  };

  const scheduleSpeakingWatchdog = () => {
    clearActiveTimers();
    const maxExpectedMs = Math.max(
      4500,
      Math.round((wordCount * 850) / Math.max(0.55, utterance.rate)) + 3000
    );
    activeSafetyTimer = backgroundSafeTimeout(() => {
      waitUntilNotSpeaking(12);
    }, maxExpectedMs);
  };

  utterance.onstart = () => {
    if (myGen === activeSpeakGeneration) {
      callbacks?.onStart?.();
      scheduleSpeakingWatchdog();
    }
  };
  utterance.onend = () => finishOnce(false);
  utterance.onerror = () => finishOnce(true);

  const initialWatchdogMs = Math.max(
    4000,
    Math.round((wordCount * 800) / Math.max(0.55, utterance.rate)) + 2500
  );
  activeSafetyTimer = backgroundSafeTimeout(() => {
    if (finished || myGen !== activeSpeakGeneration) return;
    if (!window.speechSynthesis.speaking) {
      finishOnce(false);
    } else {
      scheduleSpeakingWatchdog();
    }
  }, initialWatchdogMs);

  const isScreenHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (wasSpeaking && !isScreenHidden) {
    backgroundSafeTimeout(() => {
      if (!finished && myGen === activeSpeakGeneration) {
        window.speechSynthesis.speak(utterance);
      }
    }, 45);
  } else {
    window.speechSynthesis.speak(utterance);
  }
}

/**
 * Speaks Polish text using the user's selected Polish lector (`selectedPolishVoiceURI`)
 * with full Android native TTS & browser speechSynthesis support.
 */
export function speakPolishText(
  textPl: string,
  rate: number = 0.98,
  polishVoiceURI?: string,
  pitch?: number,
  callbacks?: SpeakCallbacks
) {
  if (isAppAudioMuted()) {
    stopSpeaking();
    callbacks?.onEnd?.();
    return;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onEnd?.();
    return;
  }

  try {
    (window as any).AndroidNativeApp?.enforceMediaVolumeStream?.();
  } catch {}

  const cleanText = textPl.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    callbacks?.onEnd?.();
    return;
  }

  const wasSpeaking =
    !(window as any).AndroidTTS &&
    Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
  stopSpeaking();
  const myGen = activeSpeakGeneration;
  const utterance = buildUtterance(cleanText, 'american', rate, '', pitch, true, polishVoiceURI);
  activeUtterance = utterance;

  let finished = false;
  const finishOnce = (isErr = false, forceFromCancel = false) => {
    if (finished) return;
    if (!forceFromCancel && myGen !== activeSpeakGeneration) return;
    finished = true;
    clearActiveTimers();
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
    if (activePendingFinishCallback === cancelHandler) {
      activePendingFinishCallback = null;
    }
    if (isErr && !forceFromCancel) {
      callbacks?.onError?.();
    }
    callbacks?.onEnd?.();
  };
  const cancelHandler = () => finishOnce(false, true);
  activePendingFinishCallback = cancelHandler;

  const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
  const waitUntilNotSpeaking = (pollsRemaining = 24) => {
    if (finished || myGen !== activeSpeakGeneration) return;
    if (window.speechSynthesis.speaking && pollsRemaining > 0) {
      activeSafetyTimer = backgroundSafeTimeout(() => waitUntilNotSpeaking(pollsRemaining - 1), 500);
    } else {
      finishOnce(false);
    }
  };

  const scheduleSpeakingWatchdog = () => {
    clearActiveTimers();
    const maxExpectedMs = Math.max(
      4500,
      Math.round((wordCount * 850) / Math.max(0.55, utterance.rate)) + 3000
    );
    activeSafetyTimer = backgroundSafeTimeout(() => {
      waitUntilNotSpeaking(12);
    }, maxExpectedMs);
  };

  utterance.onstart = () => {
    if (myGen === activeSpeakGeneration) {
      callbacks?.onStart?.();
      scheduleSpeakingWatchdog();
    }
  };
  utterance.onend = () => finishOnce(false);
  utterance.onerror = () => finishOnce(true);

  const initialWatchdogMs = Math.max(
    4000,
    Math.round((wordCount * 800) / Math.max(0.55, utterance.rate)) + 2500
  );
  activeSafetyTimer = backgroundSafeTimeout(() => {
    if (finished || myGen !== activeSpeakGeneration) return;
    if (!window.speechSynthesis.speaking) {
      finishOnce(false);
    } else {
      scheduleSpeakingWatchdog();
    }
  }, initialWatchdogMs);

  const isScreenHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (wasSpeaking && !isScreenHidden) {
    backgroundSafeTimeout(() => {
      if (!finished && myGen === activeSpeakGeneration) {
        window.speechSynthesis.speak(utterance);
      }
    }, 45);
  } else {
    window.speechSynthesis.speak(utterance);
  }
}

export interface StreamingSpeaker {
  pushDelta: (delta: string) => void;
  finish: () => void;
  cancel: () => void;
}

/**
 * Queues and speaks complete sentences immediately as text streams in from SSE,
 * notifying onStart synchronously on first queued sentence and waiting until
 * browser speechSynthesis is truly idle before invoking onAllEnd for Hands-Free.
 */
export function createStreamingSpeaker(options: {
  accent: 'american' | 'british';
  rate: number;
  voiceURI: string;
  pitch?: number;
  onStart?: () => void;
  onAllEnd?: () => void;
}): StreamingSpeaker {
  stopSpeaking();
  const myGen = activeSpeakGeneration;

  let textBuffer = '';
  const sentenceQueue: string[] = [];
  let isSpeakingQueue = false;
  let streamFinished = false;
  let startedNotified = false;
  let allEndedNotified = false;
  let canceled = isAppAudioMuted();

  const notifyStartOnce = () => {
    if (startedNotified || canceled || myGen !== activeSpeakGeneration) return;
    startedNotified = true;
    options.onStart?.();
  };

  const notifyAllEndWhenTrulySilent = (pollsLeft = 25, forceFromCancel = false) => {
    if (allEndedNotified) return;
    if (!forceFromCancel && (canceled || myGen !== activeSpeakGeneration)) return;
    if (
      !forceFromCancel &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending) &&
      pollsLeft > 0
    ) {
      activeEndPollTimer = backgroundSafeTimeout(() => notifyAllEndWhenTrulySilent(pollsLeft - 1), 160);
      return;
    }
    allEndedNotified = true;
    clearActiveTimers();
    activeUtterance = null;
    if (activePendingFinishCallback === streamCancelHandler) {
      activePendingFinishCallback = null;
    }
    options.onAllEnd?.();
  };
  const streamCancelHandler = () => notifyAllEndWhenTrulySilent(0, true);
  activePendingFinishCallback = streamCancelHandler;

  const speakNext = () => {
    if (canceled || myGen !== activeSpeakGeneration) return;
    if (isSpeakingQueue) return;

    const nextSentence = sentenceQueue.shift();
    if (!nextSentence) {
      if (streamFinished) {
        notifyAllEndWhenTrulySilent();
      }
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      sentenceQueue.length = 0;
      if (streamFinished) notifyAllEndWhenTrulySilent(0);
      return;
    }

    // Mark speaking synchronously BEFORE speechSynthesis.speak() so Hands-Free never opens the mic during TTS init
    notifyStartOnce();
    isSpeakingQueue = true;

    const utterance = buildUtterance(
      nextSentence,
      options.accent,
      options.rate,
      options.voiceURI,
      options.pitch
    );
    activeUtterance = utterance;

    let doneThis = false;
    const onDone = () => {
      if (doneThis || canceled || myGen !== activeSpeakGeneration) return;
      doneThis = true;
      clearActiveTimers();
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      isSpeakingQueue = false;
      speakNext();
    };

    const words = nextSentence.split(/\s+/).filter(Boolean).length;
    const armSpeakingWatchdog = () => {
      clearActiveTimers();
      const watchdogMs = Math.max(
        7000,
        Math.round((words * 1050) / Math.max(0.6, utterance.rate)) + 5000
      );
      activeSafetyTimer = backgroundSafeTimeout(() => {
        if (doneThis || canceled || myGen !== activeSpeakGeneration) return;
        if (window.speechSynthesis.speaking) {
          // Do not cut off if the voice engine is genuinely still speaking this sentence
          activeSafetyTimer = backgroundSafeTimeout(onDone, 3000);
        } else {
          onDone();
        }
      }, watchdogMs);
    };

    utterance.onstart = () => {
      if (!canceled && myGen === activeSpeakGeneration) {
        notifyStartOnce();
        armSpeakingWatchdog();
      }
    };
    utterance.onend = onDone;
    utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
      // 'interrupted' / 'canceled' happen only when stopSpeaking was called externally
      if (ev?.error === 'canceled' || ev?.error === 'interrupted') {
        if (canceled || myGen !== activeSpeakGeneration) return;
      }
      onDone();
    };

    // Startup watchdog in case browser drops onstart entirely
    clearActiveTimers();
    activeSafetyTimer = backgroundSafeTimeout(() => {
      if (doneThis || canceled || myGen !== activeSpeakGeneration) return;
      if (window.speechSynthesis.speaking) {
        armSpeakingWatchdog();
      } else {
        onDone();
      }
    }, 8000);

    window.speechSynthesis.speak(utterance);
  };

  const enqueueClean = (raw: string) => {
    const cleaned = raw.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    const chunks = splitLongChunk(cleaned);
    if (chunks.length === 0) return;
    notifyStartOnce();
    sentenceQueue.push(...chunks);
    speakNext();
  };

  return {
    pushDelta(delta: string) {
      if (canceled || myGen !== activeSpeakGeneration || !delta) return;
      textBuffer += delta;

      // Flush complete sentences (. ! ? followed by whitespace or newline)
      while (true) {
        const match = textBuffer.match(/^([\s\S]*?[.!?])(?:\s+|\n+)([\s\S]*)$/);
        if (!match) break;
        const completeSentence = match[1].trim();
        textBuffer = match[2];
        if (completeSentence.length >= 2) {
          enqueueClean(completeSentence);
        }
      }
    },
    finish() {
      if (canceled || myGen !== activeSpeakGeneration) return;
      streamFinished = true;
      if (textBuffer.trim()) {
        const rest = textBuffer;
        textBuffer = '';
        enqueueClean(rest);
      } else if (!isSpeakingQueue && sentenceQueue.length === 0) {
        notifyAllEndWhenTrulySilent();
      }
    },
    cancel() {
      canceled = true;
      textBuffer = '';
      sentenceQueue.length = 0;
      isSpeakingQueue = false;
      stopSpeaking();
    }
  };
}
