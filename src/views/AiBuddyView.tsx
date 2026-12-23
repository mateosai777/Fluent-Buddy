import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  Send,
  Sliders,
  Radio,
  Headphones,
  FileText,
  GraduationCap,
  Gauge,
  Loader2,
  Sparkles,
  BookOpen,
  Lightbulb,
  CheckCircle2,
  X,
  Plus,
  Check,
  Compass,
  Square,
  RotateCcw,
  Trash2,
  Languages,
  Clock,
  Zap,
  Flame,
  Pencil,
  AlertTriangle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  UserPreferences,
  ConversationMessage,
  ConversationSession,
  AIPersonality,
  EnglishLevel,
  ExaminerLevel,
  SessionMistake,
  AIProvider,
  PersonalityProfileConfig,
  CorrectionIntensity
} from '../types';
import {
  getQuickWordTranslation,
  hasStaticPolishTranslation
} from '../utils/wordTranslations';
import {
  DEFAULT_CORRECTION_GUIDELINES,
  DEFAULT_CORRECTION_GUIDELINES_EN,
  DEFAULT_CORRECTION_MODE_CONFIGS,
  type BuddySettings,
  type BuddyMemory,
  type BuddyAnalystReport,
  type CorrectionMode,
  type CorrectionModeConfig,
  type ActiveScenarioContext,
  type BuddyHintItem
} from '../types/buddy';
import {
  speakText,
  stopSpeaking,
  createStreamingSpeaker,
  type StreamingSpeaker
} from '../services/aiService';
import {
  streamMessageToBuddy,
  fetchRealtimeCorrection,
  analyzeBuddySessionWithAI,
  fetchBuddyHints,
  translateAndExtractPhrase,
  translateMessageToPolish,
  transcribeBilingualAudio
} from '../services/buddyApi';
import {
  VoiceCaptureSession,
  type CapturedUtterance
} from '../services/voiceCapture';
import {
  analyzeSessionMessages,
  calculateSpeakingRate,
  detectFluencyMarkers
} from '../services/analysis';
import {
  EXAMINER_MODIFIERS,
  DEFAULT_PERSONALITY_PROFILES,
  getEffectivePersonalityProfile
} from '../services/teachers';
import { AiAvatar } from '../components/AiAvatar';
import { useLanguage } from '../i18n/LanguageContext';
import { getResolvedAppearance } from '../utils/appearance';

interface AiBuddyViewProps {
  messages: ConversationMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ConversationMessage[]>>;
  onResetChat?: () => void;
  preferences: UserPreferences;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => void;
  buddySettings: BuddySettings;
  onUpdateBuddySettings: (updates: Partial<BuddySettings>) => void;
  buddyMemory: BuddyMemory;
  activeScenario?: ActiveScenarioContext | null;
  onClearScenario?: () => void;
  onSyncRecoveredWords: (
    pairs: Array<{
      polishWord: string;
      englishWord: string;
      contextSentence?: string;
    }>
  ) => void;
  onSavePhraseFromChat?: (item: {
    phrase: string;
    translation: string;
    example: string;
  }) => void;
  onApplyAnalystReport: (report: BuddyAnalystReport) => void;
  onFinishSession?: (session: ConversationSession) => void;
  onStartPreChatPriming?: () => void;
  onUserUtteranceSrsSync?: (utterance: string) => void;
}

