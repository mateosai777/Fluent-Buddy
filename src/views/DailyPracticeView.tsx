import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Volume2,
  Award,
  Check,
  Mic,
  MicOff,
  Sparkles,
  Zap,
  BookOpen,
  Headphones
} from 'lucide-react';
import { UserPreferences, PhraseItem, EnglishLevel } from '../types';
import type { BuddyMemory } from '../types/buddy';
import { getPhraseLevel, matchesActivePhraseLevel } from '../data';
import { speakText, playAppFeedbackSound } from '../services/aiService';
import { useLanguage } from '../i18n/LanguageContext';
import { getResolvedAppearance } from '../utils/appearance';
import { FastTalkChallenge } from '../components/FastTalkChallenge';
import { PhraseLowFrictionDrawer } from '../components/PhraseLowFrictionDrawer';
import { HandsFreeAudioCoachModal } from '../components/HandsFreeAudioCoachModal';
import {
  evaluatePhraseUsedInSentence,
  mapExaminerToScoringStrictness
} from '../utils/answerScore';

interface DailyPracticeViewProps {
  preferences: UserPreferences;
  phrases: PhraseItem[];
  buddyMemory?: BuddyMemory;
  initialMode?: 'standard' | 'fast_talk';
  initialFastTalkSubset?: PhraseItem[] | null;
  autoStartFastTalkSubset?: boolean;
  onClearFastTalkSubset?: () => void;
  onUpdatePhraseStatus: (phraseId: string, status: PhraseItem['status']) => void;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
  onPracticePhraseFailure?: (phraseId: string, englishPhrase: string) => void;
  onFinishPractice: (durationMinutes?: number) => void;
}

function checkSentenceUsesPhrase(
  sentence: string,
  phrase: string,
  preferences?: Pick<UserPreferences, 'scoringStrictness' | 'strictNegationFail' | 'examinerLevel'>
): {
  used: boolean;
  ratio: number;
  failureMessagePl: string;
  failureMessageEn: string;
} {
  const strictness =
    preferences?.scoringStrictness || mapExaminerToScoringStrictness(preferences?.examinerLevel);
  const res = evaluatePhraseUsedInSentence(phrase, sentence, {
    strictness,
    strictNegationFail: preferences?.strictNegationFail ?? true
  });
  return {
    used: res.passed,
    ratio: res.scorePercent / 100,
    failureMessagePl: res.failureMessagePl,
    failureMessageEn: res.failureMessageEn
  };
}

