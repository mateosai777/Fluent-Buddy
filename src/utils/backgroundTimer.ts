/**
 * Background-Immune Timer & Audio Heartbeat Engine for Car Driver Mode
 *
 * Why this is needed when the phone screen is turned off / locked:
 * - On Android (Chrome / WebView), locking the screen (`document.visibilityState === 'hidden'`)
 *   causes Chromium's Intensive Timer Throttling / Page Freezer to throttle or freeze
 *   main-thread `window.setTimeout` after ~10–30 seconds.
 * - A dedicated Web Worker thread + an active Web Audio `AudioContext` silent carrier
 *   bypass main-thread UI timer suspension, ensuring driving session timers (3s thinking pause,
 *   TTS watchdogs, inter-phrase gaps) continue ticking accurately when the screen is off.
 */

let workerInstance: Worker | null = null;
let timerIdCounter = 1;
const pendingCallbacks = new Map<number, () => void>();
let backgroundAudioCtx: AudioContext | null = null;
let backgroundAudioOsc: OscillatorNode | null = null;

function ensureWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (workerInstance) {
    return workerInstance;
  }
  try {
    const workerCode = `
      const timers = new Map();
      self.onmessage = function(e) {
        const data = e.data || {};
        if (data.cmd === 'set') {
          const id = data.id;
          const ms = Math.max(0, Number(data.ms) || 0);
          const t = setTimeout(function() {
            timers.delete(id);
            self.postMessage({ id: id });
          }, ms);
          timers.set(id, t);
        } else if (data.cmd === 'clear') {
          const t = timers.get(data.id);
          if (t !== undefined) {
            clearTimeout(t);
            timers.delete(data.id);
          }
        }
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    worker.onmessage = (e: MessageEvent) => {
      const id = e.data?.id;
      if (typeof id === 'number') {
        const cb = pendingCallbacks.get(id);
        if (cb) {
          pendingCallbacks.delete(id);
          try {
            cb();
          } catch {
            // ignore callback errors
          }
        }
      }
    };
    workerInstance = worker;
    return worker;
  } catch {
    return null;
  }
}

/**
 * Schedules a timeout that continues firing accurately even when the phone screen is turned off.
 */
export function backgroundSafeTimeout(callback: () => void, ms: number): number {
  const id = ++timerIdCounter;
  const worker = ensureWorker();
  if (worker) {
    let fired = false;
    const runOnce = () => {
      if (fired) return;
      fired = true;
      pendingCallbacks.delete(id);
      callback();
    };
    pendingCallbacks.set(id, runOnce);
    worker.postMessage({ cmd: 'set', id, ms: Math.max(0, ms) });
    // Also set a fallback main-thread timer in case worker message is delayed
    window.setTimeout(runOnce, Math.max(0, ms) + 25);
    return id;
  }

  const nativeId = window.setTimeout(callback, Math.max(0, ms));
  return nativeId;
}

export function clearBackgroundSafeTimeout(id: number | null | undefined): void {
  if (typeof id !== 'number') return;
  pendingCallbacks.delete(id);
  if (workerInstance) {
    try {
      workerInstance.postMessage({ cmd: 'clear', id });
    } catch {
      // ignore
    }
  }
  try {
    window.clearTimeout(id);
  } catch {
    // ignore
  }
}

/**
 * Promise sleep that never freezes when the phone screen is locked.
 */
export function backgroundSafeSleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    backgroundSafeTimeout(resolve, ms);
  });
}

/**
 * Starts a continuous inaudible Web Audio API oscillator (-90 dBFS)
 * that keeps the Chromium / Android WebView audio render thread awake
 * when the phone screen is turned off or locked.
 */
export function startBackgroundAudioHeartbeat(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    if (!backgroundAudioCtx || backgroundAudioCtx.state === 'closed') {
      backgroundAudioCtx = new AudioCtx();
    }
    const ctx = backgroundAudioCtx;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!backgroundAudioOsc) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(40, ctx.currentTime);
      // Inaudible gain (0.0001) keeps the audio hardware pipeline active so Android does not suspend the process
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      backgroundAudioOsc = osc;
    }
  } catch {
    // ignore if AudioContext is blocked
  }
}

export function stopBackgroundAudioHeartbeat(): void {
  try {
    if (backgroundAudioOsc) {
      backgroundAudioOsc.stop();
      backgroundAudioOsc.disconnect();
      backgroundAudioOsc = null;
    }
    if (backgroundAudioCtx && backgroundAudioCtx.state !== 'closed') {
      backgroundAudioCtx.close().catch(() => {});
      backgroundAudioCtx = null;
    }
  } catch {
    // ignore
  }
}
