import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deviceLanguage, isLang, setLanguage, type Lang } from '../lib/i18n';

const STORAGE_KEY = 'riftn.tv.language';

/** 'auto' follows the TV's own language setting. */
export type LanguageChoice = Lang | 'auto';

interface LanguageValue {
  lang: Lang;
  choice: LanguageChoice;
  setChoice: (choice: LanguageChoice) => void;
}

const LanguageContext = createContext<LanguageValue>({
  lang: 'en',
  choice: 'auto',
  setChoice: () => undefined,
});

/**
 * Holds the app language. Read before the first frame (like the theme) so the
 * app never paints in English and then flips. Screens re-render on a change
 * because BrowseScreen keys its content by `lang`.
 */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [choice, setChoiceState] = useState<LanguageChoice | null>(null);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => !cancelled && setChoiceState(isLang(saved) ? saved : 'auto'))
      .catch(() => !cancelled && setChoiceState('auto'));
    return () => {
      cancelled = true;
    };
  }, []);

  const setChoice = useCallback((next: LanguageChoice) => {
    setChoiceState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const lang: Lang = choice && choice !== 'auto' ? choice : deviceLanguage();
  // Set synchronously during render so every t() below sees it this frame.
  setLanguage(lang);

  const value = useMemo(() => (choice ? { lang, choice, setChoice } : null), [lang, choice, setChoice]);
  if (!value) return null;
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  return useContext(LanguageContext);
}
