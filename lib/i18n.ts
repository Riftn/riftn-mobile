import { NativeModules, Platform } from 'react-native';
import ar from '../locales/ar.json';
import es from '../locales/es.json';
import fr from '../locales/fr.json';
import nl from '../locales/nl.json';
import tr from '../locales/tr.json';

/**
 * Languages, the same six the site and the phone app ship first.
 *
 * Strings are keyed by their English text, so a missing translation falls
 * back to English rather than to a raw key. `{name}` placeholders are filled
 * from the second argument.
 */
export type Lang = 'en' | 'ar' | 'es' | 'fr' | 'nl' | 'tr';

export const LANGUAGES: { code: Lang; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'ar', name: 'العربية' },
];

const TABLES: Record<Exclude<Lang, 'en'>, Record<string, string>> = { ar, es, fr, nl, tr };

let current: Lang = deviceLanguage();

export function t(en: string, vars?: Record<string, string | number>): string {
  const text = current === 'en' ? en : TABLES[current][en] || en;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] != null ? String(vars[k]) : m));
}

export function getLanguage(): Lang {
  return current;
}

export function setLanguage(lang: Lang): void {
  current = lang;
}

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && LANGUAGES.some((l) => l.code === v);
}

/** The TV's own language when it is one we have, else English. */
export function deviceLanguage(): Lang {
  let tag = '';
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') tag = navigator.language || '';
    else
      tag =
        NativeModules.I18nManager?.localeIdentifier ||
        NativeModules.SettingsManager?.settings?.AppleLocale ||
        Intl.DateTimeFormat().resolvedOptions().locale ||
        '';
  } catch {
    tag = '';
  }
  const base = tag.replace('_', '-').split('-')[0].toLowerCase();
  return isLang(base) ? base : 'en';
}
