import React, { useEffect, useRef } from 'react';
import {
  Home,
  Mic,
  Car,
  Compass,
  Bookmark,
  BarChart2,
  Target,
  Sparkles,
  Settings as SettingsIcon
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';
import { TabType, UserPreferences } from '../types';
import { getResolvedAppearance } from '../utils/appearance';

interface BottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  dueTodayCount?: number;
  preferences?: UserPreferences;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  dueTodayCount = 0,
  preferences
}) => {
  const { t, lang } = useLanguage();
  const appearance = getResolvedAppearance(preferences?.appearance);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const syncHeight = () => {
      document.documentElement.style.setProperty('--fb-bottom-nav-h', `${el.offsetHeight}px`);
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

  const allTabDefinitions: Array<{
    id: TabType;
    labelKey?: TranslationKey;
    fallbackPl: string;
    fallbackEn: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', labelKey: 'nav.home', fallbackPl: 'Start', fallbackEn: 'Home', icon: Home },
    { id: 'buddy', labelKey: 'nav.buddy', fallbackPl: 'AI Buddy', fallbackEn: 'AI Buddy', icon: Mic },
    { id: 'car', labelKey: 'nav.car', fallbackPl: 'Kierowca', fallbackEn: 'Driver', icon: Car },
    { id: 'scenarios', labelKey: 'nav.scenarios', fallbackPl: 'Scenariusze', fallbackEn: 'Scenarios', icon: Compass },
    { id: 'phrasebook', labelKey: 'nav.phrasebook', fallbackPl: 'Zwroty', fallbackEn: 'Phrases', icon: Bookmark },
    { id: 'practice', fallbackPl: 'Trening', fallbackEn: 'Practice', icon: Target },
    { id: 'custom', fallbackPl: 'Tematy AI', fallbackEn: 'AI Topics', icon: Sparkles },
    { id: 'analytics', labelKey: 'nav.reports', fallbackPl: 'Raporty', fallbackEn: 'Reports', icon: BarChart2 },
    { id: 'settings', labelKey: 'nav.settings', fallbackPl: 'Ustawienia', fallbackEn: 'Settings', icon: SettingsIcon }
  ];

  // Filter tabs strictly based on user's visibleNavTabs preference (if 1 option is selected, only 1 icon is rendered)
  const visibleSet = new Set(appearance.visibleNavTabs);
  const tabs = allTabDefinitions.filter(tab => visibleSet.has(tab.id));

  const navHeightClass =
    appearance.menuSize === 'small'
      ? 'h-9'
      : appearance.menuSize === 'compact'
      ? 'h-12'
      : appearance.menuSize === 'large'
      ? 'h-20'
      : 'h-16';

  const iconSizeClass =
    appearance.menuSize === 'small'
      ? 'w-3.5 h-3.5'
      : appearance.menuSize === 'compact'
      ? 'w-4 h-4'
      : appearance.menuSize === 'large'
      ? 'w-6 h-6'
      : 'w-5 h-5';

  const labelSizeClass =
    appearance.menuSize === 'small'
      ? 'text-[8px]'
      : appearance.menuSize === 'compact'
      ? 'text-[9px]'
      : appearance.menuSize === 'large'
      ? 'text-xs'
      : 'text-[10px]';

  return (
    <nav ref={navRef} className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe transition-all">
      <div
        className={`grid ${navHeightClass} items-center max-w-3xl mx-auto px-1.5`}
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, tabs.length)}, minmax(0, 1fr))`
        }}
      >
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const label = tab.labelKey
            ? t(tab.labelKey)
            : lang === 'en'
            ? tab.fallbackEn
            : tab.fallbackPl;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center ${
                appearance.menuSize === 'small' ? 'min-h-[32px]' : 'min-h-[42px]'
              } h-full transition-colors relative cursor-pointer ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <div
                className={`relative ${
                  appearance.menuSize === 'small' ? 'p-1' : 'p-1.5'
                } rounded-xl transition-transform ${
                  isActive ? 'bg-indigo-50 dark:bg-indigo-950/60 scale-105' : ''
                }`}
              >
                <Icon className={iconSizeClass} />
                {tab.id === 'phrasebook' && dueTodayCount > 0 && (
                  <span className="absolute -top-1 -right-2 px-1 min-w-[16px] h-4 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {dueTodayCount > 99 ? '99+' : dueTodayCount}
                  </span>
                )}
              </div>
              {appearance.showMenuLabels && (
                <span className={`${labelSizeClass} tracking-tight mt-0.5 whitespace-nowrap truncate max-w-full px-1`}>
                  {label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
