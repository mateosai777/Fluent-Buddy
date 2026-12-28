import { resolveVoiceForSpeech, resolvePolishVoiceForSpeech } from './voiceCatalog';
import { isStandaloneAndroidApk } from '../utils/androidBridge';
import { verifyGeminiKeyStandalone, verifyGroqKeyStandalone } from './standaloneAiFallback';
import { backgroundSafeTimeout, clearBackgroundSafeTimeout } from '../utils/backgroundTimer';

export const DEFAULT_MODEL_LIST = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.1-pro-preview',
  'gemini-4-hydrogen'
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
  'chodzi', 'przyklad', 'przykład', 'np', 'oznacza', 'polsku', 'angielsku', 'mowimy',
  'mówimy', 'czasu', 'czasownik', 'czasowniku', 'przymiotnik', 'przymiotnika',
  'rzeczownik', 'rzeczownika', 'forma', 'formy', 'krotko', 'krótko', 'wytlumacze',
  'wytłumaczę', 'zrozumiec', 'zrozumieć', 'chodziło', 'chodzilo', 'tutaj',
  'wtedy', 'zawsze', 'przeszlosci', 'przeszłości', 'teraz', 'jesli', 'jeśli',
  'albo', 'bardzo', 'dobrze', 'tylko', 'przez', 'przed', 'ktory', 'który',
  'powiedz', 'powiedziec', 'powiedzieć', 'lepiej', 'zamiast', 'poprawnie',
  'blad', 'błąd', 'zdanie', 'wersja', 'wskazowka', 'wskazówka', 'prostu',
  'mozna', 'można', 'jestes', 'jesteś', 'tez', 'też', 'taki', 'taka',
  'brzmi', 'naturalnie', 'naturalniej', 'swietnie', 'świetnie',
  'sprobuj', 'spróbuj', 'powtorz', 'powtórz', 'pamietaj', 'pamiętaj',
  'uwaga', 'uwage', 'uwagę', 'dlatego', 'dokladnie', 'dokładnie',
  'oczywiscie', 'oczywiście', 'wyjasnienie', 'wyjaśnienie', 'tlumaczenie',
  'tłumaczenie', 'prosze', 'proszę', 'zwroc', 'zwróć', 'dodajemy',
  'stosujemy', 'tworzymy', 'słowo', 'slowo', 'słowa', 'slowa', 'wyrażenie',
  'wyrazenie', 'znaczenie', 'ale', 'oraz', 'lub', 'moze', 'może', 'wiec',
  'więc', 'juz', 'już', 'jeszcze', 'raz', 'naprawde', 'naprawdę', 'tak',
  'chciałeś', 'chciales', 'chciałaś', 'chcialas', 'powinno', 'musisz',
  'możesz', 'mozesz', 'po', 'ze', 'że', 'często', 'czesto', 'nigdy',
  'czasami', 'dzisiaj', 'wczoraj', 'jutro', 'sprawdź', 'sprawdz'
]);

// High-frequency English words that do NOT collide with common Polish words
// (intentionally omits 'i', 'a', 'to', 'do', 'o', 'in', 'no', 'on', 'ten', 'go', 'by', 'as', 'me'? -> 'me' IS unambiguous in Polish prose except acronym ME!)
const COMMON_ENGLISH_TOKENS = new Set([
  'the', 'and', 'you', 'your', 'yours', 'can', 'could', 'would', 'should',
  'please', 'tell', 'me', 'about', 'what', 'that', 'this', 'these', 'those',
  'with', 'from', 'when', 'where', 'why', 'how', 'which', 'who', 'whose',
  'have', 'has', 'had', 'are', 'was', 'were', 'been', 'being', 'will', 'shall',
  'for', 'of', 'is', 'am', 'be', 'my', 'our', 'their', 'his', 'her', 'its',
  'very', 'really', 'just', 'like', 'love', 'enjoy', 'feel', 'feeling',
  'but', 'watch', 'watching', 'movie', 'movies', 'film', 'films',
  'good', 'great', 'nice', 'well', 'yes', 'yeah', 'sure', 'course',
  'let', 'know', 'did', 'does', 'done', 'mean', 'meant', 'right', 'wrong',
  'because', 'after', 'before', 'while', 'during', 'until', 'since',
  'not', 'dont', 'im', 'its', 'youre', 'were', 'theyre', 'thats', 'whats',
  'doesnt', 'didnt', 'wont', 'cant', 'isnt', 'arent', 'wasnt', 'werent',
  'it', 'he', 'she', 'we', 'they', 'them', 'him', 'us', 'if', 'so',
  'some', 'any', 'many', 'more', 'most', 'much', 'also', 'then', 'than',
  'there', 'here', 'now', 'today', 'yesterday', 'tomorrow', 'always', 'never',
  'sometimes', 'often', 'usually', 'still', 'already', 'actually', 'maybe',
  'say', 'said', 'speak', 'talk', 'went', 'gone', 'want', 'need', 'think',
  'thought', 'make', 'made', 'get', 'got', 'take', 'took', 'see', 'saw',
  'try', 'tried', 'give', 'gave', 'come', 'came', 'use', 'used', 'work',
  'appreciate', 'character', 'characters', 'horror', 'scary', 'brave',
  'afraid', 'tired', 'happy', 'sorry', 'thanks', 'thank', 'hello', 'hey',
  'something', 'anything', 'nothing', 'everything', 'someone', 'everyone',
  'couldnt', 'wouldnt', 'shouldnt', 'havent', 'hasnt', 'hadnt', 'must', 'might'
]);

