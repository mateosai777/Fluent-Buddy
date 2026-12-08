import React, { useState, useRef } from "react";
import { Plus, X, Download, Upload, Check } from "lucide-react";
import type {
  BuddySettings,
  BuddyMemory,
  CEFRLevel,
  CorrectionMode
} from "../types/buddy";
import { useLanguage } from "../i18n/LanguageContext";

interface BuddySettingsProps {
  settings: BuddySettings;
  onChange: (updates: Partial<BuddySettings>) => void;
  onReset: () => void;
  memory?: BuddyMemory;
  onClearMemory?: () => void;
  onAddInterest?: (interest: string) => void;
  onRemoveInterest?: (interest: string) => void;
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => void;
}

const levels: {
  value: CEFRLevel;
  labelPl: string;
  labelEn: string;
  descriptionPl: string;
  descriptionEn: string;
}[] = [
  {
    value: "A1",
    labelPl: "Początkujący (A1)",
    labelEn: "Beginner",
    descriptionPl: "Podstawowy, codzienny angielski",
    descriptionEn: "Basic everyday English"
  },
  {
    value: "A2",
    labelPl: "Podstawowy (A2)",
    labelEn: "Elementary",
    descriptionPl: "Proste, codzienne rozmowy",
    descriptionEn: "Simple everyday conversations"
  },
  {
    value: "B1",
    labelPl: "Średniozaawansowany (B1)",
    labelEn: "Intermediate",
    descriptionPl: "Swobodniejsze rozmowy na znane tematy",
    descriptionEn: "More confident conversations"
  },
  {
    value: "B2",
    labelPl: "Ponadśredniozaawansowany (B2)",
    labelEn: "Upper Intermediate",
    descriptionPl: "Płynny, naturalny angielski na co dzień",
    descriptionEn: "Fluent everyday English"
  },
  {
    value: "C1",
    labelPl: "Zaawansowany (C1)",
    labelEn: "Advanced",
    descriptionPl: "Złożony i precyzyjny język angielski",
    descriptionEn: "Complex and nuanced English"
  },
  {
    value: "C2",
    labelPl: "Biegły (C2)",
    labelEn: "Proficient",
    descriptionPl: "Swoboda na poziomie native speakera",
    descriptionEn: "Near-native flexibility"
  }
];

const correctionModes: {
  value: CorrectionMode;
  labelPl: string;
  labelEn: string;
  descriptionPl: string;
  descriptionEn: string;
}[] = [
  {
    value: "off",
    labelPl: "Wyłączone",
    labelEn: "Off",
    descriptionPl: "Brak aktywnych poprawek w trakcie rozmowy",
    descriptionEn: "No proactive corrections"
  },
  {
    value: "soft",
    labelPl: "Łagodne",
    labelEn: "Soft",
    descriptionPl: "Delikatne wskazówki bez przerywania wątku",
    descriptionEn: "Gentle corrections without interrupting"
  },
  {
    value: "balanced",
    labelPl: "Zrównoważone",
    labelEn: "Balanced",
    descriptionPl: "Regularne sugestie i naturalne zamienniki",
    descriptionEn: "More frequent language suggestions"
  },
  {
    value: "strict",
    labelPl: "Dokładne (Rygorystyczne)",
    labelEn: "Strict",
    descriptionPl: "Szczegółowe poprawki gramatyczne z wyjaśnieniem",
    descriptionEn: "Detailed corrections and explanations"
  }
];

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description: string;
}

