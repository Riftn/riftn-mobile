import i18n from 'i18next';
import { sayOne } from '../i18n/one-count';

/** The label beside a number: "Followers", and "Follower" when the number is 1. */
export function countWord(label: string, count: unknown): string {
  if (Number(count) !== 1) return label;
  const word = label.trimStart();
  return label.slice(0, label.length - word.length) + sayOne(`1 ${word}`, i18n.language || 'en', { count: 1 }).slice(2);
}
