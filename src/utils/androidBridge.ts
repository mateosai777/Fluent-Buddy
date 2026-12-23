/**
 * Native Android WebView Bridge for FluentBuddy-Samsung-S22.apk
 * Bridges window.speechSynthesis -> android.speech.tts.TextToSpeech
 * and window.SpeechRecognition -> android.speech.SpeechRecognizer
 * when running inside the compiled native Android APK.
 * Completely no-op in standard desktop/mobile browsers.
 */

interface AndroidTTSBridge {
  speak: (text: string, lang: string, rate: number, pitch: number, utteranceId: string) => void;
  stop: () => void;
  isSpeaking: () => boolean;
}

interface AndroidSTTBridge {
  startListening: (lang: string, continuous: boolean, interimResults: boolean) => void;
  stopListening: () => void;
  cancelListening: () => void;
}

interface AndroidNativeAppBridge {
  getVersionName?: () => string;
  keepScreenOn?: (enabled: boolean) => void;
  setScreenBacklightDimmed?: (dimmed: boolean) => void;
  requestIgnoreBatteryOptimizations?: () => void;
  performOtaUpdate?: (sourceBaseUrl: string, isGitHubRaw: boolean) => void;
  restartApp?: () => void;
}

interface AndroidCarMediaBridge {
  updateMediaSession?: (
    title: string,
    artist: string,
    album: string,
    isPlaying: boolean,
    trackNum: number,
    totalTracks: number
  ) => void;
  clearMediaSession?: () => void;
  engageCarRadioMute?: (enable: boolean) => void;
  isCarRadioMuteActive?: () => boolean;
  openAndroidAutoSettings?: () => void;
  isCarMediaServiceRegistered?: () => boolean;
  getNativeApkVersion?: () => string;
  downloadLatestApkInBrowser?: () => void;
}

export type CarMediaHardwareCommand =
  | 'next'
  | 'prev'
  | 'repeat'
  | 'mark_hard'
  | 'play'
  | 'pause'
  | 'play_pause'
  | 'start_radio'
  | 'start_interactive';

declare global {
  interface Window {
    AndroidTTS?: AndroidTTSBridge;
    AndroidSTT?: AndroidSTTBridge;
    AndroidNativeApp?: AndroidNativeAppBridge;
    AndroidCarMedia?: AndroidCarMediaBridge;
    __onAndroidCarMediaCommand?: (cmd: CarMediaHardwareCommand) => void;
    __onAndroidTtsStart?: (utteranceId: string) => void;
    __onAndroidTtsEnd?: (utteranceId: string) => void;
    __onAndroidTtsError?: (utteranceId: string, errorMsg?: string) => void;
    __onAndroidSttStart?: () => void;
    __onAndroidSttPartial?: (transcript: string) => void;
    __onAndroidSttResult?: (transcript: string) => void;
    __onAndroidSttError?: (errorCode: string) => void;
    __onAndroidSttEnd?: () => void;
    __onAndroidOtaComplete?: (result: {
      success: boolean;
      version?: string;
      commitHash?: string;
      updatedCount?: number;
      updatedFiles?: string[];
      error?: string;
    }) => void;
  }
}

export function isStandaloneAndroidApk(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    Boolean(window.AndroidNativeApp) ||
    Boolean(window.AndroidTTS) ||
    window.location.hostname === 'fluentbuddy.local'
  );
}

