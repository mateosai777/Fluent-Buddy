import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Key,
  Check,
  Globe,
  Volume2,
  RefreshCw,
  Loader2,
  GraduationCap,
  Cpu,
  AlertCircle,
  Sparkles,
  Play,
  Square,
  Search,
  Languages,
  Zap,
  ChevronDown,
  ChevronUp,
  Pencil,
  RotateCcw
} from 'lucide-react';
import {
  UserPreferences,
  EnglishLevel,
  AccentType,
  ExaminerLevel,
  AIProvider,
  AIPersonality,
  PersonalityProfileConfig,
  CorrectionIntensity
} from '../types';
import type { BuddySettings, BuddyMemory } from '../types/buddy';
import BuddySettingsPanel from '../components/BuddySettings';
import {
  verifyApiKeyServer,
  verifyGroqKeyServer,
  fetchAvailableModels,
  fetchAvailableGroqModels,
  DEFAULT_MODEL_LIST,
  DEFAULT_GROQ_MODEL_LIST,
  speakText,
  speakPolishText,
  stopSpeaking
} from '../services/aiService';
import {
  benchmarkVoiceModels,
  type ModelBenchmarkReport
} from '../services/buddyApi';
import {
  SYSTEM_VOICE_PRESETS,
  POLISH_VOICE_PRESETS,
  classifySystemVoice,
  findPresetById,
  findPolishPresetById,
  resolveVoiceForSpeech,
  resolvePolishVoiceForSpeech,
  type VoiceRegion,
  type VoiceGender
} from '../services/voiceCatalog';
import {
  EXAMINER_MODIFIERS,
  buildStandardSystemPrompt,
  DEFAULT_PERSONALITY_PROFILES,
  getEffectivePersonalityProfile
} from '../services/teachers';
import { useLanguage } from '../i18n/LanguageContext';
import {
  DEFAULT_EXAMINER_THRESHOLDS,
  getResolvedExaminerThresholds,
} from '../utils/storage';
import { StrictnessThresholdsEditor } from '../components/StrictnessThresholdsEditor';
import { AppearanceSettingsCard } from '../components/AppearanceSettingsCard';
import { AndroidS22InstallCard } from '../components/AndroidS22InstallCard';
import { AppUpdateCard, getEffectiveInstalledVersion } from '../components/AppUpdateCard';
import { APP_BUILD_LABEL } from '../version';

