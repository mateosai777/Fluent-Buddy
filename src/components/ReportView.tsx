import React, { useState } from 'react';
import {
  Car,
  ArrowLeft,
  Award,
  CheckCircle2,
  Gauge,
  Info,
  Mic,
  ShieldAlert,
  Sparkles,
  Plus,
  Check,
  Volume2,
  MessageSquare,
  RotateCcw
} from 'lucide-react';
import {
  CarDrivePhraseReportItem,
  ConversationSession,
  ExaminerLevel,
  SessionMistake,
  UserPreferences
} from '../types';
import {
  EXAMINER_SCORING_CONFIG,
  MISTAKE_CATEGORY_META,
  analyzeSessionMessages,
  evaluateWpmPace,
  analyzeLexicalAndExamProfile
} from '../services/analysis';
import { EXAMINER_MODIFIERS } from '../services/teachers';
import { speakText } from '../services/aiService';
import { TranscriptView } from './TranscriptView';
import { useLanguage } from '../i18n/LanguageContext';
import { getResolvedAppearance } from '../utils/appearance';

interface ReportViewProps {
  session: ConversationSession;
  preferences: UserPreferences;
  existingPhraseKeys?: Set<string>;
  onSavePhraseFromReport?: (item: { phrase: string; translation: string; example: string }) => void;
  onPracticeMistakes?: (sessionTitle: string, mistakes: SessionMistake[]) => void;
  onRetryCarPhrases?: (
    items: CarDrivePhraseReportItem[],
    label: string,
    scope: 'all_difficult' | 'needs_review'
  ) => void;
  onBack?: () => void;
}