export function initAndroidNativeBridge(): void {
  if (typeof window === 'undefined') return;

  // 1. Native Android TextToSpeech -> window.speechSynthesis polyfill
  if (window.AndroidTTS) {
    const ttsBridge = window.AndroidTTS;
    let utteranceCounter = 0;
    let currentUtterance: any = null;
    let currentUtteranceId = '';
    let isCurrentlySpeaking = false;

    const syntheticVoices: any[] = [
      {
        voiceURI: 'android-en-US-native',
        name: 'Google US English (Android S22 Native)',
        lang: 'en-US',
        localService: true,
        default: true
      },
      {
        voiceURI: 'android-en-GB-native',
        name: 'Google UK English (Android S22 Native)',
        lang: 'en-GB',
        localService: true,
        default: false
      },
      {
        voiceURI: 'android-pl-PL-native',
        name: 'Google Polski (Android S22 Native)',
        lang: 'pl-PL',
        localService: true,
        default: false
      }
    ];

    class AndroidUtterance {
      text: string;
      lang = 'en-US';
      rate = 1.0;
      pitch = 1.0;
      volume = 1.0;
      voice: any = null;
      onstart: ((ev?: any) => void) | null = null;
      onend: ((ev?: any) => void) | null = null;
      onerror: ((ev?: any) => void) | null = null;
      onpause: ((ev?: any) => void) | null = null;
      onresume: ((ev?: any) => void) | null = null;
      onmark: ((ev?: any) => void) | null = null;
      onboundary: ((ev?: any) => void) | null = null;

      constructor(text = '') {
        this.text = String(text || '');
      }
    }

    if (typeof (window as any).SpeechSynthesisUtterance === 'undefined') {
      (window as any).SpeechSynthesisUtterance = AndroidUtterance;
    }

    window.__onAndroidTtsStart = (uid: string) => {
      if (uid === currentUtteranceId && currentUtterance) {
        isCurrentlySpeaking = true;
        try {
          currentUtterance.onstart?.({ type: 'start', utterance: currentUtterance });
        } catch {
          // ignore callback errors
        }
      }
    };

    window.__onAndroidTtsEnd = (uid: string) => {
      if (uid === currentUtteranceId && currentUtterance) {
        const finished = currentUtterance;
        isCurrentlySpeaking = false;
        currentUtterance = null;
        try {
          finished.onend?.({ type: 'end', utterance: finished });
        } catch {
          // ignore
        }
      }
    };

    window.__onAndroidTtsError = (uid: string, errorMsg?: string) => {
      if (uid === currentUtteranceId && currentUtterance) {
        const failed = currentUtterance;
        isCurrentlySpeaking = false;
        currentUtterance = null;
        try {
          failed.onerror?.({ type: 'error', error: errorMsg || 'synthesis-failed', utterance: failed });
        } catch {
          // ignore
        }
      }
    };

    const nativeSpeechSynthesis = {
      get speaking() {
        try {
          return isCurrentlySpeaking || Boolean(ttsBridge.isSpeaking());
        } catch {
          return isCurrentlySpeaking;
        }
      },
      pending: false,
      paused: false,
      onvoiceschanged: null as (() => void) | null,
      getVoices: () => syntheticVoices,
      cancel: () => {
        const prev = currentUtterance;
        isCurrentlySpeaking = false;
        currentUtterance = null;
        currentUtteranceId = '';
        try {
          ttsBridge.stop();
        } catch {
          // ignore
        }
        if (prev) {
          try {
            prev.onend?.({ type: 'end', utterance: prev });
          } catch {
            // ignore
          }
        }
      },
      pause: () => {
        try {
          ttsBridge.stop();
        } catch {
          // ignore
        }
      },
      resume: () => {},
      speak: (utterance: any) => {
        if (!utterance || !String(utterance.text || '').trim()) {
          utterance?.onend?.({ type: 'end', utterance });
          return;
        }
        const prev = currentUtterance;
        if (prev && prev !== utterance) {
          currentUtterance = null;
          currentUtteranceId = '';
          try {
            prev.onend?.({ type: 'end', utterance: prev });
          } catch {
            // ignore
          }
        }
        utteranceCounter++;
        const uid = `fb_utt_${utteranceCounter}`;
        currentUtterance = utterance;
        currentUtteranceId = uid;
        isCurrentlySpeaking = true;

        const lang = utterance.lang || utterance.voice?.lang || 'en-US';
        const rate = typeof utterance.rate === 'number' ? utterance.rate : 1.0;
        const pitch = typeof utterance.pitch === 'number' ? utterance.pitch : 1.0;

        try {
          ttsBridge.speak(String(utterance.text), String(lang), rate, pitch, uid);
        } catch {
          isCurrentlySpeaking = false;
          currentUtterance = null;
          utterance.onerror?.({ type: 'error', error: 'native-bridge-failed' });
        }
      },
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    try {
      Object.defineProperty(window, 'speechSynthesis', {
        value: nativeSpeechSynthesis,
        configurable: true,
        writable: true
      });
    } catch {
      (window as any).speechSynthesis = nativeSpeechSynthesis;
    }
  }

  // 2. Native Android SpeechRecognizer -> window.SpeechRecognition & webkitSpeechRecognition polyfill
  if (window.AndroidSTT) {
    const sttBridge = window.AndroidSTT;
    let activeRecognizer: AndroidWebSpeechRecognition | null = null;

    class AndroidWebSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart: ((ev?: any) => void) | null = null;
      onresult: ((ev: any) => void) | null = null;
      onerror: ((ev: any) => void) | null = null;
      onend: ((ev?: any) => void) | null = null;
      private _results: Array<{ 0: { transcript: string; confidence: number }; length: number; isFinal: boolean }> = [];
      private _active = false;

      start() {
        activeRecognizer = this;
        this._results = [];
        this._active = true;
        try {
          sttBridge.startListening(this.lang || 'en-US', Boolean(this.continuous), Boolean(this.interimResults));
        } catch {
          this._active = false;
          this.onerror?.({ error: 'service-not-allowed' });
          this.onend?.({});
        }
      }

      stop() {
        this._active = false;
        if (activeRecognizer === this) {
          activeRecognizer = null;
        }
        try {
          sttBridge.stopListening();
        } catch {
          // ignore
        }
      }

      abort() {
        this._active = false;
        if (activeRecognizer === this) {
          activeRecognizer = null;
        }
        try {
          sttBridge.cancelListening();
        } catch {
          // ignore
        }
      }

      _handleStart() {
        if (!this._active) return;
        this.onstart?.({ type: 'start' });
      }

      _handlePartial(text: string) {
        if (!this._active || !text) return;
        const idx = this._results.length;
        const snapshot = [
          ...this._results,
          { 0: { transcript: text, confidence: 0.75 }, length: 1, isFinal: false }
        ];
        this.onresult?.({
          resultIndex: idx,
          results: snapshot
        });
      }

      _handleResult(text: string) {
        if (!text) return;
        const idx = this._results.length;
        this._results.push({
          0: { transcript: text, confidence: 0.95 },
          length: 1,
          isFinal: true
        });
        this.onresult?.({
          resultIndex: idx,
          results: [...this._results]
        });
      }

      _handleError(code: string) {
        this._active = false;
        this.onerror?.({ error: code || 'no-speech' });
      }

      _handleEnd() {
        this._active = false;
        this.onend?.({ type: 'end' });
      }
    }

    window.__onAndroidSttStart = () => activeRecognizer?._handleStart();
    window.__onAndroidSttPartial = (t: string) => activeRecognizer?._handlePartial(t);
    window.__onAndroidSttResult = (t: string) => activeRecognizer?._handleResult(t);
    window.__onAndroidSttError = (c: string) => activeRecognizer?._handleError(c);
    window.__onAndroidSttEnd = () => activeRecognizer?._handleEnd();

    (window as any).SpeechRecognition = AndroidWebSpeechRecognition;
    (window as any).webkitSpeechRecognition = AndroidWebSpeechRecognition;
  }

  // 3. Native Android Auto / Audi A4 B9.5 MIB3 MediaSession Command Bridge
  window.__onAndroidCarMediaCommand = (cmd: CarMediaHardwareCommand) => {
    window.dispatchEvent(
      new CustomEvent('fluent-buddy-car-media-command', { detail: { command: cmd } })
    );
  };
}
