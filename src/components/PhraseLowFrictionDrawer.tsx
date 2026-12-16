import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  Brain,
  Layers,
  Volume2,
  Mic,
  MicOff,
  CheckCircle2,
  Sparkles,
  Loader2,
  AlertTriangle,
  Zap,
  Play,
  ShieldCheck
} from 'lucide-react';
import { ExaminerLevel, PhraseItem, UserPreferences } from '../types';
import { speakText, playAppFeedbackSound } from '../services/aiService';
import { getResolvedExaminerThresholds } from '../utils/storage';
import {
  getPatternVariantsForPhrase,
  getMemoryHookForPhrase,
  PatternVariantItem
} from '../utils/lowFrictionEngine';
import {
  generateAiMemoryHookAndPatterns,
  AiPhraseMemoryKitResponse,
  transcribeBilingualAudio
} from '../services/buddyApi';
import { VoiceCaptureSession } from '../services/voiceCapture';
import { useLanguage } from '../i18n/LanguageContext';

interface PhraseLowFrictionDrawerProps {
  item: PhraseItem;
  preferences: UserPreferences;
  showPillar2PatternDrill: boolean;
  showPillar6MemoryHooks: boolean;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
}

interface VariantSpeechEvalResult {
  passed: boolean;
  accuracyPct: number;
  requiredPct: number;
  missingWords: string[];
  isFullSentenceInOrder: boolean;
}

