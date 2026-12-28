import { AppearanceConfig, TabType, ThemePresetId } from '../types';

export const DEFAULT_VISIBLE_NAV_TABS: TabType[] = [
  'dashboard',
  'buddy',
  'car',
  'scenarios',
  'phrasebook',
  'analytics',
  'settings'
];

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  menuSize: 'normal',
  showMenuLabels: true,
  visibleNavTabs: DEFAULT_VISIBLE_NAV_TABS,
  carTabMigrated: true,

  englishFontSizePx: 18,
  translationFontSizePx: 14,
  exampleFontSizePx: 13,
  chatFontSizePx: 14,
  uiScalePercent: 100,
  fontFamily: 'inter',

  buttonSize: 'normal',
  borderRadius: 'rounded',
  cardDensity: 'normal',

  themePreset: 'indigo',

  customPrimaryColor: '#4f46e5',
  customBgColor: '',
  customCardBgColor: '',
  customEnglishColor: '',
  customTranslationColor: '',
  customExampleColor: '',
  customUserBubbleColor: '',

  showCarModeCard: true,
  showExamSimulator: true,
  showDailyPhraseCard: true,
  showDashboardStats: true,
  showQuickActions: true,
  showSrsBanner: true,
  showAiAvatar: true,
  showScenarioChallengeBar: true,
  showWordRecoveryCard: true,
  showShadowingButton: true,
  showPronunciationButton: true,
  showExampleSentences: true,
  showPowerDrillInPractice: true,
  showExamBandSheet: true,
  showVocabularyRadar: true,
  reducedMotion: false,

  enablePillar1AudioCoach: true,
  enablePillar2PatternDrill: true,
  enablePillar3IntraSessionRecall: true,
  enablePillar4PreChatPriming: true,
  enablePillar5Espresso90s: true,
  enablePillar6MemoryHooks: true
};

export interface ThemeSkinDefinition {
  id: ThemePresetId;
  namePl: string;
  nameEn: string;
  descPl: string;
  descEn: string;
  primaryHex: string;
  secondaryHex: string;
  lightBgHex: string;
  darkBgHex: string;
  palette: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
    950: string;
  };
}