export const ReportView: React.FC<ReportViewProps> = ({
  session,
  preferences,
  existingPhraseKeys,
  onSavePhraseFromReport,
  onPracticeMistakes,
  onRetryCarPhrases,
  onBack,
}) => {
  const { t, lang } = useLanguage();
  const appearance = getResolvedAppearance(preferences.appearance);
  const [previewExaminer, setPreviewExaminer] = useState<ExaminerLevel>(
    session.examinerLevel || 'medium'
  );
  const [addedPhrases, setAddedPhrases] = useState<Record<string, boolean>>({});
  const [carFilter, setCarFilter] = useState<'all' | CarDrivePhraseReportItem['outcome']>('all');

  const evaluated = analyzeSessionMessages(
    session.messages,
    previewExaminer,
    session.mistakes
  );

  const lexicalAndExam = analyzeLexicalAndExamProfile(
    session.messages,
    evaluated.mistakes,
    evaluated.avgWpm,
    evaluated.avgConfidence,
    evaluated.fluencyMarkersDetected,
    evaluated.overallScore
  );

  const examinerMeta = EXAMINER_MODIFIERS[previewExaminer];
  const scoringConfig = EXAMINER_SCORING_CONFIG[previewExaminer];
  const paceMeta = evaluateWpmPace(evaluated.avgWpm);
  const passed = evaluated.overallScore >= scoringConfig.passThreshold;

  const handleSaveExpression = (expr: { phrase: string; translation: string; example: string }) => {
    if (!onSavePhraseFromReport) return;
    onSavePhraseFromReport(expr);
    setAddedPhrases(prev => ({ ...prev, [expr.phrase.trim().toLowerCase()]: true }));
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Top Session Bar & Examiner Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 tabular-nums">
              <span>{session.date}</span>
              <span aria-hidden="true">·</span>
              <span>{session.durationMinutes} min</span>
              <span aria-hidden="true">·</span>
              <span>{session.category}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-0.5 truncate">
              {session.title}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl shrink-0 self-start sm:self-center">
          <span className="text-xs font-medium text-slate-500 px-2 hidden sm:inline">
            {t('report.examinerScale')}
          </span>
          {(['low', 'medium', 'high'] as ExaminerLevel[]).map(lvl => (
            <button
              key={lvl}
              type="button"
              onClick={() => setPreviewExaminer(lvl)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold uppercase transition-colors cursor-pointer ${
                previewExaminer === lvl
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Overall Examiner Score Card + Close-the-Loop Mistake Drill CTA */}
      <div className="bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-lg space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-indigo-200">{t('report.mode', { label: examinerMeta.label })}</span>
              <span aria-hidden="true" className="text-indigo-400">·</span>
              <span className={passed ? 'text-emerald-300' : 'text-amber-300'}>
                {passed
                  ? t('report.passed', { threshold: scoringConfig.passThreshold })
                  : t('report.belowThreshold', { threshold: scoringConfig.passThreshold })}
              </span>
            </div>
            <p className="text-sm text-indigo-100 leading-relaxed">
              {session.summary || evaluated.summary}
            </p>
            <p className="text-xs text-indigo-300/80">
              {scoringConfig.strictnessLabel}
            </p>
          </div>

          <div className="flex items-center gap-4 self-start sm:self-center bg-white/10 px-6 py-4 rounded-2xl border border-white/15 shrink-0">
            <div>
              <div className="text-xs text-indigo-200 font-semibold">
                {t('report.sessionScore')}
              </div>
              <div className="text-4xl font-extrabold text-teal-400 tabular-nums">
                {evaluated.overallScore}
                <span className="text-lg text-indigo-200 font-normal">/100</span>
              </div>
            </div>
            <Award className="w-10 h-10 text-teal-400" />
          </div>
        </div>

        {/* Practice Mistakes Loop Closure */}
        {onPracticeMistakes && evaluated.mistakes.length > 0 && (
          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-indigo-200/90">
              {t('analytics.mistakesCount', { count: evaluated.mistakes.length })}
            </span>
            <button
              type="button"
              onClick={() => onPracticeMistakes(session.title, evaluated.mistakes)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              <span>{t('report.practiceMistakes')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Pillar 4: Official 4-Criteria Speaking Exam Assessment Sheet (IELTS Band & CEFR) */}
      {appearance.showExamBandSheet && (
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'en'
                  ? 'Official Speaking Exam Assessment (4 Criteria)'
                  : 'Arkusz Oceny Egzaminacyjnej (IELTS / Cambridge CEFR)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'en'
                  ? 'Estimated IELTS Speaking Band (4.0–9.0) & CEFR performance across 4 official criteria'
                  : 'Szacowany wynik IELTS Speaking (4.0–9.0) oraz poziom CEFR w 4 oficjalnych kryteriach'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-center bg-indigo-50 dark:bg-indigo-950/50 px-4 py-2 rounded-2xl border border-indigo-200/70 dark:border-indigo-800/60">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {lexicalAndExam.hadSpeech
                ? lang === 'en' ? 'Est. Band:' : 'Szacowany Band:'
                : lang === 'en' ? 'Text only:' : 'Tylko tekst:'}
            </div>
            <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
              {lexicalAndExam.hadSpeech && lexicalAndExam.overallBand > 0
                ? `IELTS ${lexicalAndExam.overallBand.toFixed(1)}`
                : 'N/A'}
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-indigo-600 text-white">
              {lexicalAndExam.cefrEquivalent}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {lexicalAndExam.criteria.map((crit, idx) => (
            <div
              key={crit.key}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {idx + 1}. {lang === 'en' ? crit.labelEn : crit.labelPl}
                </span>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  {crit.unavailable ? (
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {lang === 'en' ? 'No voice recording' : 'Brak nagrania głosu (tekst)'}
                    </span>
                  ) : (
                    <>
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        Band {crit.band.toFixed(1)}
                      </span>
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                        {crit.score}/100
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    crit.unavailable
                      ? 'bg-slate-300 dark:bg-slate-600'
                      : crit.score >= 80
                      ? 'bg-emerald-500'
                      : crit.score >= 65
                      ? 'bg-indigo-600'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${crit.unavailable ? 0 : crit.score}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Pillar 5: CEFR Vocabulary Radar & Overused Basic A1 Words Detector */}
      {appearance.showVocabularyRadar && (
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'en'
                  ? 'CEFR Vocabulary Radar & Overused Basic Words'
                  : 'Radar Bogactwa Słownictwa (CEFR) & Detektor Prostych Słów'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'en'
                  ? `Active vocabulary breakdown (${lexicalAndExam.uniqueWords} unique / ${lexicalAndExam.totalWords} total words · ${lexicalAndExam.lexicalDiversityPercent}% diversity)`
                  : `Rozkład użytego słownictwa (${lexicalAndExam.uniqueWords} unikalnych / ${lexicalAndExam.totalWords} wszystkich słów · ${lexicalAndExam.lexicalDiversityPercent}% różnorodności)`}
              </p>
            </div>
          </div>
        </div>

        {/* CEFR Distribution Stacked Bar + Legend */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>
              {lang === 'en'
                ? 'Active Vocabulary CEFR Distribution'
                : 'Rozkład poziomu słów użytych w rozmowie (A1 → B2+)'}
            </span>
            <span className="tabular-nums text-indigo-600 dark:text-indigo-400 font-bold">
              B1 + B2+: {lexicalAndExam.cefrDistribution.B1 + lexicalAndExam.cefrDistribution.B2Plus}%
            </span>
          </div>

          <div className="w-full h-4 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="h-full bg-slate-400 dark:bg-slate-600 transition-all"
              style={{ width: `${lexicalAndExam.cefrDistribution.A1}%` }}
              title={`A1: ${lexicalAndExam.cefrDistribution.A1}%`}
            />
            <div
              className="h-full bg-sky-500 transition-all"
              style={{ width: `${lexicalAndExam.cefrDistribution.A2}%` }}
              title={`A2: ${lexicalAndExam.cefrDistribution.A2}%`}
            />
            <div
              className="h-full bg-indigo-600 transition-all"
              style={{ width: `${lexicalAndExam.cefrDistribution.B1}%` }}
              title={`B1: ${lexicalAndExam.cefrDistribution.B1}%`}
            />
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${lexicalAndExam.cefrDistribution.B2Plus}%` }}
              title={`B2+: ${lexicalAndExam.cefrDistribution.B2Plus}%`}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            {[
              { label: 'A1 Foundation', pct: lexicalAndExam.cefrDistribution.A1, dot: 'bg-slate-400 dark:bg-slate-600' },
              { label: 'A2 Everyday', pct: lexicalAndExam.cefrDistribution.A2, dot: 'bg-sky-500' },
              { label: 'B1 Independent', pct: lexicalAndExam.cefrDistribution.B1, dot: 'bg-indigo-600' },
              { label: 'B2+ Advanced', pct: lexicalAndExam.cefrDistribution.B2Plus, dot: 'bg-emerald-500' }
            ].map(tier => (
              <div
                key={tier.label}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                  <span className={`w-2.5 h-2.5 rounded-full ${tier.dot}`} />
                  {tier.label}
                </span>
                <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {tier.pct}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Overused Basic A1 Words Detector + B1/B2 Upgrades */}
        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {lang === 'en'
              ? 'Overused Basic A1 Words → B1/B2 Natural Upgrades'
              : 'Nadużywane proste słowa A1 → Zamienniki na poziom B1/B2'}
          </div>

          {lexicalAndExam.overusedWords.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {lexicalAndExam.overusedWords.map(item => (
                <div
                  key={item.basicWord}
                  className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      {lang === 'en' ? 'Repeated word:' : 'Powtórzone słowo:'}{' '}
                      <span className="underline decoration-amber-500">"{item.basicWord}"</span>
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 tabular-nums">
                      {item.count}x
                    </span>
                  </div>

                  <div className="space-y-2">
                    {item.upgrades.map(upg => {
                      const key = upg.phrase.trim().toLowerCase();
                      const isSaved = Boolean(addedPhrases[key] || existingPhraseKeys?.has(key));
                      return (
                        <div
                          key={upg.phrase}
                          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/60 dark:border-amber-900/40 flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="fb-phrase-en font-bold text-indigo-600 dark:text-indigo-400">
                                {upg.phrase}
                              </span>
                              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                ({upg.level})
                              </span>
                            </div>
                            <div className="fb-phrase-pl text-[11px] text-slate-600 dark:text-slate-300">
                              PL: {upg.translation}
                            </div>
                            <div className="fb-phrase-example text-[11px] text-slate-500 italic">
                              "{upg.example}"
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                speakText(
                                  upg.phrase,
                                  preferences.accent,
                                  preferences.speechRate || 0.95,
                                  preferences.selectedVoiceURI,
                                  preferences.speechPitch
                                )
                              }
                              className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer"
                              title={t('report.listen')}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            {onSavePhraseFromReport && (
                              <button
                                type="button"
                                disabled={isSaved}
                                onClick={() =>
                                  handleSaveExpression({
                                    phrase: upg.phrase,
                                    translation: upg.translation,
                                    example: upg.example
                                  })
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                  isSaved
                                    ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                }`}
                              >
                                {isSaved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                <span>{isSaved ? t('report.added') : '+ Zwroty'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>
                {lang === 'en'
                  ? 'Great lexical variety! You avoided repeating basic A1 words (like "very", "good", "nice").'
                  : 'Świetna różnorodność słownictwa! Nie nadużywałeś prostych słów A1 (takich jak „very”, „good”, „nice”).'}
              </span>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Pronunciation & Fluency Section */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 flex items-center justify-center shrink-0">
            <Mic className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('report.pronunciationTitle')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('report.pronunciationSub')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">{t('report.wpmLabel')}</span>
              <Gauge className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {evaluated.avgWpm}{' '}
              <span className="text-xs font-semibold text-slate-400">{t('report.wpmUnit')}</span>
            </div>
            <div className={`text-xs font-bold ${paceMeta.colorClass}`}>{paceMeta.label}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t('report.wpmTarget', {
                mode: previewExaminer.toUpperCase(),
                min: scoringConfig.targetWpmRange[0],
                max: scoringConfig.targetWpmRange[1],
              })}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">{t('report.sttLabel')}</span>
              <Mic className="w-4 h-4 text-teal-600" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {evaluated.avgConfidence > 0 ? `${evaluated.avgConfidence}%` : '—'}
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-teal-500 rounded-full transition-all"
                style={{ width: `${Math.max(0, evaluated.avgConfidence)}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t('report.sttDesc')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">{t('report.fluencyLabel')}</span>
              <Sparkles className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {evaluated.fluencyMarkersDetected.length}{' '}
              <span className="text-xs font-semibold text-slate-400">
                {t('report.fluencyReq', { count: scoringConfig.minFluencyMarkers })}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
              {evaluated.fluencyMarkersDetected.length > 0 ? (
                evaluated.fluencyMarkersDetected.map(marker => (
                  <span
                    key={marker}
                    className="text-teal-700 dark:text-teal-300 font-semibold flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {marker}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-400">{t('report.fluencyEmpty')}</span>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-3">
          <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-200/90 space-y-1 leading-relaxed">
            <div className="font-bold">{t('report.techNoteTitle')}</div>
            <p>{t('report.techNoteBody')}</p>
          </div>
        </div>
      </div>

      {/* Mistakes Summary by Category */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(['grammar', 'collocation', 'vocabulary', 'style'] as const).map(cat => {
          const meta = MISTAKE_CATEGORY_META[cat];
          const count = evaluated.mistakes.filter(m => m.category === cat).length;
          const penalty = scoringConfig.penaltyPerMistake[cat];
          return (
            <div
              key={cat}
              className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between"
            >
              <div>
                <div className="text-xs font-semibold text-slate-500">{meta.label}</div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {count}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    {t('report.mistakesUnit')}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                  {t('report.penaltyLabel', {
                    mode: previewExaminer.toUpperCase(),
                    penalty,
                  })}
                </div>
              </div>
              <ShieldAlert className="w-6 h-6 text-slate-300 dark:text-slate-700" />
            </div>
          );
        })}
      </div>

      {/* Post-Session Language Analyst & Gentle Word Recovery */}
      {session.analystReport && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t('report.analystTitle')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('report.analystSub')}
                </p>
              </div>
            </div>
            {session.analystReport.suggested_cefr_adjustments && (
              <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                {session.analystReport.suggested_cefr_adjustments}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Positive Observations */}
            <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 space-y-2.5">
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('report.wentWell')}</span>
              </div>
              <ul className="space-y-1.5 text-xs text-emerald-950 dark:text-emerald-200/90">
                {session.analystReport.positive_observations.map((obs, i) => (
                  <li key={i} className="leading-relaxed">
                    • {obs}
                  </li>
                ))}
              </ul>
            </div>

            {/* Gentle Word Recovery */}
            <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-800/50 space-y-2.5">
              <div className="text-xs font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>{t('report.wordRecovery')}</span>
              </div>
              {session.analystReport.polish_word_replacements.length > 0 ? (
                <div className="space-y-2">
                  {session.analystReport.polish_word_replacements.map((rw, i) => (
                    <div
                      key={i}
                      className="pt-2 first:pt-0 border-t first:border-t-0 border-indigo-100 dark:border-indigo-900/50 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          <span className="line-through text-slate-400 mr-1">{rw.polishWord}</span>
                          → <span className="text-indigo-600 dark:text-indigo-400 font-bold">{rw.englishWord}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            speakText(
                              rw.englishWord,
                              preferences.accent,
                              preferences.speechRate || 0.95,
                              preferences.selectedVoiceURI,
                              preferences.speechPitch
                            )
                          }
                          className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                          title={t('report.listen')}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {rw.contextSentence && (
                        <p className="text-[11px] text-slate-500 italic">"{rw.contextSentence}"</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">{t('report.noPolishWords')}</p>
              )}
            </div>

            {/* Useful Expressions with + Add to Phrasebook & Listen */}
            <div className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-800/50 space-y-2.5">
              <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Award className="w-4 h-4" />
                <span>{t('report.usefulNext')}</span>
              </div>
              {session.analystReport.useful_expressions.length > 0 ? (
                <div className="space-y-3">
                  {session.analystReport.useful_expressions.map((expr, i) => {
                    const key = expr.phrase.trim().toLowerCase();
                    const isAlreadySaved = Boolean(addedPhrases[key] || existingPhraseKeys?.has(key));
                    return (
                      <div
                        key={i}
                        className="pt-2.5 first:pt-0 border-t first:border-t-0 border-amber-200/60 dark:border-amber-900/40 text-xs space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-slate-900 dark:text-white">{expr.phrase}</div>
                          <button
                            type="button"
                            onClick={() =>
                              speakText(
                                expr.phrase,
                                preferences.accent,
                                preferences.speechRate || 0.95,
                                preferences.selectedVoiceURI,
                                preferences.speechPitch
                              )
                            }
                            className="p-1 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer shrink-0"
                            title={t('report.listen')}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {expr.translation}
                        </div>
                        {expr.example && (
                          <div className="text-[11px] text-indigo-600 dark:text-indigo-400 italic">
                            "{expr.example}"
                          </div>
                        )}
                        {onSavePhraseFromReport && (
                          <button
                            type="button"
                            disabled={isAlreadySaved}
                            onClick={() => handleSaveExpression(expr)}
                            className={`mt-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              isAlreadySaved
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            }`}
                          >
                            {isAlreadySaved ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>{t('report.added')}</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" />
                                <span>{t('report.addToPhrasebook')}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500">{t('report.naturalVocab')}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Car Driver Interactive Route Breakdown (exact STT transcripts per attempt & mistakes) */}
      {session.carDriveBreakdown && session.carDriveBreakdown.length > 0 && (() => {
        const items = session.carDriveBreakdown;
        const firstTryCount = items.filter(i => i.outcome === 'first_try').length;
        const synonymCount = items.filter(i => i.outcome === 'synonym').length;
        const retryCount = items.filter(i => i.outcome === 'after_retry').length;
        const reviewCount = items.filter(i => i.outcome === 'needs_review').length;
        const visibleItems = carFilter === 'all' ? items : items.filter(i => i.outcome === carFilter);

        return (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {lang === 'en'
                      ? 'Car Route Breakdown — What the Microphone Heard'
                      : 'Przebieg trasy w Trybie Samochodowym — Co wykrył mikrofon'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'en'
                      ? 'Exact speech recognition transcripts, % match score, synonyms, and retries for each phrase'
                      : 'Dokładny zapis rozpoznanej mowy (STT), % zgodności, synonimy i próby korekcyjne dla każdego zwrotu'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: lang === 'en' ? 'All' : 'Wszystkie', count: items.length },
                    { id: 'first_try', label: lang === 'en' ? '1st try' : '1. próba', count: firstTryCount },
                    { id: 'synonym', label: lang === 'en' ? 'Synonym' : 'Synonim', count: synonymCount },
                    { id: 'after_retry', label: lang === 'en' ? 'After retry' : 'Po korekcie', count: retryCount },
                    { id: 'needs_review', label: lang === 'en' ? 'Needs review' : 'Do powtórki', count: reviewCount }
                  ] as const
                )
                  .filter(tab => tab.id === 'all' || tab.count > 0)
                  .map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCarFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                        carFilter === tab.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="tabular-nums opacity-80">{tab.count}</span>
                    </button>
                  ))}
              </div>
            </div>

            {onRetryCarPhrases && reviewCount + retryCount > 0 && (() => {
              const needsReviewItems = items.filter(i => i.outcome === 'needs_review');
              const afterRetryItems = items.filter(i => i.outcome === 'after_retry');
              const allDifficultOrdered = [...needsReviewItems, ...afterRetryItems];
              const reportLabel = session.title || (lang === 'en' ? 'Car Route Report' : 'Raport z trasy');

              return (
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
                  <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {lang === 'en'
                      ? `${allDifficultOrdered.length} phrase(s) from this route need extra practice.`
                      : `${allDifficultOrdered.length} zwrot(ów) z tej trasy wymaga dodatkowej powtórki.`}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onRetryCarPhrases(allDifficultOrdered, reportLabel, 'all_difficult')
                      }
                      className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Car className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'en'
                          ? `Retry difficult in Car (${allDifficultOrdered.length})`
                          : `Powtórz trudne zwroty w aucie (${allDifficultOrdered.length})`}
                      </span>
                    </button>
                    {reviewCount > 0 && retryCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onRetryCarPhrases(needsReviewItems, reportLabel, 'needs_review')
                        }
                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'en'
                            ? `Only missed (${needsReviewItems.length})`
                            : `Tylko niezaliczone (${needsReviewItems.length})`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-3">
              {visibleItems.map((entry, idx) => {
                const outcomeBadge =
                  entry.outcome === 'first_try'
                    ? {
                        label: lang === 'en' ? '1st try ✓' : '1. próba ✓ („Już umiem”)',
                        cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      }
                    : entry.outcome === 'synonym'
                    ? {
                        label: lang === 'en' ? 'Synonym ✓' : 'Synonim ✓ („Już umiem”)',
                        cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30'
                      }
                    : entry.outcome === 'after_retry'
                    ? {
                        label: lang === 'en' ? 'Passed after retry' : 'Zaliczone po korekcie',
                        cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      }
                    : {
                        label: lang === 'en' ? 'Needs review' : 'Do powtórki (3 próby)',
                        cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                      };

                const key = entry.phrase.trim().toLowerCase().replace(/[.!?]+$/, '');
                const isAlreadySaved = Boolean(addedPhrases[key] || existingPhraseKeys?.has(key));

                return (
                  <div
                    key={`${entry.phraseId}-${idx}`}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`px-2.5 py-0.5 rounded-lg border font-bold ${outcomeBadge.cls}`}>
                            {outcomeBadge.label}
                          </span>
                          <span className="font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                            {entry.bestScorePct}%
                          </span>
                          {entry.level && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              · {entry.level} · {entry.category}
                            </span>
                          )}
                          {typeof entry.wpm === 'number' && entry.wpm > 0 && (
                            <span className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold tabular-nums">
                              · {entry.wpm} WPM
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          🇵🇱 {entry.translation}
                        </div>
                        <div className="text-sm font-extrabold text-indigo-700 dark:text-indigo-300">
                          🇺🇸 Wzorzec EN: „{entry.phrase}”
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            speakText(
                              entry.phrase,
                              preferences.accent,
                              preferences.speechRate || 0.95,
                              preferences.selectedVoiceURI,
                              preferences.speechPitch
                            )
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 inline-flex items-center gap-1 cursor-pointer"
                          title={t('report.listen')}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{t('report.listen')}</span>
                        </button>
                        {onSavePhraseFromReport && (
                          <button
                            type="button"
                            disabled={isAlreadySaved}
                            onClick={() =>
                              handleSaveExpression({
                                phrase: entry.phrase,
                                translation: entry.translation,
                                example: entry.phrase
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              isAlreadySaved
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            }`}
                          >
                            {isAlreadySaved ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            <span>{isAlreadySaved ? t('report.added') : '+ Zwroty'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Exact Microphone Detections per Attempt */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                      {entry.attempts.map((att, aIdx) => {
                        const attLabel =
                          att.stage === 'initial'
                            ? lang === 'en'
                              ? 'Attempt 1'
                              : '1. próba'
                            : lang === 'en'
                            ? `Retry ${att.attemptNumber - 1}`
                            : `Korekta ${att.attemptNumber - 1}`;
                        return (
                          <div
                            key={aIdx}
                            className="flex flex-wrap items-start justify-between gap-2 text-xs px-3 py-2 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <span
                                className={`font-bold shrink-0 ${
                                  att.passed
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {att.passed ? '✓' : '✕'} {attLabel}:
                              </span>
                              <span className="text-slate-800 dark:text-slate-200 break-words">
                                {att.transcript
                                  ? `System usłyszał: „${att.transcript}”`
                                  : att.hadSpeech
                                  ? '(Wykryto dźwięk, brak wyraźnych słów)'
                                  : '(Cisza — brak wykrytej mowy)'}
                              </span>
                              {att.isSynonymMatch && att.synonymPraisePl && (
                                <span className="text-teal-600 dark:text-teal-400 font-semibold">
                                  · {att.synonymPraisePl}
                                </span>
                              )}
                            </div>
                            <span className="font-bold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                              {att.scorePct}%
                            </span>
                          </div>
                        );
                      })}

                      {entry.memoryCuePl && (
                        <div className="flex items-start gap-2 text-xs px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
                          <RotateCcw className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                          <span>
                            <strong>Kotwica Pamięciowa / Wskazówka:</strong> {entry.memoryCuePl}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Conversation Transcript */}
      <TranscriptView
        messages={session.messages}
        mistakes={evaluated.mistakes}
        preferences={preferences}
      />
    </div>
  );
};