interface SettingsViewProps {
  preferences: UserPreferences;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => void;
  buddySettings: BuddySettings;
  onUpdateBuddySettings: (updates: Partial<BuddySettings>) => void;
  onResetBuddySettings: () => void;
  buddyMemory?: BuddyMemory;
  onClearBuddyMemory?: () => void;
  onAddInterest?: (interest: string) => void;
  onRemoveInterest?: (interest: string) => void;
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => void;
  onSyncPhrases?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  onUpdatePreferences,
  buddySettings,
  onUpdateBuddySettings,
  onResetBuddySettings,
  buddyMemory,
  onClearBuddyMemory,
  onAddInterest,
  onRemoveInterest,
  onExportBackup,
  onImportBackup,
  onSyncPhrases
}) => {
  const { t, lang, setLang } = useLanguage();

  const [settingsTab, setSettingsTab] = useState<'basic' | 'advanced'>('basic');

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    lang: false,
    update: false,
    s22: false,
    appearance: false,
    buddy: false,
    groq: false,
    gemini: false,
    voice: false,
    prompt: false,
    sync: false,
    examiner: false
  });

  const [editingProfileId, setEditingProfileId] = useState<AIPersonality>(
    preferences.personality || 'friendly'
  );

  const handleUpdatePersonalityProfile = (
    profileId: AIPersonality,
    patch: Partial<PersonalityProfileConfig>
  ) => {
    const currentProfiles = preferences.personalityProfiles || {};
    const existing = currentProfiles[profileId] || {};
    onUpdatePreferences({
      personalityProfiles: {
        ...currentProfiles,
        [profileId]: {
          ...existing,
          ...patch
        }
      }
    });
  };

  const handleResetPersonalityProfile = (profileId: AIPersonality) => {
    const currentProfiles = { ...(preferences.personalityProfiles || {}) };
    delete currentProfiles[profileId];
    const base = DEFAULT_PERSONALITY_PROFILES[profileId];
    const updates: Partial<UserPreferences> = {
      personalityProfiles: currentProfiles
    };
    if (preferences.personality === profileId && base) {
      updates.speechRate = base.defaultSpeechRate;
      updates.correctionIntensity = base.defaultCorrectionIntensity;
    }
    onUpdatePreferences(updates);
  };

  const toggleSection = (key: string) => {
    setCollapsedSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const renderCollapseBtn = (key: string) => (
    <button
      type="button"
      onClick={() => toggleSection(key)}
      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
    >
      <span>{collapsedSections[key] ? (lang === 'en' ? 'Expand' : 'Rozwiń') : (lang === 'en' ? 'Collapse' : 'Zwiń')}</span>
      {collapsedSections[key] ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
    </button>
  );
  const [apiKeyInput, setApiKeyInput] = useState(preferences.apiKey);
  const lastVerifiedKeyRef = useRef((preferences.apiKey || '').trim().replace(/^["']|["']$/g, ''));
  const [savedKey, setSavedKey] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<'idle' | 'success' | 'error'>(
    (preferences.apiKey || '').trim() ? 'success' : 'idle'
  );
  const [keyErrorMsg, setKeyErrorMsg] = useState('');

  // Groq LPU API Key & Models State
  const [groqKeyInput, setGroqKeyInput] = useState(preferences.groqApiKey || '');
  const lastVerifiedGroqKeyRef = useRef(
    (preferences.groqApiKey || '').trim().replace(/^["']|["']$/g, '')
  );
  const [savedGroqKey, setSavedGroqKey] = useState(false);
  const [verifyingGroqKey, setVerifyingGroqKey] = useState(false);
  const [groqKeyStatus, setGroqKeyStatus] = useState<'idle' | 'success' | 'error'>(
    (preferences.groqApiKey || '').trim() ? 'success' : 'idle'
  );
  const [groqKeyErrorMsg, setGroqKeyErrorMsg] = useState('');
  const [availableGroqModels, setAvailableGroqModels] = useState<string[]>(DEFAULT_GROQ_MODEL_LIST);
  const [refreshingGroqModels, setRefreshingGroqModels] = useState(false);
  const [groqModelsRefreshedMsg, setGroqModelsRefreshedMsg] = useState('');

  const [allSystemVoices, setAllSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [activeVoiceLangTab, setActiveVoiceLangTab] = useState<'en' | 'pl'>('en');
  const [voiceRegionFilter, setVoiceRegionFilter] = useState<'ALL_EN' | VoiceRegion | 'ALL_LANGS'>('ALL_EN');
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<'all' | VoiceGender | 'hd'>('all');
  const [voiceSearch, setVoiceSearch] = useState('');
  const [voicesRefreshedNote, setVoicesRefreshedNote] = useState(false);

  // Gemini Models State
  const [availableModels, setAvailableModels] = useState<string[]>(DEFAULT_MODEL_LIST);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [modelsRefreshedMsg, setModelsRefreshedMsg] = useState('');

  const loadSystemVoices = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loaded = window.speechSynthesis.getVoices();
    if (loaded.length > 0) {
      setAllSystemVoices(loaded);
    }
  }, []);

  useEffect(() => {
    loadSystemVoices();
    // Some mobile browsers populate getVoices() asynchronously after a short delay
    const retry1 = setTimeout(loadSystemVoices, 300);
    const retry2 = setTimeout(loadSystemVoices, 1200);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadSystemVoices;
    }
    return () => {
      clearTimeout(retry1);
      clearTimeout(retry2);
    };
  }, [loadSystemVoices]);

  const classifiedVoices = useMemo(
    () =>
      allSystemVoices
        .map(classifySystemVoice)
        .sort((a, b) => {
          if (activeVoiceLangTab === 'pl') {
            if (a.isPolish !== b.isPolish) return a.isPolish ? -1 : 1;
          } else {
            if (a.isEnglish !== b.isEnglish) return a.isEnglish ? -1 : 1;
          }
          if (a.isNaturalHD !== b.isNaturalHD) return a.isNaturalHD ? -1 : 1;
          return a.voice.name.localeCompare(b.voice.name);
        }),
    [allSystemVoices, activeVoiceLangTab]
  );

  const englishVoicesCount = useMemo(
    () => classifiedVoices.filter(v => v.isEnglish).length,
    [classifiedVoices]
  );

  const polishVoicesCount = useMemo(
    () => classifiedVoices.filter(v => v.isPolish).length,
    [classifiedVoices]
  );

  const filteredSystemVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return classifiedVoices.filter(item => {
      if (activeVoiceLangTab === 'pl') {
        if (voiceRegionFilter !== 'ALL_LANGS' && !item.isPolish) return false;
      } else {
        if (voiceRegionFilter === 'ALL_EN' && !item.isEnglish) return false;
        if (
          voiceRegionFilter !== 'ALL_EN' &&
          voiceRegionFilter !== 'ALL_LANGS' &&
          item.region !== voiceRegionFilter
        ) {
          return false;
        }
      }
      if (voiceGenderFilter === 'hd' && !item.isNaturalHD) return false;
      if (
        (voiceGenderFilter === 'female' || voiceGenderFilter === 'male') &&
        item.gender !== voiceGenderFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.voice.name} ${item.voice.lang} ${item.regionLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classifiedVoices, activeVoiceLangTab, voiceRegionFilter, voiceGenderFilter, voiceSearch]);

  const activePreset = useMemo(
    () => findPresetById(preferences.selectedVoiceURI || ''),
    [preferences.selectedVoiceURI]
  );

  const activePolishPreset = useMemo(
    () => findPolishPresetById(preferences.selectedPolishVoiceURI || ''),
    [preferences.selectedPolishVoiceURI]
  );

  // Gracefully reset legacy gemini:* voice selection back to Auto
  useEffect(() => {
    if (preferences.selectedVoiceURI?.startsWith('gemini:')) {
      onUpdatePreferences({ selectedVoiceURI: '' });
    }
  }, [preferences.selectedVoiceURI, onUpdatePreferences]);

  const activeResolvedVoice = useMemo(
    () =>
      resolveVoiceForSpeech(
        allSystemVoices,
        preferences.selectedVoiceURI?.startsWith('gemini:') ? '' : preferences.selectedVoiceURI || '',
        preferences.accent
      ),
    [allSystemVoices, preferences.selectedVoiceURI, preferences.accent]
  );

  const activeResolvedPolishVoice = useMemo(
    () => resolvePolishVoiceForSpeech(allSystemVoices, preferences.selectedPolishVoiceURI || ''),
    [allSystemVoices, preferences.selectedPolishVoiceURI]
  );

  // Live debounced API key verification ONLY when user modifies the key input
  useEffect(() => {
    const trimmed = apiKeyInput.trim().replace(/^["']|["']$/g, '');
    if (!trimmed) {
      setKeyStatus('idle');
      setKeyErrorMsg('');
      return;
    }

    // Do not fire redundant /api/verify-key requests on initial Settings tab mount
    if (trimmed === lastVerifiedKeyRef.current) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setVerifyingKey(true);
      try {
        const result = await verifyApiKeyServer(trimmed, preferences.primaryModel);
        if (cancelled) return;
        if (result.valid) {
          lastVerifiedKeyRef.current = trimmed;
          setKeyStatus('success');
          setKeyErrorMsg(result.warning || '');
          onUpdatePreferences({ apiKey: trimmed });
          localStorage.setItem('fluent_buddy_api_key', trimmed);
          if (result.models && result.models.length > 0) {
            setAvailableModels(result.models);
          }
        } else {
          setKeyStatus('error');
          setKeyErrorMsg(
            result.error || 'Nieprawidłowy klucz API lub brak dostępu do wybranego modelu Gemini.'
          );
        }
      } catch (err: any) {
        if (cancelled) return;
        setKeyStatus('error');
        setKeyErrorMsg(err.message || 'Błędny klucz API.');
      } finally {
        if (!cancelled) {
          setVerifyingKey(false);
        }
      }
    }, 650);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [apiKeyInput]);

  // Live debounced Groq API key verification ONLY when user modifies the Groq key input
  useEffect(() => {
    const trimmed = groqKeyInput.trim().replace(/^["']|["']$/g, '');
    if (!trimmed) {
      setGroqKeyStatus('idle');
      setGroqKeyErrorMsg('');
      return;
    }

    if (trimmed === lastVerifiedGroqKeyRef.current) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setVerifyingGroqKey(true);
      try {
        const result = await verifyGroqKeyServer(trimmed, preferences.groqModel);
        if (cancelled) return;
        if (result.valid) {
          lastVerifiedGroqKeyRef.current = trimmed;
          setGroqKeyStatus('success');
          setGroqKeyErrorMsg(result.warning || '');
          onUpdatePreferences({ groqApiKey: trimmed });
          localStorage.setItem('fluent_buddy_groq_api_key', trimmed);
          if (result.models && result.models.length > 0) {
            setAvailableGroqModels(result.models);
          }
        } else {
          setGroqKeyStatus('error');
          setGroqKeyErrorMsg(result.error || 'Nieprawidłowy klucz Groq API (powinien zaczynać się od gsk_).');
        }
      } catch (err: any) {
        if (cancelled) return;
        setGroqKeyStatus('error');
        setGroqKeyErrorMsg(err.message || 'Błędny klucz Groq API.');
      } finally {
        if (!cancelled) {
          setVerifyingGroqKey(false);
        }
      }
    }, 650);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [groqKeyInput]);

  const handleSaveGroqKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = groqKeyInput.trim().replace(/^["']|["']$/g, '');
    if (!trimmed) {
      lastVerifiedGroqKeyRef.current = '';
      onUpdatePreferences({ groqApiKey: '' });
      localStorage.removeItem('fluent_buddy_groq_api_key');
      setGroqKeyStatus('idle');
      return;
    }

    setVerifyingGroqKey(true);
    setGroqKeyStatus('idle');
    try {
      const result = await verifyGroqKeyServer(trimmed, preferences.groqModel);
      if (result.valid) {
        lastVerifiedGroqKeyRef.current = trimmed;
        onUpdatePreferences({ groqApiKey: trimmed });
        localStorage.setItem('fluent_buddy_groq_api_key', trimmed);
        setGroqKeyStatus('success');
        setGroqKeyErrorMsg(result.warning || '');
        if (result.models && result.models.length > 0) {
          setAvailableGroqModels(result.models);
        }
        setSavedGroqKey(true);
        setTimeout(() => setSavedGroqKey(false), 2500);
      } else {
        setGroqKeyStatus('error');
        setGroqKeyErrorMsg(result.error || 'Nieprawidłowy klucz Groq API.');
      }
    } catch (err: any) {
      setGroqKeyStatus('error');
      setGroqKeyErrorMsg(err.message || 'Błędny klucz Groq API.');
    } finally {
      setVerifyingGroqKey(false);
    }
  };

  const handleRefreshGroqModels = async () => {
    setRefreshingGroqModels(true);
    setGroqModelsRefreshedMsg('');
    try {
      const models = await fetchAvailableGroqModels(groqKeyInput.trim() || preferences.groqApiKey);
      setAvailableGroqModels(models);
      setGroqModelsRefreshedMsg(`Odświeżono! Modeli Groq: ${models.length}`);
      setTimeout(() => setGroqModelsRefreshedMsg(''), 3500);
    } finally {
      setRefreshingGroqModels(false);
    }
  };

  const [benchmarkReport, setBenchmarkReport] = useState<ModelBenchmarkReport | null>(null);
  const [benchmarkingModels, setBenchmarkingModels] = useState(false);
  const lastBenchmarkAutoRunRef = useRef<string>('');

  const handleRunModelBenchmark = useCallback(
    async (force = false) => {
      if (benchmarkingModels) return;
      setBenchmarkingModels(true);
      try {
        const report = await benchmarkVoiceModels({
          apiKey: apiKeyInput.trim() || preferences.apiKey,
          groqApiKey: groqKeyInput.trim() || preferences.groqApiKey,
          primaryModel: preferences.primaryModel,
          fallbackModel: preferences.fallbackModel,
          groqModel: preferences.groqModel,
          force
        });
        if (report) {
          setBenchmarkReport(report);
        }
      } finally {
        setBenchmarkingModels(false);
      }
    },
    [
      benchmarkingModels,
      apiKeyInput,
      groqKeyInput,
      preferences.apiKey,
      preferences.groqApiKey,
      preferences.primaryModel,
      preferences.fallbackModel,
      preferences.groqModel
    ]
  );

  // Automatically check available models & latencies when Auto Hybrid is active
  useEffect(() => {
    if ((preferences.aiProvider || 'auto') !== 'auto') return;
    if (settingsTab !== 'advanced') return;
    const keySig = `${(preferences.apiKey || '').slice(-6)}|${(preferences.groqApiKey || '').slice(-6)}|auto`;
    if (lastBenchmarkAutoRunRef.current === keySig) return;
    lastBenchmarkAutoRunRef.current = keySig;
    void handleRunModelBenchmark(false);
  }, [preferences.aiProvider, preferences.apiKey, preferences.groqApiKey, settingsTab, handleRunModelBenchmark]);

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim().replace(/^["']|["']$/g, '');
    if (!trimmed) {
      lastVerifiedKeyRef.current = '';
      onUpdatePreferences({ apiKey: '' });
      localStorage.removeItem('fluent_buddy_api_key');
      setKeyStatus('idle');
      return;
    }

    setVerifyingKey(true);
    setKeyStatus('idle');

    try {
      const result = await verifyApiKeyServer(trimmed, preferences.primaryModel);

      if (result.valid) {
        lastVerifiedKeyRef.current = trimmed;
        onUpdatePreferences({ apiKey: trimmed });
        localStorage.setItem('fluent_buddy_api_key', trimmed);
        setKeyStatus('success');
        setKeyErrorMsg(result.warning || '');
        if (result.models && result.models.length > 0) {
          setAvailableModels(result.models);
        }
        setSavedKey(true);
        setTimeout(() => setSavedKey(false), 2500);
      } else {
        setKeyStatus('error');
        setKeyErrorMsg(result.error || 'Nieprawidłowy klucz API lub błąd serwera.');
      }
    } catch (err: any) {
      console.error('API Key verification error:', err);
      setKeyStatus('error');
      setKeyErrorMsg(err.message || 'Błędny klucz API lub błąd połączenia.');
    } finally {
      setVerifyingKey(false);
    }
  };

  const handleRefreshModels = async () => {
    setRefreshingModels(true);
    setModelsRefreshedMsg('');
    try {
      const models = await fetchAvailableModels(apiKeyInput.trim() || preferences.apiKey);
      setAvailableModels(models);
      setModelsRefreshedMsg(`Odświeżono! Dostępnych modeli: ${models.length}`);
      setTimeout(() => setModelsRefreshedMsg(''), 3500);
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleTestVoice = () => {
    if (activeVoiceLangTab === 'pl') {
      const samplePl =
        activePolishPreset?.sampleText ||
        'Cześć! Jestem Twoim polskim lektorem. Będę podpowiadać Ci polskie zwroty w Słuchawkach w kieszeni oraz tłumaczyć zagadnienia w AI Buddy.';
      speakPolishText(
        samplePl,
        preferences.speechRate || 0.98,
        preferences.selectedPolishVoiceURI || '',
        preferences.speechPitch ?? 1.0
      );
      return;
    }
    const sample =
      activePreset?.sampleText ||
      'Hello! I am your AI English speaking coach. How are you enjoying our conversation today?';
    speakText(
      sample,
      preferences.accent,
      preferences.speechRate || 0.95,
      preferences.selectedVoiceURI,
      preferences.speechPitch ?? 1.0
    );
  };

  const handleSelectPreset = (presetId: string, previewNow: boolean = false) => {
    if (presetId.startsWith('preset:pl-')) {
      const plPreset = findPolishPresetById(presetId);
      if (!plPreset) return;
      onUpdatePreferences({
        selectedPolishVoiceURI: plPreset.id
      });
      if (previewNow) {
        speakPolishText(plPreset.sampleText, plPreset.defaultRate, plPreset.id, plPreset.defaultPitch);
      }
      return;
    }
    const preset = findPresetById(presetId);
    if (!preset) return;
    onUpdatePreferences({
      selectedVoiceURI: preset.id,
      speechPitch: preset.defaultPitch,
      speechRate: preset.defaultRate,
      accent: preset.accent
    });
    if (previewNow) {
      speakText(preset.sampleText, preset.accent, preset.defaultRate, preset.id, preset.defaultPitch);
    }
  };

  const handlePreviewPreset = (e: React.MouseEvent, presetId: string) => {
    e.stopPropagation();
    if (presetId.startsWith('preset:pl-')) {
      const plPreset = findPolishPresetById(presetId);
      if (!plPreset) return;
      speakPolishText(plPreset.sampleText, plPreset.defaultRate, plPreset.id, plPreset.defaultPitch);
      return;
    }
    const preset = findPresetById(presetId);
    if (!preset) return;
    speakText(preset.sampleText, preset.accent, preset.defaultRate, preset.id, preset.defaultPitch);
  };

  const handlePreviewSystemVoice = (e: React.MouseEvent, voice: SpeechSynthesisVoice) => {
    e.stopPropagation();
    const isPl =
      (voice.lang || '').toLowerCase().startsWith('pl') ||
      (voice.name || '').toLowerCase().includes('polski') ||
      activeVoiceLangTab === 'pl';
    if (isPl) {
      speakPolishText(
        `Cześć! Mówi ${voice.name.split(' ')[0]}. Zaczynamy wspólny trening angielskich zwrotów?`,
        preferences.speechRate || 0.98,
        voice.voiceURI,
        preferences.speechPitch ?? 1.0
      );
      return;
    }
    speakText(
      `Hi! This is ${voice.name.split(' ')[0]} speaking. Ready to practice English together?`,
      preferences.accent,
      preferences.speechRate || 0.95,
      voice.voiceURI,
      preferences.speechPitch ?? 1.0
    );
  };

  const handleRefreshSystemVoices = () => {
    loadSystemVoices();
    setVoicesRefreshedNote(true);
    setTimeout(() => setVoicesRefreshedNote(false), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{t('settings.title')}</h2>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono">
            v{getEffectiveInstalledVersion()}
          </span>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('settings.subtitle')}
        </p>
        <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
          {lang === 'en'
            ? `Current app version: v${getEffectiveInstalledVersion()} (build ${APP_BUILD_LABEL})`
            : `Aktualna wersja aplikacji: v${getEffectiveInstalledVersion()} (build ${APP_BUILD_LABEL})`}
        </p>
      </div>

      {/* Primary Settings Category Switcher: Basic (Everyday) vs Advanced (Engines, Prompts, Thresholds, APK/OTA) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-2 border-2 border-indigo-500/30 dark:border-indigo-500/40 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSettingsTab('basic')}
            className={`p-3.5 rounded-2xl text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
              settingsTab === 'basic'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <div>
              <div className="text-xs sm:text-sm font-black flex items-center gap-2">
                <span>⚙️</span>
                <span>
                  {lang === 'en' ? '1. Basic Settings (Everyday)' : '1. Ustawienia Podstawowe (Codzienne)'}
                </span>
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  settingsTab === 'basic' ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {lang === 'en'
                  ? 'Level (A1–C2), Examiner Mode, Voice & Speed, AI Buddy, Bottom Bar & Appearance'
                  : 'Poziom (A1–C2), Tryb Egzaminatora, Głos Lektora EN/PL, AI Buddy, Dolny Pasek i Wygląd'}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase shrink-0 ${
                settingsTab === 'basic'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {settingsTab === 'basic' ? (lang === 'en' ? 'ACTIVE' : 'AKTYWNE') : (lang === 'en' ? 'OPEN' : 'WYBIERZ')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsTab('advanced')}
            className={`p-3.5 rounded-2xl text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
              settingsTab === 'advanced'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <div>
              <div className="text-xs sm:text-sm font-black flex items-center gap-2">
                <span>🛠️</span>
                <span>
                  {lang === 'en'
                    ? '2. Advanced Settings (Technical & AI)'
                    : '2. Ustawienia Zaawansowane (Techniczne i AI)'}
                </span>
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  settingsTab === 'advanced' ? 'text-slate-900 font-semibold' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {lang === 'en'
                  ? 'API Keys (Groq/Gemini), AI Models, System Prompts, % Thresholds, Android APK & OTA'
                  : 'Klucze API (Groq/Gemini), Modele AI, Prompty Systemowe, Widełki %, Instalator APK i OTA'}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase shrink-0 ${
                settingsTab === 'advanced'
                  ? 'bg-slate-950 text-amber-300'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {settingsTab === 'advanced' ? (lang === 'en' ? 'ACTIVE' : 'AKTYWNE') : (lang === 'en' ? 'OPEN' : 'WYBIERZ')}
            </span>
          </button>
        </div>
      </div>

      {settingsTab === 'basic' && (
        <>
      {/* Interface Language (PL / EN) Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('settings.uiLangTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('settings.uiLangDesc')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setLang('pl')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  lang === 'pl'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('settings.langPl')}
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('settings.langEn')}
              </button>
            </div>
            {renderCollapseBtn('lang')}
          </div>
        </div>
      </div>

      {/* Bottom Navigation Bar Configurator Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'en'
                  ? 'Bottom Navigation Bar Configuration'
                  : 'Konfiguracja Dolnego Paska Nawigacji'}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                {lang === 'en' ? 'Customize Bar' : 'Co ma być widoczne na pasku'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'en'
                ? 'Choose which tabs and icons are displayed on your bottom navigation bar.'
                : 'Zdecyduj, które zakładki (w tym „Kierowca”) mają być widoczne na dolnym pasku nawigacji.'}
            </p>
          </div>
          {renderCollapseBtn('navbar')}
        </div>

        {!collapsedSections.navbar && (() => {
          const currentAppearance = preferences.appearance || {};
          const resolvedTabs = Array.isArray(currentAppearance.visibleNavTabs) && currentAppearance.visibleNavTabs.length > 0
            ? currentAppearance.visibleNavTabs
            : (['dashboard', 'buddy', 'car', 'scenarios', 'phrasebook', 'analytics', 'settings'] as const);

          const updateAppearancePatch = (patch: Record<string, any>) => {
            onUpdatePreferences({
              appearance: {
                ...currentAppearance,
                carTabMigrated: true,
                ...patch
              }
            });
          };

          const handleToggleBarTab = (tabId: any) => {
            const exists = resolvedTabs.includes(tabId);
            if (exists) {
              if (resolvedTabs.length <= 1) return;
              updateAppearancePatch({
                visibleNavTabs: resolvedTabs.filter(t => t !== tabId),
                ...(tabId === 'car' ? { showCarModeCard: false } : {})
              });
            } else {
              const orderedAll = [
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
              const nextSet = new Set([...resolvedTabs, tabId]);
              updateAppearancePatch({
                visibleNavTabs: orderedAll.filter(t => nextSet.has(t as any)),
                ...(tabId === 'car' ? { showCarModeCard: true } : {})
              });
            }
          };

          const allBarItems = [
            { id: 'dashboard', emoji: '🏠', labelPl: 'Start (Ekran główny)', labelEn: 'Home (Dashboard)' },
            { id: 'buddy', emoji: '🎙️', labelPl: 'AI Buddy (Rozmowa)', labelEn: 'AI Buddy (Voice Chat)' },
            { id: 'car', emoji: '🚗', labelPl: 'Kierowca (Tryb Samochodowy)', labelEn: 'Driver (Car Mode)' },
            { id: 'scenarios', emoji: '🧭', labelPl: 'Scenariusze', labelEn: 'Scenarios' },
            { id: 'phrasebook', emoji: '🔖', labelPl: 'Zwroty (Fiszki)', labelEn: 'Phrasebook' },
            { id: 'practice', emoji: '🎯', labelPl: 'Trening Dzienny', labelEn: 'Daily Practice' },
            { id: 'custom', emoji: '✨', labelPl: 'Tematy AI', labelEn: 'AI Topics' },
            { id: 'analytics', emoji: '📊', labelPl: 'Raporty i Postępy', labelEn: 'Reports & Analytics' },
            { id: 'settings', emoji: '⚙️', labelPl: 'Ustawienia', labelEn: 'Settings' }
          ];

          return (
            <div className="space-y-4 pt-1">
              {/* Choose What Appears on the Bottom Navigation Bar */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                      {lang === 'en'
                        ? 'Select Which Icons Appear on the Bottom Navigation Bar:'
                        : 'Wybierz, co ma być widoczne na dolnym pasku nawigacji:'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'en'
                        ? `Currently showing ${resolvedTabs.length} of 9 tabs on the bottom bar. Click any tile to show or hide it.`
                        : `Aktualnie na dolnym pasku wyświetla się ${resolvedTabs.length} z 9 zakładek. Kliknij wybrany kafelek, aby włączyć lub ukryć go na pasku.`}
                    </div>
                  </div>

                  {/* Quick Bar Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateAppearancePatch({
                          visibleNavTabs: [
                            'dashboard',
                            'buddy',
                            'car',
                            'scenarios',
                            'phrasebook',
                            'practice',
                            'custom',
                            'analytics',
                            'settings'
                          ]
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-[11px] font-bold hover:bg-teal-100 cursor-pointer"
                    >
                      {lang === 'en' ? 'Show All (9)' : 'Wszystkie (9)'}
                    </button>
                  </div>
                </div>

                {/* Grid of all 9 Bar Items */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {allBarItems.map(item => {
                    const isVisible = resolvedTabs.includes(item.id as any);
                    const isLast = isVisible && resolvedTabs.length <= 1;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleToggleBarTab(item.id)}
                        title={
                          isLast
                            ? lang === 'en'
                              ? 'At least 1 tab must remain visible'
                              : 'Co najmniej 1 zakładka musi pozostać widoczna'
                            : undefined
                        }
                        className={`p-3 rounded-xl border-2 text-left text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          isVisible
                            ? 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-200 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span className="text-base">{item.emoji}</span>
                          <span className="truncate">{lang === 'en' ? item.labelEn : item.labelPl}</span>
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 ${
                            isVisible
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {isVisible
                            ? lang === 'en'
                              ? 'On Bar ✓'
                              : 'Na pasku ✓'
                            : lang === 'en'
                            ? 'Hidden'
                            : 'Ukryte'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Bar Labels & Size Quick Controls */}
                <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {lang === 'en' ? 'Bar Height:' : 'Wysokość paska:'}
                    </span>
                    {(
                      [
                        { id: 'small', label: 'Mały' },
                        { id: 'compact', label: 'Kompaktowy' },
                        { id: 'normal', label: 'Standardowy' },
                        { id: 'large', label: 'Duży' }
                      ] as const
                    ).map(sz => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => updateAppearancePatch({ menuSize: sz.id })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          (currentAppearance.menuSize || 'normal') === sz.id
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateAppearancePatch({
                        showMenuLabels: currentAppearance.showMenuLabels === false ? true : false
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      currentAppearance.showMenuLabels !== false
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-700 dark:text-indigo-300'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {currentAppearance.showMenuLabels !== false
                      ? lang === 'en'
                        ? 'Icon Labels: ON ✓'
                        : 'Podpisy pod ikonami: WŁ. ✓'
                      : lang === 'en'
                      ? 'Icon Labels: OFF (Icons only)'
                      : 'Podpisy pod ikonami: WYŁ. (Tylko ikony)'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
        </>
      )}

      {settingsTab === 'advanced' && (
        <>
      {/* 1-Click App Update & GitHub OTA Sync Tile */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center justify-between px-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <span>🔄</span>
            <span>{lang === 'en' ? 'Category: App Update & OTA Sync' : 'Kategoria: Aktualizacja Aplikacji'}</span>
          </span>
          {renderCollapseBtn('update')}
        </div>
        {!collapsedSections.update && <AppUpdateCard />}
      </div>

      {/* Samsung Galaxy S22 / Android Installation & APK Pack Tile */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center justify-between px-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <span>📱</span>
            <span>{lang === 'en' ? 'Category: Android Installation' : 'Kategoria: Instalacja Android'}</span>
          </span>
          {renderCollapseBtn('s22')}
        </div>
        {!collapsedSections.s22 && <AndroidS22InstallCard />}
      </div>
        </>
      )}

      {settingsTab === 'basic' && (
        <>
      {/* Appearance, Theme Skins, Fonts, Buttons, Colors & Module Visibility Tile */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center justify-between px-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <span>🎨</span>
            <span>{lang === 'en' ? 'Category: Appearance & Layout' : 'Kategoria: Wygląd i Układ aplikacji'}</span>
          </span>
          {renderCollapseBtn('appearance')}
        </div>
        {!collapsedSections.appearance && (
          <AppearanceSettingsCard
            preferences={preferences}
            onUpdatePreferences={onUpdatePreferences}
          />
        )}
      </div>

      {/* Buddy Settings Panel (CEFR, Correction Mode, Gentle Word Recovery, Memory, Language Analysis) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center justify-between px-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <span>🤖</span>
            <span>{lang === 'en' ? 'Category: AI Buddy & Conversation Settings' : 'Kategoria: Rozmowa i AI Buddy'}</span>
          </span>
          {renderCollapseBtn('buddy')}
        </div>
        {!collapsedSections.buddy && (
          <BuddySettingsPanel
            settings={buddySettings}
            onChange={onUpdateBuddySettings}
            onReset={onResetBuddySettings}
            memory={buddyMemory}
            onClearMemory={onClearBuddyMemory}
            onAddInterest={onAddInterest}
            onRemoveInterest={onRemoveInterest}
            onExportBackup={onExportBackup}
            onImportBackup={onImportBackup}
          />
        )}
      </div>
        </>
      )}

      {settingsTab === 'advanced' && (
        <>
      {/* Pillar 1: Groq LPU "Voice Turbo" & Hybrid Gemini <-> Groq Failover Engine */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Silnik Rozmowy Voice: Groq LPU Turbo & Hybryda Gemini
              </h3>
              <p className="text-xs text-slate-500">
                Wklej darmowy klucz Groq API (console.groq.com), aby odblokować ultraszybkie rozpoznawanie mowy Whisper-Large-v3-Turbo (&lt;250 ms) i odpowiedzi głosowe Llama 3.3 70B (~500 tokenów/s) bez błędów 429 Quota.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleRefreshGroqModels}
              disabled={refreshingGroqModels}
              className="px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 hover:bg-amber-100 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingGroqModels ? 'animate-spin' : ''}`} />
              <span>{refreshingGroqModels ? 'Odświeżanie...' : 'Odśwież modele Groq'}</span>
            </button>
            {renderCollapseBtn('groq')}
          </div>
        </div>

        {!collapsedSections.groq && (
          <div className="space-y-6 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">

        {/* AI Provider Selector: Auto Hybrid / Groq LPU / Google Gemini */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
            Aktywny Silnik Rozmowy i Transkrypcji Głosowej (AI Provider)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'auto' as AIProvider,
                  title: '🔄 Auto Hybrid (Zalecany)',
                  sub: 'Groq LPU Turbo (gdy podano klucz) + automatyczny failover do Gemini'
                },
                {
                  id: 'groq' as AIProvider,
                  title: '⚡ Groq LPU (Voice Turbo)',
                  sub: 'Whisper-v3-Turbo STT + Llama 3.3 70B (ultraniska latencja <0.4s)'
                },
                {
                  id: 'gemini' as AIProvider,
                  title: '✨ Google Gemini',
                  sub: 'Gemini Primary + Fallback (+ zapasowy failover do Groq przy 429)'
                }
              ]
            ).map(opt => {
              const isSelected = (preferences.aiProvider || 'auto') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ aiProvider: opt.id })}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Automatic Model Latency Benchmark Panel (Auto Hybrid) */}
          <div className="mt-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-emerald-500" />
                  <span>
                    {(preferences.aiProvider || 'auto') === 'auto'
                      ? 'Auto Hybrid — automatyczny wybór najszybszego modelu'
                      : 'Pomiar czasu odpowiedzi dostępnych modeli'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {(preferences.aiProvider || 'auto') === 'auto'
                    ? 'Aplikacja automatycznie testuje skonfigurowane modele Gemini i Groq oraz kieruje rozmowy głosowe do najszybszego działającego modelu (odświeżanie co 10 min).'
                    : 'Możesz ręcznie sprawdzić opóźnienia modeli. Automatyczne przełączanie na najszybszy model działa w trybie Auto Hybrid.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRunModelBenchmark(true)}
                disabled={benchmarkingModels}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${benchmarkingModels ? 'animate-spin' : ''}`} />
                <span>{benchmarkingModels ? 'Sprawdzam...' : 'Sprawdź szybkość modeli'}</span>
              </button>
            </div>

            {benchmarkReport && benchmarkReport.results.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {benchmarkReport.fastestOverall && (
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 rounded-xl px-3 py-1.5 flex items-center justify-between gap-2">
                    <span>
                      Wybrany najszybszy model:{' '}
                      <strong className="font-mono">
                        {benchmarkReport.fastestOverall.provider === 'groq' ? 'Groq' : 'Gemini'} ·{' '}
                        {benchmarkReport.fastestOverall.model}
                      </strong>
                    </span>
                    <span className="font-mono font-bold tabular-nums shrink-0">
                      {benchmarkReport.fastestOverall.latencyMs} ms
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {benchmarkReport.results.map(item => {
                    const isFastest =
                      benchmarkReport.fastestOverall?.provider === item.provider &&
                      benchmarkReport.fastestOverall?.model === item.model &&
                      item.status === 'ok';
                    return (
                      <div
                        key={`${item.provider}:${item.model}`}
                        className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-[11px] ${
                          isFastest
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                            : item.status === 'ok'
                            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                            : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60 opacity-80'
                        }`}
                      >
                        <div className="min-w-0 truncate flex items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                            {item.provider}
                          </span>
                          <span className="font-mono truncate text-slate-800 dark:text-slate-200">
                            {item.model}
                          </span>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            isFastest
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : item.status === 'ok'
                              ? 'text-slate-700 dark:text-slate-300'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                          title={item.error || undefined}
                        >
                          {item.status === 'ok' && item.latencyMs !== null
                            ? `${item.latencyMs} ms${isFastest ? ' ★' : ''}`
                            : item.status === 'rate_limited'
                            ? '429'
                            : item.status === 'timeout'
                            ? 'Timeout'
                            : 'Błąd'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Groq API Key Form */}
        <form onSubmit={handleSaveGroqKey} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-500 block">
              Darmowy Klucz Groq API (gsk_... — weryfikacja na żywo)
            </label>
            <div className="relative">
              <input
                type="password"
                value={groqKeyInput}
                onChange={e => setGroqKeyInput(e.target.value)}
                placeholder="Wklej swój darmowy klucz gsk_..."
                className={`w-full px-4 py-3.5 rounded-xl text-sm outline-none font-mono border-2 transition-all ${
                  groqKeyStatus === 'success'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-4 ring-emerald-500/15'
                    : groqKeyStatus === 'error'
                    ? 'border-rose-500 bg-rose-50/60 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 ring-4 ring-rose-500/15'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-indigo-600'
                }`}
              />
              {verifyingGroqKey && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                </div>
              )}
            </div>

            {groqKeyStatus === 'success' && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2 animate-in fade-in">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  Klucz Groq API zweryfikowany! Aktywny silnik STT: whisper-large-v3-turbo + LPU Chat.
                </span>
              </div>
            )}
            {groqKeyStatus === 'error' && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Błędny klucz Groq API: {groqKeyErrorMsg}</span>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Cpu className="w-4 h-4 text-amber-600" />
                <span>Model konwersacyjny Groq LPU & Transkrypcja Głosowa</span>
              </div>
              {groqModelsRefreshedMsg && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {groqModelsRefreshedMsg}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1.5">
                  Model czatu Groq LPU (Chat Model)
                </label>
                <select
                  value={preferences.groqModel || 'llama-3.3-70b-versatile'}
                  onChange={e => onUpdatePreferences({ groqModel: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600 font-mono"
                >
                  {availableGroqModels.map(modelId => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1.5">
                  Model rozpoznawania mowy Groq STT (EN + PL)
                </label>
                <div className="w-full px-4 py-3 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-700 dark:text-slate-200 font-mono flex items-center justify-between">
                  <span>whisper-large-v3-turbo</span>
                  <span className="text-[10px] font-sans font-bold text-emerald-600 dark:text-emerald-400">
                    AUTO (&lt;250ms)
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-slate-400">
              Klucz Groq jest zapisywany wyłącznie w Twojej przeglądarce (pomijany w eksporcie JSON).
            </span>
            <button
              type="submit"
              disabled={verifyingGroqKey}
              className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                savedGroqKey
                  ? 'bg-emerald-500 text-white'
                  : 'bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white shadow-sm'
              }`}
            >
              {verifyingGroqKey ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Weryfikacja...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{savedGroqKey ? 'Zapisano klucz Groq!' : 'Zapisz klucz Groq'}</span>
                </>
              )}
            </button>
          </div>
        </form>
          </div>
        )}
      </div>

      {/* API Key BYOK + Gemini Primary & Fallback Model Selector Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 flex items-center justify-center">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Klucz Google Gemini API & Wybór Modeli
              </h3>
              <p className="text-xs text-slate-500">
                Wpisz klucz API — pole podświetli się na zielono, gdy klucz jest poprawny, lub na czerwono, gdy jest błędny.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleRefreshModels}
              disabled={refreshingModels}
              className="px-4 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingModels ? 'animate-spin' : ''}`} />
              <span>{refreshingModels ? 'Odświeżanie...' : 'Odśwież listę dostępnych modeli'}</span>
            </button>
            {renderCollapseBtn('gemini')}
          </div>
        </div>

        {!collapsedSections.gemini && (
          <div className="space-y-6 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">

        <form onSubmit={handleSaveKey} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-500 block">
              Klucz API Gemini (weryfikacja na żywo podczas wpisywania)
            </label>
            <div className="relative">
              <input
                type="password"
                value={apiKeyInput}
                onChange={e => setApiKeyInput(e.target.value)}
                placeholder="Wklej swój klucz AIzaSy..."
                className={`w-full px-4 py-3.5 rounded-xl text-sm outline-none font-mono border-2 transition-all ${
                  keyStatus === 'success'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-4 ring-emerald-500/15'
                    : keyStatus === 'error'
                    ? 'border-rose-500 bg-rose-50/60 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 ring-4 ring-rose-500/15'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-indigo-600'
                }`}
              />
              {verifyingKey && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                </div>
              )}
            </div>

            {/* Live Green / Red Verification Status Banner */}
            {keyStatus === 'success' && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2 animate-in fade-in">
                <Check className="w-4 h-4 shrink-0" />
                <span>Weryfikacja poprawna! Klucz API pasuje i działa prawidłowo.</span>
              </div>
            )}
            {keyStatus === 'error' && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Błędny klucz API: {keyErrorMsg}</span>
              </div>
            )}
          </div>

          {/* Primary & Fallback Gemini Model Selectors */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Cpu className="w-4 h-4 text-indigo-600" />
                <span>Konfiguracja Modeli Gemini (Podstawowy + Zapasowy)</span>
              </div>
              {modelsRefreshedMsg && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 animate-in fade-in">
                  {modelsRefreshedMsg}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1.5">
                  Podstawowy model Gemini (Primary Model)
                </label>
                <select
                  value={preferences.primaryModel || 'gemini-3.5-flash-lite'}
                  onChange={e => onUpdatePreferences({ primaryModel: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600 font-mono"
                >
                  {availableModels.map(modelId => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1.5">
                  Model zapasowy Gemini (Fallback Model)
                </label>
                <select
                  value={preferences.fallbackModel || 'gemini-3.1-flash-lite'}
                  onChange={e => onUpdatePreferences({ fallbackModel: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600 font-mono"
                >
                  {availableModels.map(modelId => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Gdy podstawowy model ({preferences.primaryModel || 'gemini-3.5-flash-lite'}) przekroczy limit lub będzie chwilowo niedostępny, serwer automatycznie przełączy zapytanie na model zapasowy ({preferences.fallbackModel || 'gemini-3.1-flash-lite'}).
            </p>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-slate-400">Klucz jest bezpiecznie przechowywany lokalnie.</span>
            <button
              type="submit"
              disabled={verifyingKey}
              className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                savedKey
                  ? 'bg-emerald-500 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white shadow-sm'
              }`}
            >
              {verifyingKey ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Weryfikacja klucza...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{savedKey ? 'Zapisano!' : 'Save API Key'}</span>
                </>
              )}
            </button>
          </div>
        </form>
          </div>
        )}
      </div>
        </>
      )}

      {settingsTab === 'basic' && (
      /* Voice Selection & Speed Settings */
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Głos i Prędkość Lektora AI (Lektor EN &amp; Lektor PL)</h3>
              <p className="text-xs text-slate-500">
                Przełączaj między Lektorem EN i Lektorem PL — wybierz gotowy profil lub głos systemowy ({englishVoicesCount} EN / {polishVoicesCount} PL / {allSystemVoices.length} wszystkich).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleRefreshSystemVoices}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Odśwież listę głosów systemowych"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{voicesRefreshedNote ? 'Odświeżono!' : 'Odśwież'}</span>
            </button>
            <button
              type="button"
              onClick={handleTestVoice}
              className="px-4 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs font-semibold hover:bg-indigo-100 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{activeVoiceLangTab === 'pl' ? 'Testuj Lektora PL' : 'Testuj Lektora EN'}</span>
            </button>
            <button
              type="button"
              onClick={stopSpeaking}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
              title="Zatrzymaj odtwarzanie"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
            {renderCollapseBtn('voice')}
          </div>
        </div>

        {!collapsedSections.voice && (
          <div className="space-y-6 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">

        {/* Prominent Switcher: Lektor EN vs Lektor PL */}
        <div className="grid grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => {
              setActiveVoiceLangTab('en');
              setVoiceRegionFilter('ALL_EN');
            }}
            className={`py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeVoiceLangTab === 'en'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
            }`}
          >
            <span>🇬🇧 Lektor EN (Angielski)</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeVoiceLangTab === 'en'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
            }`}>
              {activePreset ? activePreset.name : 'Auto EN'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveVoiceLangTab('pl');
              setVoiceRegionFilter('PL');
            }}
            className={`py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeVoiceLangTab === 'pl'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-500/20'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
            }`}
          >
            <span>🇵🇱 Lektor PL (Polski)</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeVoiceLangTab === 'pl'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
            }`}>
              {activePolishPreset ? activePolishPreset.name.split(' ')[0] : 'Auto PL'}
            </span>
          </button>
        </div>

        {/* Currently Active Voice Summary (EN or PL) */}
        {activeVoiceLangTab === 'en' ? (
          <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 flex-wrap">
              <span className="font-bold text-indigo-700 dark:text-indigo-300">🇬🇧 Aktywny Lektor EN:</span>
              <span className="font-semibold">
                {activePreset
                  ? `${activePreset.name} (${activePreset.regionLabel})`
                  : preferences.selectedVoiceURI && !preferences.selectedVoiceURI.startsWith('gemini:')
                  ? activeResolvedVoice.voice?.name || preferences.selectedVoiceURI
                  : 'Automatyczny (Auto EN)'}
              </span>
              {activeResolvedVoice.voice && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  → silnik: {activeResolvedVoice.voice.name} ({activeResolvedVoice.voice.lang})
                </span>
              )}
            </div>
            {preferences.selectedVoiceURI && (
              <button
                type="button"
                onClick={() => onUpdatePreferences({ selectedVoiceURI: '', speechPitch: 1.0 })}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Przywróć Auto EN
              </button>
            )}
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 flex-wrap">
              <span className="font-bold text-rose-700 dark:text-rose-300">🇵🇱 Aktywny Lektor PL:</span>
              <span className="font-semibold">
                {activePolishPreset
                  ? `${activePolishPreset.name} (${activePolishPreset.regionLabel})`
                  : preferences.selectedPolishVoiceURI
                  ? activeResolvedPolishVoice.voice?.name || preferences.selectedPolishVoiceURI
                  : 'Automatyczny (Auto PL)'}
              </span>
              {activeResolvedPolishVoice.voice && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  → silnik: {activeResolvedPolishVoice.voice.name} ({activeResolvedPolishVoice.voice.lang})
                </span>
              )}
            </div>
            {preferences.selectedPolishVoiceURI && (
              <button
                type="button"
                onClick={() => onUpdatePreferences({ selectedPolishVoiceURI: '' })}
                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Przywróć Auto PL
              </button>
            )}
          </div>
        )}

        {/* 1. Curated System Voice Profiles (EN or PL depending on activeVoiceLangTab) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {activeVoiceLangTab === 'pl'
                ? 'Gotowe profile Lektora PL (6 polskich głosów do Słuchawek w kieszeni i wyjaśnień)'
                : 'Gotowe profile Lektora EN (10 stylów US / UK / AU / IE)'}
            </label>
            <span className="text-[11px] text-slate-400">Kliknij kartę, aby wybrać, lub ▶ aby odsłuchać</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-2.5">
            {(activeVoiceLangTab === 'pl' ? POLISH_VOICE_PRESETS : SYSTEM_VOICE_PRESETS).map(preset => {
              const isSelected =
                activeVoiceLangTab === 'pl'
                  ? preferences.selectedPolishVoiceURI === preset.id
                  : preferences.selectedVoiceURI === preset.id;
              return (
                <div
                  key={preset.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectPreset(preset.id, true)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectPreset(preset.id, true);
                    }
                  }}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start justify-between gap-2.5 ${
                    isSelected
                      ? activeVoiceLangTab === 'pl'
                        ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/50 ring-2 ring-rose-500/15'
                        : 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 bg-slate-50/50 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {preset.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                        {preset.region}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          preset.gender === 'female'
                            ? 'bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300'
                            : 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {preset.gender === 'female' ? 'Kobiecy' : 'Męski'}
                      </span>
                      <span className={`text-[10px] font-medium ${
                        activeVoiceLangTab === 'pl'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-indigo-600 dark:text-indigo-400'
                      }`}>
                        {preset.styleTag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {preset.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={e => handlePreviewPreset(e, preset.id)}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      isSelected
                        ? activeVoiceLangTab === 'pl'
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50'
                    }`}
                    title={`Odsłuchaj próbkę: ${preset.name}`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Full Device System Voices Explorer */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {activeVoiceLangTab === 'pl'
                ? `Głosy systemowe PL zainstalowane na tym urządzeniu (${filteredSystemVoices.length})`
                : `Głosy systemowe EN zainstalowane na tym urządzeniu (${filteredSystemVoices.length})`}
            </label>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={voiceSearch}
                onChange={e => setVoiceSearch(e.target.value)}
                placeholder={activeVoiceLangTab === 'pl' ? 'Szukaj (np. Zofia, Marek, Google)...' : 'Szukaj (np. Google, Aria, Daniel)...'}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          {/* Region & Gender/Quality Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeVoiceLangTab === 'pl' ? (
              (
                [
                  { id: 'PL', label: '🇵🇱 Tylko Polskie (pl-PL)' },
                  { id: 'ALL_LANGS', label: 'Wszystkie języki systemu' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVoiceRegionFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    voiceRegionFilter === tab.id || (tab.id === 'PL' && voiceRegionFilter !== 'ALL_LANGS')
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))
            ) : (
              (
                [
                  { id: 'ALL_EN', label: 'Wszystkie EN' },
                  { id: 'US', label: 'US' },
                  { id: 'UK', label: 'UK' },
                  { id: 'AU', label: 'AU' },
                  { id: 'IE', label: 'IE' },
                  { id: 'CA', label: 'CA' },
                  { id: 'IN', label: 'IN' },
                  { id: 'ALL_LANGS', label: 'Wszystkie języki systemu' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVoiceRegionFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    voiceRegionFilter === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))
            )}

            <span className="mx-1 text-slate-300 dark:text-slate-700">|</span>

            {(
              [
                { id: 'all', label: 'Każda płeć' },
                { id: 'female', label: 'Kobiece' },
                { id: 'male', label: 'Męskie' },
                { id: 'hd', label: 'Natural / HD' }
              ] as const
            ).map(g => (
              <button
                key={g.id}
                type="button"
                onClick={() => setVoiceGenderFilter(g.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  voiceGenderFilter === g.id
                    ? 'bg-purple-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          {/* Scrollable System Voices List */}
          <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 bg-slate-50/40 dark:bg-slate-950/30">
            {filteredSystemVoices.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                {activeVoiceLangTab === 'pl'
                  ? 'Brak głosów polskich dla wybranych filtrów. Wybierz jeden z 6 gotowych profili Lektora PL powyżej lub kliknij „Wszystkie języki systemu”.'
                  : 'Brak głosów systemowych dla wybranych filtrów. Kliknij „Wszystkie EN” lub „Odśwież”.'}
              </div>
            ) : (
              filteredSystemVoices.map(({ voice, regionLabel, gender, isNaturalHD }) => {
                const isSelected =
                  activeVoiceLangTab === 'pl'
                    ? preferences.selectedPolishVoiceURI === voice.voiceURI
                    : preferences.selectedVoiceURI === voice.voiceURI;
                return (
                  <div
                    key={`${voice.voiceURI}-${voice.lang}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (activeVoiceLangTab === 'pl') {
                        onUpdatePreferences({
                          selectedPolishVoiceURI: voice.voiceURI
                        });
                        return;
                      }
                      const nextAccent: AccentType = voice.lang.toLowerCase().includes('gb')
                        ? 'british'
                        : preferences.accent;
                      onUpdatePreferences({
                        selectedVoiceURI: voice.voiceURI,
                        accent: nextAccent
                      });
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (activeVoiceLangTab === 'pl') {
                          onUpdatePreferences({ selectedPolishVoiceURI: voice.voiceURI });
                        } else {
                          onUpdatePreferences({ selectedVoiceURI: voice.voiceURI });
                        }
                      }
                    }}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? activeVoiceLangTab === 'pl'
                          ? 'bg-rose-50/90 dark:bg-rose-950/50'
                          : 'bg-indigo-50/90 dark:bg-indigo-950/50'
                        : 'hover:bg-white dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2 flex-wrap">
                      {isSelected && (
                        <Check className={`w-3.5 h-3.5 shrink-0 ${
                          activeVoiceLangTab === 'pl' ? 'text-rose-600' : 'text-indigo-600'
                        }`} />
                      )}
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {voice.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                        {voice.lang}
                      </span>
                      <span className="text-[10px] text-slate-400 hidden sm:inline">{regionLabel}</span>
                      {isNaturalHD && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          HD / Natural
                        </span>
                      )}
                      {gender !== 'neutral' && (
                        <span className="text-[10px] text-slate-400">
                          {gender === 'female' ? 'Kobiecy' : 'Męski'}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={e => handlePreviewSystemVoice(e, voice)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Odsłuchaj</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 3. Speech Speed & Voice Pitch Controls */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            {(() => {
              const currentRate = Math.min(
                1.3,
                Math.max(0.7, Math.round(((preferences.speechRate || 0.95) * 20)) / 20)
              );
              return (
                <>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Prędkość wypowiedzi AI (Speech Speed)
                    </label>
                    <span className="text-xs font-bold font-mono text-indigo-600 dark:text-indigo-400">
                      {lang === 'en'
                        ? `${currentRate.toFixed(2)}x`
                        : `${currentRate.toFixed(2).replace('.', ',')}x`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {lang === 'en' ? '0.70x' : '0,70x'}
                    </span>
                    <input
                      type="range"
                      min={0.7}
                      max={1.3}
                      step={0.05}
                      value={currentRate}
                      onChange={e => {
                        const next = Math.min(
                          1.3,
                          Math.max(0.7, Math.round(parseFloat(e.target.value) * 20) / 20)
                        );
                        if (!Number.isNaN(next)) {
                          onUpdatePreferences({ speechRate: next });
                        }
                      }}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {lang === 'en' ? '1.30x' : '1,30x'}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[0.7, 0.85, 0.95, 1.0, 1.15, 1.3].map(rate => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => onUpdatePreferences({ speechRate: rate })}
                        className={`py-2 rounded-xl text-[11px] font-semibold border transition-all cursor-pointer ${
                          Math.abs(currentRate - rate) < 0.01
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                        }`}
                      >
                        {lang === 'en'
                          ? `${rate.toFixed(2)}x`
                          : `${rate.toFixed(2).replace('.', ',')}x`}
                      </button>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Barwa / Ton głosu (Voice Pitch)
              </label>
              <span className="text-xs font-bold font-mono text-purple-600 dark:text-purple-400">
                {(preferences.speechPitch ?? 1.0).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.25}
              step={0.05}
              value={preferences.speechPitch ?? 1.0}
              onChange={e => onUpdatePreferences({ speechPitch: parseFloat(e.target.value) })}
              className="w-full accent-purple-600 cursor-pointer"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { val: 0.85, label: 'Głęboki' },
                { val: 0.95, label: 'Niższy' },
                { val: 1.0, label: 'Naturalny' },
                { val: 1.12, label: 'Wyższy' }
              ].map(p => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => onUpdatePreferences({ speechPitch: p.val })}
                  className={`py-2 rounded-xl text-[11px] font-semibold border transition-all ${
                    Math.abs((preferences.speechPitch ?? 1.0) - p.val) < 0.02
                      ? 'border-purple-600 bg-purple-600 text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-purple-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4. Silence Timeout Slider (1.0s – 6.0s, step 0.2s) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {(() => {
            const silenceVal = Math.min(
              6,
              Math.max(1, Math.round((preferences.silenceTimeoutSeconds ?? 3) * 10) / 10)
            );
            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Czas ciszy przed odpowiedzią AI (Hands-Free / Silence Timeout)
                  </label>
                  <span className="px-2.5 py-1 rounded-xl bg-indigo-600 text-white text-xs font-bold tabular-nums shadow-xs">
                    {silenceVal.toFixed(1).replace('.', ',')} s
                  </span>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">1,0s</span>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={0.2}
                    value={silenceVal}
                    onChange={e => {
                      const nextVal = Math.min(
                        6,
                        Math.max(1, Math.round(parseFloat(e.target.value) * 10) / 10)
                      );
                      if (!Number.isNaN(nextVal)) {
                        onUpdatePreferences({ silenceTimeoutSeconds: nextVal });
                      }
                    }}
                    className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-indigo-600"
                  />
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">6,0s</span>
                </div>

                <div className="flex justify-between text-[11px] text-slate-400 px-1">
                  <span>Szybsza odpowiedź</span>
                  <span>Zakres: 1s – 6s · co 0,2s</span>
                  <span>Więcej czasu na namysł</span>
                </div>
              </>
            );
          })()}
        </div>
          </div>
        )}
      </div>
      )}

      {settingsTab === 'advanced' && (
      /* Custom Prompt for AI Buddy Card */
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Osobowość & Prompt dla AI Buddy ({preferences.personality})
              </h3>
              <p className="text-xs text-slate-500">
                Wybierz styl Buddy'ego (np. Friendly) lub zaznacz okienko poniżej, aby edytować i nadpisać jego prompt.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0 flex-wrap">
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                preferences.useCustomPrompt && (preferences.customPrompt || '').trim().length > 0
                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {preferences.useCustomPrompt && (preferences.customPrompt || '').trim().length > 0
                ? 'Aktywny: Własny Prompt'
                : `Aktywny: AI Buddy (${preferences.personality})`}
            </span>
            {renderCollapseBtn('prompt')}
          </div>
        </div>

        {!collapsedSections.prompt && (
          <div className="space-y-5 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">

        {/* Quick Personality Selector & Per-Profile Editor inside Prompt Card */}
        <div>
          <label className="text-xs font-medium text-slate-500 block mb-2">
            Wybierz profil osobowości AI Buddy lub kliknij ikonę ołówka, aby edytować prompt i ustawienia dowolnego profilu:
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {(
              ['friendly', 'native', 'patient', 'business', 'simplyWords', 'funny'] as AIPersonality[]
            ).map(profileId => {
              const eff = getEffectivePersonalityProfile(
                profileId,
                preferences.personalityProfiles,
                lang
              );
              const isSelected = preferences.personality === profileId;
              const isEditing = editingProfileId === profileId;
              return (
                <div
                  key={profileId}
                  className={`p-3 rounded-xl border text-xs transition-all flex items-start justify-between gap-2 ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfileId(profileId);
                      onUpdatePreferences({
                        personality: profileId,
                        useCustomPrompt: false,
                        speechRate: eff.speechRate,
                        correctionIntensity: eff.correctionIntensity
                      });
                    }}
                    className="text-left flex-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>{eff.label}</span>
                      {eff.isCustomized && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 font-bold">
                          Edytowany
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 font-normal mt-0.5">{eff.description}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingProfileId(profileId)}
                    title="Edytuj ten profil osobowości"
                    className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                      isEditing
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Per-Profile Prompt & Settings Editor */}
          {(() => {
            const editProfile = getEffectivePersonalityProfile(
              editingProfileId,
              preferences.personalityProfiles,
              lang
            );
            return (
              <div className="mt-3 p-4 rounded-2xl bg-indigo-50/40 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-1.5">
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edycja profilu: {editProfile.label} ({editingProfileId})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {editProfile.isCustomized && (
                      <button
                        type="button"
                        onClick={() => handleResetPersonalityProfile(editingProfileId)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Przywróć domyślny profil</span>
                      </button>
                    )}
                    {preferences.personality !== editingProfileId && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePreferences({
                            personality: editingProfileId,
                            useCustomPrompt: false,
                            speechRate: editProfile.speechRate,
                            correctionIntensity: editProfile.correctionIntensity
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Ustaw jako aktywny
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Nazwa profilu:
                    </label>
                    <input
                      type="text"
                      value={editProfile.label}
                      onChange={e =>
                        handleUpdatePersonalityProfile(editingProfileId, {
                          label: e.target.value
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Opis profilu:
                    </label>
                    <input
                      type="text"
                      value={editProfile.description}
                      onChange={e =>
                        handleUpdatePersonalityProfile(editingProfileId, {
                          description: e.target.value
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Prompt systemowy dla profilu "{editProfile.label}" (zapisywany automatycznie dla tej osobowości):
                  </label>
                  <textarea
                    rows={4}
                    value={editProfile.prompt}
                    onChange={e =>
                      handleUpdatePersonalityProfile(editingProfileId, {
                        prompt: e.target.value
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {lang === 'en'
                          ? 'Default speaker speed for profile:'
                          : 'Domyślna prędkość lektora dla profilu:'}
                      </label>
                      <span className="text-xs font-bold font-mono text-indigo-600 dark:text-indigo-400">
                        {lang === 'en'
                          ? `${editProfile.speechRate.toFixed(2)}x`
                          : `${editProfile.speechRate.toFixed(2).replace('.', ',')}x`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                        {lang === 'en' ? '0.70x' : '0,70x'}
                      </span>
                      <input
                        type="range"
                        min={0.7}
                        max={1.3}
                        step={0.05}
                        value={Math.min(1.3, Math.max(0.7, editProfile.speechRate))}
                        onChange={e => {
                          const next = Math.min(
                            1.3,
                            Math.max(0.7, Math.round(parseFloat(e.target.value) * 20) / 20)
                          );
                          if (!Number.isNaN(next)) {
                            handleUpdatePersonalityProfile(editingProfileId, {
                              speechRate: next
                            });
                            if (preferences.personality === editingProfileId) {
                              onUpdatePreferences({ speechRate: next });
                            }
                          }
                        }}
                        className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-indigo-600"
                      />
                      <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                        {lang === 'en' ? '1.30x' : '1,30x'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[0.7, 0.85, 0.95, 1.1, 1.3].map(rate => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => {
                            handleUpdatePersonalityProfile(editingProfileId, {
                              speechRate: rate
                            });
                            if (preferences.personality === editingProfileId) {
                              onUpdatePreferences({ speechRate: rate });
                            }
                          }}
                          className={`py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                            Math.abs(editProfile.speechRate - rate) < 0.02
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      {lang === 'en'
                        ? 'Default correction mode for profile:'
                        : 'Domyślny tryb poprawek dla profilu:'}
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'off' as CorrectionIntensity, labelPl: 'Wył.', labelEn: 'Off' },
                          { id: 'gentle' as CorrectionIntensity, labelPl: 'Łagodny', labelEn: 'Gentle' },
                          { id: 'balanced' as CorrectionIntensity, labelPl: 'Zbalansowany', labelEn: 'Balanced' },
                          { id: 'strict' as CorrectionIntensity, labelPl: 'Surowy', labelEn: 'Strict' }
                        ]
                      ).map(item => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            handleUpdatePersonalityProfile(editingProfileId, {
                              correctionIntensity: item.id
                            });
                            if (preferences.personality === editingProfileId) {
                              onUpdatePreferences({ correctionIntensity: item.id });
                            }
                          }}
                          className={`py-1.5 px-1 rounded-xl text-[11px] font-bold border cursor-pointer truncate ${
                            editProfile.correctionIntensity === item.id
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {lang === 'en' ? item.labelEn : item.labelPl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Clear Priority Explanation Box */}
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-indigo-200/70 dark:border-indigo-800/60 text-[11px] text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
                  <div className="font-bold text-indigo-800 dark:text-indigo-200">
                    {lang === 'en'
                      ? 'ℹ️ How Priority Works (Profile Defaults vs. Live Settings):'
                      : 'ℹ️ Jak działa priorytet tych ustawień:'}
                  </div>
                  <p>
                    {lang === 'en'
                      ? '1. Selecting a personality profile automatically loads its "Default speaker speed" and "Default correction mode" into the active session.'
                      : '1. Wybór profilu osobowości automatycznie wczytuje przypisaną do niego „Domyślną prędkość lektora” oraz „Domyślny tryb poprawek” jako ustawienie startowe.'}
                  </p>
                  <p>
                    {lang === 'en'
                      ? '2. All 3 live controls (in AI Buddy, in "AI Buddy & Conversation Settings", and in "Voice & Speech Speed") control the exact same active setting (1:1 sync) and take highest priority whenever you adjust them during a session.'
                      : '2. Wszystkie 3 suwaki bieżące (w oknie AI Buddy, w „Rozmowa i AI Buddy” oraz w „Głos i Prędkość Lektora AI”) są połączone w jedno wspólne ustawienie (synchronizacja 1:1) i mają NAJWYŻSZY PRIORYTET, gdy zmienisz je ręcznie w trakcie rozmowy.'}
                  </p>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Checkbox to enable global custom prompt override */}
        <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 cursor-pointer hover:border-indigo-500/50 transition-colors">
          <input
            type="checkbox"
            checked={!!preferences.useCustomPrompt}
            onChange={e => onUpdatePreferences({ useCustomPrompt: e.target.checked })}
            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
          <div className="text-xs">
            <span className="font-bold text-slate-900 dark:text-white">
              {lang === 'en'
                ? 'Use custom system prompt for AI Buddy'
                : 'Korzystaj z ustawionego własnego promptu dla AI Buddy'}
            </span>
            <span className="block text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'en' ? (
                <>
                  Check the box and enter your prompt below. Available variables:{' '}
                  <code className="font-mono">{'{{CEFR_LEVEL}}'}</code>,{' '}
                  <code className="font-mono">{'{{CORRECTION_MODE}}'}</code>,{' '}
                  <code className="font-mono">{'{{PERSONALITY}}'}</code>,{' '}
                  <code className="font-mono">{'{{PERSONALITY_PROMPT}}'}</code>,{' '}
                  <code className="font-mono">{'{{ENGLISH_VARIANT}}'}</code>.
                </>
              ) : (
                <>
                  Zaznacz okienko i wpisz treść poniżej. Możesz używać zmiennych:{' '}
                  <code className="font-mono">{'{{CEFR_LEVEL}}'}</code>,{' '}
                  <code className="font-mono">{'{{CORRECTION_MODE}}'}</code>,{' '}
                  <code className="font-mono">{'{{PERSONALITY}}'}</code>,{' '}
                  <code className="font-mono">{'{{PERSONALITY_PROMPT}}'}</code>,{' '}
                  <code className="font-mono">{'{{ENGLISH_VARIANT}}'}</code>.
                </>
              )}
            </span>
          </div>
        </label>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-500">
              {lang === 'en'
                ? 'Custom system prompt content (System Instruction):'
                : 'Treść własnego promptu systemowego (System Instruction):'}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const std = buildStandardSystemPrompt({
                    personality: preferences.personality,
                    correctionIntensity: preferences.correctionIntensity,
                    examinerLevel: preferences.examinerLevel || 'medium',
                    level: preferences.level,
                    personalityProfiles: preferences.personalityProfiles,
                    customCorrectionGuidelines: buddySettings.customCorrectionGuidelines
                  });
                  onUpdatePreferences({ customPrompt: std, useCustomPrompt: true });
                }}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {lang === 'en'
                  ? `Insert template from active personality (${preferences.personality})`
                  : `Wklej prompt wybranej osobowości (${preferences.personality}) jako wzór`}
              </button>
              {(preferences.customPrompt || '').length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ customPrompt: '' })}
                  className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  {lang === 'en' ? 'Clear' : 'Wyczyść'}
                </button>
              )}
            </div>
          </div>

          <textarea
            rows={5}
            value={preferences.customPrompt || ''}
            onChange={e => onUpdatePreferences({ customPrompt: e.target.value })}
            placeholder={`Pozostaw puste, aby korzystać ze standardowego promptu systemowego dla AI Buddy (${preferences.personality}):\n"${buildStandardSystemPrompt({
              personality: preferences.personality,
              correctionIntensity: preferences.correctionIntensity,
              examinerLevel: preferences.examinerLevel || 'medium',
              level: preferences.level,
              personalityProfiles: preferences.personalityProfiles,
              customCorrectionGuidelines: buddySettings.customCorrectionGuidelines
            })}"`}
            className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-600 leading-relaxed font-mono"
          />
        </div>
          </div>
        )}
      </div>
      )}

      {/* Language, Accent & Examiner Mode (Basic Tab) + Detailed Threshold Sliders (Advanced Tab) */}
      {settingsTab === 'basic' && (
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'en'
                  ? 'Accent, Proficiency Level (CEFR) & Examiner Mode'
                  : 'Akcent, Poziom Językowy (CEFR) i Tryb Egzaminatora'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'en'
                  ? 'Choose your preferred English accent, CEFR proficiency level, and examiner strictness (applies to AI Buddy, Phrasebook, Lego Patterns, and Driver Mode).'
                  : 'Wybierz preferowany akcent angielski, poziom zaawansowania oraz rygor egzaminatora (działa w AI Buddy, Fiszkach, Klockach Lego oraz w Trybie Kierowcy).'}
              </p>
            </div>
          </div>
          {renderCollapseBtn('examiner')}
        </div>

        {!collapsedSections.examiner && (
          <div className="space-y-6 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1.5">
                  {lang === 'en' ? 'Preferred Accent' : 'Preferowany Akcent'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'american' as AccentType, labelPl: 'Amerykański (US)', labelEn: 'American English' },
                      { id: 'british' as AccentType, labelPl: 'Brytyjski (UK)', labelEn: 'British English' }
                    ]
                  ).map(acc => (
                    <button
                      key={acc.id}
                      onClick={() => onUpdatePreferences({ accent: acc.id })}
                      className={`py-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                        preferences.accent === acc.id
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'en' ? acc.labelEn : acc.labelPl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-500 block mb-1.5">
                  {lang === 'en' ? 'Proficiency Level (CEFR)' : 'Poziom Zaawansowania'}
                </label>
                <select
                  value={preferences.level}
                  onChange={e => onUpdatePreferences({ level: e.target.value as EnglishLevel })}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-600"
                >
                  {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as EnglishLevel[]).map(lvl => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {lang === 'en'
                        ? 'Examiner Mode (Gentle / Standard / Strict)'
                        : 'Tryb Egzaminatora (Łagodny / Standardowy / Surowy)'}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {lang === 'en'
                        ? 'Controls pronunciation acceptance strictness (including Driver Mode) and report grading.'
                        : 'Steruje rygorem akceptacji wymowy (w tym w module Kierowcy) oraz szczegółowością raportów.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsTab('advanced')}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                >
                  {lang === 'en'
                    ? '🛠️ Calibrate exact % thresholds in Advanced →'
                    : '🛠️ Kalibruj dokładne progi % w Zaawansowanych →'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['low', 'medium', 'high'] as ExaminerLevel[]).map(lvl => {
                  const meta = EXAMINER_MODIFIERS[lvl];
                  const active = (preferences.examinerLevel || 'medium') === lvl;
                  const modeBadgeText =
                    lang === 'en'
                      ? lvl === 'low'
                        ? 'GENTLE'
                        : lvl === 'high'
                        ? 'STRICT'
                        : 'STANDARD'
                      : lvl === 'low'
                      ? 'ŁAGODNY'
                      : lvl === 'high'
                      ? 'SUROWY'
                      : 'STANDARD';
                  return (
                    <button
                      key={lvl}
                      onClick={() => onUpdatePreferences({ examinerLevel: lvl })}
                      className={`p-4 rounded-2xl border text-left transition-all space-y-1.5 cursor-pointer ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">{meta.label}</span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-600 text-white">
                          {modeBadgeText}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                        {meta.badge}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {settingsTab === 'advanced' && (
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Zaawansowana Kalibracja Widełek Procentowych Egzaminatora
              </h3>
              <p className="text-xs text-slate-500">
                Ręczne dostosowanie progów procentowych (Zielony / Żółty / Min. pewność STT) dla trybów Łagodny, Standardowy i Surowy.
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Surowość oceny mówienia (wspólny silnik we wszystkich trybach)
              </h4>
              <p className="text-xs text-slate-500">
                Ustawienie dotyczy Fiszek, Treningu dziennego, Fast-Talk, Hands-Free, Trybu Kierowcy i AI Buddy.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {([
              { id: 'soft', label: 'Łagodny', desc: 'Próg ~65%, większa tolerancja drobnych braków.' },
              { id: 'balanced', label: 'Zrównoważony', desc: 'Próg ~80%, kontrola szyku i końcówki zdania.' },
              { id: 'strict', label: 'Rygorystyczny', desc: 'Próg ~90%, pełna wierność i szyk bez braków.' },
            ] as const).map(opt => {
              const active = (preferences.scoringStrictness || 'balanced') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ scoringStrictness: opt.id })}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className={`text-[11px] mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Zawsze odrzucaj przy zgubionym przeczeniu
                </div>
                <div className="text-[11px] text-slate-500">
                  Chroni przed zmianą sensu (np. „I'm not out” vs „I'm out”).
                </div>
              </div>
              <input
                type="checkbox"
                checked={preferences.strictNegationFail ?? true}
                onChange={e => onUpdatePreferences({ strictNegationFail: e.target.checked })}
                className="w-4 h-4 accent-indigo-600 shrink-0"
              />
            </label>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Dzienny limit powtórek słówek A0
                </div>
                <div className="text-[11px] text-slate-500">
                  Osobna kolejka z datami (nie miesza się z A1–C2).
                </div>
              </div>
              <select
                value={preferences.a0DailyLimit || 5}
                onChange={e => onUpdatePreferences({ a0DailyLimit: Number(e.target.value) })}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
              >
                {[3, 5, 8, 10, 15].map(n => (
                  <option key={n} value={n}>{n}/dzień</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <StrictnessThresholdsEditor
          activeMode={preferences.examinerLevel || 'medium'}
          thresholds={getResolvedExaminerThresholds(preferences.examinerThresholds)}
          onChangeThreshold={(mode, nextCfg) => {
            const current = getResolvedExaminerThresholds(preferences.examinerThresholds);
            onUpdatePreferences({
              examinerThresholds: {
                ...current,
                [mode]: nextCfg
              }
            });
          }}
          onResetMode={mode => {
            const current = getResolvedExaminerThresholds(preferences.examinerThresholds);
            onUpdatePreferences({
              examinerThresholds: {
                ...current,
                [mode]: DEFAULT_EXAMINER_THRESHOLDS[mode]
              }
            });
          }}
          showModeTabs={true}
        />
      </div>
      )}
    </div>
  );
};
