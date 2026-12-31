/**
 * Finding one line of text walks the word list and runs every filler and
 * plural step again, and a screen asks for the same few hundred lines on every
 * draw. Each answer is kept until the words or the language change.
 */
import type { i18n as I18n } from 'i18next';

type Translate = (keys: unknown, options?: unknown, ...rest: unknown[]) => unknown;

/** Enough for every line of a long visit; numbers in lines keep adding new ones. */
const LIMIT = 4000;

/** Everything the answer depends on, or null when it can't be told from plain values. */
function askedFor(language: unknown, keys: unknown, options: unknown): string | null {
  if (typeof keys !== 'string') return null;
  let asked = `${language}\u0001${keys}`;
  if (options === undefined || options === null) return asked;
  if (typeof options === 'string') return `${asked}\u0003${options}`;
  if (typeof options !== 'object') return null;
  for (const name in options as Record<string, unknown>) {
    const value = (options as Record<string, unknown>)[name];
    if (value === undefined || value === null) continue;
    const kind = typeof value;
    if (kind === 'string') asked += `\u0001${name}\u0002${value}`;
    else if (kind === 'number' || kind === 'boolean') asked += `\u0001${name}\u0004${value}`;
    else if ((name === 'ns' || name === 'lngs') && Array.isArray(value)) asked += `\u0001${name}\u0005${value.join()}`;
    else return null;
  }
  return asked;
}

/**
 * `settled` says whether the words behind a key are all in for a language.
 * Until they are, every request goes through, since it is also what asks for them.
 */
export function rememberWords(i18n: I18n, settled: (key: string, language: string) => boolean): void {
  const translator = (i18n as unknown as { translator?: { translate: Translate; language?: string } }).translator;
  if (!translator || typeof translator.translate !== 'function') return;
  const find = translator.translate;
  const known = new Map<string, string>();
  const forget = () => known.clear();
  i18n.store.on('added', forget);
  i18n.store.on('removed', forget);
  i18n.on('languageChanged', forget);

  translator.translate = function (this: unknown, keys: unknown, options?: unknown, ...rest: unknown[]) {
    const asked = rest.length ? null : askedFor(translator.language, keys, options);
    if (asked === null) return find.call(translator, keys, options, ...rest);
    const before = known.get(asked);
    if (before !== undefined) return before;
    const found = find.call(translator, keys, options);
    const own = (options as { lng?: unknown } | undefined | null)?.lng;
    if (typeof found === 'string' && settled(keys as string, typeof own === 'string' ? own : translator.language || 'en')) {
      if (known.size >= LIMIT) known.clear();
      known.set(asked, found);
    }
    return found;
  };
}
