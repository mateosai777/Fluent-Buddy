import React, { useState, useRef } from 'react';
import {
  Brain,
  Layers,
  Volume2,
  Mic,
  MicOff,
  CheckCircle2,
  Sparkles,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import { PhraseItem, UserPreferences } from '../types';
import { speakText } from '../services/aiService';
import {
  getPatternVariantsForPhrase,
  getMemoryHookForPhrase,
  PatternVariantItem
} from '../utils/lowFrictionEngine';
import {
  generateAiMemoryHookAndPatterns,
  AiPhraseMemoryKitResponse
} from '../services/buddyApi';
import { useLanguage } from '../i18n/LanguageContext';

interface PhraseLowFrictionDrawerProps {
  item: PhraseItem;
  preferences: UserPreferences;
  showPillar2PatternDrill: boolean;
  showPillar6MemoryHooks: boolean;
  onPracticePhraseSuccess?: (phraseId: string, englishPhrase: string) => void;
}

export const PhraseLowFrictionDrawer: React.FC<PhraseLowFrictionDrawerProps> = ({
  item,
  preferences,
  showPillar2PatternDrill,
  showPillar6MemoryHooks,
  onPracticePhraseSuccess
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [openTab, setOpenTab] = useState<'none' | 'patterns' | 'memory'>('none');
  const [aiKit, setAiKit] = useState<AiPhraseMemoryKitResponse | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);

  // Voice practice for the 3 pattern variants
  const [listeningVariantIdx, setListeningVariantIdx] = useState<number | null>(null);
  const [completedVariants, setCompletedVariants] = useState<Record<number, boolean>>({});
  const [variantTranscripts, setVariantTranscripts] = useState<Record<number, string>>({});
  const recognitionRef = useRef<any>(null);

  if (!showPillar2PatternDrill && !showPillar6MemoryHooks) {
    return null;
  }

  const basePatterns = getPatternVariantsForPhrase(item);
  const baseHook = getMemoryHookForPhrase(item);

  const effectiveCoreEn = aiKit?.corePatternEn || basePatterns.corePatternEn;
  const effectiveVariants: PatternVariantItem[] =
    aiKit?.variants && aiKit.variants.length === 3
      ? aiKit.variants
      : basePatterns.variants;

  const effectiveMentalImage = aiKit?.mentalImagePl || (isEn ? baseHook.mentalImageEn : baseHook.mentalImagePl);
  const effectiveTrapWrong = aiKit?.polishTrapWrong || baseHook.polishTrapWrong;
  const effectiveTrapExplanation =
    aiKit?.polishTrapExplanationPl ||
    (isEn ? baseHook.polishTrapExplanationEn : baseHook.polishTrapExplanationPl);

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
      }
    } finally {
      setIsLoadingAi(false);
    }
  };

  const handlePracticeVariantVoice = (variantIdx: number, targetSentence: string) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (listeningVariantIdx === variantIdx) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListeningVariantIdx(null);
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {}

    try {
      const rec = new SpeechRecognition();
      recognitionRef.current = rec;
      rec.lang = preferences.accent === 'british' ? 'en-GB' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => setListeningVariantIdx(variantIdx);

      rec.onresult = (ev: any) => {
        const spoken = String(ev.results?.[0]?.[0]?.transcript || '').trim();
        setVariantTranscripts(prev => ({ ...prev, [variantIdx]: spoken }));

        const targetTokens = targetSentence
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean);
        const spokenSet = new Set(
          spoken
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(Boolean)
        );
        const hits = targetTokens.filter(t => spokenSet.has(t)).length;
        const ratio = targetTokens.length > 0 ? hits / targetTokens.length : 0;

        if (ratio >= 0.65) {
          setCompletedVariants(prev => {
            const next = { ...prev, [variantIdx]: true };
            if (next[0] && next[1] && next[2]) {
              onPracticePhraseSuccess?.(item.id, item.phrase);
            }
            return next;
          });
        }
        setListeningVariantIdx(null);
      };

      rec.onerror = () => setListeningVariantIdx(null);
      rec.onend = () => setListeningVariantIdx(null);
      rec.start();
    } catch {
      setListeningVariantIdx(null);
    }
  };

  const doneCount = [0, 1, 2].filter(i => completedVariants[i]).length;

  return (
    <div className="pt-1 space-y-2.5">
      {/* Compact Trigger Buttons Row */}
      <div className="flex flex-wrap items-center gap-2">
        {showPillar2PatternDrill && (
          <button
            type="button"
            onClick={() => setOpenTab(prev => (prev === 'patterns' ? 'none' : 'patterns'))}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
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
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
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
      {openTab === 'patterns' && showPillar2PatternDrill && (
        <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {isEn
                    ? 'Pillar 2: Pattern Chunking (Speak 3 Variants in a Row)'
                    : 'Filar 2: Metoda Klocków Lego (Powiedz 3 warianty z tym samym rdzeniem)'}
                </span>
              </div>
              <div className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5 font-mono">
                {isEn ? 'Core Pattern:' : 'Rdzeń struktury:'} <strong>{effectiveCoreEn}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={handleFetchAiEnrichment}
              disabled={isLoadingAi}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:border-indigo-500 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isLoadingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isEn ? 'New AI Variants' : 'Nowe warianty AI'}</span>
            </button>
          </div>

          <div className="space-y-2">
            {effectiveVariants.map((v, idx) => {
              const isDone = !!completedVariants[idx];
              const isRec = listeningVariantIdx === idx;
              const spoken = variantTranscripts[idx];

              return (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                    isDone
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
                      : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span>"{v.english}"</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-6">
                      {v.polish}
                    </div>
                    {spoken && (
                      <div className="text-[11px] text-indigo-600 dark:text-indigo-300 pl-6 italic">
                        🎙️ "{spoken}"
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
                      onClick={() => handlePracticeVariantVoice(idx, v.english)}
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
      {openTab === 'memory' && showPillar6MemoryHooks && (
        <div className="p-4 rounded-2xl bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/60 space-y-3 text-xs">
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
              {effectiveMentalImage}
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
                {effectiveTrapWrong}
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-bold">
                {baseHook.polishTrapRight}
              </div>
            </div>
            <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 pt-0.5">
              💡 {effectiveTrapExplanation}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
