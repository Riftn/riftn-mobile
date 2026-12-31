import { createInstance } from 'i18next';
import { rememberWords } from '../../i18n/remember-words';

async function words(settled = () => true) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false }, resources: {
    en: { translation: { home: 'Home', likes_one: '{{count}} like', likes_other: '{{count}} likes', list: { a: 'A' }, only: 'English only' } },
    tr: { translation: { home: 'Ana sayfa' } },
  } });
  const found = jest.spyOn((i18n as unknown as { translator: { translate: () => string } }).translator, 'translate');
  rememberWords(i18n, settled);
  return { i18n, found };
}

it('finds a line once and gives it back after that', async () => {
  const { i18n, found } = await words();
  const t = i18n.getFixedT('en');
  expect([t('home'), t('home'), t('home')]).toEqual(['Home', 'Home', 'Home']);
  expect(found).toHaveBeenCalledTimes(1);
});

it('keeps lines with different numbers, names and fallbacks apart', async () => {
  const { i18n } = await words();
  for (let round = 0; round < 2; round += 1) {
    expect(i18n.t('likes', { count: 1 })).toBe('1 like');
    expect(i18n.t('likes', { count: 2 })).toBe('2 likes');
    expect(i18n.t('gone', 'First')).toBe('First');
    expect(i18n.t('gone', { defaultValue: 'Second {{who}}', who: 'Ada' })).toBe('Second Ada');
    expect(i18n.t('gone', { defaultValue: 'Second {{who}}', who: 'Bo' })).toBe('Second Bo');
    expect(i18n.t('list', { returnObjects: true })).toEqual({ a: 'A' });
    expect(i18n.t('home', { lng: 'tr' })).toBe('Ana sayfa');
    expect(i18n.t('home')).toBe('Home');
  }
});

it('starts again when the language or the words change', async () => {
  const { i18n } = await words();
  expect(i18n.t('home')).toBe('Home');
  await i18n.changeLanguage('tr');
  expect(i18n.t('home')).toBe('Ana sayfa');
  expect(i18n.t('only')).toBe('English only');
  i18n.addResourceBundle('tr', 'translation', { only: 'Türkçe' }, true, true);
  expect(i18n.t('only')).toBe('Türkçe');
});

it('keeps asking while the words of a language are still on their way', async () => {
  const { i18n, found } = await words(() => false);
  i18n.t('home');
  i18n.t('home');
  expect(found).toHaveBeenCalledTimes(2);
});
