/**
 * The name of a language you translated a line into ("Español"), for the
 * note under the line and the "Already in …" toast. The phone's own names
 * where it has them, else the language's own name from the app's list.
 */
import { SUPPORTED_LANGUAGES } from '../i18n';
import { languageName } from './dm-translate-out';

export function targetLanguageLabel(code: string, readerLang: string): string {
  const named = languageName(code.replace('_', '-'), readerLang);
  if (named && named !== code.replace('_', '-').toUpperCase()) return named;
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.nativeName ?? code.toUpperCase();
}
