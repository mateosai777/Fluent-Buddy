import React from 'react';
import { RotateCcw, Info } from 'lucide-react';
import { ExaminerLevel, ExaminerThresholdsMap, StrictnessThresholdConfig } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface StrictnessThresholdsEditorProps {
  activeMode: ExaminerLevel;
  thresholds: ExaminerThresholdsMap;
  onSelectMode?: (mode: ExaminerLevel) => void;
  onChangeThreshold: (mode: ExaminerLevel, next: StrictnessThresholdConfig) => void;
  onResetMode: (mode: ExaminerLevel) => void;
  showModeTabs?: boolean;
}

const MODE_LABELS: Record<ExaminerLevel, { pl: string; en: string; hintPl: string; hintEn: string }> = {
  low: {
    pl: 'Łagodny (Low)',
    en: 'Gentle (Low)',
    hintPl: 'Wyrozumiały — liczy się zrozumiałość i trafienie głównych słów.',
    hintEn: 'Forgiving — focuses on getting the key words across.',
  },
  medium: {
    pl: 'Standardowy (Medium)',
    en: 'Standard (Medium)',
    hintPl: 'Zbalansowany — naturalna dokładność słów i szyku zdania.',
    hintEn: 'Balanced — solid word accuracy and natural word order.',
  },
  high: {
    pl: 'Rygorystyczny (High)',
    en: 'Strict (High)',
    hintPl: 'Egzaminacyjny — wymaga dokładnych słów, właściwej kolejności i braku zbędnych powtórzeń.',
    hintEn: 'Exam-grade — enforces exact words, word order, and penalizes extra/repeated words.',
  },
};

export const StrictnessThresholdsEditor: React.FC<StrictnessThresholdsEditorProps> = ({
  activeMode,
  thresholds,
  onSelectMode,
  onChangeThreshold,
  onResetMode,
  showModeTabs = true,
}) => {
  const { lang } = useLanguage();
  const cfg = thresholds[activeMode];
  const meta = MODE_LABELS[activeMode];

  const redMax = Math.max(0, cfg.yellowMin - 1);
  const yellowMax = Math.max(cfg.yellowMin, cfg.greenMin - 1);

  const redWidth = Math.max(8, cfg.yellowMin);
  const yellowWidth = Math.max(8, cfg.greenMin - cfg.yellowMin);
  const greenWidth = Math.max(8, 100 - cfg.greenMin);
  const totalWidth = redWidth + yellowWidth + greenWidth;

  const handleYellowChange = (raw: number) => {
    const nextYellow = Math.max(5, Math.min(cfg.greenMin - 5, raw));
    onChangeThreshold(activeMode, { ...cfg, yellowMin: nextYellow });
  };

  const handleGreenChange = (raw: number) => {
    const nextGreen = Math.max(cfg.yellowMin + 5, Math.min(100, raw));
    onChangeThreshold(activeMode, { ...cfg, greenMin: nextGreen });
  };

  const handleSttChange = (raw: number) => {
    const nextStt = Math.max(30, Math.min(98, raw));
    onChangeThreshold(activeMode, { ...cfg, minStt: nextStt });
  };

  return (
    <div className="space-y-4">
      {showModeTabs && onSelectMode && (
        <div className="grid grid-cols-3 gap-2">
          {(['low', 'medium', 'high'] as ExaminerLevel[]).map(lvl => {
            const isSelected = activeMode === lvl;
            const c = thresholds[lvl];
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onSelectMode(lvl)}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-950 dark:text-indigo-100'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                }`}
              >
                <div className="text-xs font-bold leading-tight">
                  {lang === 'en' ? MODE_LABELS[lvl].en : MODE_LABELS[lvl].pl}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    &lt;{c.yellowMin}%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    {c.yellowMin}–{c.greenMin - 1}%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    ≥{c.greenMin}%
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
              {lang === 'en'
                ? `Color thresholds — ${meta.en}`
                : `Widełki kolorów — ${meta.pl}`}
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {lang === 'en' ? meta.hintEn : meta.hintPl}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onResetMode(activeMode)}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:border-indigo-400 flex items-center gap-1 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{lang === 'en' ? 'Reset' : 'Domyślne'}</span>
          </button>
        </div>

        {/* Visual 3-zone bar */}
        <div className="space-y-1.5">
          <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-700">
            <div
              className="bg-rose-500 transition-all"
              style={{ width: `${(redWidth / totalWidth) * 100}%` }}
              title={`0% – ${redMax}%`}
            />
            <div
              className="bg-amber-400 transition-all"
              style={{ width: `${(yellowWidth / totalWidth) * 100}%` }}
              title={`${cfg.yellowMin}% – ${yellowMax}%`}
            />
            <div
              className="bg-emerald-500 transition-all"
              style={{ width: `${(greenWidth / totalWidth) * 100}%` }}
              title={`${cfg.greenMin}% – 100%`}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              {lang === 'en' ? 'Red (Needs work)' : 'Czerwony (Do poprawy)'}: 0–{redMax}%
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              {lang === 'en' ? 'Yellow (Almost)' : 'Żółty (Blisko)'}: {cfg.yellowMin}–{yellowMax}%
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {lang === 'en' ? 'Green (Passed)' : 'Zielony (Zaliczone)'}: {cfg.greenMin}–100%
            </span>
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-3 pt-1">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'en'
                  ? 'Red / Yellow boundary (below = Red)'
                  : 'Granica Czerwony / Żółty (poniżej = czerwony)'}
              </label>
              <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                &lt; {cfg.yellowMin}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={Math.max(15, cfg.greenMin - 5)}
              step={5}
              value={cfg.yellowMin}
              onChange={e => handleYellowChange(Number(e.target.value))}
              className="w-full accent-rose-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'en'
                  ? 'Green pass threshold (Word accuracy)'
                  : 'Próg koloru Zielonego (Dokładność słów)'}
              </label>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                ≥ {cfg.greenMin}%
              </span>
            </div>
            <input
              type="range"
              min={Math.min(95, cfg.yellowMin + 5)}
              max={100}
              step={5}
              value={cfg.greenMin}
              onChange={e => handleGreenChange(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'en'
                  ? 'Minimum speech clarity (STT)'
                  : 'Minimalna wyraźność mowy (STT)'}
              </label>
              <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                ≥ {cfg.minStt}%
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={95}
              step={5}
              value={cfg.minStt}
              onChange={e => handleSttChange(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>
        </div>

        {/* Clear STT explanation */}
        <div className="flex items-start gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
          <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
          <p>
            {lang === 'en' ? (
              <>
                <strong>What is STT (Speech-to-Text)?</strong> It measures how clearly the browser&apos;s
                microphone &amp; speech engine understood the sounds you spoke — even if the words themselves
                didn&apos;t match the target phrase. Passing green requires meeting both{' '}
                <strong>Word accuracy</strong> and <strong>STT clarity</strong>.
              </>
            ) : (
              <>
                <strong>Co znaczy STT (Speech-to-Text)?</strong> To pewność, z jaką mikrofon i silnik
                rozpoznawania mowy w przeglądarce usłyszały Twoje słowa — niezależnie od tego, czy były to
                właściwe słowa ze zwrotu. Do zaliczenia na zielono musisz spełnić oba progi:{' '}
                <strong>Dokładność słów</strong> oraz <strong>Wyraźność (STT)</strong>.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
