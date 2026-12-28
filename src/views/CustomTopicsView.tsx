import React, { useState } from 'react';
import { Sparkles, Plus, Volume2, ArrowRight, Loader2, Trash2, AlertCircle } from 'lucide-react';
import { CustomTopicItem, EnglishLevel, UserPreferences } from '../types';
import { speakText } from '../services/aiService';
import { generateCustomTopicWithAI } from '../services/buddyApi';
import { useLanguage } from '../i18n/LanguageContext';

interface CustomTopicsViewProps {
  topics: CustomTopicItem[];
  preferences: UserPreferences;
  onAddTopic: (topic: CustomTopicItem) => void;
  onDeleteTopic?: (topicId: string) => void;
  onStartTopicSession?: (topic: CustomTopicItem) => void;
}

export const CustomTopicsView: React.FC<CustomTopicsViewProps> = ({
  topics,
  preferences,
  onAddTopic,
  onDeleteTopic,
  onStartTopicSession,
}) => {
  const { t } = useLanguage();
  const [showModal, setShowModal] = useState(false);
  const [topicTitle, setTopicTitle] = useState('');
  const [topicDescription, setTopicDescription] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = topicTitle.trim();
    if (!cleanTitle || isGenerating) return;

    setIsGenerating(true);
    setGenerateError('');

    try {
      const generated = await generateCustomTopicWithAI({
        topic: cleanTitle,
        description: topicDescription.trim() || undefined,
        cefrLevel: preferences.level,
        apiKey: preferences.apiKey,
        primaryModel: preferences.primaryModel,
        fallbackModel: preferences.fallbackModel,
      });

      const newTopic: CustomTopicItem = {
        id: `topic-${Date.now()}`,
        topic: generated.topic || cleanTitle,
        description: generated.description,
        phrases: generated.phrases,
        phraseTranslations: generated.phraseTranslations,
        questions: generated.questions,
        level: (generated.level as EnglishLevel) || preferences.level,
        createdAt: new Date().toISOString().split('T')[0],
      };

      onAddTopic(newTopic);
      setTopicTitle('');
      setTopicDescription('');
      setShowModal(false);
    } catch (err: any) {
      setGenerateError(err?.message || 'Nie udało się wygenerować modułu AI.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t('topics.title')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('topics.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setGenerateError('');
            setShowModal(true);
          }}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t('topics.createBtn')}</span>
        </button>
      </div>

      {topics.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 border border-slate-200/80 dark:border-slate-800 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-indigo-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {t('topics.emptyTitle')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t('topics.emptyDesc')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {topics.map(item => {
            const isConfirming = confirmDeleteId === item.id;
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span className="text-indigo-600 dark:text-indigo-400">
                        {t('topics.customLabel')}
                      </span>
                      {item.level && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.level}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.createdAt}</span>
                    </div>

                    {onDeleteTopic && (
                      isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTopic(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {t('analytics.confirmDelete')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                          >
                            {t('analytics.cancelDelete')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title={t('topics.deleteBtn')}
                          aria-label={t('topics.deleteBtn')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{item.topic}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>

                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-500">
                      {t('topics.keyPhrases')}
                    </div>
                    <ul className="space-y-2">
                      {item.phrases.map((phrase, idx) => {
                        const translation = item.phraseTranslations?.[phrase];
                        return (
                          <li
                            key={idx}
                            className="flex items-start justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="fb-phrase-en font-semibold text-slate-900 dark:text-slate-100">
                                {phrase}
                              </div>
                              {translation && (
                                <div className="fb-phrase-pl text-[11px] text-slate-500 dark:text-slate-400">
                                  {translation}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                speakText(
                                  phrase,
                                  preferences.accent,
                                  preferences.speechRate || 0.95,
                                  preferences.selectedVoiceURI,
                                  preferences.speechPitch
                                )
                              }
                              className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 flex items-center justify-center shrink-0 cursor-pointer"
                              title={t('report.listen')}
                              aria-label={t('report.listen')}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {item.questions && item.questions.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-xs font-semibold text-slate-500">
                        {t('topics.openingQuestions')}
                      </div>
                      <ul className="space-y-1 fb-phrase-example text-xs text-slate-600 dark:text-slate-300">
                        {item.questions.map((q, idx) => (
                          <li key={idx}>• {q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onStartTopicSession?.(item)}
                  className="w-full min-h-[44px] mt-3 py-2.5 px-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-600 hover:text-white text-indigo-600 dark:text-indigo-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>{t('topics.practiceBtn')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Real Gemini AI Topic Generator Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5 animate-in zoom-in-95">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t('topics.modalTitle')}
              </h3>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => setShowModal(false)}
                className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                {t('topics.cancel')}
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1">
                  {t('topics.subjectLabel')}
                </label>
                <input
                  type="text"
                  value={topicTitle}
                  onChange={e => setTopicTitle(e.target.value)}
                  placeholder={t('topics.subjectPlaceholder')}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1">
                  {t('topics.goalLabel')}
                </label>
                <textarea
                  rows={3}
                  value={topicDescription}
                  onChange={e => setTopicDescription(e.target.value)}
                  placeholder={t('topics.goalPlaceholder')}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600"
                />
              </div>

              {generateError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{generateError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isGenerating || !topicTitle.trim()}
                className="w-full min-h-[46px] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('topics.generating')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{t('topics.generateBtn', { level: preferences.level })}</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