export const DailyPracticeView: React.FC<DailyPracticeViewProps> = ({
  preferences,
  phrases,
  buddyMemory,
  initialMode = 'standard',
  initialFastTalkSubset,
  autoStartFastTalkSubset = false,
  onClearFastTalkSubset,
  onUpdatePhraseStatus,
  onPracticePhraseSuccess,
  onPracticePhraseFailure,
  onFinishPractice
}) => {
  const { t, lang } = useLanguage();
  const appearance = getResolvedAppearance(preferences.appearance);
  const [practiceMode, setPracticeMode] = useState<'standard' | 'fast_talk'>(initialMode);
  const [showAudioCoachModal, setShowAudioCoachModal] = useState(false);

  useEffect(() => {
    setPracticeMode(initialMode);
  }, [initialMode]);

  const [sessionPhrases, setSessionPhrases] = useState<PhraseItem[]>([]);
  const [sessionKey, setSessionKey] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sessionStep, setSessionStep] = useState<'learn' | 'practice' | 'review'>('learn');
  const [userAnswer, setUserAnswer] = useState('');
  const [answerFeedback, setAnswerFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [isRecordingAnswer, setIsRecordingAnswer] = useState(false);
  const [alwaysOnMic, setAlwaysOnMic] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('fluent_buddy_always_on_mic_v1');
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });
  const [completedSession, setCompletedSession] = useState(false);

  const phrasesRef = useRef<PhraseItem[]>(phrases);
  phrasesRef.current = phrases;
  const recognitionRef = useRef<any>(null);
  const shouldKeepListeningRef = useRef<boolean>(false);
  const sessionStartTimeRef = useRef<number>(Date.now());
  const practicedInSessionRef = useRef<Set<string>>(new Set());

  const effectiveLevel: EnglishLevel = preferences.level || 'B1';
  const currentPhrase = sessionPhrases[currentIndex] || phrases[0];
  const currentPhraseRef = useRef<PhraseItem | undefined>(currentPhrase);
  currentPhraseRef.current = currentPhrase;

  const stopPracticeMic = () => {
    shouldKeepListeningRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    setIsRecordingAnswer(false);
  };

  const startPracticeMic = (continuousMode: boolean) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    stopPracticeMic();
    shouldKeepListeningRef.current = continuousMode;

    const launch = () => {
      try {
        const recognition = new SpeechRecognition();
        recognitionRef.current = recognition;
        recognition.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
        recognition.continuous = continuousMode;
        recognition.interimResults = true;
        recognition.onstart = () => setIsRecordingAnswer(true);
        recognition.onresult = (event: any) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += ' ' + String(event.results[i][0].transcript || '');
          }
          const spoken = combined.trim();
          if (spoken) {
            setUserAnswer(spoken);
            const activePhrase = currentPhraseRef.current;
            if (activePhrase) {
              const { used, ratio, failureMessagePl, failureMessageEn } = checkSentenceUsesPhrase(
                spoken,
                activePhrase.phrase,
                preferences
              );
              if (used && !practicedInSessionRef.current.has(activePhrase.id)) {
                practicedInSessionRef.current.add(activePhrase.id);
                playAppFeedbackSound('success');
                onPracticePhraseSuccess?.(activePhrase.id, activePhrase.phrase);
              }
              setAnswerFeedback(
                used
                  ? {
                      ok: true,
                      msg:
                        lang === 'en'
                          ? `Clear speech and natural usage (${Math.round(ratio * 100)}% match)!`
                          : `Świetna wymowa i użycie w zdaniu (${Math.round(ratio * 100)}% zgodności)!`
                    }
                  : {
                      ok: false,
                      msg:
                        lang === 'en'
                          ? `${failureMessageEn || `Heard: "${spoken}".`} Try weaving "${activePhrase.phrase}" into your sentence.`
                          : `${failureMessagePl || `Usłyszano: "${spoken}".`} Spróbuj wpleść zwrot "${activePhrase.phrase}".`
                    }
              );
            }
          }
        };
        recognition.onerror = (event: any) => {
          const code = String(event?.error || '');
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            shouldKeepListeningRef.current = false;
            setIsRecordingAnswer(false);
          }
        };
        recognition.onend = () => {
          if (shouldKeepListeningRef.current) {
            setTimeout(() => {
              if (shouldKeepListeningRef.current) launch();
            }, 120);
          } else {
            setIsRecordingAnswer(false);
          }
        };
        recognition.start();
      } catch {
        setIsRecordingAnswer(false);
      }
    };

    launch();
  };

  const handleToggleAlwaysOnMic = () => {
    const next = !alwaysOnMic;
    setAlwaysOnMic(next);
    try {
      localStorage.setItem('fluent_buddy_always_on_mic_v1', String(next));
    } catch {}
    if (next) {
      startPracticeMic(true);
    } else {
      stopPracticeMic();
    }
  };

  // Pick 5 unique unmastered phrases ONLY on level change or explicit new session
  useEffect(() => {
    const currentPool = phrasesRef.current;
    const levelPhrases = currentPool.filter(p => matchesActivePhraseLevel(p, effectiveLevel));
    const pool = levelPhrases.length > 0 ? levelPhrases : currentPool;
    const active = pool.filter(p => p.status !== 'Mastered');
    const source = active.length >= 5 ? active : pool;

    const uniqueMap = new Map<string, PhraseItem>();
    source.forEach(p => uniqueMap.set(p.id, p));
    const uniqueActive = Array.from(uniqueMap.values());

    // Fisher-Yates shuffle
    const shuffled = [...uniqueActive];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    sessionStartTimeRef.current = Date.now();
    practicedInSessionRef.current.clear();
    setSessionPhrases(shuffled.slice(0, 5));
    setCurrentIndex(0);
    setSessionStep('learn');
    setUserAnswer('');
    setAnswerFeedback(null);
  }, [sessionKey, effectiveLevel]);

  useEffect(() => {
    return () => {
      stopPracticeMic();
    };
  }, []);

  const handleMarkMastered = (phraseId: string) => {
    onUpdatePhraseStatus(phraseId, 'Mastered');
    handleNextPhrase();
  };

  const handleNextPhrase = () => {
    if (currentIndex < sessionPhrases.length - 1) {
      setCurrentIndex(prev => prev + 1);
      setUserAnswer('');
      setAnswerFeedback(null);
      setSessionStep('learn');
      if (alwaysOnMic) {
        startPracticeMic(true);
      }
    } else {
      stopPracticeMic();
      setSessionStep('review');
    }
  };

  const handleCheckAnswer = () => {
    if (!currentPhrase) return;
    const trimmed = userAnswer.trim();
    if (trimmed.split(/\s+/).filter(Boolean).length < 2) {
      setAnswerFeedback({
        ok: false,
        msg:
          lang === 'en'
            ? 'Type or dictate a full sentence (at least 2 words) using the phrase above.'
            : 'Wpisz lub powiedz pełne zdanie (min. 2 słowa), używając powyższego zwrotu.'
      });
      return;
    }

    const { used, ratio, failureMessagePl, failureMessageEn } = checkSentenceUsesPhrase(
      trimmed,
      currentPhrase.phrase,
      preferences
    );
    if (used) {
      playAppFeedbackSound('success');
      if (!practicedInSessionRef.current.has(currentPhrase.id)) {
        practicedInSessionRef.current.add(currentPhrase.id);
        onPracticePhraseSuccess?.(currentPhrase.id, currentPhrase.phrase);
      }
      setAnswerFeedback({
        ok: true,
        msg:
          lang === 'en'
            ? `Great job! You used the phrase naturally (${Math.round(ratio * 100)}% match).`
            : `Świetnie! Zwrot został poprawnie użyty w zdaniu (${Math.round(ratio * 100)}% zgodności).`
      });
    } else {
      onPracticePhraseFailure?.(currentPhrase.id, currentPhrase.phrase);
      setAnswerFeedback({
        ok: false,
        msg:
          lang === 'en'
            ? `${failureMessageEn || `Try including "${currentPhrase.phrase}" in your sentence.`}`
            : `${failureMessagePl || `Spróbuj zawrzeć zwrot "${currentPhrase.phrase}" w swoim zdaniu.`}`
      });
    }
  };

  const handleVoiceInput = () => {
    if (isRecordingAnswer) {
      stopPracticeMic();
      return;
    }
    startPracticeMic(alwaysOnMic);
  };

  const handleFinish = () => {
    const elapsedMinutes = Math.max(
      1,
      Math.min(60, Math.round((Date.now() - sessionStartTimeRef.current) / 60000))
    );
    setCompletedSession(true);
    onFinishPractice(elapsedMinutes);
  };

  const handleStartNewSession = () => {
    setCompletedSession(false);
    setSessionKey(k => k + 1);
  };

  const modeSwitcher = (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
      <div
        className={`grid gap-1.5 w-full ${
          appearance.enablePillar1AudioCoach ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
        }`}
      >
        <button
          type="button"
          onClick={() => setPracticeMode('standard')}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            practiceMode === 'standard'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>
            {lang === 'en' ? 'Standard Practice (5 Phrases)' : 'Trening Standardowy (Krok po kroku)'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPracticeMode('fast_talk')}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            practiceMode === 'fast_talk'
              ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span>
            {lang === 'en'
              ? 'Fast-Talk Reflex (3s/5s/10s)'
              : '⚡ Fast-Talk (Refleks: 3s / 5s / 10s)'}
          </span>
        </button>

        {appearance.enablePillar1AudioCoach && (
          <button
            type="button"
            onClick={() => setShowAudioCoachModal(true)}
            className="py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer bg-gradient-to-r from-indigo-600 to-teal-500 text-white shadow-xs hover:opacity-95"
          >
            <Headphones className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'en'
                ? '🎧 Pocket Audio Coach'
                : '🎧 Słuchawki w Kieszeni (Audio Coach)'}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  if (practiceMode === 'fast_talk') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
        {modeSwitcher}
        <FastTalkChallenge
          preferences={preferences}
          phrases={phrases}
          initialPresetSubset={initialFastTalkSubset}
          autoStartPreset={autoStartFastTalkSubset}
          onClearPresetSubset={onClearFastTalkSubset}
          onUpdatePhraseStatus={onUpdatePhraseStatus}
          onPracticePhraseSuccess={onPracticePhraseSuccess}
          onFinishFastTalkSession={(durationMin) => onFinishPractice(durationMin)}
        />
        <HandsFreeAudioCoachModal
          isOpen={showAudioCoachModal}
          onClose={() => setShowAudioCoachModal(false)}
          phrases={phrases}
          preferences={preferences}
          onPracticePhraseSuccess={onPracticePhraseSuccess}
          onFinishAudioSession={(min) => onFinishPractice(min)}
        />
      </div>
    );
  }

  if (completedSession || sessionPhrases.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
        {modeSwitcher}
        <div className="max-w-xl mx-auto px-4 py-12 text-center space-y-6">
          <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-lg">
            <Award className="w-10 h-10" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t('practice.completeTitle')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('practice.completeDesc', { level: effectiveLevel })}
            </p>
          </div>
          <button
            onClick={handleStartNewSession}
            className="px-6 py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-sm shadow-md hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            {t('practice.newSet')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
      {modeSwitcher}

      {/* Session Progress Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider tabular-nums">
            {t('practice.title')} ({effectiveLevel}) ·{' '}
            {t('practice.stepOf', { current: currentIndex + 1, total: sessionPhrases.length })}
          </span>
          <span className="text-xs text-slate-400 font-medium">
            {sessionStep === 'learn'
              ? lang === 'en'
                ? 'Step 1: Learn Phrase'
                : 'Krok 1: Nauka zwrotu'
              : sessionStep === 'practice'
              ? lang === 'en'
                ? 'Step 2: Use in a Sentence'
                : 'Krok 2: Praktyka w zdaniu'
              : lang === 'en'
              ? 'Summary'
              : 'Podsumowanie'}
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / sessionPhrases.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
        {sessionStep === 'learn' && currentPhrase && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {currentPhrase.category} · {getPhraseLevel(currentPhrase)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      currentPhrase.phrase,
                      preferences.accent,
                      0.75,
                      preferences.selectedVoiceURI,
                      preferences.speechPitch
                    )
                  }
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 transition-colors text-xs font-medium cursor-pointer"
                >
                  {t('practice.listenSlow')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      currentPhrase.phrase,
                      preferences.accent,
                      preferences.speechRate || 0.95,
                      preferences.selectedVoiceURI,
                      preferences.speechPitch
                    )
                  }
                  className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 transition-colors flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>{t('practice.listenNormal')}</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <h2
                className={`fb-phrase-en text-[19px] sm:text-[24px] leading-snug font-bold transition-all duration-300 ${
                  answerFeedback?.ok
                    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500 px-3 py-1 rounded-xl inline-block shadow-sm shadow-emerald-500/20'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                "{currentPhrase.phrase}"
              </h2>
              <p className="fb-phrase-pl text-[13px] font-medium text-slate-600 dark:text-slate-300">
                {currentPhrase.translation}
              </p>
            </div>

            {appearance.showExampleSentences && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-2 fb-phrase-example text-sm">
                <div>
                  <strong className="text-slate-900 dark:text-white">{t('dash.context')}:</strong>{' '}
                  {currentPhrase.context}
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-white">{t('dash.example')}:</strong> "
                  {currentPhrase.example}"
                </div>
              </div>
            )}

            {/* Pillar 2 (3 Lego Variants) & Pillar 6 (Memory Hook & Polish Native Trap) */}
            <PhraseLowFrictionDrawer
              item={currentPhrase}
              preferences={preferences}
              showPillar2PatternDrill={appearance.enablePillar2PatternDrill}
              showPillar6MemoryHooks={appearance.enablePillar6MemoryHooks}
              onPracticePhraseSuccess={onPracticePhraseSuccess}
            />

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => handleMarkMastered(currentPhrase.id)}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors border border-emerald-200 dark:border-emerald-900/50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{t('phrasebook.knowIt')}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={handleToggleAlwaysOnMic}
                  className={`px-3.5 py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors border cursor-pointer ${
                    alwaysOnMic
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>
                    {alwaysOnMic
                      ? lang === 'en'
                        ? 'Always-On Mic: ON'
                        : 'Mikrofon na stałe: WŁ.'
                      : lang === 'en'
                      ? 'Enable Always-On Mic'
                      : 'Włącz mikrofon na stałe'}
                  </span>
                </button>

                <button
                  onClick={() => {
                    setAnswerFeedback(null);
                    setSessionStep('practice');
                    if (alwaysOnMic) {
                      startPracticeMic(true);
                    }
                  }}
                  className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <span>{lang === 'en' ? 'Practice in Sentence' : 'Przejdź do ćwiczenia'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {sessionStep === 'practice' && currentPhrase && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-teal-600 uppercase tracking-wider">
                  {t('practice.yourSentence')}
                </span>
                <h3 className="fb-phrase-en text-[15px] font-bold text-slate-900 dark:text-white">
                  <span
                    className={`transition-all duration-300 ${
                      answerFeedback?.ok
                        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500 px-2.5 py-0.5 rounded-xl inline-block shadow-sm shadow-emerald-500/20'
                        : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    "{currentPhrase.phrase}"
                  </span>
                </h3>
                <p className="fb-phrase-pl text-[13px] text-slate-500">{currentPhrase.translation}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleAlwaysOnMic}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
                    alwaysOnMic
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                  }`}
                >
                  {alwaysOnMic && <span className="w-2 h-2 rounded-full bg-white animate-ping" />}
                  <Mic className="w-3.5 h-3.5" />
                  <span>
                    {alwaysOnMic
                      ? lang === 'en'
                        ? 'Always-On Mic: ACTIVE'
                        : 'Mikrofon na stałe: WŁĄCZONY'
                      : lang === 'en'
                      ? 'Always-On Mic'
                      : 'Włącz mikrofon na stałe'}
                  </span>
                </button>

                {!alwaysOnMic && (
                  <button
                    type="button"
                    onClick={handleVoiceInput}
                    className={`px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all ${
                      isRecordingAnswer
                        ? 'bg-rose-500 text-white animate-pulse'
                        : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100'
                    }`}
                  >
                    {isRecordingAnswer ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{isRecordingAnswer ? t('practice.listening') : t('practice.dictate')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Pillar 2: Personal Memory Power Drill Bonus Challenge */}
            {appearance.showPowerDrillInPractice &&
              buddyMemory &&
              ((buddyMemory.wordReplacements && buddyMemory.wordReplacements.length > 0) ||
                (buddyMemory.recurringMistakes && buddyMemory.recurringMistakes.length > 0)) && (
                <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 text-xs space-y-1">
                  <div className="font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'en'
                        ? 'Power Drill from Your AI Buddy Conversations:'
                        : 'Power Drill z Twoich rozmów z AI Buddy:'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {buddyMemory.wordReplacements.slice(0, 2).map((wr, idx) => (
                      <button
                        key={`wr-${idx}`}
                        type="button"
                        onClick={() =>
                          setUserAnswer(prev =>
                            prev ? `${prev} ${wr.englishWord}` : `${currentPhrase.phrase} ${wr.englishWord}`
                          )
                        }
                        className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
                        title={
                          lang === 'en'
                            ? 'Click to weave this recovered word into your sentence'
                            : 'Kliknij, aby wpleść to słowo ze swoich rozmów do zdania'
                        }
                      >
                        <span className="line-through text-slate-400 mr-1">{wr.polishWord}</span>→{' '}
                        <strong className="text-indigo-600 dark:text-indigo-400">{wr.englishWord}</strong>
                      </button>
                    ))}
                    {buddyMemory.recurringMistakes.slice(0, 1).map((rm, idx) => (
                      <span
                        key={`rm-${idx}`}
                        className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-medium"
                      >
                        ⚠️ {rm}
                      </span>
                    ))}
                  </div>
                </div>
              )}

            <textarea
              rows={3}
              value={userAnswer}
              onChange={e => {
                setUserAnswer(e.target.value);
                if (answerFeedback) setAnswerFeedback(null);
              }}
              placeholder={
                lang === 'en'
                  ? 'Type or dictate your own English sentence...'
                  : 'Wpisz lub podyktuj swoje zdanie po angielsku...'
              }
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4 text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600 transition-colors"
            />

            {answerFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                  answerFeedback.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{answerFeedback.msg}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => handleMarkMastered(currentPhrase.id)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors border border-emerald-200 dark:border-emerald-900/50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{t('phrasebook.knowIt')}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  onClick={() => setSessionStep('learn')}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{lang === 'en' ? 'Back' : 'Wróć'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCheckAnswer}
                  className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('practice.checkSentence')}</span>
                </button>

                <button
                  onClick={handleNextPhrase}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <span>
                    {currentIndex < sessionPhrases.length - 1
                      ? t('practice.nextPhrase')
                      : lang === 'en'
                      ? 'Summary'
                      : 'Podsumowanie'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {sessionStep === 'review' && (
          <div className="space-y-6 text-center py-4">
            <div className="w-16 h-16 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                {t('practice.completeTitle')}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto">
                {t('practice.completeDesc', { level: effectiveLevel })}
              </p>
            </div>

            <div className="pt-4">
              <button
                onClick={handleFinish}
                className="px-8 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md transition-colors cursor-pointer"
              >
                {t('practice.finishSession')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pillar 1: Hands-Free Audio Coach Modal */}
      <HandsFreeAudioCoachModal
        isOpen={showAudioCoachModal}
        onClose={() => setShowAudioCoachModal(false)}
        phrases={phrases}
        preferences={preferences}
        onPracticePhraseSuccess={onPracticePhraseSuccess}
        onFinishAudioSession={(min) => onFinishPractice(min)}
      />
    </div>
  );
};
