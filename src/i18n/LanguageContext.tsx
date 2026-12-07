import React, { createContext, useContext, useMemo } from 'react';
import type { UILanguage } from '../types';
import { translate, type TranslationKey } from './translations';

interface LanguageContextValue {
  lang: UILanguage;
  setLang: (lang: UILanguage) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'pl',
  setLang: () => {},
  t: (key, vars) => translate('pl', key, vars),
});

export const LanguageProvider: React.FC<{
  lang: UILanguage;
  onChangeLang: (lang: UILanguage) => void;
  children: React.ReactNode;
}> = ({ lang, onChangeLang, children }) => {
  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang: onChangeLang,
      t: (key, vars) => translate(lang, key, vars),
    }),
    [lang, onChangeLang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage() {
  return useContext(LanguageContext);
}
