import type { TFunction } from 'i18next';

/** Revenue and cost lines in the reader's language, or the server's own name. */
export function namedSources<T extends { id: string; label: string }>(sources: T[], t: TFunction): T[] {
  return sources.map((s) => ({ ...s, label: t(`stats.money.source.${s.id}`, { defaultValue: s.label }) }));
}