function Toggle({
  checked,
  onChange,
  label,
  description
}: ToggleProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div
        onClick={() => onChange(!checked)}
        className="flex-1 cursor-pointer"
      >
        <span className="block text-sm font-medium text-slate-900 dark:text-white">
          {label}
        </span>
        <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
          {description}
        </span>
      </div>

      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked
            ? "bg-indigo-600"
            : "bg-slate-300 dark:bg-slate-700"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export default function BuddySettingsPanel({
  settings,
  onChange,
  onReset,
  memory,
  onClearMemory,
  onAddInterest,
  onRemoveInterest,
  onExportBackup,
  onImportBackup
}: BuddySettingsProps) {
  const { lang } = useLanguage();
  const isEn = lang === "en";

  const [newInterest, setNewInterest] = useState("");
  const [importStatus, setImportStatus] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddInterestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInterest.trim() || !onAddInterest) return;
    onAddInterest(newInterest.trim());
    setNewInterest("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportBackup) {
      onImportBackup(file);
      setImportStatus(
        isEn ? "Backup imported successfully!" : "Zaimportowano kopię zapasową!"
      );
      setTimeout(() => setImportStatus(""), 3500);
      e.target.value = "";
    }
  };

  const activeCorrectionLabel =
    correctionModes.find(m => m.value === settings.correctionMode)?.[
      isEn ? "labelEn" : "labelPl"
    ] || settings.correctionMode;

  return (
    <section className="w-full rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-7">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {isEn ? "Buddy Settings" : "Ustawienia AI Buddy"}
            </h2>
            <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/80 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
              {isEn ? "Buddy – English Companion" : "Buddy – Twój Trener Rozmowy"}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isEn ? (
              <>
                Friendly conversation · English learning · Instant save to localStorage (
                <code className="font-mono">fluent-buddy-settings-v1</code>)
              </>
            ) : (
              <>
                Swobodna konwersacja · Nauka mówienia · Natychmiastowy zapis ustawień (
                <code className="font-mono">fluent-buddy-settings-v1</code>)
              </>
            )}
          </p>
        </div>

        {/* Active Configuration Summary Pill Badge */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 px-3 py-1.5 rounded-xl text-slate-700 dark:text-slate-300">
          <span className="font-bold text-indigo-600 dark:text-indigo-400">
            {settings.cefrLevel}
          </span>
          <span>·</span>
          <span>{activeCorrectionLabel}</span>
          <span>·</span>
          <span>
            {isEn ? "Recovery" : "Ratowanie słów"}:{" "}
            {settings.wordRecoveryEnabled
              ? isEn
                ? "ON"
                : "WŁ."
              : isEn
              ? "OFF"
              : "WYŁ."}
          </span>
          <span>·</span>
          <span>
            {isEn ? "Memory" : "Pamięć"}:{" "}
            {settings.memoryEnabled
              ? isEn
                ? "ON"
                : "WŁ."
              : isEn
              ? "OFF"
              : "WYŁ."}
          </span>
        </div>
      </header>

      {/* ENGLISH LEVEL */}
      <div>
        <h3 className="text-sm font-bold mb-3 text-slate-900 dark:text-white">
          {isEn ? "English level (CEFR)" : "Poziom języka angielskiego (CEFR)"}
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {levels.map(level => {
            const selected = settings.cefrLevel === level.value;

            return (
              <button
                key={level.value}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange({ cefrLevel: level.value })}
                className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/60 ring-2 ring-indigo-500/20"
                    : "border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-800"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {level.value}
                  </span>
                  {selected && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-600 text-white">
                      {isEn ? "Active" : "Aktywny"}
                    </span>
                  )}
                </div>

                <span className="block text-xs font-semibold mt-1 text-slate-700 dark:text-slate-200">
                  {isEn ? level.labelEn : level.labelPl}
                </span>

                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {isEn ? level.descriptionEn : level.descriptionPl}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* CORRECTIONS */}
      <div>
        <h3 className="text-sm font-bold mb-3 text-slate-900 dark:text-white">
          {isEn ? "Correction mode" : "Tryb poprawiania błędów"}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {correctionModes.map(mode => {
            const selected = settings.correctionMode === mode.value;
            return (
              <label
                key={mode.value}
                className={`flex gap-3 items-start rounded-2xl border p-3.5 cursor-pointer transition-all ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/60 ring-2 ring-indigo-500/20"
                    : "border-slate-200 dark:border-slate-800 hover:border-indigo-300"
                }`}
              >
                <input
                  type="radio"
                  name="buddy-correction"
                  value={mode.value}
                  checked={selected}
                  onChange={() =>
                    onChange({
                      correctionMode: mode.value
                    })
                  }
                  className="mt-1 accent-indigo-600"
                />

                <span>
                  <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                    {isEn ? mode.labelEn : mode.labelPl}
                  </span>

                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isEn ? mode.descriptionEn : mode.descriptionPl}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {/* AI SPEAKER VOICE SPEED */}
      <div className="pt-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
          {isEn ? "AI Speaker Voice Speed" : "Prędkość wypowiedzi lektora AI"}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          {isEn
            ? "Adjust voice tempo for AI speech synthesis (0.75x to 1.25x)."
            : "Dostosuj tempo mowy lektora AI (od 0.75x do 1.25x)."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {[0.75, 0.9, 0.95, 1.0, 1.1, 1.25].map(rate => {
            const selected = (settings.speechRate || 0.95) === rate;
            return (
              <button
                key={rate}
                type="button"
                onClick={() => onChange({ speechRate: rate })}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selected
                    ? "bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-500/20"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                {rate}x
              </button>
            );
          })}
        </div>
      </div>

      {/* CONVERSATION FEATURES */}
      <div>
        <h3 className="text-sm font-bold mb-1 text-slate-900 dark:text-white">
          {isEn ? "Conversation features" : "Funkcje konwersacji"}
        </h3>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <Toggle
            checked={settings.wordRecoveryEnabled}
            onChange={value => onChange({ wordRecoveryEnabled: value })}
            label={
              isEn
                ? "Gentle Word Recovery"
                : "Łagodne ratowanie słów (Gentle Word Recovery)"
            }
            description={
              isEn
                ? "Buddy gently helps when you use Polish words in English sentences (e.g. 'I went to sklep yesterday') and automatically saves recovered PL→EN words to My Phrasebook & Memory."
                : "Buddy delikatnie pomaga, gdy wtrącisz polskie słowo w angielskim zdaniu (np. „I went to sklep yesterday”) i automatycznie zapisuje wyłapane słowa PL→EN do Moich Zwrotów oraz Pamięci."
            }
          />

          <Toggle
            checked={settings.memoryEnabled}
            onChange={value => onChange({ memoryEnabled: value })}
            label={isEn ? "Conversation memory" : "Pamięć rozmów"}
            description={
              isEn
                ? "Remember your interests, previous conversations and recovered vocabulary across sessions."
                : "Zapamiętuje Twoje zainteresowania, poprzednie rozmowy oraz wyłapane słownictwo pomiędzy kolejnymi sesjami."
            }
          />

          <Toggle
            checked={settings.analysisEnabled}
            onChange={value => onChange({ analysisEnabled: value })}
            label={isEn ? "Language analysis" : "Analiza językowa po rozmowie"}
            description={
              isEn
                ? "Analyze your English asynchronously after completed conversations without slowing down voice replies."
                : "Analizuje Twój angielski w tle po zakończonej rozmowie i generuje raport bez spowalniania odpowiedzi głosowych."
            }
          />
        </div>
      </div>

      {/* BUDDY MEMORY & INTERESTS MANAGER + JSON BACKUP */}
      {memory && (
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-4 sm:p-5 space-y-4 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 break-words">
                {isEn ? (
                  <>
                    Buddy Memory, Interests & Word Recovery (
                    <code className="font-mono">fluent-buddy-memory-v1</code>)
                  </>
                ) : (
                  <>
                    Pamięć Buddy, Zainteresowania i Wyłapane Słowa (
                    <code className="font-mono">fluent-buddy-memory-v1</code>)
                  </>
                )}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? "Manage your conversation topics, inspect recovered PL→EN words, and export a JSON backup."
                  : "Zarządzaj swoimi tematami rozmów, podglądaj wyłapane słowa PL→EN oraz twórz kopię zapasową JSON."}
              </p>
            </div>
            {onClearMemory && (
              <button
                type="button"
                onClick={onClearMemory}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline self-start sm:self-center cursor-pointer shrink-0"
              >
                {isEn ? "Clear conversation memory" : "Wyczyść pamięć rozmów"}
              </button>
            )}
          </div>

          {/* 1. Interests Editor */}
          <div className="space-y-2.5 pt-1">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              {isEn
                ? "Your interests and conversation topics for Buddy:"
                : "Twoje zainteresowania i tematy rozmów dla Buddy'ego:"}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {memory.interests.map(interest => (
                <span
                  key={interest}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <span>{interest}</span>
                  {onRemoveInterest && (
                    <button
                      type="button"
                      onClick={() => onRemoveInterest(interest)}
                      className="text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                      title={isEn ? "Remove interest" : "Usuń zainteresowanie"}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>

            {onAddInterest && (
              <form
                onSubmit={handleAddInterestSubmit}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
              >
                <input
                  type="text"
                  value={newInterest}
                  onChange={e => setNewInterest(e.target.value)}
                  placeholder={
                    isEn
                      ? "Add topic (e.g. programming, football, cinema)..."
                      : "Dodaj temat (np. programowanie, piłka nożna, kino)..."
                  }
                  className="w-full min-w-0 sm:flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-600"
                />
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isEn ? "Add" : "Dodaj"}</span>
                </button>
              </form>
            )}
          </div>

          {/* 2. Word Replacements Snapshot */}
          <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              {isEn
                ? "Recovered Words (PL → EN):"
                : "Wyłapane słowa z rozmów (PL → EN):"}
            </span>
            {memory.wordReplacements.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {memory.wordReplacements.slice(0, 12).map(item => (
                  <span
                    key={item.polishWord}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <span className="text-slate-500 line-through">{item.polishWord}</span>
                    <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                      → {item.englishWord}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 font-mono">
                      {item.frequency}x · {item.mastery}
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">
                {isEn
                  ? 'No saved PL→EN word replacements yet. Try saying or typing e.g. "Yesterday I went to sklep and I was really zmęczony".'
                  : "Brak zapisanych zamienników PL→EN. Spróbuj napisać lub powiedzieć do Buddy np. „Yesterday I went to sklep and I was really zmęczony”."}
              </p>
            )}
          </div>

          {/* 3. Export / Import Backup JSON */}
          {(onExportBackup || onImportBackup) && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-[11px] text-slate-500">
                {isEn
                  ? "Backup of settings, Buddy memory, and custom phrases (JSON):"
                  : "Kopia zapasowa ustawień, pamięci Buddy'ego i własnych zwrotów (JSON):"}
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                {importStatus && (
                  <span className="col-span-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    {importStatus}
                  </span>
                )}
                {onExportBackup && (
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>{isEn ? "Export JSON" : "Eksportuj JSON"}</span>
                  </button>
                )}
                {onImportBackup && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>{isEn ? "Import JSON" : "Importuj JSON"}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* RESET */}
      <footer className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-4">
        <span className="text-xs text-slate-400">
          {isEn
            ? "Default config: A2 · Soft · Word Recovery ON · Memory ON · Analysis ON"
            : "Domyślna konfiguracja: A2 · Łagodne · Ratowanie słów WŁ. · Pamięć WŁ. · Analiza WŁ."}
        </span>
        <button
          type="button"
          onClick={onReset}
          className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer"
        >
          {isEn ? "Reset to defaults" : "Przywróć domyślne"}
        </button>
      </footer>
    </section>
  );
}