const CONTRACTION_EXPANSIONS: Array<[RegExp, string]> = [
  [/\bi'm\b/g, 'i am'],
  [/\byou're\b/g, 'you are'],
  [/\bwe're\b/g, 'we are'],
  [/\bthey're\b/g, 'they are'],
  [/\bhe's\b/g, 'he is'],
  [/\bshe's\b/g, 'she is'],
  [/\bit's\b/g, 'it is'],
  [/\bthat's\b/g, 'that is'],
  [/\bthere's\b/g, 'there is'],
  [/\bwhat's\b/g, 'what is'],
  [/\bi've\b/g, 'i have'],
  [/\byou've\b/g, 'you have'],
  [/\bwe've\b/g, 'we have'],
  [/\bthey've\b/g, 'they have'],
  [/\bi'll\b/g, 'i will'],
  [/\byou'll\b/g, 'you will'],
  [/\bwe'll\b/g, 'we will'],
  [/\bthey'll\b/g, 'they will'],
  [/\bi'd\b/g, 'i would'],
  [/\byou'd\b/g, 'you would'],
  [/\bwe'd\b/g, 'we would'],
  [/\bdon't\b/g, 'do not'],
  [/\bdoesn't\b/g, 'does not'],
  [/\bdidn't\b/g, 'did not'],
  [/\bcan't\b/g, 'cannot'],
  [/\bcannot\b/g, 'can not'],
  [/\bwon't\b/g, 'will not'],
  [/\bwouldn't\b/g, 'would not'],
  [/\bcouldn't\b/g, 'could not'],
  [/\bshouldn't\b/g, 'should not'],
  [/\bisn't\b/g, 'is not'],
  [/\baren't\b/g, 'are not'],
  [/\bwasn't\b/g, 'was not'],
  [/\bweren't\b/g, 'were not'],
  [/\bhaven't\b/g, 'have not'],
  [/\bhasn't\b/g, 'has not'],
  [/\blet's\b/g, 'let us'],
  [/\bgonna\b/g, 'going to'],
  [/\bwanna\b/g, 'want to']
];

function tokenizeNormalizedEnglish(text: string): string[] {
  let s = text
    .toLowerCase()
    .replace(/[’‘`]/g, "'");
  for (const [pattern, replacement] of CONTRACTION_EXPANSIONS) {
    s = s.replace(pattern, replacement);
  }
  return s
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function computeLcsCount(a: string[], b: string[]): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return dp[m][n];
}

const PhraseLowFrictionDrawerComponent: React.FC<PhraseLowFrictionDrawerProps> = ({
  item,
  preferences,
  showPillar2PatternDrill,
  showPillar6MemoryHooks,
  onPracticePhraseSuccess
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [openTab, setOpenTab] = useState<'none' | 'patterns' | 'memory'>('none');
  const [variantSetIdx, setVariantSetIdx] = useState<number>(0);
  const [aiKit, setAiKit] = useState<AiPhraseMemoryKitResponse | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);
  const [autoAdvanceFlow, setAutoAdvanceFlow] = useState<boolean>(true);

  // Voice practice for the 3 pattern variants
  const [listeningVariantIdx, setListeningVariantIdx] = useState<number | null>(null);
  const [completedVariants, setCompletedVariants] = useState<Record<number, boolean>>({});
  const [variantTranscripts, setVariantTranscripts] = useState<Record<number, string>>({});
  const [variantEvaluations, setVariantEvaluations] = useState<Record<number, VariantSpeechEvalResult>>({});
  const recognitionRef = useRef<any>(null);
  const captureSessionRef = useRef<VoiceCaptureSession | null>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveExaminerLevel: ExaminerLevel = useMemo(() => {
    if (preferences.correctionIntensity === 'strict') return 'high';
    return preferences.examinerLevel || 'medium';
  }, [preferences.correctionIntensity, preferences.examinerLevel]);

  const resolvedExaminerThreshold = useMemo(() => {
    const thresholds = getResolvedExaminerThresholds(preferences.examinerThresholds);
    return thresholds[effectiveExaminerLevel];
  }, [preferences.examinerThresholds, effectiveExaminerLevel]);

  const stopActiveVoiceCapture = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    if (captureSessionRef.current) {
      try {
        captureSessionRef.current.destroy();
      } catch {}
      captureSessionRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopActiveVoiceCapture();
    };
  }, [stopActiveVoiceCapture]);

  // Lazy compute ONLY when drawer tab is actually open (0ms overhead across 200 closed phrase cards!)
  const basePatterns = useMemo(() => {
    if (openTab !== 'patterns') return null;
    return getPatternVariantsForPhrase(item, variantSetIdx);
  }, [openTab, item, variantSetIdx]);

  const baseHook = useMemo(() => {
    if (openTab !== 'memory') return null;
    return getMemoryHookForPhrase(item);
  }, [openTab, item]);

  if (!showPillar2PatternDrill && !showPillar6MemoryHooks) {
    return null;
  }

  const effectiveCoreEn = aiKit?.corePatternEn || basePatterns?.corePatternEn || '';
  const effectiveVariants: PatternVariantItem[] =
    aiKit?.variants && aiKit.variants.length === 3
      ? aiKit.variants
      : basePatterns?.variants || [];

  const handleInstantNextLegoSet = () => {
    stopActiveVoiceCapture();
    setListeningVariantIdx(null);
    setAiKit(null);
    setCompletedVariants({});
    setVariantTranscripts({});
    setVariantEvaluations({});
    setVariantSetIdx(prev => (prev + 1) % 3);
  };

  const handleFetchAiEnrichment = async () => {
    if (isLoadingAi) return;
    setIsLoadingAi(true);
    try {
      const res = await generateAiMemoryHookAndPatterns({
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
      });
      if (res) {
        setAiKit(res);
        setCompletedVariants({});
        setVariantTranscripts({});
        setVariantEvaluations({});
      }
    } finally {
      setIsLoadingAi(false);
    }
  };

  /**
   * Evaluates the spoken Lego variant sentence according to the user's Examiner Strictness setting:
   * - `high` (Rygorystyczny): Requires the WHOLE sentence in proper word order (`lcs` & `f1Order` >= greenMin / 90%,
   *   and no missing words for sentences up to 6 tokens).
   * - `medium` (Standardowy): Requires strong word order and full core (`>= greenMin`, default 80%).
   * - `low` (Łagodny): Accepts communicative match (`>= greenMin`, default 65%).
   */
  const evaluateSpokenMatch = (spoken: string, targetSentence: string): VariantSpeechEvalResult => {
    const targetTokens = tokenizeNormalizedEnglish(targetSentence);
    const spokenTokens = tokenizeNormalizedEnglish(spoken);

    if (targetTokens.length === 0) {
      return {
        passed: true,
        accuracyPct: 100,
        requiredPct: resolvedExaminerThreshold.greenMin,
        missingWords: [],
        isFullSentenceInOrder: true
      };
    }

    if (spokenTokens.length === 0) {
      return {
        passed: false,
        accuracyPct: 0,
        requiredPct: resolvedExaminerThreshold.greenMin,
        missingWords: targetTokens,
        isFullSentenceInOrder: false
      };
    }

    const lcs = computeLcsCount(targetTokens, spokenTokens);
    const recallOrder = lcs / targetTokens.length;
    const precisionOrder = lcs / spokenTokens.length;
    const f1Order =
      recallOrder + precisionOrder > 0
        ? (2 * recallOrder * precisionOrder) / (recallOrder + precisionOrder)
        : 0;

    const spokenCounts = new Map<string, number>();
    for (const tok of spokenTokens) {
      spokenCounts.set(tok, (spokenCounts.get(tok) || 0) + 1);
    }
    let bagHits = 0;
    const missingWords: string[] = [];
    for (const tok of targetTokens) {
      const count = spokenCounts.get(tok) || 0;
      if (count > 0) {
        bagHits += 1;
        spokenCounts.set(tok, count - 1);
      } else {
        missingWords.push(tok);
      }
    }
    const recallBag = bagHits / targetTokens.length;
    const isFullSentenceInOrder = lcs === targetTokens.length && missingWords.length === 0;

    let scoreRatio = 0;
    let requiredPct = resolvedExaminerThreshold.greenMin;

    if (effectiveExaminerLevel === 'high') {
      // Strict Examiner: checks the ENTIRE sentence in proper word order
      requiredPct = Math.max(resolvedExaminerThreshold.greenMin, 90);
      scoreRatio = Math.min(recallOrder, f1Order);
      const accuracyPct = Math.round(scoreRatio * 100);
      const maxAllowedMissing = targetTokens.length <= 6 ? 0 : 1;
      const passed =
        accuracyPct >= requiredPct &&
        missingWords.length <= maxAllowedMissing &&
        lcs >= targetTokens.length - maxAllowedMissing;
      return {
        passed,
        accuracyPct,
        requiredPct,
        missingWords,
        isFullSentenceInOrder
      };
    }

    if (effectiveExaminerLevel === 'medium') {
      requiredPct = resolvedExaminerThreshold.greenMin;
      scoreRatio = f1Order * 0.78 + recallBag * 0.22;
      const accuracyPct = Math.round(scoreRatio * 100);
      const maxAllowedMissing = Math.max(1, Math.floor(targetTokens.length * 0.25));
      const passed = accuracyPct >= requiredPct && missingWords.length <= maxAllowedMissing;
      return {
        passed,
        accuracyPct,
        requiredPct,
        missingWords,
        isFullSentenceInOrder
      };
    }

    // Low strictness (Łagodny)
    requiredPct = resolvedExaminerThreshold.greenMin;
    scoreRatio = recallBag * 0.65 + f1Order * 0.35;
    const accuracyPct = Math.round(scoreRatio * 100);
    const passed = accuracyPct >= requiredPct;
    return {
      passed,
      accuracyPct,
      requiredPct,
      missingWords,
      isFullSentenceInOrder
    };
  };

  const completedVariantsRef = useRef<Record<number, boolean>>({});
  useEffect(() => {
    completedVariantsRef.current = completedVariants;
  }, [completedVariants]);

  const markVariantDoneAndMaybeAdvance = (variantIdx: number, allVariants: PatternVariantItem[]) => {
    const prev = completedVariantsRef.current;
    if (!prev[variantIdx]) {
      playAppFeedbackSound('success');
    }
    const next = { ...prev, [variantIdx]: true };
    completedVariantsRef.current = next;
    setCompletedVariants(next);

    if (next[0] && next[1] && next[2]) {
      setTimeout(() => {
        onPracticePhraseSuccess?.(item.id, item.phrase);
      }, 0);
    } else if (autoAdvanceFlow && variantIdx < 2 && !next[variantIdx + 1]) {
      const nextIdx = variantIdx + 1;
      const nextSentence = allVariants[nextIdx]?.english;
      if (nextSentence) {
        autoAdvanceTimerRef.current = setTimeout(() => {
          handlePracticeVariantVoice(nextIdx, nextSentence, allVariants);
        }, 280);
      }
    }
  };

  const processCapturedUtterance = async (
    utterance: { wavBase64: string; mimeType: 'audio/wav' },
    variantIdx: number,
    targetSentence: string,
    allVariants: PatternVariantItem[]
  ) => {
    try {
      const res = await transcribeBilingualAudio({
        audioBase64: utterance.wavBase64,
        mimeType: utterance.mimeType,
        apiKey: preferences.apiKey,
        groqApiKey: preferences.groqApiKey,
        aiProvider: preferences.aiProvider
      });
      const spoken = (res.transcript || '').trim();
      if (spoken) {
        setVariantTranscripts(prev => ({ ...prev, [variantIdx]: spoken }));
        const evalRes = evaluateSpokenMatch(spoken, targetSentence);
        setVariantEvaluations(prev => ({ ...prev, [variantIdx]: evalRes }));
        if (evalRes.passed) {
          markVariantDoneAndMaybeAdvance(variantIdx, allVariants);
        }
      }
    } catch {
      // ignore
    }
  };

  const startWebAudioFallbackCapture = async (
    variantIdx: number,
    targetSentence: string,
    allVariants: PatternVariantItem[]
  ) => {
    setListeningVariantIdx(variantIdx);
    const session = new VoiceCaptureSession({
      getSilenceTimeoutMs: () => 1350,
      onUtteranceReady: async utterance => {
        setListeningVariantIdx(null);
        if (captureSessionRef.current === session) {
          captureSessionRef.current = null;
        }
        session.destroy();
        await processCapturedUtterance(utterance, variantIdx, targetSentence, allVariants);
      },
      onError: () => {
        setListeningVariantIdx(null);
      }
    });
    captureSessionRef.current = session;
    const ok = await session.start();
    if (!ok) {
      setListeningVariantIdx(null);
      session.destroy();
      captureSessionRef.current = null;
    }
  };

  const handlePracticeVariantVoice = (
    variantIdx: number,
    targetSentence: string,
    allVariants: PatternVariantItem[] = effectiveVariants
  ) => {
    if (listeningVariantIdx === variantIdx) {
      if (captureSessionRef.current) {
        const activeSession = captureSessionRef.current;
        captureSessionRef.current = null;
        const flushed = activeSession.flushCurrentUtterance();
        activeSession.destroy();
        setListeningVariantIdx(null);
        if (flushed) {
          processCapturedUtterance(flushed, variantIdx, targetSentence, allVariants);
        }
        return;
      }
      stopActiveVoiceCapture();
      setListeningVariantIdx(null);
      return;
    }

    stopActiveVoiceCapture();

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      startWebAudioFallbackCapture(variantIdx, targetSentence, allVariants);
      return;
    }

    try {
      const rec = new SpeechRecognition();
      recognitionRef.current = rec;
      rec.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let matchedAlready = false;

      rec.onstart = () => setListeningVariantIdx(variantIdx);

      rec.onresult = (ev: any) => {
        if (matchedAlready) return;
        let combined = '';
        let hasFinalResult = false;
        for (let i = 0; i < (ev.results?.length || 0); i++) {
          combined += ' ' + String(ev.results[i]?.[0]?.transcript || '');
          if (ev.results[i]?.isFinal) {
            hasFinalResult = true;
          }
        }
        const spoken = combined.trim();
        if (!spoken) return;

        setVariantTranscripts(prev => ({ ...prev, [variantIdx]: spoken }));
        const evalRes = evaluateSpokenMatch(spoken, targetSentence);
        setVariantEvaluations(prev => ({ ...prev, [variantIdx]: evalRes }));

        // During interim results (`!hasFinalResult`), ONLY auto-complete early if the user has already
        // spoken the FULL sentence in order (`evalRes.isFullSentenceInOrder`). Never cut them off mid-sentence!
        const shouldCompleteNow =
          evalRes.passed && (hasFinalResult || evalRes.isFullSentenceInOrder);

        if (shouldCompleteNow) {
          matchedAlready = true;
          setListeningVariantIdx(null);
          try {
            rec.stop();
          } catch {}
          markVariantDoneAndMaybeAdvance(variantIdx, allVariants);
        }
      };

      rec.onerror = (err: any) => {
        if (!matchedAlready && err?.error !== 'aborted') {
          startWebAudioFallbackCapture(variantIdx, targetSentence, allVariants);
          return;
        }
        setListeningVariantIdx(null);
      };

      rec.onend = () => {
        if (!matchedAlready) {
          setListeningVariantIdx(null);
        }
      };

      rec.start();
    } catch {
      startWebAudioFallbackCapture(variantIdx, targetSentence, allVariants);
    }
  };

  const handlePlayAllThree = () => {
    const joined = effectiveVariants.map(v => v.english).join(' ... ');
    speakText(
      joined,
      preferences.accent,
      preferences.speechRate || 0.95,
      preferences.selectedVoiceURI,
      preferences.speechPitch
    );
  };

  const doneCount = [0, 1, 2].filter(i => completedVariants[i]).length;

  const examinerBadgeText =
    effectiveExaminerLevel === 'high'
      ? isEn
        ? `Strict Examiner: Full sentence required (≥${Math.max(resolvedExaminerThreshold.greenMin, 90)}%)`
        : `Egzaminator: Rygorystyczny (wymagane całe zdanie w szyku ≥${Math.max(resolvedExaminerThreshold.greenMin, 90)}%)`
      : effectiveExaminerLevel === 'medium'
      ? isEn
        ? `Standard Examiner (≥${resolvedExaminerThreshold.greenMin}%)`
        : `Egzaminator: Standardowy (≥${resolvedExaminerThreshold.greenMin}%)`
      : isEn
      ? `Lenient Examiner (≥${resolvedExaminerThreshold.greenMin}%)`
      : `Egzaminator: Łagodny (≥${resolvedExaminerThreshold.greenMin}%)`;

  return (
    <div className="pt-1 space-y-2.5">
      {/* Compact Trigger Buttons Row */}
      <div className="flex flex-wrap items-center gap-2">
        {showPillar2PatternDrill && (
          <button
            type="button"
            onClick={() => {
              if (openTab === 'patterns') {
                stopActiveVoiceCapture();
                setListeningVariantIdx(null);
                setOpenTab('none');
              } else {
                setOpenTab('patterns');
              }
            }}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
              openTab === 'patterns'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/60 hover:bg-indigo-100'
            }`}
            title={
              isEn
                ? 'Pillar 2: Automate this phrase in 3 rapid sentence variants (Lego Chunking)'
                : 'Filar 2: Zautomatyzuj rdzeń zwrotu w 3 szybkich wariantach (Metoda Klocków Lego)'
            }
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {isEn ? '🧩 3 Lego Variants' : '🧩 3 Warianty (Klocki Lego)'}
              {doneCount > 0 ? ` (${doneCount}/3 ✓)` : ''}
            </span>
          </button>
        )}

        {showPillar6MemoryHooks && (
          <button
            type="button"
            onClick={() => setOpenTab(prev => (prev === 'memory' ? 'none' : 'memory'))}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
              openTab === 'memory'
                ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                : 'bg-teal-50/70 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/60 hover:bg-teal-100'
            }`}
            title={
              isEn
                ? 'Pillar 6: Instant Memory Hook, Breath Rhythm & Polish Native Trap'
                : 'Filar 6: Kotwica pamięciowa, rytm oddechowy i Pułapka Polaka (PL vs EN)'
            }
          >
            <Brain className="w-3.5 h-3.5" />
            <span>
              {isEn ? '🧠 Memory Hook & Trap' : '🧠 Kotwica & Pułapka Polaka'}
            </span>
          </button>
        )}
      </div>

      {/* PILLAR 2 PANEL: 3 Lego Pattern Variants */}
      {openTab === 'patterns' && showPillar2PatternDrill && basePatterns && (
        <div className="p-3.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {isEn
                    ? 'Pillar 2: Pattern Chunking (Speak 3 Variants in a Row)'
                    : 'Filar 2: Metoda Klocków Lego (Powiedz 3 warianty z tym samym rdzeniem)'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                    effectiveExaminerLevel === 'high'
                      ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                      : effectiveExaminerLevel === 'medium'
                      ? 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800'
                      : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{examinerBadgeText}</span>
                </span>
              </div>
              <div className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5 font-mono">
                {isEn ? 'Core Pattern:' : 'Rdzeń struktury:'} <strong>{effectiveCoreEn}</strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePlayAllThree}
                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:border-indigo-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                title={isEn ? 'Listen to all 3 variants' : 'Odsłuchaj płynnie warianty 1→2→3'}
              >
                <Play className="w-3 h-3 fill-current" />
                <span>1→2→3</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoAdvanceFlow(prev => !prev)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                  autoAdvanceFlow
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-800 text-slate-600 dark:text-slate-300'
                }`}
                title={
                  isEn
                    ? 'Auto-start microphone for next variant (1->2->3) immediately upon match'
                    : 'Automatycznie przełączaj mikrofon na kolejny wariant (1→2→3) od razu po zaliczeniu'
                }
              >
                <span>{isEn ? 'Auto 1→2→3' : 'Płynna seria 1→2→3'}</span>
              </button>

              <button
                type="button"
                onClick={handleInstantNextLegoSet}
                className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:border-amber-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                title={isEn ? 'Instant 0ms next pattern set' : 'Błyskawiczny kolejny zestaw klocków (0ms)'}
              >
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  {isEn
                    ? `Set #${variantSetIdx + 1}/3`
                    : `Zestaw #${variantSetIdx + 1}/3 (0ms)`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleFetchAiEnrichment}
                disabled={isLoadingAi}
                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:border-indigo-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isLoadingAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isEn ? 'AI Variants' : 'Warianty AI'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {effectiveVariants.map((v, idx) => {
              const isDone = !!completedVariants[idx];
              const isRec = listeningVariantIdx === idx;
              const spoken = variantTranscripts[idx];
              const evalInfo = variantEvaluations[idx];

              return (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                    isDone
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
                      : isRec
                      ? 'bg-indigo-100/80 dark:bg-indigo-950/70 border-indigo-400 dark:border-indigo-500'
                      : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                          isDone
                            ? 'bg-emerald-600 text-white'
                            : 'bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {isDone ? '✓' : idx + 1}
                      </span>
                      <span
                        className={`transition-colors ${
                          isDone
                            ? 'text-emerald-700 dark:text-emerald-300 font-extrabold'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        "{v.english}"
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-6">
                      {v.polish}
                    </div>
                    {spoken && (
                      <div className="pl-6 space-y-0.5">
                        <div
                          className={`text-[11px] italic font-semibold ${
                            isDone
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          🎙️ "{spoken}"
                          {evalInfo ? ` (${evalInfo.accuracyPct}% / próg ${evalInfo.requiredPct}%)` : ''}
                        </div>
                        {!isDone && !isRec && evalInfo && evalInfo.missingWords.length > 0 && (
                          <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            {isEn
                              ? `Say the full sentence — missing: "${evalInfo.missingWords.join(', ')}"`
                              : `Wypowiedz całe zdanie — zabrakło: „${evalInfo.missingWords.join(', ')}”`}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() =>
                        speakText(
                          v.english,
                          preferences.accent,
                          preferences.speechRate || 0.95,
                          preferences.selectedVoiceURI,
                          preferences.speechPitch
                        )
                      }
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-100 cursor-pointer"
                      title={isEn ? 'Listen' : 'Odsłuchaj'}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePracticeVariantVoice(idx, v.english, effectiveVariants)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                        isRec
                          ? 'bg-rose-500 text-white animate-pulse'
                          : isDone
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      }`}
                    >
                      {isRec ? (
                        <>
                          <MicOff className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Speak...' : 'Mów...'}</span>
                        </>
                      ) : isDone ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Done' : 'Zaliczone'}</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Say it' : 'Powiedz'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {doneCount === 3 && (
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white font-bold text-center text-xs flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isEn
                  ? '3/3 Variants Spoken! Structural pattern locked into muscle memory.'
                  : '3/3 Warianty wypowiedziane! Struktura zakodowana w pamięci mięśniowej.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* PILLAR 6 PANEL: Memory Hook, Breath Chunking & Polish Native Trap */}
      {openTab === 'memory' && showPillar6MemoryHooks && baseHook && (
        <div className="p-3.5 rounded-2xl bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/60 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>
                {isEn
                  ? 'Pillar 6: Zero-Effort Memory Hook & Polish Native Trap'
                  : 'Filar 6: Kotwica Skojarzeniowa & Pułapka Polaka (Zero Wkuwania)'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleFetchAiEnrichment}
              disabled={isLoadingAi}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:border-teal-500 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isLoadingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isEn ? 'Deepen with AI' : 'Rozwiń kotwicę z AI'}</span>
            </button>
          </div>

          {/* 1. Breath Chunking */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isEn ? '1. Spoken Breath Rhythm (Chunking):' : '1. Rytm Oddechowy (Mów blokami, nie słowami):'}
            </div>
            <div className="font-mono font-extrabold text-sm text-indigo-600 dark:text-indigo-400">
              {baseHook.chunking}
            </div>
          </div>

          {/* 2. Mental Image / Association */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1">
            <div className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
              {isEn ? '2. Associative Mental Image:' : '2. Obraz Skojarzeniowy (Kotwica w głowie):'}
            </div>
            <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
              {aiKit?.mentalImagePl || (isEn ? baseHook.mentalImageEn : baseHook.mentalImagePl)}
            </p>
          </div>

          {/* 3. Polish Native Trap */}
          <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 space-y-1.5">
            <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                {isEn
                  ? '3. Typical Polish Speaker Trap vs. Natural English:'
                  : '3. Pułapka Polaka (Kalka PL vs Naturalny Angielski):'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
              <div className="px-2.5 py-1.5 rounded-lg bg-rose-100/70 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-semibold">
                {aiKit?.polishTrapWrong || baseHook.polishTrapWrong}
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-bold">
                {baseHook.polishTrapRight}
              </div>
            </div>
            <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 pt-0.5">
              💡{' '}
              {aiKit?.polishTrapExplanationPl ||
                (isEn ? baseHook.polishTrapExplanationEn : baseHook.polishTrapExplanationPl)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export const PhraseLowFrictionDrawer = React.memo(PhraseLowFrictionDrawerComponent);