/**
 * Automatically detects whether a sentence/segment is predominantly Polish so the TTS engine
 * switches to a native Polish voice (pl-PL) for Polish explanations while keeping English
 * sentences on an English voice (en-US / en-GB) even if a single stray Polish word/diacritic
 * slips into the sentence (which would otherwise make pl-PL TTS expand English "me" as "Mistrzostwom Europy").
 */
export function isPolishSegment(text: string): boolean {
  if (!text) return false;
  // Normalize apostrophes before stripping punctuation so English contractions (don't, I'm) match cleanly
  const rawTokens = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-ząćęłńóśźż\s]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (rawTokens.length === 0) return false;

  let polishDictHits = 0;
  let polishDiacriticHits = 0;
  let englishHits = 0;

  for (const tok of rawTokens) {
    const hasDiacritic = POLISH_DIACRITIC_REGEX.test(tok);
    const inPlDict = COMMON_POLISH_TOKENS.has(tok);
    const inEnDict = COMMON_ENGLISH_TOKENS.has(tok);

    if (hasDiacritic) {
      polishDiacriticHits++;
    }
    if (inPlDict) {
      polishDictHits++;
    } else if (hasDiacritic) {
      // Unlisted Polish word containing a Polish diacritic (e.g. "zmęczony", "piła")
      polishDictHits++;
    }
    if (inEnDict && !hasDiacritic) {
      englishHits++;
    }
  }

  // Clearly English sentence even if 1 stray Polish word/diacritic appears (e.g. "Can you please, jak piła, tell me...")
  if (englishHits >= 2 && englishHits > polishDictHits) {
    return false;
  }

  // Strong Polish diacritic signal when English does not outnumber Polish
  if (polishDiacriticHits >= 1 && polishDictHits >= englishHits) {
    return true;
  }

  if (polishDictHits >= 2 && polishDictHits >= englishHits) {
    return true;
  }

  return rawTokens.length <= 3 && polishDictHits >= 1 && englishHits === 0;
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
  explicitPolishVoiceURI?: string,
  languageHint?: 'pl' | 'en'
): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text);
  const safeVoiceURI = voiceURI.startsWith('gemini:') ? '' : voiceURI;
  const voices = window.speechSynthesis.getVoices();
  const isPolish =
    forcePolish || (languageHint ? languageHint === 'pl' : isPolishSegment(text));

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

export interface BilingualChunk {
  text: string;
  isPolish: boolean;
}

