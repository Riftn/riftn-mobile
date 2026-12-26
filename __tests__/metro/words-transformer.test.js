const fs = require('fs');
const path = require('path');
const i18next = require('i18next').default ?? require('i18next');
const { wordsCode } = require('../../metro/words-transformer');
const { fillMissingPluralForms } = require('../../i18n/plural-fallback');

const json = fs.readFileSync(path.join(__dirname, '../../i18n/locales/en.json'), 'utf8');
const code = wordsCode(json);
const make = () => (0, eval)(code);
const made = (words, key) => 'value' in Object.getOwnPropertyDescriptor(words, key);
const start = (words) => {
  const i18n = i18next.createInstance();
  i18n.init({ resources: { en: { translation: words } }, lng: 'en', fallbackLng: 'en', compatibilityJSON: 'v4', initAsync: false, initImmediate: false });
  fillMissingPluralForms(i18n, 'en');
  return i18n;
};

it('reads the same as the English file', () => {
  expect(make()).toEqual(JSON.parse(json));
  expect(Object.keys(make())).toEqual(Object.keys(JSON.parse(json)));
});

it('makes a section only when something reads it', () => {
  const words = make();
  const i18n = start(words);
  const sections = Object.keys(words).filter((key) => key !== 'common' && typeof JSON.parse(json)[key] === 'object');
  expect(sections.length).toBeGreaterThan(300);
  expect(sections.filter((key) => made(words, key))).toEqual([]);
  expect(i18n.t('common.done')).toBe('Done');
  expect(i18n.t('settings.title')).toBe(JSON.parse(json).settings.title);
  expect(sections.filter((key) => made(words, key))).toEqual(['settings']);
});

it('gives every section the plural forms it had before, also one read too early', () => {
  const words = make();
  void words.games;
  const now = start(words).getResourceBundle('en', 'translation');
  expect(now).toEqual(start(JSON.parse(json)).getResourceBundle('en', 'translation'));
});

it('lets a section be replaced', () => {
  const words = make();
  words.settings = { title: 'Mine' };
  expect(words.settings).toEqual({ title: 'Mine' });
});
