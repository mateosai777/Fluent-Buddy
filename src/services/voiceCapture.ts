/**
 * Pure Web Audio API Voice Capture + Adaptive VAD + 16 kHz Mono WAV Encoder.
 * Replaces English-only browser SpeechRecognition in AI Buddy so Polish words
 * spoken inside English sentences are captured cleanly without en-US bias or
 * dual-microphone hardware contention.
 */

export type VoiceCapturePhase = 'idle' | 'listening' | 'speaking';

export interface CapturedUtterance {
  wavBase64: string;
  mimeType: 'audio/wav';
  durationMs: number;
  estimatedConfidence: number;
}

export interface VoiceCaptureOptions {
  /** Returns current user-configured silence timeout in ms (1000–6000 ms). */
  getSilenceTimeoutMs: () => number;
  /** Called whenever phase transitions between 'listening' and 'speaking'. */
  onPhaseChange?: (phase: VoiceCapturePhase) => void;
  /** Real-time normalized microphone volume level (0–100) for UI equalizer bars. */
  onLevel?: (level: number) => void;
  /** Fired once an utterance completes (silence timeout, manual flush, or 30s cap). */
  onUtteranceReady: (utterance: CapturedUtterance) => void;
  /** Fired on mic permission or hardware errors. */
  onError?: (errorCode: 'not-allowed' | 'no-device' | 'unsupported' | 'unknown', message: string) => void;
  /** Optional external guard (e.g., TTS speaking) that pauses frame capture without tearing down the stream. */
  isPaused?: () => boolean;
}

const TARGET_SAMPLE_RATE = 16000;
const PRE_SPEECH_BUFFER_MS = 1200;
const MAX_UTTERANCE_MS = 30000;
const MIN_SPEECH_ACTIVE_MS = 40;
const NOISE_CALIBRATION_MS = 260;
const BASE_SPEECH_RMS_THRESHOLD = 0.0055;
const MIN_RMS_MARGIN_ABOVE_NOISE = 0.004;

