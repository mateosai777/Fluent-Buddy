import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Filter,
  Gauge,
  MessageSquare,
  Mic,
  Sparkles,
  Volume2
} from 'lucide-react';
import {
  ConversationMessage,
  MistakeCategory,
  SessionMistake,
  UserPreferences
} from '../types';
import {
  MISTAKE_CATEGORY_META,
  matchMistakesInText
} from '../services/analysis';
import { speakText } from '../services/aiService';
import { useLanguage } from '../i18n/LanguageContext';

interface TranscriptViewProps {
  messages: ConversationMessage[];
  mistakes: SessionMistake[];
  preferences: UserPreferences;
}

export const TranscriptView: React.FC<TranscriptViewProps> = ({
  messages,
  mistakes,
  preferences,
}) => {
  const { t } = useLanguage();
  const [activeCategory, setActiveCategory] = useState<MistakeCategory | 'all'>('all');
  const [selectedMistakeId, setSelectedMistakeId] = useState<string | null>(
    mistakes[0]?.id || null
  );

  const categories: Array<{ id: MistakeCategory | 'all'; label: string; count: number }> = [
    { id: 'all', label: t('transcript.filter.all'), count: mistakes.length },
    {
      id: 'grammar',
      label: t('transcript.filter.grammar'),
      count: mistakes.filter(m => m.category === 'grammar').length,
    },
    {
      id: 'collocation',
      label: t('transcript.filter.collocation'),
      count: mistakes.filter(m => m.category === 'collocation').length,
    },
    {
      id: 'vocabulary',
      label: t('transcript.filter.vocabulary'),
      count: mistakes.filter(m => m.category === 'vocabulary').length,
    },
    {
      id: 'style',
      label: t('transcript.filter.style'),
      count: mistakes.filter(m => m.category === 'style').length,
    },
  ];

  const activeMistake = mistakes.find(m => m.id === selectedMistakeId);

  const playAudio = (text: string) =>
    speakText(
      text,
      preferences.accent,
      preferences.speechRate || 0.95,
      preferences.selectedVoiceURI,
      preferences.speechPitch
    );

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-indigo-600" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('transcript.title')}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('transcript.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-slate-400 mr-1 hidden sm:inline" />
          {categories.map(cat => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeCategory === cat.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <span>{cat.label}</span>
              <span className="tabular-nums opacity-80">{cat.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Selected Mistake Inspector */}
      {activeMistake && (
        <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-indigo-700 dark:text-indigo-300">
                {MISTAKE_CATEGORY_META[activeMistake.category].label}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="line-through text-rose-600 dark:text-rose-400 font-semibold">
                “{activeMistake.original}”
              </span>
              <span className="text-slate-400">→</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                “{activeMistake.correction}”
              </span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {activeMistake.explanation}
            </p>
          </div>
          <button
            type="button"
            onClick={() => playAudio(activeMistake.correction)}
            className="self-start sm:self-center shrink-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{t('transcript.listenCorrect')}</span>
          </button>
        </div>
      )}

      {/* Messages Stream */}
      <div className="space-y-4">
        {messages.map(msg => {
          const isUser = msg.role === 'user';
          const segments = isUser
            ? matchMistakesInText(msg.content, mistakes, activeCategory)
            : [{ text: msg.content }];

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`w-full sm:max-w-[90%] rounded-2xl p-4 sm:p-5 space-y-3 border transition-colors ${
                  isUser
                    ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                    : 'bg-white dark:bg-slate-900 border-slate-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold">
                    {isUser ? t('transcript.you') : t('transcript.coach')} · {msg.timestamp}
                  </span>
                  <button
                    type="button"
                    onClick={() => playAudio(msg.content)}
                    className="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{t('report.listen')}</span>
                  </button>
                </div>

                <div className="text-sm leading-relaxed">
                  {segments.map((seg, i) => {
                    if (!seg.mistake) {
                      return <span key={i}>{seg.text}</span>;
                    }
                    const meta = MISTAKE_CATEGORY_META[seg.mistake.category];
                    const isSelected = selectedMistakeId === seg.mistake.id;

                    return (
                      <span
                        key={i}
                        onClick={() => setSelectedMistakeId(seg.mistake!.id)}
                        title={`→ "${seg.mistake.correction}" — ${seg.mistake.explanation}`}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-lg border-b-2 cursor-pointer font-semibold transition-all ${
                          meta.bgClass
                        } ${meta.textClass} ${meta.borderClass} ${
                          isSelected ? 'ring-2 ring-indigo-500 shadow-sm' : 'hover:opacity-85'
                        }`}
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{seg.text}</span>
                      </span>
                    );
                  })}
                </div>

                {isUser && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-xs text-slate-500 tabular-nums">
                    {typeof msg.wpm === 'number' && (
                      <span className="inline-flex items-center gap-1">
                        <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                        {t('transcript.pace')}: <strong className="text-slate-700 dark:text-slate-200">{msg.wpm} WPM</strong>
                      </span>
                    )}
                    {typeof msg.speechConfidence === 'number' && (
                      <span className="inline-flex items-center gap-1">
                        <Mic className="w-3.5 h-3.5 text-teal-500" />
                        STT: <strong className="text-slate-700 dark:text-slate-200">{Math.round(msg.speechConfidence * 100)}%</strong>
                      </span>
                    )}
                    {msg.fluencyMarkers && msg.fluencyMarkers.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-medium">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        {msg.fluencyMarkers.join(' · ')}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