export const THEME_PRESETS: Record<Exclude<ThemePresetId, 'custom'>, ThemeSkinDefinition> = {
  indigo: {
    id: 'indigo',
    namePl: 'Klasyczny Indygo',
    nameEn: 'Classic Indigo',
    descPl: 'Domyślny motyw FluentBuddy AI',
    descEn: 'Default FluentBuddy AI theme',
    primaryHex: '#4f46e5',
    secondaryHex: '#14b8a6',
    lightBgHex: '#f8fafc',
    darkBgHex: '#020617',
    palette: {
      50: '#eef2ff',
      100: '#e0e7ff',
      200: '#c7d2fe',
      300: '#a5b4fc',
      400: '#818cf8',
      500: '#6366f1',
      600: '#4f46e5',
      700: '#4338ca',
      800: '#3730a3',
      900: '#312e81',
      950: '#1e1b4b'
    }
  },
  emerald: {
    id: 'emerald',
    namePl: 'Szmaragdowy Las',
    nameEn: 'Emerald Forest',
    descPl: 'Kojąca zieleń skupienia i harmonii',
    descEn: 'Calming forest green for deep focus',
    primaryHex: '#059669',
    secondaryHex: '#10b981',
    lightBgHex: '#f4fbf7',
    darkBgHex: '#021810',
    palette: {
      50: '#ecfdf5',
      100: '#d1fae5',
      200: '#a7f3d0',
      300: '#6ee7b7',
      400: '#34d399',
      500: '#10b981',
      600: '#059669',
      700: '#047857',
      800: '#065f46',
      900: '#064e3b',
      950: '#022c22'
    }
  },
  ocean: {
    id: 'ocean',
    namePl: 'Głębia Oceanu',
    nameEn: 'Ocean Breeze',
    descPl: 'Czysty błękit nieba i oceanu',
    descEn: 'Crisp sky and deep ocean blue',
    primaryHex: '#0284c7',
    secondaryHex: '#06b6d4',
    lightBgHex: '#f0f9ff',
    darkBgHex: '#031525',
    palette: {
      50: '#f0f9ff',
      100: '#e0f2fe',
      200: '#bae6fd',
      300: '#7dd3fc',
      400: '#38bdf8',
      500: '#0ea5e9',
      600: '#0284c7',
      700: '#0369a1',
      800: '#075985',
      900: '#0c4a6e',
      950: '#082f49'
    }
  },
  sunset: {
    id: 'sunset',
    namePl: 'Bursztynowy Zachód',
    nameEn: 'Warm Sunset',
    descPl: 'Ciepły pomarańcz i energetyczny bursztyn',
    descEn: 'Energetic warm orange and amber',
    primaryHex: '#ea580c',
    secondaryHex: '#f59e0b',
    lightBgHex: '#fffaf5',
    darkBgHex: '#1c0d04',
    palette: {
      50: '#fff7ed',
      100: '#ffedd5',
      200: '#fed7aa',
      300: '#fdba74',
      400: '#fb923c',
      500: '#f97316',
      600: '#ea580c',
      700: '#c2410c',
      800: '#9a3412',
      900: '#7c2d12',
      950: '#431407'
    }
  },
  rose: {
    id: 'rose',
    namePl: 'Koralowa Róża',
    nameEn: 'Coral Rose',
    descPl: 'Nowoczesny róż i żywy rubin',
    descEn: 'Modern rose and vibrant ruby',
    primaryHex: '#e11d48',
    secondaryHex: '#ec4899',
    lightBgHex: '#fff5f7',
    darkBgHex: '#1f050d',
    palette: {
      50: '#fff1f2',
      100: '#ffe4e6',
      200: '#fecdd3',
      300: '#fda4af',
      400: '#fb7185',
      500: '#f43f5e',
      600: '#e11d48',
      700: '#be123c',
      800: '#9f1239',
      900: '#881337',
      950: '#4c0519'
    }
  },
  violet: {
    id: 'violet',
    namePl: 'Królewski Fiolet',
    nameEn: 'Royal Violet',
    descPl: 'Kreatywny fiolet i głęboki ametyst',
    descEn: 'Creative purple and rich amethyst',
    primaryHex: '#7c3aed',
    secondaryHex: '#a855f7',
    lightBgHex: '#faf7ff',
    darkBgHex: '#110624',
    palette: {
      50: '#f5f3ff',
      100: '#ede9fe',
      200: '#ddd6fe',
      300: '#c4b5fd',
      400: '#a78bfa',
      500: '#8b5cf6',
      600: '#7c3aed',
      700: '#6d28d9',
      800: '#5b21b6',
      900: '#4c1d95',
      950: '#2e1065'
    }
  },
  midnight: {
    id: 'midnight',
    namePl: 'Cyberpunk Cyjan',
    nameEn: 'Cyberpunk Cyan',
    descPl: 'Wysoki kontrast turkusu i grafitu',
    descEn: 'High-contrast teal and slate',
    primaryHex: '#0d9488',
    secondaryHex: '#06b6d4',
    lightBgHex: '#f2fbfa',
    darkBgHex: '#011515',
    palette: {
      50: '#f0fdfa',
      100: '#ccfbf1',
      200: '#99f6e4',
      300: '#5eead4',
      400: '#2dd4bf',
      500: '#14b8a6',
      600: '#0d9488',
      700: '#0f766e',
      800: '#115e59',
      900: '#134e4a',
      950: '#042f2e'
    }
  }
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

function mixRgb(
  c1: { r: number; g: number; b: number },
  c2: { r: number; g: number; b: number },
  weight: number
): string {
  const w = Math.max(0, Math.min(1, weight));
  const r = Math.round(c1.r * (1 - w) + c2.r * w);
  const g = Math.round(c1.g * (1 - w) + c2.g * w);
  const b = Math.round(c1.b * (1 - w) + c2.b * w);
  return `#${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}`;
}

export function buildCustomPaletteFromHex(baseHex: string): ThemeSkinDefinition['palette'] {
  const rgb = hexToRgb(baseHex) || { r: 79, g: 70, b: 229 };
  const white = { r: 255, g: 255, b: 255 };
  const black = { r: 8, g: 10, b: 24 };

  return {
    50: mixRgb(rgb, white, 0.92),
    100: mixRgb(rgb, white, 0.84),
    200: mixRgb(rgb, white, 0.68),
    300: mixRgb(rgb, white, 0.48),
    400: mixRgb(rgb, white, 0.26),
    500: mixRgb(rgb, white, 0.1),
    600: `#${[rgb.r, rgb.g, rgb.b].map(x => x.toString(16).padStart(2, '0')).join('')}`,
    700: mixRgb(rgb, black, 0.16),
    800: mixRgb(rgb, black, 0.34),
    900: mixRgb(rgb, black, 0.52),
    950: mixRgb(rgb, black, 0.72)
  };
}

export function getResolvedAppearance(partial?: Partial<AppearanceConfig>): AppearanceConfig {
  const raw = partial || {};
  const validTabs: TabType[] = [
    'dashboard',
    'buddy',
    'car',
    'scenarios',
    'phrasebook',
    'practice',
    'custom',
    'analytics',
    'settings'
  ];

  const filteredTabs = Array.isArray(raw.visibleNavTabs)
    ? (raw.visibleNavTabs.filter(t => validTabs.includes(t as TabType)) as TabType[])
    : DEFAULT_VISIBLE_NAV_TABS;

  let finalNavTabs: TabType[] =
    filteredTabs.length > 0 ? [...filteredTabs] : [...DEFAULT_VISIBLE_NAV_TABS];

  // Auto-inject 'car' tab once for existing users upgrading from pre-Car-Mode versions
  if (!raw.carTabMigrated && !finalNavTabs.includes('car')) {
    const buddyIdx = finalNavTabs.indexOf('buddy');
    if (buddyIdx !== -1) {
      finalNavTabs.splice(buddyIdx + 1, 0, 'car');
    } else {
      finalNavTabs.unshift('car');
    }
  }

  return {
    menuSize: ['small', 'compact', 'normal', 'large'].includes(String(raw.menuSize))
      ? (raw.menuSize as AppearanceConfig['menuSize'])
      : DEFAULT_APPEARANCE.menuSize,
    showMenuLabels:
      typeof raw.showMenuLabels === 'boolean'
        ? raw.showMenuLabels
        : DEFAULT_APPEARANCE.showMenuLabels,
    visibleNavTabs: finalNavTabs,
    carTabMigrated: true,

    englishFontSizePx: clampNumber(raw.englishFontSizePx, 13, 34, DEFAULT_APPEARANCE.englishFontSizePx),
    translationFontSizePx: clampNumber(
      raw.translationFontSizePx,
      11,
      26,
      DEFAULT_APPEARANCE.translationFontSizePx
    ),
    exampleFontSizePx: clampNumber(raw.exampleFontSizePx, 11, 24, DEFAULT_APPEARANCE.exampleFontSizePx),
    chatFontSizePx: clampNumber(raw.chatFontSizePx, 12, 24, DEFAULT_APPEARANCE.chatFontSizePx),
    uiScalePercent: clampNumber(raw.uiScalePercent, 85, 115, DEFAULT_APPEARANCE.uiScalePercent),
    fontFamily: ['inter', 'system', 'serif', 'mono', 'dyslexic'].includes(String(raw.fontFamily))
      ? (raw.fontFamily as AppearanceConfig['fontFamily'])
      : DEFAULT_APPEARANCE.fontFamily,

    buttonSize: ['small', 'compact', 'normal', 'large'].includes(String(raw.buttonSize))
      ? (raw.buttonSize as AppearanceConfig['buttonSize'])
      : DEFAULT_APPEARANCE.buttonSize,
    borderRadius: ['sharp', 'rounded', 'pill'].includes(String(raw.borderRadius))
      ? (raw.borderRadius as AppearanceConfig['borderRadius'])
      : DEFAULT_APPEARANCE.borderRadius,
    cardDensity: ['large', 'compact', 'normal', 'spacious'].includes(String(raw.cardDensity))
      ? (raw.cardDensity as AppearanceConfig['cardDensity'])
      : DEFAULT_APPEARANCE.cardDensity,

    themePreset: [
      'indigo',
      'emerald',
      'ocean',
      'sunset',
      'rose',
      'violet',
      'midnight',
      'custom'
    ].includes(String(raw.themePreset))
      ? (raw.themePreset as AppearanceConfig['themePreset'])
      : DEFAULT_APPEARANCE.themePreset,

    customPrimaryColor:
      typeof raw.customPrimaryColor === 'string' && raw.customPrimaryColor.trim()
        ? raw.customPrimaryColor.trim()
        : DEFAULT_APPEARANCE.customPrimaryColor,
    customBgColor: typeof raw.customBgColor === 'string' ? raw.customBgColor.trim() : '',
    customCardBgColor:
      typeof raw.customCardBgColor === 'string' ? raw.customCardBgColor.trim() : '',
    customEnglishColor:
      typeof raw.customEnglishColor === 'string' ? raw.customEnglishColor.trim() : '',
    customTranslationColor:
      typeof raw.customTranslationColor === 'string' ? raw.customTranslationColor.trim() : '',
    customExampleColor:
      typeof raw.customExampleColor === 'string' ? raw.customExampleColor.trim() : '',
    customUserBubbleColor:
      typeof raw.customUserBubbleColor === 'string' ? raw.customUserBubbleColor.trim() : '',

    showCarModeCard:
      typeof raw.showCarModeCard === 'boolean'
        ? raw.showCarModeCard
        : DEFAULT_APPEARANCE.showCarModeCard,
    showExamSimulator:
      typeof raw.showExamSimulator === 'boolean'
        ? raw.showExamSimulator
        : DEFAULT_APPEARANCE.showExamSimulator,
    showDailyPhraseCard:
      typeof raw.showDailyPhraseCard === 'boolean'
        ? raw.showDailyPhraseCard
        : DEFAULT_APPEARANCE.showDailyPhraseCard,
    showDashboardStats:
      typeof raw.showDashboardStats === 'boolean'
        ? raw.showDashboardStats
        : DEFAULT_APPEARANCE.showDashboardStats,
    showQuickActions:
      typeof raw.showQuickActions === 'boolean'
        ? raw.showQuickActions
        : DEFAULT_APPEARANCE.showQuickActions,
    showSrsBanner:
      typeof raw.showSrsBanner === 'boolean' ? raw.showSrsBanner : DEFAULT_APPEARANCE.showSrsBanner,
    showAiAvatar:
      typeof raw.showAiAvatar === 'boolean' ? raw.showAiAvatar : DEFAULT_APPEARANCE.showAiAvatar,
    showScenarioChallengeBar:
      typeof raw.showScenarioChallengeBar === 'boolean'
        ? raw.showScenarioChallengeBar
        : DEFAULT_APPEARANCE.showScenarioChallengeBar,
    showWordRecoveryCard:
      typeof raw.showWordRecoveryCard === 'boolean'
        ? raw.showWordRecoveryCard
        : DEFAULT_APPEARANCE.showWordRecoveryCard,
    showShadowingButton:
      typeof raw.showShadowingButton === 'boolean'
        ? raw.showShadowingButton
        : DEFAULT_APPEARANCE.showShadowingButton,
    showPronunciationButton:
      typeof raw.showPronunciationButton === 'boolean'
        ? raw.showPronunciationButton
        : DEFAULT_APPEARANCE.showPronunciationButton,
    showExampleSentences:
      typeof raw.showExampleSentences === 'boolean'
        ? raw.showExampleSentences
        : DEFAULT_APPEARANCE.showExampleSentences,
    showPowerDrillInPractice:
      typeof raw.showPowerDrillInPractice === 'boolean'
        ? raw.showPowerDrillInPractice
        : DEFAULT_APPEARANCE.showPowerDrillInPractice,
    showExamBandSheet:
      typeof raw.showExamBandSheet === 'boolean'
        ? raw.showExamBandSheet
        : DEFAULT_APPEARANCE.showExamBandSheet,
    showVocabularyRadar:
      typeof raw.showVocabularyRadar === 'boolean'
        ? raw.showVocabularyRadar
        : DEFAULT_APPEARANCE.showVocabularyRadar,
    reducedMotion:
      typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : DEFAULT_APPEARANCE.reducedMotion,

    enablePillar1AudioCoach:
      typeof raw.enablePillar1AudioCoach === 'boolean'
        ? raw.enablePillar1AudioCoach
        : DEFAULT_APPEARANCE.enablePillar1AudioCoach,
    enablePillar2PatternDrill:
      typeof raw.enablePillar2PatternDrill === 'boolean'
        ? raw.enablePillar2PatternDrill
        : DEFAULT_APPEARANCE.enablePillar2PatternDrill,
    enablePillar3IntraSessionRecall:
      typeof raw.enablePillar3IntraSessionRecall === 'boolean'
        ? raw.enablePillar3IntraSessionRecall
        : DEFAULT_APPEARANCE.enablePillar3IntraSessionRecall,
    enablePillar4PreChatPriming:
      typeof raw.enablePillar4PreChatPriming === 'boolean'
        ? raw.enablePillar4PreChatPriming
        : DEFAULT_APPEARANCE.enablePillar4PreChatPriming,
    enablePillar5Espresso90s:
      typeof raw.enablePillar5Espresso90s === 'boolean'
        ? raw.enablePillar5Espresso90s
        : DEFAULT_APPEARANCE.enablePillar5Espresso90s,
    enablePillar6MemoryHooks:
      typeof raw.enablePillar6MemoryHooks === 'boolean'
        ? raw.enablePillar6MemoryHooks
        : DEFAULT_APPEARANCE.enablePillar6MemoryHooks
  };
}

export function applyAppearanceToDocument(appearance: AppearanceConfig, darkMode: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // 1. Apply theme palette (overrides Tailwind v4 --color-indigo-50..950)
  const palette =
    appearance.themePreset === 'custom'
      ? buildCustomPaletteFromHex(appearance.customPrimaryColor || '#4f46e5')
      : (THEME_PRESETS[appearance.themePreset] || THEME_PRESETS.indigo).palette;

  (Object.keys(palette) as unknown as Array<keyof typeof palette>).forEach(shade => {
    root.style.setProperty(`--color-indigo-${shade}`, palette[shade]);
  });

  // 2. Apply background color based on skin or customBgColor
  const skinMeta =
    appearance.themePreset === 'custom'
      ? THEME_PRESETS.indigo
      : THEME_PRESETS[appearance.themePreset] || THEME_PRESETS.indigo;

  const resolvedAppBg = appearance.customBgColor
    ? appearance.customBgColor
    : darkMode
    ? skinMeta.darkBgHex
    : skinMeta.lightBgHex;

  root.style.setProperty('--fb-app-bg', resolvedAppBg);

  if (appearance.customCardBgColor) {
    root.style.setProperty('--fb-card-bg', appearance.customCardBgColor);
    root.setAttribute('data-custom-card-bg', 'true');
  } else {
    root.style.removeProperty('--fb-card-bg');
    root.removeAttribute('data-custom-card-bg');
  }

  // 3. Apply custom typography font sizes
  root.style.setProperty('--fb-english-size', `${appearance.englishFontSizePx}px`);
  root.style.setProperty('--fb-translation-size', `${appearance.translationFontSizePx}px`);
  root.style.setProperty('--fb-example-size', `${appearance.exampleFontSizePx}px`);
  root.style.setProperty('--fb-chat-size', `${appearance.chatFontSizePx}px`);
  root.style.fontSize = `${Math.round((appearance.uiScalePercent / 100) * 16 * 10) / 10}px`;

  // 4. Apply optional custom text/bubble colors
  if (appearance.customEnglishColor) {
    root.style.setProperty('--fb-english-color', appearance.customEnglishColor);
    root.setAttribute('data-custom-en-color', 'true');
  } else {
    root.style.removeProperty('--fb-english-color');
    root.removeAttribute('data-custom-en-color');
  }

  if (appearance.customTranslationColor) {
    root.style.setProperty('--fb-translation-color', appearance.customTranslationColor);
    root.setAttribute('data-custom-pl-color', 'true');
  } else {
    root.style.removeProperty('--fb-translation-color');
    root.removeAttribute('data-custom-pl-color');
  }

  if (appearance.customExampleColor) {
    root.style.setProperty('--fb-example-color', appearance.customExampleColor);
    root.setAttribute('data-custom-ex-color', 'true');
  } else {
    root.style.removeProperty('--fb-example-color');
    root.removeAttribute('data-custom-ex-color');
  }

  if (appearance.customUserBubbleColor) {
    root.style.setProperty('--fb-user-bubble-bg', appearance.customUserBubbleColor);
    root.setAttribute('data-custom-bubble-color', 'true');
  } else {
    root.style.removeProperty('--fb-user-bubble-bg');
    root.removeAttribute('data-custom-bubble-color');
  }

  // 5. Apply data attributes for global UI styling rules
  root.setAttribute('data-menu-size', appearance.menuSize);
  root.setAttribute('data-button-size', appearance.buttonSize);
  root.setAttribute('data-border-radius', appearance.borderRadius);
  root.setAttribute('data-card-density', appearance.cardDensity);
  root.setAttribute('data-font-family', appearance.fontFamily);
  root.setAttribute('data-reduced-motion', appearance.reducedMotion ? 'true' : 'false');
}