export function wavBase64ToBlobUrl(wavBase64: string): string {
  try {
    const clean = wavBase64.replace(/^data:audio\/\w+;base64,/, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  } catch {
    return `data:audio/wav;base64,${wavBase64}`;
  }
}

function downsampleFloat32(
  input: Float32Array,
  inputRate: number,
  outputRate: number
): Float32Array {
  if (inputRate === outputRate) return input;
  const ratio = inputRate / outputRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(outputLength);

  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.min(
      input.length,
      Math.round((offsetResult + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeMonoWav16kBase64(chunks: Float32Array[], sourceSampleRate: number): string {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }
  if (totalLength === 0) return '';

  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const resampled = downsampleFloat32(merged, sourceSampleRate, TARGET_SAMPLE_RATE);

  // Automatic peak gain normalization so quiet mobile microphones are loud and clear for AI transcription
  let maxAbs = 0;
  for (let i = 0; i < resampled.length; i++) {
    const a = Math.abs(resampled[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 0.0012 && maxAbs < 0.65) {
    const gain = Math.min(18, 0.85 / maxAbs);
    for (let i = 0; i < resampled.length; i++) {
      resampled[i] = Math.max(-1, Math.min(1, resampled[i] * gain));
    }
  }

  const dataByteLength = resampled.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  // Standard RIFF/WAVE header (16 kHz, 16-bit signed PCM, mono)
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let writeOffset = 44;
  for (let i = 0; i < resampled.length; i++) {
    const s = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(writeOffset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    writeOffset += 2;
  }

  // Convert ArrayBuffer to Base64 in safe chunks (avoids call-stack overflow on long clips)
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export class VoiceCaptureSession {
  private options: VoiceCaptureOptions;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;

  private isDestroyed = false;
  private isPausedInternally = false;
  private phase: VoiceCapturePhase = 'idle';

  // Adaptive ambient noise calibration
  private calibrationStartMs = 0;
  private noiseSamples: number[] = [];
  private noiseFloorRms = 0.004;

  // Ring buffer kept before speech starts so the first syllable is never clipped
  private preSpeechChunks: Float32Array[] = [];
  private preSpeechSamples = 0;

  // Rolling full-utterance fallback buffer (up to 25s) so manual Stop/Send always has the full recording
  private allCapturedChunks: Float32Array[] = [];
  private allCapturedSamples = 0;
  private sessionCaptureStartMs = 0;

  // Active utterance PCM chunks
  private speechChunks: Float32Array[] = [];
  private speechStartedAtMs = 0;
  private lastVoiceDetectedAtMs = 0;
  private lastVoiceChunkIndex = 0;
  private activeVoiceDurationMs = 0;
  private peakVoiceRms = 0;
  private voiceRmsSum = 0;
  private voiceFrameCount = 0;
  private consecutiveVoiceFrames = 0;
  private lastLevelEmitMs = 0;

  constructor(options: VoiceCaptureOptions) {
    this.options = options;
  }

  async start(): Promise<boolean> {
    if (this.isDestroyed) return false;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.options.onError?.(
        'unsupported',
        'Twoja przeglądarka nie obsługuje nagrywania mikrofonu (getUserMedia).'
      );
      return false;
    }

    const AudioCtxCtor =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxCtor) {
      this.options.onError?.(
        'unsupported',
        'Twoja przeglądarka nie obsługuje Web Audio API.'
      );
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1
        }
      });

      try {
        (window as any).AndroidNativeApp?.enforceMediaVolumeStream?.();
      } catch {}

      if (this.isDestroyed) {
        stream.getTracks().forEach(t => t.stop());
        return false;
      }

      this.stream = stream;
      const audioCtx: AudioContext = new AudioCtxCtor();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      this.audioCtx = audioCtx;

      const sourceNode = audioCtx.createMediaStreamSource(stream);
      const processorNode = audioCtx.createScriptProcessor(4096, 1, 1);
      const silentGainNode = audioCtx.createGain();
      silentGainNode.gain.value = 0;

      this.sourceNode = sourceNode;
      this.processorNode = processorNode;
      this.silentGainNode = silentGainNode;

      this.resetBuffers();
      this.calibrationStartMs = Date.now();
      this.noiseSamples = [];
      this.noiseFloorRms = 0.004;

      processorNode.onaudioprocess = (event: AudioProcessingEvent) => {
        this.handleAudioFrame(event.inputBuffer.getChannelData(0), audioCtx.sampleRate);
      };

      sourceNode.connect(processorNode);
      processorNode.connect(silentGainNode);
      silentGainNode.connect(audioCtx.destination);

      this.setPhase('listening');
      return true;
    } catch (err: any) {
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.options.onError?.(
          'not-allowed',
          'Brak dostępu do mikrofonu. Zezwól przeglądarce na użycie mikrofonu i spróbuj ponownie.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.options.onError?.(
          'no-device',
          'Nie wykryto podłączonego mikrofonu na tym urządzeniu.'
        );
      } else {
        this.options.onError?.(
          'unknown',
          'Nie udało się uruchomić mikrofonu. Sprawdź ustawienia audio w przeglądarce.'
        );
      }
      this.destroy();
      return false;
    }
  }

  /** Temporarily pauses VAD/recording (e.g. while AI Buddy is speaking or transcribing) without closing the mic stream. */
  setPaused(paused: boolean) {
    if (this.isPausedInternally === paused) return;
    this.isPausedInternally = paused;
    this.resetBuffers();
    if (paused) {
      this.options.onLevel?.(0);
      if (this.phase !== 'idle') {
        this.setPhase('idle');
      }
    } else if (!this.isDestroyed && this.audioCtx) {
      this.calibrationStartMs = Date.now();
      this.noiseSamples = [];
      this.setPhase('listening');
    }
  }

  /** Immediately finalizes and emits whatever has been spoken so far (used when clicking Stop on the manual mic button or Send button). */
  flushCurrentUtterance(): CapturedUtterance | null {
    if (this.isDestroyed || !this.audioCtx) return null;

    const now = Date.now();
    const chunksToSend =
      this.speechChunks.length > 0
        ? this.speechChunks.slice()
        : this.allCapturedChunks.length > 0
        ? this.allCapturedChunks.slice()
        : this.preSpeechChunks.length > 0
        ? this.preSpeechChunks.slice()
        : [];

    if (chunksToSend.length === 0) {
      this.resetBuffers();
      return null;
    }

    const startMs = this.speechStartedAtMs || this.sessionCaptureStartMs || now - 800;
    const endMs = this.lastVoiceDetectedAtMs || now;
    const durationMs = Math.max(350, endMs - startMs);
    const confidence = this.computeAcousticConfidence(durationMs);
    this.resetBuffers();

    const wavBase64 = encodeMonoWav16kBase64(chunksToSend, this.audioCtx.sampleRate);
    if (!wavBase64 || wavBase64.length < 200) return null;

    return {
      wavBase64,
      mimeType: 'audio/wav',
      durationMs,
      estimatedConfidence: confidence
    };
  }

  destroy() {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.options.onLevel?.(0);
    this.setPhase('idle');
    this.resetBuffers();

    if (this.processorNode) {
      try {
        this.processorNode.onaudioprocess = null;
        this.processorNode.disconnect();
      } catch {}
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {}
      this.silentGainNode = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {}
      this.audioCtx = null;
    }
    if (this.stream) {
      try {
        this.stream.getTracks().forEach(track => track.stop());
      } catch {}
      this.stream = null;
    }
  }

  private setPhase(next: VoiceCapturePhase) {
    if (this.phase !== next) {
      this.phase = next;
      this.options.onPhaseChange?.(next);
    }
  }

  private resetBuffers() {
    this.preSpeechChunks = [];
    this.preSpeechSamples = 0;
    this.allCapturedChunks = [];
    this.allCapturedSamples = 0;
    this.sessionCaptureStartMs = Date.now();
    this.speechChunks = [];
    this.speechStartedAtMs = 0;
    this.lastVoiceDetectedAtMs = 0;
    this.lastVoiceChunkIndex = 0;
    this.activeVoiceDurationMs = 0;
    this.peakVoiceRms = 0;
    this.voiceRmsSum = 0;
    this.voiceFrameCount = 0;
    this.consecutiveVoiceFrames = 0;
  }

  private computeAcousticConfidence(speakingDurationMs: number): number {
    const avgVoiceRms =
      this.voiceFrameCount > 0 ? this.voiceRmsSum / this.voiceFrameCount : 0.04;
    const snr = avgVoiceRms / Math.max(0.003, this.noiseFloorRms);
    const snrScore = Math.min(1, Math.max(0, (snr - 1.5) / 7.5));
    const density = Math.min(1, this.activeVoiceDurationMs / Math.max(350, speakingDurationMs));
    const raw = 0.75 + snrScore * 0.15 + density * 0.08;
    return Math.round(Math.min(0.98, Math.max(0.72, raw)) * 100) / 100;
  }

  private handleAudioFrame(channelData: Float32Array, sampleRate: number) {
    if (this.isDestroyed) return;

    const externallyPaused = this.options.isPaused?.() ?? false;
    if (this.isPausedInternally || externallyPaused) {
      if (this.speechChunks.length > 0 || this.preSpeechChunks.length > 0 || this.allCapturedChunks.length > 0) {
        this.resetBuffers();
      }
      return;
    }

    const now = Date.now();
    const frameDurationMs = (channelData.length / sampleRate) * 1000;

    // Compute RMS volume for this frame
    let sumSq = 0;
    for (let i = 0; i < channelData.length; i++) {
      const v = channelData[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / channelData.length);
    const normalizedLevel = Math.min(100, Math.round(Math.max(0, (rms - 0.0035) / 0.095) * 100));

    // Emit smooth UI mic level (~15 fps)
    if (now - this.lastLevelEmitMs >= 65) {
      this.lastLevelEmitMs = now;
      this.options.onLevel?.(normalizedLevel);
    }

    // Clone frame because AudioProcessingEvent reuses input buffer memory
    const frameCopy = new Float32Array(channelData.length);
    frameCopy.set(channelData);

    // Always append to rolling 25-second full session buffer so manual Stop/Send never drops quiet speech
    if (this.allCapturedChunks.length === 0) {
      this.sessionCaptureStartMs = now;
    }
    this.allCapturedChunks.push(frameCopy);
    this.allCapturedSamples += frameCopy.length;
    const maxSessionSamples = Math.round(25 * sampleRate);
    while (this.allCapturedSamples > maxSessionSamples && this.allCapturedChunks.length > 1) {
      const removed = this.allCapturedChunks.shift()!;
      this.allCapturedSamples -= removed.length;
    }

    // Short ambient noise calibration right after opening / unpausing mic
    if (now - this.calibrationStartMs < NOISE_CALIBRATION_MS && this.phase === 'listening') {
      this.noiseSamples.push(rms);
      const sorted = this.noiseSamples.slice().sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] || 0.004;
      // Cap calibrated noise floor so talking right after clicking Mic doesn't raise threshold too high
      this.noiseFloorRms = Math.min(0.012, Math.max(0.003, median));
    }

    const speechThreshold = Math.max(
      BASE_SPEECH_RMS_THRESHOLD,
      this.noiseFloorRms * 1.85,
      this.noiseFloorRms + MIN_RMS_MARGIN_ABOVE_NOISE
    );
    const isVoiceActive = rms >= speechThreshold || normalizedLevel >= 7;

    if (this.phase !== 'speaking') {
      // Maintain rolling ~1200ms pre-speech ring buffer so the first syllable is always preserved
      this.preSpeechChunks.push(frameCopy);
      this.preSpeechSamples += frameCopy.length;
      const maxPreSamples = Math.round((PRE_SPEECH_BUFFER_MS / 1000) * sampleRate);
      while (this.preSpeechSamples > maxPreSamples && this.preSpeechChunks.length > 1) {
        const removed = this.preSpeechChunks.shift()!;
        this.preSpeechSamples -= removed.length;
      }

      if (isVoiceActive) {
        this.consecutiveVoiceFrames++;
        // Transition to 'speaking' on the very first active voice frame so mobile speech is never missed
        if (this.consecutiveVoiceFrames >= 1) {
          this.speechChunks = this.preSpeechChunks.slice();
          this.preSpeechChunks = [];
          this.preSpeechSamples = 0;
          this.speechStartedAtMs = now - Math.round(frameDurationMs * 2);
          this.lastVoiceDetectedAtMs = now;
          this.lastVoiceChunkIndex = this.speechChunks.length;
          this.activeVoiceDurationMs = frameDurationMs * this.consecutiveVoiceFrames;
          this.peakVoiceRms = rms;
          this.voiceRmsSum = rms;
          this.voiceFrameCount = 1;
          this.setPhase('speaking');
        }
      } else {
        this.consecutiveVoiceFrames = 0;
        // Gently adapt ambient noise floor during quiet listening (capped at 0.012)
        this.noiseFloorRms = Math.min(0.012, this.noiseFloorRms * 0.96 + Math.min(0.015, rms) * 0.04);
      }
      return;
    }

    // Currently in 'speaking' phase — keep recording PCM frames
    this.speechChunks.push(frameCopy);

    // Require signal above ambient hum (and at least 22% of speaker's peak RMS) to reset silence timer
    const continuationThreshold = Math.max(
      speechThreshold * 1.05,
      Math.min(0.025, this.peakVoiceRms * 0.24)
    );
    if (rms >= continuationThreshold) {
      this.lastVoiceDetectedAtMs = now;
      this.lastVoiceChunkIndex = this.speechChunks.length;
      this.activeVoiceDurationMs += frameDurationMs;
      if (rms > this.peakVoiceRms) this.peakVoiceRms = rms;
      this.voiceRmsSum += rms;
      this.voiceFrameCount++;
    }

    const silenceElapsedMs = now - this.lastVoiceDetectedAtMs;
    const totalUtteranceMs = now - this.speechStartedAtMs;
    const silenceTimeoutMs = Math.min(
      6000,
      Math.max(1000, this.options.getSilenceTimeoutMs())
    );

    if (silenceElapsedMs >= silenceTimeoutMs || totalUtteranceMs >= MAX_UTTERANCE_MS) {
      if (this.activeVoiceDurationMs >= MIN_SPEECH_ACTIVE_MS) {
        // Trim excess trailing silence beyond ~500ms (6 frames) so long silence sliders don't bloat WAV payload
        const keepUntilIdx = Math.min(this.speechChunks.length, this.lastVoiceChunkIndex + 6);
        const chunksToSend = this.speechChunks.slice(0, Math.max(1, keepUntilIdx));
        const speakingDurationMs = Math.max(
          400,
          this.lastVoiceDetectedAtMs - this.speechStartedAtMs
        );
        const confidence = this.computeAcousticConfidence(speakingDurationMs);
        this.resetBuffers();
        this.setPhase('listening');
        this.emitWav(chunksToSend, speakingDurationMs, confidence);
      } else {
        // Brief noise burst below minimum speech duration — ignore silently
        this.resetBuffers();
        this.setPhase('listening');
      }
    }
  }

  private emitWav(chunks: Float32Array[], durationMs: number, estimatedConfidence: number) {
    if (!this.audioCtx) return;
    const wavBase64 = encodeMonoWav16kBase64(chunks, this.audioCtx.sampleRate);
    if (!wavBase64 || wavBase64.length < 300) return;

    this.options.onUtteranceReady({
      wavBase64,
      mimeType: 'audio/wav',
      durationMs,
      estimatedConfidence
    });
  }
}