export const AiBuddyView: React.FC<AiBuddyViewProps> = ({
  messages,
  onMessagesChange: setMessages,
  onResetChat,
  preferences,
  onUpdatePreferences,
  buddySettings,
  onUpdateBuddySettings,
  buddyMemory,
  activeScenario,
  onClearScenario,
  onSyncRecoveredWords,
  onSavePhraseFromChat,
  onApplyAnalystReport,
  onFinishSession,
  onStartPreChatPriming,
  onUserUtteranceSrsSync
}) => {
  const { t, lang } = useLanguage();
  const appearance = getResolvedAppearance(preferences.appearance);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voicePhase, setVoicePhase] = useState<'idle' | 'listening' | 'speaking' | 'transcribing'>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCorrectionModeRules, setShowCorrectionModeRules] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(false);

  // Live Hints ("💡 Podpowiedź") state
  const [hints, setHints] = useState<BuddyHintItem[]>([]);
  const [isLoadingHints, setIsLoadingHints] = useState(false);
  const [showHintsPanel, setShowHintsPanel] = useState(false);

  // Tap-to-Select Words & Save to Phrasebook / Reviews per message ID
  const [savingMsgId, setSavingMsgId] = useState<string | null>(null);
  const [savedPhrasesByMsg, setSavedPhrasesByMsg] = useState<
    Record<string, Array<{ phrase: string; translation: string }>>
  >({});
  const [selectedWordsByMsg, setSelectedWordsByMsg] = useState<Record<string, number[]>>({});

  // Per-message Polish translation cache & toggle
  const [translatingMsgId, setTranslatingMsgId] = useState<string | null>(null);
  const [collapsedCorrections, setCollapsedCorrections] = useState<Record<string, boolean>>({});
  const [translationsByMsg, setTranslationsByMsg] = useState<
    Record<string, { text: string; visible: boolean; isError?: boolean }>
  >({});

  // Live fallback word/phrase translation cache for any tapped word not in static dictionary
  const [liveWordTranslations, setLiveWordTranslations] = useState<Record<string, string>>({});
  const [editingProfileId, setEditingProfileId] = useState<AIPersonality | null>(null);

  // Pillar 2: Inline "Say It Right" Voice Micro-Drill state
  const [activeMicroDrillKey, setActiveMicroDrillKey] = useState<string | null>(null);
  const [microDrillFeedback, setMicroDrillFeedback] = useState<
    Record<string, { passed: boolean; accuracy: number; spoken: string }>
  >({});
  const microDrillRecognitionRef = useRef<any>(null);

  // Pillar 4: Timed Exam Simulator Countdown state
  const [examSecondsLeft, setExamSecondsLeft] = useState<number>(
    activeScenario?.examConfig?.totalSeconds || 240
  );
  const [examTimerPaused, setExamTimerPaused] = useState<boolean>(false);

  useEffect(() => {
    if (activeScenario?.mode === 'exam_simulation' && activeScenario.examConfig) {
      setExamSecondsLeft(activeScenario.examConfig.totalSeconds);
      setExamTimerPaused(false);
    }
  }, [activeScenario]);

  useEffect(() => {
    if (
      activeScenario?.mode !== 'exam_simulation' ||
      examTimerPaused ||
      examSecondsLeft <= 0
    ) {
      return;
    }
    const timer = setInterval(() => {
      setExamSecondsLeft(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeScenario?.mode, examTimerPaused, examSecondsLeft]);

  const formatExamCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleStartMicroDrill = (drillKey: string, targetEnglish: string) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (activeMicroDrillKey === drillKey) {
      try {
        microDrillRecognitionRef.current?.stop();
      } catch {}
      setActiveMicroDrillKey(null);
      return;
    }

    try {
      microDrillRecognitionRef.current?.stop();
    } catch {}

    stopBuddySpeech();
    try {
      const recognition = new SpeechRecognition();
      microDrillRecognitionRef.current = recognition;
      recognition.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => setActiveMicroDrillKey(drillKey);
      recognition.onresult = (event: any) => {
        const spoken = String(event.results[0][0].transcript || '').trim();
        const targetWords = targetEnglish
          .toLowerCase()
          .replace(/[.,!?;:"'()[\]{}…–—-]/g, ' ')
          .split(/\s+/)
          .filter(Boolean);
        const spokenWords = spoken
          .toLowerCase()
          .replace(/[.,!?;:"'()[\]{}…–—-]/g, ' ')
          .split(/\s+/)
          .filter(Boolean);
        const matched = targetWords.filter(tw => spokenWords.includes(tw)).length;
        const accuracy =
          targetWords.length > 0 ? Math.min(100, Math.round((matched / targetWords.length) * 100)) : 0;
        const passed = accuracy >= 70;
        setMicroDrillFeedback(prev => ({
          ...prev,
          [drillKey]: { passed, accuracy, spoken }
        }));
        setActiveMicroDrillKey(null);
      };
      recognition.onerror = () => setActiveMicroDrillKey(null);
      recognition.onend = () => setActiveMicroDrillKey(null);
      recognition.start();
    } catch {
      setActiveMicroDrillKey(null);
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sessionStartTimeRef = useRef<number>(Date.now());

  // Pure Web Audio WAV + VAD capture sessions (Hands-Free persistent & Manual single-shot)
  const handsFreeCaptureRef = useRef<VoiceCaptureSession | null>(null);
  const manualCaptureRef = useRef<VoiceCaptureSession | null>(null);

  // Always-fresh refs to eliminate stale closures during voice turns
  const messagesRef = useRef<ConversationMessage[]>(messages);
  const isLoadingRef = useRef<boolean>(isLoading);
  const isSpeakingRef = useRef<boolean>(isSpeaking);
  const isHandsFreeRef = useRef<boolean>(isHandsFree);
  const isTranscribingRef = useRef<boolean>(isTranscribing);
  const apiKeyRef = useRef<string>(preferences.apiKey || '');
  const silenceTimeoutMsRef = useRef<number>(
    Math.round(Math.min(6, Math.max(1, Number(preferences.silenceTimeoutSeconds ?? 3))) * 1000)
  );
  const activeAbortRef = useRef<AbortController | null>(null);
  const streamingSpeakerRef = useRef<StreamingSpeaker | null>(null);
  const autoStartedScenarioKeyRef = useRef<string | null>(null);
  const handleSendRef = useRef<
    (textToSend?: string, speechConfidence?: number, speakingDurationMs?: number, isRetry?: boolean) => Promise<void>
  >(async () => {});

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  useEffect(() => {
    isTranscribingRef.current = isTranscribing;
  }, [isTranscribing]);

  useEffect(() => {
    apiKeyRef.current = preferences.apiKey || '';
  }, [preferences.apiKey]);

  useEffect(() => {
    const clampedSec = Math.min(6, Math.max(1, Number(preferences.silenceTimeoutSeconds ?? 3)));
    silenceTimeoutMsRef.current = Math.round(clampedSec * 1000);
  }, [preferences.silenceTimeoutSeconds]);

  const isTtsEngineBusy = () =>
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    (window.speechSynthesis.speaking || window.speechSynthesis.pending);

  const transcribeAndSendUtterance = async (utterance: CapturedUtterance) => {
    if (isLoadingRef.current || isTranscribingRef.current) {
      if (isHandsFreeRef.current && !isLoadingRef.current && !isSpeakingRef.current) {
        handsFreeCaptureRef.current?.setPaused(false);
      }
      return;
    }

    setMicError(null);
    setMicLevel(0);
    setIsListening(false);
    setIsTranscribing(true);
    isTranscribingRef.current = true;
    setVoicePhase('transcribing');

    try {
      const res = await transcribeBilingualAudio({
        audioBase64: utterance.wavBase64,
        mimeType: utterance.mimeType,
        apiKey: apiKeyRef.current
      });

      setIsTranscribing(false);
      isTranscribingRef.current = false;

      if (res.error) {
        setMicError(res.error);
        setVoicePhase('idle');
        if (isHandsFreeRef.current && !isLoadingRef.current && !isSpeakingRef.current) {
          handsFreeCaptureRef.current?.setPaused(false);
        }
        return;
      }

      const cleanTranscript = (res.transcript || '').trim();
      if (!cleanTranscript) {
        setVoicePhase('idle');
        if (isHandsFreeRef.current) {
          if (!isLoadingRef.current && !isSpeakingRef.current) {
            handsFreeCaptureRef.current?.setPaused(false);
          }
        } else {
          setMicError(
            lang === 'en'
              ? 'No clear speech detected. Please speak slightly louder and try again.'
              : 'Nie wykryto wyraźnej mowy w nagraniu. Mów nieco głośniej i spróbuj ponownie.'
          );
        }
        return;
      }

      setVoicePhase('idle');
      await handleSendRef.current(
        cleanTranscript,
        utterance.estimatedConfidence ?? 0.92,
        utterance.durationMs
      );
    } catch {
      setIsTranscribing(false);
      isTranscribingRef.current = false;
      setMicError(
        lang === 'en'
          ? 'Could not transcribe audio. Please try again.'
          : 'Nie udało się rozpoznać mowy. Spróbuj ponownie.'
      );
      setVoicePhase('idle');
      if (isHandsFreeRef.current && !isLoadingRef.current && !isSpeakingRef.current) {
        handsFreeCaptureRef.current?.setPaused(false);
      }
    }
  };

  // Clean teardown on unmount
  useEffect(() => {
    return () => {
      if (activeAbortRef.current) activeAbortRef.current.abort();
      if (streamingSpeakerRef.current) streamingSpeakerRef.current.cancel();
      stopSpeaking();
      if (handsFreeCaptureRef.current) {
        handsFreeCaptureRef.current.destroy();
        handsFreeCaptureRef.current = null;
      }
      if (manualCaptureRef.current) {
        manualCaptureRef.current.destroy();
        manualCaptureRef.current = null;
      }
    };
  }, []);

  const stopBuddySpeech = () => {
    if (streamingSpeakerRef.current) {
      streamingSpeakerRef.current.cancel();
      streamingSpeakerRef.current = null;
    } else {
      stopSpeaking();
    }
    setIsSpeaking(false);
    isSpeakingRef.current = false;
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Auto-start AI Buddy greeting when launching a Scenario, Custom Topic, or Mistake Drill
  useEffect(() => {
    if (!activeScenario?.autoStartGreeting) {
      autoStartedScenarioKeyRef.current = null;
      return;
    }
    const scenarioKey = `${activeScenario.id}:${activeScenario.mode || 'scenario'}`;
    if (
      messages.length > 0 ||
      isLoadingRef.current ||
      autoStartedScenarioKeyRef.current === scenarioKey
    ) {
      return;
    }

    autoStartedScenarioKeyRef.current = scenarioKey;
    sessionStartTimeRef.current = Date.now();

    const triggerPrompt =
      activeScenario.mode === 'mistake_drill'
        ? `Start our friendly mistake-drill speaking session now. Greet me warmly in 2 short sentences and ask one natural question that invites me to use the first corrected phrase from our drill list.`
        : `Start the "${activeScenario.title}" roleplay/conversation right now in character. Greet me warmly in 2 short natural sentences and ask your opening question.`;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const streamMsgId = `model-init-${Date.now()}`;

    setMessages([
      {
        id: streamMsgId,
        role: 'model',
        content: '',
        timestamp: nowTime,
        isStreaming: true
      }
    ]);
    setIsLoading(true);
    isLoadingRef.current = true;

    const abortController = new AbortController();
    activeAbortRef.current = abortController;

    const speaker = createStreamingSpeaker({
      accent: preferences.accent,
      rate: preferences.speechRate || 0.95,
      voiceURI: preferences.selectedVoiceURI,
      pitch: preferences.speechPitch ?? 1.0,
      onStart: () => {
        setIsSpeaking(true);
        isSpeakingRef.current = true;
      },
      onAllEnd: () => {
        setIsSpeaking(false);
        isSpeakingRef.current = false;
        if (streamingSpeakerRef.current === speaker) {
          streamingSpeakerRef.current = null;
        }
      }
    });
    streamingSpeakerRef.current = speaker;

    const activeProfile = getEffectivePersonalityProfile(
      preferences.personality,
      preferences.personalityProfiles,
      lang
    );
    let streamedSoFar = '';
    streamMessageToBuddy(
      {
        message: triggerPrompt,
        history: [],
        settings: buddySettings,
        memory: buddySettings.memoryEnabled ? buddyMemory : undefined,
        scenarioContext: activeScenario,
        personality: preferences.personality,
        customPrompt: preferences.useCustomPrompt
          ? preferences.customPrompt || activeProfile.prompt
          : activeProfile.prompt,
        useCustomPrompt: !!preferences.useCustomPrompt,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
        fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
      },
      {
        signal: abortController.signal,
        timeoutMs: 18000,
        onChunk: (delta, fullText) => {
          streamedSoFar = fullText;
          speaker.pushDelta(delta);
          setMessages(prev =>
            prev.map(m =>
              m.id === streamMsgId ? { ...m, content: fullText, isStreaming: true } : m
            )
          );
        }
      }
    )
      .then(response => {
        const finalText = response.reply || streamedSoFar;
        setMessages(prev =>
          prev.map(m =>
            m.id === streamMsgId
              ? {
                  ...m,
                  content: finalText,
                  isStreaming: false,
                  usedModel: response.usedModel
                }
              : m
          )
        );
        // Flush remaining text to TTS BEFORE unlocking isLoading so isSpeaking is already true (zero race window)
        speaker.finish();
        setIsLoading(false);
        isLoadingRef.current = false;
        activeAbortRef.current = null;
      })
      .catch(err => {
        setIsLoading(false);
        isLoadingRef.current = false;
        activeAbortRef.current = null;
        speaker.cancel();
        setIsSpeaking(false);
        isSpeakingRef.current = false;
        if (abortController.signal.aborted && err?.name === 'AbortError') {
          setMessages(prev => prev.filter(m => m.id !== streamMsgId));
          return;
        }
        setMessages(prev =>
          prev.map(m =>
            m.id === streamMsgId
              ? {
                  ...m,
                  content:
                    lang === 'en'
                      ? `Could not start the opening line: ${err?.message || 'Connection error.'}`
                      : `Nie udało się rozpocząć rozmowy: ${err?.message || 'Błąd połączenia z AI Buddy.'}`,
                  isStreaming: false,
                  isError: true
                }
              : m
          )
        );
      });
  }, [activeScenario]);

  // Compute which keyPhrases from activeScenario have been used by the learner
  const completedScenarioPhrases = useMemo(() => {
    if (!activeScenario || !activeScenario.keyPhrases?.length) return new Set<string>();
    const userCombined = messages
      .filter(m => m.role === 'user')
      .map(m => m.content.toLowerCase())
      .join(' ');

    const completed = new Set<string>();
    for (const kp of activeScenario.keyPhrases) {
      const cleanStem = kp
        .toLowerCase()
        .replace(/\.{2,}|[.,!?;:"]/g, '')
        .trim();
      if (cleanStem && userCombined.includes(cleanStem)) {
        completed.add(kp);
      }
    }
    return completed;
  }, [activeScenario, messages]);

  // 1. Hands-Free persistent pure audio stream lifecycle (16 kHz WAV + Web Audio VAD, zero en-US browser STT)
  useEffect(() => {
    if (!isHandsFree) {
      if (handsFreeCaptureRef.current) {
        handsFreeCaptureRef.current.destroy();
        handsFreeCaptureRef.current = null;
      }
      if (!manualCaptureRef.current && !isTranscribingRef.current) {
        setIsListening(false);
        setMicLevel(0);
        setVoicePhase('idle');
      }
      return;
    }

    // Close any manual recording before starting Hands-Free
    if (manualCaptureRef.current) {
      manualCaptureRef.current.destroy();
      manualCaptureRef.current = null;
    }

    let cancelled = false;
    setMicError(null);

    const session = new VoiceCaptureSession({
      getSilenceTimeoutMs: () => silenceTimeoutMsRef.current,
      isPaused: () =>
        isLoadingRef.current ||
        isSpeakingRef.current ||
        isTranscribingRef.current ||
        isTtsEngineBusy(),
      onPhaseChange: phase => {
        if (cancelled || isTranscribingRef.current) return;
        setVoicePhase(phase);
        setIsListening(phase === 'listening' || phase === 'speaking');
      },
      onLevel: level => {
        if (!cancelled) setMicLevel(level);
      },
      onUtteranceReady: utterance => {
        if (cancelled) return;
        session.setPaused(true);
        void transcribeAndSendUtterance(utterance);
      },
      onError: (_code, message) => {
        if (cancelled) return;
        setMicError(message);
        setIsHandsFree(false);
        setIsListening(false);
        setVoicePhase('idle');
      }
    });

    handsFreeCaptureRef.current = session;

    void (async () => {
      const ok = await session.start();
      if (!ok || cancelled) {
        session.destroy();
        if (handsFreeCaptureRef.current === session) {
          handsFreeCaptureRef.current = null;
        }
        return;
      }
      if (
        isLoadingRef.current ||
        isSpeakingRef.current ||
        isTranscribingRef.current ||
        isTtsEngineBusy()
      ) {
        session.setPaused(true);
      }
    })();

    return () => {
      cancelled = true;
      session.destroy();
      if (handsFreeCaptureRef.current === session) {
        handsFreeCaptureRef.current = null;
      }
    };
  }, [isHandsFree]);

  // 2. Hands-Free TTS/loading/transcribing pause & 550ms acoustic echo-guard sync
  useEffect(() => {
    const session = handsFreeCaptureRef.current;
    if (!isHandsFree || !session) return;

    if (isLoading || isSpeaking || isTranscribing) {
      session.setPaused(true);
      setIsListening(false);
      setMicLevel(0);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    const resumeAfterEchoGuard = () => {
      if (
        cancelled ||
        !isHandsFreeRef.current ||
        isLoadingRef.current ||
        isSpeakingRef.current ||
        isTranscribingRef.current
      ) {
        return;
      }
      if (isTtsEngineBusy()) {
        pollTimer = setTimeout(resumeAfterEchoGuard, 220);
        return;
      }
      handsFreeCaptureRef.current?.setPaused(false);
    };

    // 550ms acoustic echo guard after Buddy stops speaking so speaker reverb isn't picked up
    pollTimer = setTimeout(resumeAfterEchoGuard, 550);

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [isHandsFree, isLoading, isSpeaking, isTranscribing]);

  // 3. Manual Mic Button (pure 16 kHz WAV + VAD auto-stop OR click again to send immediately)
  const startManualListening = async () => {
    if (isTranscribingRef.current) return;

    // If Hands-Free is currently capturing speech, clicking mic immediately flushes & sends it
    if (isHandsFree && handsFreeCaptureRef.current) {
      const utterance = handsFreeCaptureRef.current.flushCurrentUtterance();
      if (utterance) {
        void transcribeAndSendUtterance(utterance);
      }
      return;
    }

    // If already recording manually, clicking mic immediately finishes, transcribes, and sends
    if (manualCaptureRef.current) {
      const activeSession = manualCaptureRef.current;
      manualCaptureRef.current = null;
      const utterance = activeSession.flushCurrentUtterance();
      activeSession.destroy();
      setIsListening(false);
      setMicLevel(0);
      setVoicePhase('idle');
      if (utterance) {
        void transcribeAndSendUtterance(utterance);
      }
      return;
    }

    stopBuddySpeech();
    setMicError(null);

    const session = new VoiceCaptureSession({
      getSilenceTimeoutMs: () => silenceTimeoutMsRef.current,
      onPhaseChange: phase => {
        if (isTranscribingRef.current) return;
        setVoicePhase(phase);
        setIsListening(phase === 'listening' || phase === 'speaking');
      },
      onLevel: level => setMicLevel(level),
      onUtteranceReady: utterance => {
        if (manualCaptureRef.current === session) {
          manualCaptureRef.current = null;
        }
        session.destroy();
        void transcribeAndSendUtterance(utterance);
      },
      onError: (_code, message) => {
        if (manualCaptureRef.current === session) {
          manualCaptureRef.current = null;
        }
        session.destroy();
        setMicError(message);
        setIsListening(false);
        setVoicePhase('idle');
      }
    });

    manualCaptureRef.current = session;
    const started = await session.start();
    if (!started) {
      if (manualCaptureRef.current === session) {
        manualCaptureRef.current = null;
      }
      session.destroy();
    }
  };

  const handleRequestHints = async () => {
    setShowHintsPanel(true);
    setIsLoadingHints(true);
    try {
      const generatedHints = await fetchBuddyHints({
        history: messages.map(m => ({ role: m.role, text: m.content })),
        cefrLevel: buddySettings.cefrLevel,
        scenarioContext: activeScenario || undefined,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
        fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
      });
      setHints(generatedHints);
    } finally {
      setIsLoadingHints(false);
    }
  };

  const stripEdgePunctuation = (raw: string) =>
    raw.replace(/^[.,!?;:"'()[\]{}…–—-]+|[.,!?;:"'()[\]{}…–—-]+$/g, '').trim();

  const handleToggleWordSelect = (msgId: string, tokenIndex: number) => {
    setSelectedWordsByMsg(prev => {
      const current = prev[msgId] || [];
      const exists = current.includes(tokenIndex);
      const next = exists
        ? current.filter(i => i !== tokenIndex)
        : [...current, tokenIndex].sort((a, b) => a - b);
      if (next.length === 0) {
        const copy = { ...prev };
        delete copy[msgId];
        return copy;
      }
      return { ...prev, [msgId]: next };
    });
  };

  const handleClearWordSelect = (msgId: string) => {
    setSelectedWordsByMsg(prev => {
      if (!prev[msgId]) return prev;
      const copy = { ...prev };
      delete copy[msgId];
      return copy;
    });
  };

  // Auto-fetch Polish translation for any tapped word/phrase that is not in the static dictionary
  useEffect(() => {
    const msgIds = Object.keys(selectedWordsByMsg);
    if (msgIds.length === 0) return;

    for (const msgId of msgIds) {
      const msg = messages.find(m => m.id === msgId);
      if (!msg) continue;
      const indices = selectedWordsByMsg[msgId] || [];
      if (indices.length === 0) continue;
      const tokens = msg.content.split(/(\s+)/);
      const selected = stripEdgePunctuation(indices.map(i => tokens[i] || '').join(' '));
      if (!selected) continue;
      const cacheKey = selected.toLowerCase();
      if (hasStaticPolishTranslation(selected) || liveWordTranslations[cacheKey]) {
        continue;
      }

      let cancelled = false;
      translateMessageToPolish({
        text: selected,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
        fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
      })
        .then(translated => {
          if (!cancelled && translated && translated.trim()) {
            setLiveWordTranslations(prev => ({
              ...prev,
              [cacheKey]: translated.trim()
            }));
          }
        })
        .catch(() => {
          // keep local dictionary fallback
        });

      return () => {
        cancelled = true;
      };
    }
  }, [selectedWordsByMsg, messages, preferences.apiKey, preferences.primaryModel, preferences.fallbackModel]);

  const handleSavePhraseFromBubble = async (msg: ConversationMessage, explicitText?: string) => {
    if (savingMsgId) return;
    setSavingMsgId(msg.id);

    // Priority: explicitly tapped words -> browser highlighted text -> AI extracts best expression
    const selection = window.getSelection()?.toString().trim() || '';
    const selectedFromBrowser =
      selection && msg.content.toLowerCase().includes(selection.toLowerCase())
        ? stripEdgePunctuation(selection)
        : '';
    const finalSelected = stripEdgePunctuation(explicitText || selectedFromBrowser);

    try {
      const result = await translateAndExtractPhrase({
        selectedText: finalSelected || undefined,
        fullMessage: msg.content,
        cefrLevel: buddySettings.cefrLevel,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
        fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
      });

      setSavedPhrasesByMsg(prev => {
        const list = prev[msg.id] || [];
        const dup = list.some(
          item => item.phrase.toLowerCase() === result.phrase.toLowerCase()
        );
        if (dup) return prev;
        return {
          ...prev,
          [msg.id]: [
            ...list,
            { phrase: result.phrase, translation: result.translation }
          ]
        };
      });

      handleClearWordSelect(msg.id);

      if (onSavePhraseFromChat) {
        onSavePhraseFromChat(result);
      }
    } finally {
      setSavingMsgId(null);
    }
  };

  const handleTranslateMessage = async (msg: ConversationMessage) => {
    const existing = translationsByMsg[msg.id];
    if (existing && !existing.isError) {
      setTranslationsByMsg(prev => ({
        ...prev,
        [msg.id]: { ...existing, visible: !existing.visible }
      }));
      return;
    }

    if (translatingMsgId === msg.id) return;
    setTranslatingMsgId(msg.id);

    try {
      const translated = await translateMessageToPolish({
        text: msg.content,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
        fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
      });
      setTranslationsByMsg(prev => ({
        ...prev,
        [msg.id]: { text: translated, visible: true, isError: false }
      }));
    } catch (err: any) {
      setTranslationsByMsg(prev => ({
        ...prev,
        [msg.id]: {
          text:
            err?.message ||
            (lang === 'en'
              ? 'Could not translate this message.'
              : 'Nie udało się przetłumaczyć wypowiedzi.'),
          visible: true,
          isError: true
        }
      }));
    } finally {
      setTranslatingMsgId(null);
    }
  };

  const handleCancelGeneration = () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    stopBuddySpeech();
    setIsLoading(false);
    isLoadingRef.current = false;
  };

  const handleRetryMessage = (errorMsgId: string, retryText: string) => {
    if (isLoadingRef.current || !retryText.trim()) return;
    // Remove the failed error bubble before retrying
    setMessages(prev => prev.filter(m => m.id !== errorMsgId));
    handleSendMessage(retryText, undefined, undefined, true);
  };

  const handleSendMessage = async (
    textToSend?: string,
    speechConfidence?: number,
    speakingDurationMs?: number,
    isRetry: boolean = false
  ) => {
    if (isLoadingRef.current) return;

    const text = (textToSend ?? inputText).trim();
    if (!text) return;

    stopBuddySpeech();
    setShowHintsPanel(false);

    // Build clean rolling history (last 10 non-error messages) from always-fresh ref
    const baseMessages = messagesRef.current.filter(
      m => !m.isError && !m.isStreaming && !m.content.startsWith('Error:')
    );
    // If retrying, exclude the trailing identical user message so we don't duplicate it in history
    const historySource =
      isRetry && baseMessages.length > 0 && baseMessages[baseMessages.length - 1].role === 'user'
        ? baseMessages.slice(0, -1)
        : baseMessages;

    const historyForBuddy = historySource.slice(-10).map(m => ({
      role: m.role,
      text: m.content
    }));

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const streamMsgId = `model-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let targetUserMsgId: string | null = null;

    if (!isRetry) {
      const isSpoken = typeof speakingDurationMs === 'number' && speakingDurationMs > 0;
      const wpm = isSpoken ? calculateSpeakingRate(text, speakingDurationMs) : undefined;
      const fluencyMarkers = detectFluencyMarkers(text);
      const userMsgId = `user-${Date.now()}`;
      targetUserMsgId = userMsgId;

      const userMsg: ConversationMessage = {
        id: userMsgId,
        role: 'user',
        content: text,
        timestamp: nowTime,
        speechConfidence: isSpoken ? (speechConfidence ?? 0.92) : undefined,
        speakingDurationMs: isSpoken ? speakingDurationMs : undefined,
        wpm,
        fluencyMarkers,
        isTypedInput: !isSpoken
      };

      setMessages(prev => [
        ...prev,
        userMsg,
        {
          id: streamMsgId,
          role: 'model',
          content: '',
          timestamp: nowTime,
          isStreaming: true
        }
      ]);
      onUserUtteranceSrsSync?.(text);
      if (!textToSend) setInputText('');
    } else {
      const lastUserMsg = [...messagesRef.current].reverse().find(m => m.role === 'user');
      targetUserMsgId = lastUserMsg?.id || null;
      setMessages(prev => [
        ...prev,
        {
          id: streamMsgId,
          role: 'model',
          content: '',
          timestamp: nowTime,
          isStreaming: true
        }
      ]);
    }

    setIsLoading(true);
    isLoadingRef.current = true;

    const abortController = new AbortController();
    activeAbortRef.current = abortController;

    // Sentence-by-sentence streaming TTS queue: starts speaking as soon as sentence #1 completes!
    const speaker = createStreamingSpeaker({
      accent: preferences.accent,
      rate: preferences.speechRate || 0.95,
      voiceURI: preferences.selectedVoiceURI,
      pitch: preferences.speechPitch ?? 1.0,
      onStart: () => {
        setIsSpeaking(true);
        isSpeakingRef.current = true;
      },
      onAllEnd: () => {
        setIsSpeaking(false);
        isSpeakingRef.current = false;
        if (streamingSpeakerRef.current === speaker) {
          streamingSpeakerRef.current = null;
        }
      }
    });
    streamingSpeakerRef.current = speaker;

    const activeProfile = getEffectivePersonalityProfile(
      preferences.personality,
      preferences.personalityProfiles,
      lang
    );

    let streamedSoFar = '';

    try {
      const response = await streamMessageToBuddy(
        {
          message: text,
          history: historyForBuddy,
          settings: buddySettings,
          memory: buddySettings.memoryEnabled ? buddyMemory : undefined,
          scenarioContext: activeScenario || undefined,
          personality: preferences.personality,
          customPrompt: preferences.useCustomPrompt
            ? preferences.customPrompt || activeProfile.prompt
            : activeProfile.prompt,
          useCustomPrompt: !!preferences.useCustomPrompt,
          apiKey: preferences.apiKey,
          primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
          fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
        },
        {
          signal: abortController.signal,
          timeoutMs: 25000,
          onChunk: (delta, fullText) => {
            streamedSoFar = fullText;
            speaker.pushDelta(delta);
            setMessages(prev =>
              prev.map(m =>
                m.id === streamMsgId ? { ...m, content: fullText, isStreaming: true } : m
              )
            );
          }
        }
      );

      const recoveredWords =
        buddySettings.wordRecoveryEnabled && Array.isArray(response.recoveredWords)
          ? response.recoveredWords
          : [];

      if (recoveredWords.length > 0) {
        onSyncRecoveredWords(recoveredWords);
      }

      const finalText = response.reply || streamedSoFar;
      const realtimeCorrection = response.realtimeCorrection;

      setMessages(prev =>
        prev.map(m => {
          if (m.id === streamMsgId) {
            return {
              ...m,
              content: finalText,
              isStreaming: false,
              usedModel: response.usedModel,
              recoveredWords: recoveredWords.length > 0 ? recoveredWords : undefined
            };
          }
          if (targetUserMsgId && m.id === targetUserMsgId && realtimeCorrection) {
            return {
              ...m,
              realtimeCorrection
            };
          }
          return m;
        })
      );

      // If the stream finished before the realtime analyzer returned, fetch correction asynchronously
      if (!realtimeCorrection && targetUserMsgId && buddySettings.correctionMode !== 'off') {
        const correctionTargetId = targetUserMsgId;
        void fetchRealtimeCorrection({
          message: text,
          history: historyForBuddy,
          settings: buddySettings,
          apiKey: preferences.apiKey,
          aiProvider: preferences.aiProvider,
          groqApiKey: preferences.groqApiKey,
          groqModel: preferences.groqModel
        }).then(rc => {
          if (!rc) return;
          setMessages(prev =>
            prev.map(m =>
              m.id === correctionTargetId && !m.realtimeCorrection
                ? { ...m, realtimeCorrection: rc }
                : m
            )
          );
        });
      }

      // Optionally read the corrected natural sentence aloud after Buddy's reply if user enabled it
      if (
        buddySettings.speakRealtimeCorrections &&
        realtimeCorrection?.shouldDisplay &&
        realtimeCorrection.naturalRewrite
      ) {
        speaker.pushDelta(` A natural way to say that is: ${realtimeCorrection.naturalRewrite}.`);
      }

      // Flush any trailing sentence fragment to TTS BEFORE clearing isLoading so Hands-Free never opens mid-speech
      speaker.finish();

      setIsLoading(false);
      isLoadingRef.current = false;
      activeAbortRef.current = null;
    } catch (err: any) {
      setIsLoading(false);
      isLoadingRef.current = false;
      activeAbortRef.current = null;

      if (abortController.signal.aborted && err?.name === 'AbortError') {
        speaker.cancel();
        if (streamedSoFar.trim()) {
          setMessages(prev =>
            prev.map(m =>
              m.id === streamMsgId ? { ...m, content: streamedSoFar.trim(), isStreaming: false } : m
            )
          );
        } else {
          setMessages(prev => prev.filter(m => m.id !== streamMsgId));
        }
        return;
      }

      speaker.cancel();
      setIsSpeaking(false);
      isSpeakingRef.current = false;

      setMessages(prev =>
        prev.map(m =>
          m.id === streamMsgId
            ? {
                ...m,
                content: `Nie udało się uzyskać odpowiedzi: ${err?.message || 'Błąd połączenia z AI Buddy.'}`,
                isStreaming: false,
                isError: true,
                retryText: text
              }
            : m
        )
      );
    }
  };

  handleSendRef.current = handleSendMessage;

  const handleCompleteAndReport = async () => {
    setIsGeneratingReport(true);
    const examinerLevel = preferences.examinerLevel || 'medium';

    let analystReport: BuddyAnalystReport | undefined = undefined;
    let aiMistakes: SessionMistake[] = [];

    // Only call the asynchronous post-session Gemini Language Analyst if analysisEnabled === true
    if (buddySettings.analysisEnabled) {
      const report = await analyzeBuddySessionWithAI({
        messages: messages.map(m => ({ role: m.role, text: m.content })),
        settings: buddySettings,
        examinerLevel,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel || 'gemini-3.5-flash-lite',
        fallbackModel: preferences.fallbackModel || 'gemini-3.1-flash-lite'
      });

      if (report) {
        analystReport = report;
        onApplyAnalystReport(report);
        aiMistakes = (report.recurring_mistakes || []).map((m, idx) => ({
          id: `buddy-analyst-${Date.now()}-${idx}`,
          original: m.original,
          correction: m.correction,
          category: m.category,
          explanation: m.explanation
        }));
      }
    }

    // Merge unique real-time mistakes captured live during chat so post-session report stays 100% consistent
    const mergedMistakes: SessionMistake[] = [...aiMistakes];
    const seenMistakeKeys = new Set(
      mergedMistakes.map(
        m => `${m.original.toLowerCase().trim()}->${m.correction.toLowerCase().trim()}`
      )
    );
    messages.forEach((msg, mIdx) => {
      if (msg.role !== 'user' || !msg.realtimeCorrection?.mistakes?.length) return;
      msg.realtimeCorrection.mistakes.forEach((rt, rIdx) => {
        const key = `${rt.original.toLowerCase().trim()}->${rt.correction.toLowerCase().trim()}`;
        if (!seenMistakeKeys.has(key)) {
          seenMistakeKeys.add(key);
          mergedMistakes.push({
            id: `buddy-rt-${Date.now()}-${mIdx}-${rIdx}`,
            original: rt.original,
            correction: rt.correction,
            category: rt.category,
            explanation: rt.explanation
          });
        }
      });
    });

    const analyzed = analyzeSessionMessages(messages, examinerLevel, mergedMistakes);
    const durationMinutes = Math.max(
      1,
      Math.round((Date.now() - sessionStartTimeRef.current) / 60000)
    );

    const newSession: ConversationSession = {
      id: `sess-${Date.now()}`,
      scenarioId: activeScenario?.mode === 'scenario' ? activeScenario.id : undefined,
      title: activeScenario
        ? `${activeScenario.title} (${buddySettings.cefrLevel})`
        : lang === 'en'
        ? `Buddy Session (${buddySettings.cefrLevel} · ${buddySettings.correctionMode.toUpperCase()})`
        : `Sesja z Buddy (${buddySettings.cefrLevel} · ${
            buddySettings.correctionMode === 'off'
              ? 'WYŁ.'
              : buddySettings.correctionMode === 'soft'
              ? 'ŁAGODNE'
              : buddySettings.correctionMode === 'balanced'
              ? 'ZRÓWNOWAŻONE'
              : 'DOKŁADNE'
          })`,
      category: preferences.personality === 'business' ? 'Business' : 'Conversation',
      date: new Date().toLocaleString([], {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }),
      durationMinutes,
      examinerLevel,
      messages,
      mistakes: analyzed.mistakes,
      avgWpm: analyzed.avgWpm,
      avgConfidence: analyzed.avgConfidence,
      fluencyMarkersDetected: analyzed.fluencyMarkersDetected,
      overallScore: analyzed.overallScore,
      summary: analystReport?.summary || analyzed.summary,
      analystReport
    };

    setIsGeneratingReport(false);
    if (onFinishSession) {
      onFinishSession(newSession);
    }
  };

  const personalityIds: AIPersonality[] = [
    'friendly',
    'native',
    'patient',
    'business',
    'simplyWords',
    'funny'
  ];

  const personalities = personalityIds.map(id => {
    const profile = getEffectivePersonalityProfile(id, preferences.personalityProfiles, lang);
    return {
      id,
      label: profile.label,
      desc: profile.description,
      prompt: profile.prompt,
      speechRate: profile.speechRate,
      correctionIntensity: profile.correctionIntensity,
      isCustomized: profile.isCustomized
    };
  });

  const handleUpdatePersonalityProfile = (
    profileId: AIPersonality,
    patch: Partial<PersonalityProfileConfig>
  ) => {
    const currentProfiles = preferences.personalityProfiles || {};
    const existing = currentProfiles[profileId] || {};
    const updatedProfile: PersonalityProfileConfig = {
      ...existing,
      ...patch
    };
    onUpdatePreferences({
      personalityProfiles: {
        ...currentProfiles,
        [profileId]: updatedProfile
      }
    });
  };

  const handleResetPersonalityProfile = (profileId: AIPersonality) => {
    const currentProfiles = { ...(preferences.personalityProfiles || {}) };
    delete currentProfiles[profileId];
    const base = DEFAULT_PERSONALITY_PROFILES[profileId];
    const updates: Partial<UserPreferences> = {
      personalityProfiles: currentProfiles
    };
    if (preferences.personality === profileId && base) {
      updates.speechRate = base.defaultSpeechRate;
      updates.correctionIntensity = base.defaultCorrectionIntensity;
    }
    onUpdatePreferences(updates);
  };

  const userMessagesCount = messages.filter(m => m.role === 'user').length;
  const silenceSeconds = Math.min(
    6,
    Math.max(1, Math.round((preferences.silenceTimeoutSeconds ?? 3) * 10) / 10)
  );
  const formatSilenceSec = (val: number) =>
    lang === 'en' ? `${val.toFixed(1)}s` : `${val.toFixed(1).replace('.', ',')} s`;

  const handleSilenceChange = (rawVal: string) => {
    const parsed = Math.round(parseFloat(rawVal) * 10) / 10;
    if (!Number.isNaN(parsed)) {
      const clamped = Math.min(6, Math.max(1, parsed));
      onUpdatePreferences({ silenceTimeoutSeconds: clamped });
    }
  };

  return (
    <div className="fixed inset-x-0 top-[var(--fb-header-h,52px)] bottom-[var(--fb-bottom-nav-h,64px)] z-10 flex flex-col w-full max-w-4xl mx-auto px-2 sm:px-4 pt-1.5 pb-1 overflow-x-hidden box-border">
      {/* Top Bar Config Bar: Single horizontal line without wrapping */}
      <div className="flex items-center justify-between gap-1.5 py-2 px-2.5 mb-2 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm rounded-2xl border border-slate-200 dark:border-slate-800 shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setIsHandsFree(!isHandsFree)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-all shadow-xs whitespace-nowrap shrink-0 cursor-pointer ${
              isHandsFree
                ? 'bg-teal-500 text-white animate-pulse'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
            }`}
            title="Talk with Buddy (Hands-Free Live Mode)"
          >
            <Radio className="w-3.5 h-3.5 shrink-0" />
            <span>{isHandsFree ? t('buddy.liveOn') : t('buddy.handsFree')}</span>
          </button>

          {/* Direct Examiner Level Quick Selector in the same line */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl shrink-0">
            <GraduationCap className="w-3.5 h-3.5 text-indigo-600 ml-1.5 mr-0.5 shrink-0" />
            {(['low', 'medium', 'high'] as ExaminerLevel[]).map(lvl => (
              <button
                key={lvl}
                onClick={() => onUpdatePreferences({ examinerLevel: lvl })}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase transition-all whitespace-nowrap cursor-pointer ${
                  (preferences.examinerLevel || 'medium') === lvl
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title={EXAMINER_MODIFIERS[lvl].description}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Pillar 4: Quick Launch 3-Phrase Pre-Chat Priming Mission */}
          {appearance.enablePillar4PreChatPriming && !activeScenario && onStartPreChatPriming && (
            <button
              type="button"
              onClick={onStartPreChatPriming}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 text-white hover:opacity-95 text-[11px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
              title={
                lang === 'en'
                  ? 'Pillar 4: Start 3-Phrase Mission — AI Buddy steers the chat so you use 3 due phrases'
                  : 'Filar 4: Rozpocznij Misję 3 Zwrotów — AI Buddy tak poprowadzi rozmowę, byś użył 3 dzisiejszych zwrotów'
              }
            >
              <Flame className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'en' ? '🔥 3-Phrase Mission' : '🔥 Misja 3 Zwrotów'}</span>
            </button>
          )}

          {/* Live Hint Button */}
          <button
            type="button"
            onClick={handleRequestHints}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70 hover:bg-amber-100 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>{t('buddy.hint')}</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                handleCancelGeneration();
                autoStartedScenarioKeyRef.current = null;
                setInputText('');
                setShowHintsPanel(false);
                sessionStartTimeRef.current = Date.now();
                if (onResetChat) {
                  onResetChat();
                } else {
                  setMessages([]);
                }
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-600 dark:text-slate-300 hover:text-rose-600 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t('buddy.newChat')}</span>
            </button>
          )}

          {userMessagesCount > 0 && (
            <button
              onClick={handleCompleteAndReport}
              disabled={isGeneratingReport}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGeneratingReport ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="hidden sm:inline">{t('buddy.analyzing')}</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>{t('buddy.report')}</span>
                </>
              )}
            </button>
          )}

          <button
            onClick={() => setShowSettings(!showSettings)}
            className={`w-8 h-8 sm:w-auto sm:px-3 sm:py-1.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium transition-colors shrink-0 cursor-pointer ${
              showSettings
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
            }`}
            title={t('buddy.configure')}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t('buddy.configure')}</span>
          </button>
        </div>
      </div>

      {/* Live Silence Timeout Slider when Hands-Free is active */}
      {isHandsFree && (
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 mb-2 rounded-2xl bg-teal-50/90 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/70 shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-teal-800 dark:text-teal-200 whitespace-nowrap">
            <Radio className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>
              {lang === 'en' ? 'Silence timeout:' : 'Cisza przed odpowiedzią:'}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-teal-600 text-white text-[11px] font-bold tabular-nums">
              {formatSilenceSec(silenceSeconds)}
            </span>
          </div>
          <div className="flex-1 min-w-[150px] flex items-center gap-2">
            <span className="text-[10px] font-semibold text-teal-700/80 dark:text-teal-300/80 tabular-nums">
              1s
            </span>
            <input
              type="range"
              min={1}
              max={6}
              step={0.2}
              value={silenceSeconds}
              onChange={e => handleSilenceChange(e.target.value)}
              aria-label={lang === 'en' ? 'Silence timeout in seconds' : 'Czas ciszy w sekundach'}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-teal-200 dark:bg-teal-900 accent-teal-600"
            />
            <span className="text-[10px] font-semibold text-teal-700/80 dark:text-teal-300/80 tabular-nums">
              6s
            </span>
          </div>
        </div>
      )}

      {/* Active Scenario / Topic / Mistake Drill / Timed Exam Bar */}
      {activeScenario && appearance.showScenarioChallengeBar && (
        <div
          className={`rounded-2xl p-2.5 mb-2 shrink-0 space-y-1.5 border ${
            activeScenario.mode === 'mistake_drill'
              ? 'bg-amber-50/90 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800/70'
              : activeScenario.mode === 'exam_simulation'
              ? 'bg-teal-50/90 dark:bg-teal-950/50 border-teal-300/80 dark:border-teal-800/70'
              : 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-200/80 dark:border-indigo-800/70'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {activeScenario.mode === 'exam_simulation' ? (
                <Clock className="w-4 h-4 shrink-0 text-teal-600 dark:text-teal-400" />
              ) : (
                <Compass
                  className={`w-4 h-4 shrink-0 ${
                    activeScenario.mode === 'mistake_drill'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-indigo-600 dark:text-indigo-400'
                  }`}
                />
              )}
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeScenario.mode === 'mistake_drill'
                  ? `${t('buddy.mistakeDrillLabel')}: ${activeScenario.title}`
                  : activeScenario.mode === 'exam_simulation'
                  ? `${lang === 'en' ? 'Exam' : 'Egzamin'}: ${activeScenario.title}`
                  : `${t('buddy.scenarioLabel')}: ${activeScenario.title}`}
              </span>
              {activeScenario.mode === 'exam_simulation' && (
                <button
                  type="button"
                  onClick={() => setExamTimerPaused(p => !p)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 tabular-nums cursor-pointer ${
                    examSecondsLeft <= 30
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-teal-600 text-white'
                  }`}
                  title={
                    lang === 'en'
                      ? 'Click to pause/resume exam timer'
                      : 'Kliknij, aby wstrzymać/wznowić zegar egzaminu'
                  }
                >
                  ⏱ {formatExamCountdown(examSecondsLeft)}
                  {examTimerPaused ? ' (PAUZA)' : ''}
                </button>
              )}
              <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold shrink-0 tabular-nums">
                {t('buddy.usedCount', {
                  used: completedScenarioPhrases.size,
                  total: activeScenario.keyPhrases.length
                })}
              </span>
            </div>
            {onClearScenario && (
              <button
                type="button"
                onClick={onClearScenario}
                className="text-xs text-slate-500 hover:text-rose-600 flex items-center gap-0.5 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span className="hidden sm:inline text-[11px]">{t('buddy.disable')}</span>
              </button>
            )}
          </div>

          {activeScenario.mode === 'exam_simulation' &&
            activeScenario.examConfig?.cueCardBullets && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-teal-900 dark:text-teal-200">
                <span className="font-bold">Cue Card:</span>
                {activeScenario.examConfig.cueCardBullets.map((b, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-teal-200/80 dark:border-teal-800/70"
                  >
                    {i + 1}. {b}
                  </span>
                ))}
              </div>
            )}

          <div className="flex flex-wrap items-center gap-1.5">
            {activeScenario.keyPhrases.map((kp, idx) => {
              const isDone = completedScenarioPhrases.has(kp);
              const plTranslation = activeScenario.phraseTranslations?.[kp];
              return (
                <div
                  key={idx}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                    isDone
                      ? 'bg-emerald-500 text-white font-bold shadow-2xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-indigo-200/70 dark:border-indigo-800/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setInputText(prev => (prev ? `${prev} ${kp}` : kp))}
                    className="flex items-center gap-1 text-left cursor-pointer"
                  >
                    {isDone && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    <span>"{kp}"</span>
                    {plTranslation && (
                      <span className={`text-[10px] ${isDone ? 'text-emerald-100' : 'text-slate-400'}`}>
                        ({plTranslation})
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      speakText(
                        kp,
                        preferences.accent,
                        preferences.speechRate || 0.95,
                        preferences.selectedVoiceURI,
                        preferences.speechPitch
                      )
                    }
                    className={`p-0.5 rounded hover:opacity-80 cursor-pointer ${
                      isDone ? 'text-white' : 'text-indigo-500'
                    }`}
                    title={lang === 'en' ? 'Listen' : 'Odsłuchaj'}
                  >
                    <Volume2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {activeScenario.keyPhrases.length > 0 &&
            completedScenarioPhrases.size >= activeScenario.keyPhrases.length && (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'en'
                    ? '🎉 Mission Complete! All target phrases used naturally in conversation!'
                    : '🎉 Misja Wykonana! Wszystkie docelowe zwroty użyte naturalnie w rozmowie!'}
                </span>
              </div>
            )}
        </div>
      )}

      {/* Settings Modal Drawer */}
      {showSettings && (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl mb-2 space-y-3 shrink-0 max-h-72 overflow-y-auto">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-xs text-slate-900 dark:text-white">
              {t('buddy.settingsTitle')}
            </h3>
            <button onClick={() => setShowSettings(false)} className="text-xs text-slate-500 cursor-pointer">
              {t('buddy.close')}
            </button>
          </div>

          <div className="space-y-3">
            {/* Pillar 1: Quick AI Engine Switcher (Auto Hybrid / Groq LPU / Google Gemini) */}
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">
                Silnik AI (Groq LPU Voice Turbo / Google Gemini)
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'auto' as AIProvider, label: '🔄 Auto Hybrid' },
                    { id: 'groq' as AIProvider, label: '⚡ Groq LPU' },
                    { id: 'gemini' as AIProvider, label: '✨ Gemini' }
                  ]
                ).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onUpdatePreferences({ aiProvider: p.id })}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      (preferences.aiProvider || 'auto') === p.id
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Correction Mode Selector (Off / Soft / Balanced / Strict) */}
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">
                {lang === 'en'
                  ? 'Buddy Correction Mode'
                  : 'Tryb korekty Buddy (Tryb poprawiania błędów)'}
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'off' as CorrectionMode, labelPl: 'Wyłączone', labelEn: 'Off' },
                    { id: 'soft' as CorrectionMode, labelPl: 'Łagodne', labelEn: 'Soft' },
                    { id: 'balanced' as CorrectionMode, labelPl: 'Zrównoważone', labelEn: 'Balanced' },
                    { id: 'strict' as CorrectionMode, labelPl: 'Dokładne', labelEn: 'Strict' }
                  ]
                ).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateBuddySettings({ correctionMode: item.id })}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer truncate ${
                      buddySettings.correctionMode === item.id
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'en' ? item.labelEn : item.labelPl}
                  </button>
                ))}
              </div>

              {/* Inline per-mode rules customizer (synced 1:1 with Settings → Buddy Settings) */}
              {buddySettings.correctionMode !== 'off' && (() => {
                const mode = buddySettings.correctionMode;
                const modeLabel =
                  mode === 'soft'
                    ? lang === 'en' ? 'Soft' : 'Łagodne'
                    : mode === 'balanced'
                    ? lang === 'en' ? 'Balanced' : 'Zrównoważone'
                    : lang === 'en' ? 'Strict' : 'Dokładne';
                const defaultCfg = DEFAULT_CORRECTION_MODE_CONFIGS[mode];
                const effectiveCfg: CorrectionModeConfig = {
                  ...defaultCfg,
                  ...(buddySettings.correctionModeConfigs?.[mode] || {})
                };
                const defaultGuideline =
                  lang === 'en'
                    ? DEFAULT_CORRECTION_GUIDELINES_EN[mode]
                    : DEFAULT_CORRECTION_GUIDELINES[mode];
                const customGuideline = buddySettings.customCorrectionGuidelines?.[mode];
                const currentGuideline =
                  typeof customGuideline === 'string' && customGuideline.length > 0
                    ? customGuideline
                    : defaultGuideline;

                const updateCfg = (patch: Partial<CorrectionModeConfig>) => {
                  const next = { ...(buddySettings.correctionModeConfigs || {}) };
                  next[mode] = { ...(next[mode] || {}), ...patch };
                  onUpdateBuddySettings({ correctionModeConfigs: next });
                };

                return (
                  <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowCorrectionModeRules(prev => !prev)}
                      className="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Pencil className="w-3 h-3" />
                        <span>
                          {lang === 'en'
                            ? `Customize "${modeLabel}" rules`
                            : `Dostosuj ustawienia trybu „${modeLabel}”`}
                        </span>
                      </span>
                      {showCorrectionModeRules ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {showCorrectionModeRules && (
                      <div className="p-2.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2 text-[11px]">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-slate-600 dark:text-slate-300">
                            {lang === 'en' ? 'Show card from:' : 'Pokaż kartę od:'}
                          </span>
                          <div className="flex items-center gap-1">
                            {([1, 2, 3] as const).map(n => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => updateCfg({ minMistakesToShow: n })}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                  effectiveCfg.minMistakesToShow === n
                                    ? 'border-indigo-600 bg-indigo-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {lang === 'en' ? `${n}+ err` : n === 1 ? '1 błędu' : `${n} błędów`}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-700 dark:text-slate-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={effectiveCfg.showOnWeakOrUnclear}
                              onChange={e => updateCfg({ showOnWeakOrUnclear: e.target.checked })}
                              className="accent-indigo-600"
                            />
                            <span>{lang === 'en' ? 'Always on weak/unclear' : 'Zawsze przy słabym zdaniu'}</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={effectiveCfg.includeStyleSuggestions}
                              onChange={e => updateCfg({ includeStyleSuggestions: e.target.checked })}
                              className="accent-indigo-600"
                            />
                            <span>{lang === 'en' ? 'Style & naturalness' : 'Styl i naturalność'}</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={effectiveCfg.showNaturalRewrite}
                              onChange={e => updateCfg({ showNaturalRewrite: e.target.checked })}
                              className="accent-indigo-600"
                            />
                            <span>{lang === 'en' ? 'Full rewrite' : 'Pełna poprawna wersja'}</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={effectiveCfg.showTipsPl}
                              onChange={e => updateCfg({ showTipsPl: e.target.checked })}
                              className="accent-indigo-600"
                            />
                            <span>{lang === 'en' ? 'Short PL tip' : 'Krótka wskazówka PL'}</span>
                          </label>
                        </div>

                        <textarea
                          rows={2}
                          value={currentGuideline}
                          onChange={e =>
                            onUpdateBuddySettings({
                              customCorrectionGuidelines: {
                                ...(buddySettings.customCorrectionGuidelines || {}),
                                [mode]: e.target.value
                              }
                            })
                          }
                          placeholder={defaultGuideline}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-indigo-500"
                        />

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              const nextG = { ...(buddySettings.customCorrectionGuidelines || {}) };
                              delete nextG[mode];
                              const nextC = { ...(buddySettings.correctionModeConfigs || {}) };
                              delete nextC[mode];
                              onUpdateBuddySettings({
                                customCorrectionGuidelines: nextG,
                                correctionModeConfigs: nextC
                              });
                            }}
                            className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>{lang === 'en' ? 'Reset this mode' : 'Przywróć domyślne dla tego trybu'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Hands-Free Silence Timeout Slider (1.0s – 6.0s, step 0.2s) */}
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'en'
                    ? 'Silence timeout (Hands-Free)'
                    : 'Czas ciszy przed odpowiedzią AI (Hands-Free)'}
                </label>
                <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold tabular-nums">
                  {formatSilenceSec(silenceSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-medium text-slate-500 tabular-nums">1s</span>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={0.2}
                  value={silenceSeconds}
                  onChange={e => handleSilenceChange(e.target.value)}
                  className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-indigo-600"
                />
                <span className="text-[10px] font-medium text-slate-500 tabular-nums">6s</span>
              </div>
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>{lang === 'en' ? 'Faster reply (1.0s)' : 'Szybsza reakcja (1,0s)'}</span>
                <span>{lang === 'en' ? 'Step: 0.2s' : 'Skok: co 0,2s'}</span>
                <span>{lang === 'en' ? 'More time to think (6.0s)' : 'Więcej czasu na namysł (6,0s)'}</span>
              </div>
            </div>

            {/* AI Speaker Voice Speed (Slider 0.70x - 1.30x step 0.05 + Quick Presets) */}
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-2">
              {(() => {
                const currentRate = Math.min(
                  1.3,
                  Math.max(0.7, Math.round(((preferences.speechRate || 0.95) * 20)) / 20)
                );
                const formattedRate =
                  lang === 'en'
                    ? `${currentRate.toFixed(2)}x`
                    : `${currentRate.toFixed(2).replace('.', ',')}x`;
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        {lang === 'en' ? 'AI Speaker Voice Speed' : 'Prędkość wypowiedzi lektora AI'}
                      </label>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold font-mono tabular-nums">
                        {formattedRate}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                        {lang === 'en' ? '0.70x' : '0,70x'}
                      </span>
                      <input
                        type="range"
                        min={0.7}
                        max={1.3}
                        step={0.05}
                        value={currentRate}
                        onChange={e => {
                          const next = Math.min(
                            1.3,
                            Math.max(0.7, Math.round(parseFloat(e.target.value) * 20) / 20)
                          );
                          if (!Number.isNaN(next)) {
                            onUpdatePreferences({ speechRate: next });
                          }
                        }}
                        className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-indigo-600"
                      />
                      <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                        {lang === 'en' ? '1.30x' : '1,30x'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      {[0.7, 0.85, 0.95, 1.0, 1.15, 1.3].map(rate => {
                        const selected = Math.abs(currentRate - rate) < 0.01;
                        return (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => onUpdatePreferences({ speechRate: rate })}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                              selected
                                ? 'border border-indigo-600 bg-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {lang === 'en'
                              ? `${rate.toFixed(2)}x`
                              : `${rate.toFixed(2).replace('.', ',')}x`}
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Buddy Features Quick Switches */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateBuddySettings({
                    wordRecoveryEnabled: !buddySettings.wordRecoveryEnabled
                  })
                }
                className={`p-2 rounded-xl border text-left text-xs transition-all flex items-center justify-between cursor-pointer ${
                  buddySettings.wordRecoveryEnabled
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <span>{lang === 'en' ? 'Gentle Word Recovery' : 'Ratowanie słów (PL→EN)'}</span>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800">
                  {buddySettings.wordRecoveryEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateBuddySettings({
                    speakRealtimeCorrections: !buddySettings.speakRealtimeCorrections
                  })
                }
                className={`p-2 rounded-xl border text-left text-xs transition-all flex items-center justify-between cursor-pointer ${
                  buddySettings.speakRealtimeCorrections
                    ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <span>{lang === 'en' ? 'Speak corrections aloud' : 'Czytaj poprawki na głos'}</span>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800">
                  {buddySettings.speakRealtimeCorrections ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateBuddySettings({
                    memoryEnabled: !buddySettings.memoryEnabled
                  })
                }
                className={`p-2 rounded-xl border text-left text-xs transition-all flex items-center justify-between cursor-pointer ${
                  buddySettings.memoryEnabled
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <span>{lang === 'en' ? 'Conversation Memory' : 'Pamięć rozmów'}</span>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800">
                  {buddySettings.memoryEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateBuddySettings({
                    analysisEnabled: !buddySettings.analysisEnabled
                  })
                }
                className={`p-2 rounded-xl border text-left text-xs transition-all flex items-center justify-between cursor-pointer ${
                  buddySettings.analysisEnabled
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <span>{lang === 'en' ? 'Language Analysis' : 'Analiza po rozmowie'}</span>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800">
                  {buddySettings.analysisEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Sprint C: Examiner Mode Detailed Selector */}
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">
                Tryb Egzaminatora w Raporcie (Examiner Level)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as ExaminerLevel[]).map(lvl => {
                  const meta = EXAMINER_MODIFIERS[lvl];
                  const active = (preferences.examinerLevel || 'medium') === lvl;
                  return (
                    <button
                      key={lvl}
                      onClick={() => onUpdatePreferences({ examinerLevel: lvl })}
                      className={`p-2.5 rounded-xl text-left border text-xs transition-all cursor-pointer ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{meta.label}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">
                          {lvl.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                        {meta.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">
                Poziom CEFR
              </label>
              <div className="grid grid-cols-6 gap-1.5">
                {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as EnglishLevel[]).map(lvl => (
                  <button
                    key={lvl}
                    onClick={() => onUpdateBuddySettings({ cefrLevel: lvl })}
                    className={`py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      buddySettings.cefrLevel === lvl
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-slate-500">
                  {lang === 'en'
                    ? 'AI Coach Personality (click pencil to edit prompt & settings)'
                    : 'Osobowość AI Coach (kliknij ołówek, aby edytować prompt i ustawienia)'}
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                {personalities.map(p => {
                  const isActive = preferences.personality === p.id;
                  const isEditing = editingProfileId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-xl border text-xs transition-all flex flex-col justify-between gap-1.5 ${
                        isActive
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdatePreferences({
                              personality: p.id,
                              useCustomPrompt: false,
                              speechRate: p.speechRate,
                              correctionIntensity: p.correctionIntensity
                            });
                          }}
                          className="text-left flex-1 cursor-pointer"
                        >
                          <div className="flex items-center gap-1 flex-wrap">
                            <span>{p.label}</span>
                            {p.isCustomized && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 font-bold">
                                {lang === 'en' ? 'Edited' : 'Własny'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-normal mt-0.5 line-clamp-2">
                            {p.desc}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setEditingProfileId(isEditing ? null : p.id);
                          }}
                          title={
                            lang === 'en'
                              ? 'Edit prompt and settings for this profile'
                              : 'Edytuj prompt i ustawienia tego profilu'
                          }
                          className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                            isEditing
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                          }`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {editingProfileId && (() => {
                const editProfile = getEffectivePersonalityProfile(
                  editingProfileId,
                  preferences.personalityProfiles,
                  lang
                );
                return (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-indigo-300 dark:border-indigo-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                        <Pencil className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'en'
                            ? `Edit Profile: ${editProfile.label}`
                            : `Edycja profilu osobowości: ${editProfile.label}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {editProfile.isCustomized && (
                          <button
                            type="button"
                            onClick={() => handleResetPersonalityProfile(editingProfileId)}
                            className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{lang === 'en' ? 'Reset default' : 'Przywróć domyślny'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingProfileId(null)}
                          className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          {lang === 'en' ? 'Done' : 'Gotowe'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                          {lang === 'en' ? 'Profile Name' : 'Nazwa profilu'}
                        </label>
                        <input
                          type="text"
                          value={editProfile.label}
                          onChange={e =>
                            handleUpdatePersonalityProfile(editingProfileId, {
                              label: e.target.value
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                          {lang === 'en' ? 'Short Description' : 'Krótki opis profilu'}
                        </label>
                        <input
                          type="text"
                          value={editProfile.description}
                          onChange={e =>
                            handleUpdatePersonalityProfile(editingProfileId, {
                              description: e.target.value
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                        {lang === 'en'
                          ? 'System Prompt / Instructions for this Personality'
                          : 'Prompt systemowy / Instrukcje dla tej osobowości'}
                      </label>
                      <textarea
                        rows={3}
                        value={editProfile.prompt}
                        onChange={e =>
                          handleUpdatePersonalityProfile(editingProfileId, {
                            prompt: e.target.value
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[10px] font-semibold text-slate-500">
                            {lang === 'en'
                              ? 'Default Voice Speed for Profile'
                              : 'Domyślna prędkość lektora dla profilu'}
                          </label>
                          <span className="text-[10px] font-bold font-mono text-indigo-600 dark:text-indigo-400">
                            {lang === 'en'
                              ? `${editProfile.speechRate.toFixed(2)}x`
                              : `${editProfile.speechRate.toFixed(2).replace('.', ',')}x`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.7}
                          max={1.3}
                          step={0.05}
                          value={Math.min(1.3, Math.max(0.7, editProfile.speechRate))}
                          onChange={e => {
                            const next = Math.min(
                              1.3,
                              Math.max(0.7, Math.round(parseFloat(e.target.value) * 20) / 20)
                            );
                            if (!Number.isNaN(next)) {
                              handleUpdatePersonalityProfile(editingProfileId, {
                                speechRate: next
                              });
                              if (preferences.personality === editingProfileId) {
                                onUpdatePreferences({ speechRate: next });
                              }
                            }
                          }}
                          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-indigo-600 mb-1"
                        />
                        <div className="grid grid-cols-5 gap-1">
                          {[0.7, 0.85, 0.95, 1.1, 1.3].map(rate => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => {
                                handleUpdatePersonalityProfile(editingProfileId, {
                                  speechRate: rate
                                });
                                if (preferences.personality === editingProfileId) {
                                  onUpdatePreferences({ speechRate: rate });
                                }
                              }}
                              className={`py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                Math.abs(editProfile.speechRate - rate) < 0.02
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {rate}x
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                          {lang === 'en'
                            ? 'Default correction mode for profile'
                            : 'Domyślny tryb poprawek dla profilu'}
                        </label>
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              { id: 'off' as CorrectionIntensity, labelPl: 'Wył.', labelEn: 'Off' },
                              { id: 'gentle' as CorrectionIntensity, labelPl: 'Łagodny', labelEn: 'Gentle' },
                              { id: 'balanced' as CorrectionIntensity, labelPl: 'Zbalansowany', labelEn: 'Balanced' },
                              { id: 'strict' as CorrectionIntensity, labelPl: 'Surowy', labelEn: 'Strict' }
                            ]
                          ).map(item => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                handleUpdatePersonalityProfile(editingProfileId, {
                                  correctionIntensity: item.id
                                });
                                if (preferences.personality === editingProfileId) {
                                  onUpdatePreferences({ correctionIntensity: item.id });
                                }
                              }}
                              className={`py-1 px-0.5 rounded-lg text-[10px] font-bold border cursor-pointer truncate ${
                                editProfile.correctionIntensity === item.id
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {lang === 'en' ? item.labelEn : item.labelPl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Compact AI Avatar Banner */}
      {appearance.showAiAvatar && (
        <div className="bg-gradient-to-r from-indigo-900 via-indigo-950 to-slate-900 rounded-2xl py-2.5 px-4 shadow-md relative overflow-hidden mb-2 shrink-0 flex items-center justify-between">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-teal-500/10 via-transparent to-transparent pointer-events-none" />
          <AiAvatar isSpeaking={isSpeaking || isListening} personality={preferences.personality} />
          <div className="flex items-center gap-2">
            {(preferences.groqApiKey || preferences.aiProvider === 'groq') && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                <Zap className="w-3 h-3" />
                <span className="hidden sm:inline">Groq LPU Turbo</span>
              </span>
            )}
            {isHandsFree && (
              <div className="flex items-center gap-1 bg-teal-500/20 text-teal-300 border border-teal-500/30 px-2.5 py-1 rounded-full text-[10px] font-medium animate-pulse">
                <Headphones className="w-3 h-3" />
                <span className="hidden sm:inline">Hands-Free Active</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Expanded Chat Context Window */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-3 p-3 bg-white/60 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-inner">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Mic className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('buddy.emptyTitle')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
              {t('buddy.emptySubtitle')}
            </p>
          </div>
        )}
        {messages.map((msg) => {
          const savedFromMsg = savedPhrasesByMsg[msg.id] || [];
          const isSavingThis = savingMsgId === msg.id;
          const selectedIndices = selectedWordsByMsg[msg.id] || [];
          const tokens = msg.content.split(/(\s+)/);
          const selectedTextCombined = stripEdgePunctuation(
            selectedIndices.map(i => tokens[i] || '').join(' ')
          );
          const msgTranslation = translationsByMsg[msg.id];
          const isTranslatingThis = translatingMsgId === msg.id;
          const canSelectWords = !msg.isStreaming && !msg.isError;

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} gap-1.5`}
            >
              <div
                className={`w-full sm:max-w-[88%] rounded-2xl px-4 py-3 space-y-1.5 shadow-xs whitespace-pre-wrap leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-indigo-600 text-white rounded-br-xs fb-user-bubble'
                    : msg.isError
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-800 rounded-bl-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bl-xs'
                }`}
              >
                {msg.isStreaming && !msg.content ? (
                  <div className="flex items-center justify-between gap-3 py-0.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-indigo-600 animate-bounce" />
                      <span className="w-2 h-2 rounded-full bg-indigo-600 animate-bounce [animation-delay:0.2s]" />
                      <span className="w-2 h-2 rounded-full bg-indigo-600 animate-bounce [animation-delay:0.4s]" />
                      <span className="text-xs text-slate-500 ml-1">
                        {msg.id.startsWith('model-init-')
                          ? t('buddy.startingScenario')
                          : t('buddy.responding')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelGeneration}
                      className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-600 dark:text-slate-300 hover:text-rose-600 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      <span>{t('buddy.cancel')}</span>
                    </button>
                  </div>
                ) : canSelectWords ? (
                  <div className="fb-chat-text text-sm">
                    {tokens.map((tok, idx) => {
                      if (/^\s+$/.test(tok) || !tok) {
                        return <React.Fragment key={idx}>{tok}</React.Fragment>;
                      }
                      const isSelected = selectedIndices.includes(idx);
                      return (
                        <span
                          key={idx}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleToggleWordSelect(msg.id, idx)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleToggleWordSelect(msg.id, idx);
                            }
                          }}
                          title={
                            lang === 'en'
                              ? 'Tap word to select and add to reviews'
                              : 'Kliknij słowo, aby zaznaczyć i dodać do powtórek'
                          }
                          className={`rounded-sm px-0.5 -mx-0.5 transition-colors cursor-pointer ${
                            isSelected
                              ? msg.role === 'user'
                                ? 'bg-amber-300 text-slate-950 font-semibold'
                                : 'bg-amber-200 dark:bg-amber-400/90 text-slate-950 font-semibold'
                              : msg.role === 'user'
                              ? 'hover:bg-white/20'
                              : 'hover:bg-indigo-100/80 dark:hover:bg-indigo-900/60'
                          }`}
                        >
                          {tok}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="fb-chat-text text-sm">
                    {msg.content}
                    {msg.isStreaming && (
                      <span className="inline-block w-1.5 h-4 ml-1 bg-indigo-500 align-middle animate-pulse rounded-xs" />
                    )}
                  </div>
                )}

                {/* Selected Word / Phrase Action Bar ("Dodaj do powtórek") */}
                {selectedTextCombined && (
                  <div
                    className={`mt-2 p-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                      msg.role === 'user'
                        ? 'bg-indigo-700/90 border-indigo-400/50 text-white'
                        : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300/80 dark:border-amber-700/70 text-slate-900 dark:text-amber-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      <span className="font-bold">"{selectedTextCombined}"</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/20 dark:bg-black/30 font-semibold">
                        → {liveWordTranslations[selectedTextCombined.toLowerCase()] || getQuickWordTranslation(selectedTextCombined)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            selectedTextCombined,
                            preferences.accent,
                            preferences.speechRate || 0.95,
                            preferences.selectedVoiceURI,
                            preferences.speechPitch ?? 1.0
                          )
                        }
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          msg.role === 'user'
                            ? 'bg-white/15 hover:bg-white/25 text-white'
                            : 'bg-white dark:bg-slate-800 hover:bg-indigo-50 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700'
                        }`}
                        title={t('report.listen')}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isSavingThis}
                        onClick={() => handleSavePhraseFromBubble(msg, selectedTextCombined)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {isSavingThis ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Plus className="w-3 h-3" />
                        )}
                        <span>
                          {lang === 'en' ? 'Add to reviews' : 'Dodaj do powtórek'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleClearWordSelect(msg.id)}
                        className={`p-1 rounded-lg transition-colors cursor-pointer ${
                          msg.role === 'user'
                            ? 'hover:bg-white/15 text-indigo-100'
                            : 'hover:bg-amber-200/60 dark:hover:bg-amber-900/50 text-slate-500'
                        }`}
                        title={lang === 'en' ? 'Clear selection' : 'Odznacz'}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* On-demand Polish Translation Block */}
                {msgTranslation?.visible && (
                  <div
                    className={`mt-2 pt-2 border-t fb-phrase-pl text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'border-white/20 text-indigo-100'
                        : msgTranslation.isError
                        ? 'border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                        : 'border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="font-bold uppercase tracking-wider text-[10px] mr-1.5 opacity-80">
                      PL:
                    </span>
                    <span>{msgTranslation.text}</span>
                  </div>
                )}

                {msg.isError && msg.retryText && (
                  <div className="pt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRetryMessage(msg.id, msg.retryText!)}
                      disabled={isLoading}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('buddy.retry')}</span>
                    </button>
                  </div>
                )}

                {/* Gentle Word Recovery ("Chodziło Ci o...") Callout + Pillar 2 Say It Right Micro-Drill */}
                {appearance.showWordRecoveryCard && msg.recoveredWords && msg.recoveredWords.length > 0 && (
                  <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {lang === 'en'
                            ? 'Did you mean:'
                            : 'Chodziło Ci o / Masz na myśli:'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <Check className="w-3 h-3" />
                        <span>{lang === 'en' ? 'Added to reviews' : 'Dodano do powtórek'}</span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {msg.recoveredWords.map((rw, idx) => {
                        const showPolishSource =
                          Boolean(rw.polishWord) &&
                          rw.polishWord.toLowerCase() !== 'polskie słowo' &&
                          rw.polishWord.toLowerCase() !== rw.englishWord.toLowerCase();
                        const drillKey = `${msg.id}-rw-${idx}`;
                        const isDrilling = activeMicroDrillKey === drillKey;
                        const drillResult = microDrillFeedback[drillKey];

                        return (
                          <div
                            key={`${rw.polishWord}-${rw.englishWord}-${idx}`}
                            className="inline-flex flex-wrap items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 text-slate-800 dark:text-slate-100 shadow-2xs"
                          >
                            {showPolishSource && (
                              <>
                                <span className="text-slate-500 dark:text-slate-400 italic">
                                  „{rw.polishWord}”
                                </span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                  →
                                </span>
                              </>
                            )}
                            <strong className="text-indigo-700 dark:text-indigo-300 font-bold">
                              {rw.englishWord}
                            </strong>
                            <button
                              type="button"
                              onClick={() =>
                                speakText(
                                  rw.englishWord,
                                  preferences.accent,
                                  preferences.speechRate || 0.95,
                                  preferences.selectedVoiceURI,
                                  preferences.speechPitch ?? 1.0
                                )
                              }
                              className="p-0.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 cursor-pointer transition-colors"
                              title={t('report.listen')}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Pillar 2: Say It Right inline pronunciation micro-drill */}
                            <button
                              type="button"
                              onClick={() => handleStartMicroDrill(drillKey, rw.englishWord)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isDrilling
                                  ? 'bg-rose-500 text-white animate-pulse'
                                  : drillResult?.passed
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100'
                              }`}
                              title={
                                lang === 'en'
                                  ? 'Say It Right: Repeat this word out loud to test pronunciation'
                                  : 'Powtórz poprawnie: Kliknij i wypowiedz to słowo na głos'
                              }
                            >
                              {isDrilling ? (
                                <>
                                  <MicOff className="w-3 h-3" />
                                  <span>{lang === 'en' ? 'Speak...' : 'Mów...'}</span>
                                </>
                              ) : (
                                <>
                                  <Mic className="w-3 h-3" />
                                  <span>
                                    {drillResult
                                      ? `${drillResult.accuracy}%`
                                      : lang === 'en'
                                      ? 'Repeat'
                                      : 'Powtórz'}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Saved Phrases from Chat Message Feedback */}
                {savedFromMsg.length > 0 && (
                  <div
                    className={`mt-2 pt-2 border-t space-y-1 text-[11px] font-semibold ${
                      msg.role === 'user'
                        ? 'border-white/20 text-emerald-200'
                        : 'border-slate-100 dark:border-slate-800 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {savedFromMsg.map((saved, sIdx) => (
                      <div key={`${saved.phrase}-${sIdx}`} className="flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {lang === 'en' ? 'Added to reviews:' : 'Dodano do powtórek:'}{' '}
                          <strong>"{saved.phrase}"</strong> → {saved.translation}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {!msg.isStreaming && !msg.isError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-90 pt-1.5 border-t border-current/10">
                    <div className="flex items-center gap-2 opacity-80">
                      <span>{msg.timestamp}</span>
                      {msg.role === 'user' && msg.wpm && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/15">
                          <Gauge className="w-3 h-3" />
                          {msg.wpm} WPM
                        </span>
                      )}
                      {msg.role === 'user' && typeof msg.speechConfidence === 'number' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/15">
                          STT: {Math.round(msg.speechConfidence * 100)}%
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {/* Translate full message to Polish button (on every message) */}
                      <button
                        type="button"
                        onClick={() => handleTranslateMessage(msg)}
                        disabled={isTranslatingThis}
                        className={`font-semibold transition-opacity flex items-center gap-1 cursor-pointer ${
                          msg.role === 'user'
                            ? 'text-indigo-100 hover:text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400'
                        }`}
                        title={
                          lang === 'en'
                            ? 'Translate this message into Polish'
                            : 'Przetłumacz tę wypowiedź na język polski'
                        }
                      >
                        {isTranslatingThis ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Languages className="w-3 h-3" />
                        )}
                        <span>
                          {msgTranslation?.visible && !msgTranslation.isError
                            ? lang === 'en'
                              ? 'Hide PL'
                              : 'Ukryj tłumaczenie'
                            : lang === 'en'
                            ? 'Translate'
                            : 'Tłumacz'}
                        </span>
                      </button>

                      {msg.role === 'model' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleSavePhraseFromBubble(msg, selectedTextCombined || undefined)
                            }
                            disabled={isSavingThis}
                            className="hover:opacity-100 text-indigo-600 dark:text-indigo-400 font-semibold transition-opacity flex items-center gap-1 cursor-pointer"
                            title={
                              lang === 'en'
                                ? 'Tap words above or click to save useful phrase to reviews'
                                : 'Kliknij wybrane słowa powyżej lub dodaj zwrot z tej wypowiedzi do powtórek'
                            }
                          >
                            {isSavingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Plus className="w-3 h-3" />
                            )}
                            <span>
                              {selectedTextCombined
                                ? lang === 'en'
                                  ? '+ Reviews'
                                  : '+ Do powtórek'
                                : '+ Phrasebook'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setIsSpeaking(true);
                              isSpeakingRef.current = true;
                              speakText(
                                msg.content,
                                preferences.accent,
                                preferences.speechRate || 0.95,
                                preferences.selectedVoiceURI,
                                preferences.speechPitch ?? 1.0,
                                {
                                  onStart: () => {
                                    setIsSpeaking(true);
                                    isSpeakingRef.current = true;
                                  },
                                  onEnd: () => {
                                    setIsSpeaking(false);
                                    isSpeakingRef.current = false;
                                  }
                                }
                              );
                            }}
                            className="hover:opacity-100 transition-opacity flex items-center gap-1 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>{t('report.listen')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Dual-Track Real-Time Correction Card rendered directly under User Bubble */}
              {msg.role === 'user' &&
                msg.realtimeCorrection &&
                !msg.realtimeCorrection.skipped &&
                buddySettings.correctionMode !== 'off' && (() => {
                  const rc = msg.realtimeCorrection!;
                  const isCollapsed = Boolean(collapsedCorrections[msg.id]);

                  // 1. Completely correct & natural utterance (including valid synonyms!)
                  if (rc.quality === 'great' && !rc.hasErrors) {
                    return (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shadow-2xs">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {lang === 'en' ? 'Natural & correct' : 'Poprawnie i naturalnie'}
                        </span>
                      </div>
                    );
                  }

                  // 2. Real-time correction / full rewrite card
                  if (!rc.shouldDisplay) return null;

                  const isSevere = rc.quality === 'weak' || rc.quality === 'unclear';
                  const rewriteDrillKey = `${msg.id}-rc-rewrite`;
                  const isDrillingRewrite = activeMicroDrillKey === rewriteDrillKey;
                  const rewriteDrillResult = microDrillFeedback[rewriteDrillKey];

                  const categoryLabel = (cat: string) => {
                    if (lang === 'en') return cat;
                    switch (cat) {
                      case 'grammar':
                        return 'gramatyka';
                      case 'vocabulary':
                        return 'słownictwo';
                      case 'collocation':
                        return 'kolokacja';
                      case 'style':
                        return 'styl';
                      default:
                        return cat;
                    }
                  };

                  return (
                    <div
                      className={`w-full sm:max-w-[88%] rounded-2xl border px-3.5 py-2.5 space-y-2 shadow-xs text-xs ${
                        isSevere
                          ? 'bg-rose-50/95 dark:bg-rose-950/35 border-rose-300/80 dark:border-rose-800/70 text-slate-900 dark:text-slate-100'
                          : 'bg-amber-50/95 dark:bg-amber-950/35 border-amber-300/80 dark:border-amber-800/70 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {/* Card Header */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold min-w-0">
                          {isSevere ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          <span
                            className={
                              isSevere
                                ? 'text-rose-800 dark:text-rose-200'
                                : 'text-amber-900 dark:text-amber-200'
                            }
                          >
                            {rc.quality === 'unclear'
                              ? lang === 'en'
                                ? 'Unclear utterance — suggested phrasing'
                                : 'Wypowiedź była niejasna — propozycja'
                              : rc.quality === 'weak'
                              ? lang === 'en'
                                ? 'Suggested natural phrasing'
                                : 'Propozycja poprawnej wypowiedzi'
                              : lang === 'en'
                              ? 'Live correction'
                              : 'Poprawka na żywo'}
                          </span>
                          {rc.mistakes.length > 0 && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                isSevere
                                  ? 'bg-rose-200/80 dark:bg-rose-900/70 text-rose-800 dark:text-rose-200'
                                  : 'bg-amber-200/80 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200'
                              }`}
                            >
                              {rc.mistakes.length}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedCorrections(prev => ({
                              ...prev,
                              [msg.id]: !prev[msg.id]
                            }))
                          }
                          className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 cursor-pointer shrink-0"
                          title={isCollapsed ? 'Rozwiń' : 'Zwiń'}
                        >
                          {isCollapsed ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronUp className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {!isCollapsed && (
                        <div className="space-y-2">
                          {/* Polish Intent Clarification for Weak / Unclear utterances */}
                          {rc.intendedMeaningPl && (
                            <div className="text-[11px] text-slate-700 dark:text-slate-300 bg-white/70 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-xl border border-black/5 dark:border-white/10">
                              <span className="font-semibold">
                                {lang === 'en' ? 'Intended meaning: ' : 'Rozumiem to tak: '}
                              </span>
                              <span>{rc.intendedMeaningPl}</span>
                            </div>
                          )}

                          {/* Full Natural Rewrite Box + Audio + Micro-Drill + Save */}
                          {rc.naturalRewrite && (
                            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/90 dark:border-emerald-800/70 space-y-2 shadow-2xs">
                              <div className="space-y-0.5">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                  {lang === 'en' ? 'Better way to say it:' : 'Lepiej powiedzieć:'}
                                </div>
                                <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug">
                                  „{rc.naturalRewrite}”
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    speakText(
                                      rc.naturalRewrite!,
                                      preferences.accent,
                                      preferences.speechRate || 0.95,
                                      preferences.selectedVoiceURI,
                                      preferences.speechPitch ?? 1.0
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Volume2 className="w-3 h-3" />
                                  <span>{lang === 'en' ? 'Listen' : 'Odsłuchaj'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStartMicroDrill(rewriteDrillKey, rc.naturalRewrite!)
                                  }
                                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                    isDrillingRewrite
                                      ? 'bg-rose-600 text-white animate-pulse'
                                      : rewriteDrillResult?.passed
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300'
                                  }`}
                                >
                                  {isDrillingRewrite ? (
                                    <>
                                      <MicOff className="w-3 h-3" />
                                      <span>{lang === 'en' ? 'Speak...' : 'Mów teraz...'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Mic className="w-3 h-3" />
                                      <span>
                                        {rewriteDrillResult
                                          ? `${rewriteDrillResult.accuracy}% ${
                                              rewriteDrillResult.passed ? '✓' : ''
                                            }`
                                          : lang === 'en'
                                          ? 'Repeat correctly'
                                          : 'Powtórz poprawnie'}
                                      </span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={isSavingThis}
                                  onClick={() =>
                                    handleSavePhraseFromBubble(msg, rc.naturalRewrite!)
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  {isSavingThis ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Plus className="w-3 h-3" />
                                  )}
                                  <span>{lang === 'en' ? '+ Reviews' : '+ Do powtórek'}</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Detailed Individual Mistakes Breakdown */}
                          {rc.mistakes.length > 0 && (
                            <div className="space-y-1.5">
                              {rc.mistakes.map((m, idx) => (
                                <div
                                  key={`${m.original}-${m.correction}-${idx}`}
                                  className="px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-black/5 dark:border-white/10 space-y-0.5"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <span className="line-through text-rose-600 dark:text-rose-400 font-medium">
                                      {m.original}
                                    </span>
                                    <span className="text-slate-400 font-bold">→</span>
                                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                      {m.correction}
                                    </span>
                                    <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                      {categoryLabel(m.category)}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                                    {m.explanation}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Optional Quick Polish Tip */}
                          {rc.tipPl && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5 pt-0.5">
                              <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                              <span>{rc.tipPl}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Live Hints Drawer */}
      {showHintsPanel && (
        <div className="mt-2 p-3 rounded-2xl bg-amber-50/95 dark:bg-amber-950/80 border border-amber-200 dark:border-amber-800/80 shadow-md space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
              <span>{t('buddy.hintsTitle', { level: buddySettings.cefrLevel })}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowHintsPanel(false)}
              className="text-xs text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
            >
              {t('buddy.close')}
            </button>
          </div>

          {isLoadingHints ? (
            <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t('buddy.hintsLoading')}</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {hints.map((h, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-800/60 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      "{h.english}"
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {h.polish}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        speakText(
                          h.english,
                          preferences.accent,
                          preferences.speechRate || 0.95,
                          preferences.selectedVoiceURI,
                          preferences.speechPitch ?? 1.0
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>{t('report.listen')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInputText(h.english);
                        setShowHintsPanel(false);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {t('buddy.useHint')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Input Action Bar */}
      <div className="pt-2 shrink-0 space-y-1.5">
        {micError && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 text-xs font-medium text-rose-700 dark:text-rose-300">
            <span>{micError}</span>
            <button
              type="button"
              onClick={() => setMicError(null)}
              className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer shrink-0"
              aria-label="Zamknij"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {voicePhase === 'transcribing' && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/60 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>
              {lang === 'en'
                ? 'Transcribing EN + PL audio...'
                : 'Rozpoznaję mowę EN + PL...'}
            </span>
          </div>
        )}

        {(voicePhase === 'listening' || voicePhase === 'speaking') && (
          <div
            className={`flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
              voicePhase === 'speaking'
                ? 'bg-rose-50/90 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                : 'bg-teal-50/90 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800/70 text-teal-800 dark:text-teal-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {/* Live 5-bar microphone volume equalizer */}
              <div className="flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
                {[0.35, 0.7, 1.0, 0.75, 0.45].map((weight, idx) => {
                  const barHeight = Math.max(
                    3,
                    Math.min(14, Math.round((micLevel / 100) * 14 * weight) + 3)
                  );
                  return (
                    <span
                      key={idx}
                      style={{ height: `${barHeight}px` }}
                      className={`w-1 rounded-full transition-[height] duration-75 ${
                        voicePhase === 'speaking'
                          ? 'bg-rose-500'
                          : 'bg-teal-500'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="truncate">
                {voicePhase === 'speaking'
                  ? lang === 'en'
                    ? `Speaking (EN + PL)... auto-sends after ${formatSilenceSec(silenceSeconds)} silence`
                    : `Mówisz (EN + PL)... wyśle po ${formatSilenceSec(silenceSeconds)} ciszy`
                  : lang === 'en'
                  ? 'Listening (EN + PL) — speak naturally...'
                  : 'Nasłuchuję (EN + PL) — mów swobodnie...'}
              </span>
            </div>
            {!isHandsFree && (
              <span className="text-[10px] opacity-80 whitespace-nowrap shrink-0">
                {lang === 'en' ? 'Tap mic to send now' : 'Kliknij mikrofon, aby wysłać'}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-1.5 shadow-md w-full max-w-full box-border overflow-hidden">
          <button
            onClick={() => void startManualListening()}
            disabled={isTranscribing}
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition-all shrink-0 cursor-pointer disabled:opacity-60 ${
              voicePhase === 'speaking'
                ? 'bg-rose-600 text-white animate-pulse shadow-sm'
                : isListening
                ? 'bg-red-500 text-white animate-pulse'
                : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100'
            }`}
            title={
              isListening
                ? lang === 'en'
                  ? 'Stop & send audio'
                  : 'Zatrzymaj i wyślij'
                : t('buddy.speak')
            }
          >
            {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setMicError(null);
              setIsHandsFree(prev => !prev);
            }}
            className={`h-10 sm:h-11 px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer border ${
              isHandsFree
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
            }`}
            title={
              lang === 'en'
                ? 'Keep microphone always on (Hands-Free — no clicking required)'
                : 'Włącz mikrofon na stałe (Hands-Free — mów bez klikania w mikrofon)'
            }
          >
            {isHandsFree && <span className="w-2 h-2 rounded-full bg-white animate-ping" />}
            <Headphones className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isHandsFree
                ? lang === 'en'
                  ? 'Always-On: ON'
                  : 'Na stałe: WŁ.'
                : lang === 'en'
                ? 'Always-On Mic'
                : 'Mikrofon na stałe'}
            </span>
          </button>

          <input
            type="text"
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
            placeholder={
              isHandsFree
                ? `${t('buddy.liveOn')} — ${t('buddy.placeholder')}`
                : t('buddy.placeholder')
            }
            className="flex-1 min-w-0 w-0 bg-transparent border-none outline-none text-sm text-slate-900 dark:text-white px-1.5 placeholder:text-slate-400"
          />

          {isLoading ? (
            <button
              type="button"
              onClick={handleCancelGeneration}
              className="w-10 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition-colors shadow-xs shrink-0 cursor-pointer"
              title={t('buddy.cancel')}
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              onClick={() => {
                if (
                  !inputText.trim() &&
                  (isListening ||
                    manualCaptureRef.current ||
                    voicePhase === 'speaking' ||
                    voicePhase === 'listening')
                ) {
                  void startManualListening();
                } else {
                  void handleSendMessage();
                }
              }}
              disabled={
                !inputText.trim() &&
                !isListening &&
                voicePhase !== 'speaking' &&
                voicePhase !== 'listening'
              }
              className="w-10 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white flex items-center justify-center transition-colors shadow-xs shrink-0 cursor-pointer"
              title={
                !inputText.trim() && (isListening || voicePhase === 'speaking')
                  ? lang === 'en'
                    ? 'Finish recording & send voice message'
                    : 'Zakończ nagrywanie i wyślij wiadomość głosową'
                  : t('buddy.send')
              }
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