const INLINE_QUOTED_REGEX =
  /"([^"\n]{2,})"|„([^”"\n]{2,})[”"]|“([^”\n]{2,})”|«([^»\n]{2,})»|(?:^|(?<=[\s:(\[—–-]))'([^'\n]{2,})'(?=$|[\s.,!?;:)\]])/g;

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/[*`#]+/g, '')
    .replace(/(^|\s)_+|_+(\s|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitUnquotedByColonAndSentences(raw: string): BilingualChunk[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Split around ": " when language switches across the colon (e.g. "Przykład: I feel good.")
  const colonParts = trimmed.split(/:\s+/);
  if (colonParts.length >= 2) {
    const built: BilingualChunk[] = [];
    for (let i = 0; i < colonParts.length; i++) {
      const partText = i < colonParts.length - 1 ? `${colonParts[i].trim()}:` : colonParts[i].trim();
      if (!partText) continue;
      built.push({ text: partText, isPolish: isPolishSegment(partText) });
    }
    const hasLangFlip = built.some((c) => c.isPolish) && built.some((c) => !c.isPolish);
    if (hasLangFlip) {
      const expanded: BilingualChunk[] = [];
      for (const item of built) {
        const sub = item.text
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (sub.length > 1) {
          for (const s of sub) expanded.push({ text: s, isPolish: isPolishSegment(s) });
        } else {
          expanded.push(item);
        }
      }
      return expanded;
    }
  }

  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) {
    return [{ text: trimmed, isPolish: isPolishSegment(trimmed) }];
  }
  return sentences.map((s) => ({ text: s, isPolish: isPolishSegment(s) }));
}

/**
 * Splits text into language-homogeneous chunks (PL vs EN), handling:
 * - inline quoted examples inside Polish explanations (e.g. Przykład: "I feel good, but I am very tired.")
 * - colon-separated unquoted examples (e.g. Przykład: I feel good, but I am very tired.)
 * - multi-sentence bilingual replies
 * Adjacent segments with the same detected language are merged back together.
 */
export function splitBilingualChunks(rawText: string): BilingualChunk[] {
  const cleaned = cleanTextForSpeech(rawText);
  if (!cleaned) return [];

  const rawChunks: BilingualChunk[] = [];
  let lastIndex = 0;
  INLINE_QUOTED_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_QUOTED_REGEX.exec(cleaned)) !== null) {
    const before = cleaned.slice(lastIndex, match.index);
    if (before.trim()) {
      rawChunks.push(...splitUnquotedByColonAndSentences(before));
    }

    const quotedInner = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? '').trim();
    if (quotedInner) {
      rawChunks.push({
        text: quotedInner,
        isPolish: isPolishSegment(quotedInner)
      });
    }
    lastIndex = INLINE_QUOTED_REGEX.lastIndex;
  }

  const tail = cleaned.slice(lastIndex);
  if (tail.trim()) {
    rawChunks.push(...splitUnquotedByColonAndSentences(tail));
  }

  if (rawChunks.length === 0) {
    return splitLongChunk(cleaned).map((c) => ({
      text: c,
      isPolish: isPolishSegment(c)
    }));
  }

  // Drop or fold punctuation-only fragments and merge adjacent same-language chunks
  const merged: BilingualChunk[] = [];
  for (const chunk of rawChunks) {
    let text = chunk.text.trim();
    if (!text) continue;

    // Strip leading stray punctuation after a closing quote (e.g. '", proszę.' -> 'proszę.')
    const isPurePunct = /^[\s.,!?;:()\[\]"„”'’«»—–-]+$/.test(text);
    if (isPurePunct) {
      if (merged.length > 0 && /[.!?]/.test(text) && !/[.!?]$/.test(merged[merged.length - 1].text)) {
        merged[merged.length - 1].text += text.replace(/["„”'’«»]+/g, '').trim();
      }
      continue;
    }

    text = text.replace(/^[,;:]+\s*/, '').trim();
    if (!text) continue;

    const prev = merged[merged.length - 1];
    if (prev && prev.isPolish === chunk.isPolish) {
      prev.text = `${prev.text} ${text}`.replace(/\s+/g, ' ').trim();
    } else {
      merged.push({ text, isPolish: chunk.isPolish });
    }
  }

  // Enforce Chromium safe chunk length per language segment
  const finalChunks: BilingualChunk[] = [];
  for (const item of merged) {
    const parts = splitLongChunk(item.text);
    for (const part of parts) {
      finalChunks.push({ text: part, isPolish: item.isPolish });
    }
  }
  return finalChunks;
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

  const chunks = splitBilingualChunks(cleanText);
  if (chunks.length > 1) {
    const streamer = createStreamingSpeaker({
      accent,
      rate,
      voiceURI,
      pitch,
      onStart: callbacks?.onStart,
      onAllEnd: callbacks?.onEnd,
    });
    streamer.enqueueChunks(chunks);
    streamer.finish();
    return;
  }

  const singleChunk = chunks[0] || { text: cleanText, isPolish: isPolishSegment(cleanText) };
  const wasSpeaking =
    !(window as any).AndroidTTS &&
    Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
  stopSpeaking();
  const myGen = activeSpeakGeneration;
  const utterance = buildUtterance(
    singleChunk.text,
    accent,
    rate,
    voiceURI,
    pitch,
    false,
    undefined,
    singleChunk.isPolish ? 'pl' : 'en'
  );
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
  enqueueChunks: (chunks: BilingualChunk[]) => void;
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
  const sentenceQueue: BilingualChunk[] = [];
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

    const nextChunk = sentenceQueue.shift();
    if (!nextChunk) {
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
      nextChunk.text,
      options.accent,
      options.rate,
      options.voiceURI,
      options.pitch,
      false,
      undefined,
      nextChunk.isPolish ? 'pl' : 'en'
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

    const words = nextChunk.text.split(/\s+/).filter(Boolean).length;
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
    const chunks = splitBilingualChunks(raw);
    if (chunks.length === 0) return;
    notifyStartOnce();
    sentenceQueue.push(...chunks);
    speakNext();
  };

  const hasUnclosedQuotes = (buf: string): boolean => {
    const straightCount = (buf.match(/"/g) || []).length;
    if (straightCount % 2 === 1) return true;
    const openPl = (buf.match(/„/g) || []).length;
    const closePl = (buf.match(/”/g) || []).length;
    const openCurly = (buf.match(/“/g) || []).length;
    if (openPl + openCurly > closePl) return true;
    return false;
  };

  return {
    enqueueChunks(chunks: BilingualChunk[]) {
      if (canceled || myGen !== activeSpeakGeneration || !chunks.length) return;
      notifyStartOnce();
      sentenceQueue.push(...chunks);
      speakNext();
    },
    pushDelta(delta: string) {
      if (canceled || myGen !== activeSpeakGeneration || !delta) return;
      textBuffer += delta;

      // Flush complete sentences (. ! ? plus optional closing quotes/brackets followed by whitespace/newline)
      while (true) {
        const match = textBuffer.match(/^([\s\S]*?[.!?]["”’»)\]]*)(?:\s+|\n+)([\s\S]*)$/);
        if (!match) break;
        const completeSentence = match[1].trim();
        // Wait for the closing quote so quoted English examples remain intact for the EN voice
        if (hasUnclosedQuotes(completeSentence) && textBuffer.length < 220) {
          break;
        }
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
