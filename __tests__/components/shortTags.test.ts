import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { shortTag, type ActivityKind } from '../../components/Stories/activity';
import tags from '../../components/Stories/short-tags.json';
import { TAG_MAX, tagWidth } from '../../tests/tag-width';

const words: Record<string, Record<string, string>> = tags;
const kinds = ['moment', 'stage', 'stream', 'lobby', 'square', 'replay', 'mint', 'event', 'post', 'tv'];

it('has a word for every kind that fits under a face, in every language', () => {
  const languages = readdirSync(resolve(__dirname, '../../i18n/locales')).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5));
  // Too wide, or missing: pick a shorter word.
  expect(languages.flatMap(language => kinds
    .filter(kind => !words[language]?.[kind] || tagWidth(words[language][kind]) > TAG_MAX)
    .map(kind => `${language} ${kind}: ${words[language]?.[kind] ?? 'missing'}`))).toEqual([]);
});

it('knows a word that is too wide', () => {
  for (const word of ['Acuñación', 'Repetición', 'Événement', 'Трансляция', 'தொலைக்காட்சி', 'ストーリー']) expect(tagWidth(word)).toBeGreaterThan(TAG_MAX);
});

it('follows the language of the app', () => {
  const word = (kind: ActivityKind, language?: string) => shortTag(kind, language);
  expect(word('mint', 'es')).toBe('Mint');
  expect(word('scheduledStage', 'es-MX')).toBe('Audio');
  expect(word('replay', 'zh-TW')).toBe('重播');
  expect(word('post', 'xx')).toBe('News');
  expect(word('tv')).toBe('TV');
});
