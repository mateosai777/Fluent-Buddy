import React, { useState } from 'react';
import {
  Smartphone,
  Download,
  Copy,
  Check,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { APP_VERSION } from '../version';

const ACTIVE_APP_URL =
  'https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app';

export const AndroidS22InstallCard: React.FC = () => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [showInstructions, setShowInstructions] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(ACTIVE_APP_URL).catch(() => {});
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-7 border border-indigo-200/80 dark:border-indigo-900/60 shadow-sm space-y-5">
      {/* Header + Collapse/Expand Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {isEn
                  ? '📱 Android Installation Pack'
                  : '📱 Pakiet instalacyjny na Androida'}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Android · .APK
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowInstructions(prev => !prev)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer transition-colors"
        >
          <span>
            {showInstructions
              ? isEn
                ? 'Hide instruction'
                : 'Zwiń instrukcję'
              : isEn
              ? 'Expand instruction'
              : 'Rozwiń instrukcję'}
          </span>
          {showInstructions ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Collapsible Content: hides or shows the entire instruction */}
      {showInstructions && (
        <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          {/* 1. Green Card with .APK Download Button & the Single Requested Instruction */}
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-600 to-indigo-700 text-white shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>FluentBuddy-Android.apk · v{APP_VERSION} · 2,7 MB</span>
                </div>
                <p className="text-xs sm:text-sm font-bold text-white leading-relaxed">
                  {isEn
                    ? 'Go to the Settings tab in the app → at the top in the green card click "⬇️ Download .APK file (2.7 MB)" (the file will be saved as FluentBuddy-Android.apk).'
                    : 'Wejdź w aplikacji w zakładkę Ustawienia → na górze w zielonej karcie kliknij „⬇️ Pobierz plik .APK (2,7 MB)” (plik zapisze się jako FluentBuddy-Android.apk).'}
                </p>
              </div>

              <a
                href={
                  typeof window !== 'undefined' && window.location.hostname === 'fluentbuddy.local'
                    ? `${ACTIVE_APP_URL}/api/download/android-apk?v=${APP_VERSION}`
                    : '/api/download/android-apk'
                }
                target="_blank"
                rel="noopener noreferrer"
                download="FluentBuddy-Android.apk"
                className="px-5 py-3.5 rounded-2xl bg-white text-emerald-800 hover:bg-emerald-50 font-extrabold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 shrink-0 transition-all"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  {isEn
                    ? `⬇️ Download .APK file (v${APP_VERSION})`
                    : `⬇️ Pobierz plik .APK (v${APP_VERSION})`}
                </span>
              </a>
            </div>
          </div>

          {/* 2. Active Direct Browser Link */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Active link to enter the application directly from the browser:'
                  : 'Aktywny link przez który można wejść do aplikacji bezpośrednio z przeglądarki:'}
              </div>
              <a
                href={ACTIVE_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs sm:text-sm font-mono font-bold text-indigo-600 dark:text-indigo-400 hover:underline break-all mt-1 inline-flex items-center gap-1.5"
              >
                <span>{ACTIVE_APP_URL}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Copied!' : 'Skopiowano!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Copy link' : 'Kopiuj link'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
