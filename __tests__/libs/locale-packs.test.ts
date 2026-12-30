jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));
jest.mock('expo/virtual/env', () => ({ env: process.env }));

const originalFetch = global.fetch;
beforeEach(() => { jest.resetModules(); });
afterEach(() => { global.fetch = originalFetch; });

it('uses inline English instead of fetching optional copy and editor dictionaries', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  const fetchPack = jest.fn();
  global.fetch = fetchPack;
  const { default: i18n } = require('../../i18n');
  expect(i18n.t('copy.performanceProbe', { defaultValue: 'Hello {{name}}', name: 'Sam' })).toBe('Hello Sam');
  // A loaded English override still wins over the supplied fallback.
  i18n.addResourceBundle('en', 'translation', { editor: { rail: { agent: 'AI' } } }, true, true);
  expect(i18n.t('editor.rail.agent', 'Agent')).toBe('AI');
  expect(i18n.t('editor.rail.agent')).toBe('AI');
  await Promise.resolve();
  expect(fetchPack).not.toHaveBeenCalled();
});

it('loads a requested translation even when its inline English fallback avoids a download', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  const fetchPack = jest.fn(async () => ({ ok: true, json: async () => ({ copy: { performanceProbe: 'Hallo {{name}}' } }) }));
  global.fetch = fetchPack as unknown as typeof fetch;
  const { default: i18n } = require('../../i18n');
  i18n.t('copy.performanceProbe', { lng: 'de', defaultValue: 'Hello {{name}}', name: 'Sam' });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(i18n.getResource('de', 'translation', 'copy.performanceProbe')).toBe('Hallo {{name}}');
  expect(fetchPack).toHaveBeenCalledTimes(1);
});

const BASE = 'aaaaaaaaaaaaaaaa';
const NEWEST = 'bbbbbbbbbbbbbbbb';
const mockUpdates = (languages: Record<string, unknown> = {}) => jest.doMock('../../i18n/pack-updates.json', () => ({
  base: BASE,
  languages: Object.fromEntries(Object.entries(languages).map(([lang, copy]) => [lang, JSON.stringify(copy)])),
}));

it('asks for the packs its update names and adds the strings changed since', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  mockUpdates({ fr: { common: { newProbe: 'Nouveau', oldProbe: 'Mis à jour' } } });
  const fetchPack = jest.fn(async (url: string) => ({
    ok: true, json: async () => (url.endsWith('/core.json') ? { common: { oldProbe: 'Ancien', keptProbe: 'Gardé' } } : {}),
  }));
  global.fetch = fetchPack as unknown as typeof fetch;
  const { default: i18n, loadLanguage } = require('../../i18n');
  expect(await loadLanguage('fr')).toBe(true);
  expect(fetchPack.mock.calls[0][0]).toContain(`/locale-packs/mobile/${BASE}/fr/core.json`);
  expect(i18n.getResource('fr', 'translation', 'common.keptProbe')).toBe('Gardé');
  expect(i18n.getResource('fr', 'translation', 'common.oldProbe')).toBe('Mis à jour');
  expect(i18n.getResource('fr', 'translation', 'common.newProbe')).toBe('Nouveau');
});

it('falls back to the newest live packs when its own are gone', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  mockUpdates();
  const fetchPack = jest.fn(async (url: string) => {
    if (url.endsWith('/current.json')) return { ok: true, json: async () => ({ versions: [NEWEST] }) };
    if (url.includes(BASE)) return { ok: false, status: 404 };
    return { ok: true, json: async () => ({ common: { newestProbe: 'Bonjour' } }) };
  });
  global.fetch = fetchPack as unknown as typeof fetch;
  const { default: i18n, loadLanguage } = require('../../i18n');
  expect(await loadLanguage('fr')).toBe(true);
  expect(i18n.getResource('fr', 'translation', 'common.newestProbe')).toBe('Bonjour');
  expect(fetchPack.mock.calls.every(([url]) => url.startsWith('https://riftn.com/locale-packs/mobile/'))).toBe(true);
});

it('does not report a pack the website has replaced with a newer one', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  mockUpdates();
  const reportError = jest.fn();
  jest.doMock('../../libs/errorReporter', () => ({ reportError }));
  const page = { ok: true, headers: { get: () => 'text/html' }, json: async () => { throw new SyntaxError('Unexpected character: <'); } };
  global.fetch = jest.fn(async (url: string) => {
    if (url.endsWith('/current.json')) return { ok: true, json: async () => ({ versions: [NEWEST] }) };
    if (url.includes(BASE)) return page;
    return { ok: true, json: async () => ({ common: { newestProbe: 'Bonjour' } }) };
  }) as unknown as typeof fetch;
  const { loadLanguage } = require('../../i18n');
  expect(await loadLanguage('fr')).toBe(true);
  expect(reportError).not.toHaveBeenCalled();
  jest.dontMock('../../libs/errorReporter');
});

it('uses a cached pack on the next launch without a network request for it', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  await storage.setItem(`locale-pack:${BASE}:de:core`, JSON.stringify({ common: { cachedProbe: 'Offline da' } }));
  mockUpdates();
  const fetchPack = jest.fn().mockRejectedValue(new Error('offline'));
  global.fetch = fetchPack;
  const { default: i18n, loadLanguage } = require('../../i18n');
  expect(await loadLanguage('de')).toBe(true);
  expect(i18n.getResource('de', 'translation', 'common.cachedProbe')).toBe('Offline da');
  expect(fetchPack).not.toHaveBeenCalled();
});
