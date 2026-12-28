import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, Moon, Sun, Settings as SettingsIcon, ChevronDown } from 'lucide-react';
import { UserPreferences, EnglishLevel } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';

interface HeaderProps {
  preferences: UserPreferences;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
}

const TITLE_KEYS: Record<string, TranslationKey> = {
  dashboard: 'header.title.dashboard',
  buddy: 'header.title.buddy',
  car: 'header.title.car',
  practice: 'header.title.practice',
  scenarios: 'header.title.scenarios',
  phrasebook: 'header.title.phrasebook',
  custom: 'header.title.custom',
  analytics: 'header.title.analytics',
  settings: 'header.title.settings',
};

export const Header: React.FC<HeaderProps> = ({
  preferences,
  onUpdatePreferences,
  activeTab,
  onTabChange,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [showLevelDropdown, setShowLevelDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const syncHeight = () => {
      document.documentElement.style.setProperty('--fb-header-h', `${el.offsetHeight}px`);
    };
    syncHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncHeight);
    return () => window.removeEventListener('resize', syncHeight);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowLevelDropdown(false);
      }
    };
    if (showLevelDropdown) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showLevelDropdown]);

  const levels: EnglishLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const titleKey = TITLE_KEYS[activeTab] || 'header.title.dashboard';
  const menuSize = preferences.appearance?.menuSize || 'normal';

  const headerHeightClass =
    menuSize === 'small'
      ? 'h-[36px]'
      : menuSize === 'compact'
      ? 'h-[44px]'
      : menuSize === 'large'
      ? 'h-[64px]'
      : 'h-[52px]';

  const logoSizeClass =
    menuSize === 'small'
      ? 'w-5 h-5'
      : menuSize === 'compact'
      ? 'w-7 h-7'
      : menuSize === 'large'
      ? 'w-10 h-10'
      : 'w-8 h-8';

  const titleSizeClass =
    menuSize === 'small'
      ? 'text-[11px]'
      : menuSize === 'compact'
      ? 'text-xs'
      : menuSize === 'large'
      ? 'text-sm sm:text-base'
      : 'text-xs sm:text-sm';

  return (
    <header ref={headerRef} className={`sticky top-0 z-30 ${headerHeightClass} flex items-center justify-between gap-2 px-3 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-all`}>
      <button
        type="button"
        onClick={() => onTabChange('dashboard')}
        className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
      >
        <div className={`${logoSizeClass} rounded-xl bg-gradient-to-tr from-indigo-600 to-teal-500 flex items-center justify-center text-white shadow-sm shrink-0`}>
          <Sparkles
            className={
              menuSize === 'large'
                ? 'w-5 h-5'
                : menuSize === 'small'
                ? 'w-3 h-3'
                : 'w-4 h-4'
            }
          />
        </div>
        <h1 className={`${titleSizeClass} font-bold tracking-tight text-slate-900 dark:text-white truncate whitespace-nowrap`}>
          {t(titleKey)}
        </h1>
      </button>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Instant PL / EN Interface Language Switcher */}
        <div
          className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 shrink-0"
          role="group"
          aria-label={t('header.switchLang')}
        >
          <button
            type="button"
            onClick={() => setLang('pl')}
            className={`px-2 py-1.5 min-h-[32px] rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'pl'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            PL
          </button>
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`px-2 py-1.5 min-h-[32px] rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'en'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            EN
          </button>
        </div>

        {/* Clickable Proficiency Level Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setShowLevelDropdown(!showLevelDropdown)}
            className="flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-xs border border-indigo-200 dark:border-indigo-900/50 hover:bg-indigo-100 transition-colors whitespace-nowrap cursor-pointer"
            title={t('header.changeLevel')}
          >
            <span>{preferences.level}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showLevelDropdown ? 'rotate-180' : ''}`} />
          </button>

          {showLevelDropdown && (
            <div className="absolute right-0 mt-2 w-28 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-50 animate-in fade-in">
              {levels.map(lvl => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    onUpdatePreferences({ level: lvl });
                    setShowLevelDropdown(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    preferences.level === lvl
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{lvl}</span>
                  {preferences.level === lvl && <span className="text-[10px]">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Settings Button (click once to open Settings, click again to close Settings) */}
        <button
          type="button"
          onClick={() => onTabChange('settings')}
          aria-pressed={activeTab === 'settings'}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            activeTab === 'settings'
              ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/50'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
          title={
            activeTab === 'settings'
              ? lang === 'en'
                ? 'Close Settings'
                : 'Zamknij Ustawienia'
              : t('nav.settings')
          }
          aria-label={
            activeTab === 'settings'
              ? lang === 'en'
                ? 'Close Settings'
                : 'Zamknij Ustawienia'
              : t('nav.settings')
          }
        >
          <SettingsIcon className="w-4 h-4" />
        </button>

        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={() => onUpdatePreferences({ darkMode: !preferences.darkMode })}
          className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
          title={t('header.toggleTheme')}
          aria-label={t('header.toggleTheme')}
        >
          {preferences.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};
