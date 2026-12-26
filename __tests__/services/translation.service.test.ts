import { supabase } from '../../services/supabase';
import { storage } from '../../libs/storage';

jest.mock('../../services/supabase', () => ({
  supabase: { functions: { invoke: jest.fn() } },
}));

jest.mock('../../i18n', () => ({
  __esModule: true,
  default: { language: 'tr' },
}));

const mockInvoke = supabase.functions.invoke as jest.Mock;

// Fresh module state per test: the cache, the persisted blob and the in-flight
// map all live at module scope.
function loadService() {
  let mod: typeof import('../../services/translation.service');
  jest.isolateModules(() => {
    mod = require('../../services/translation.service');
  });
  return mod!;
}

describe('services/translation.service', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    storage.clearAll();
  });

  describe('translateText', () => {
    it('only caches aligned article lines and keeps private requests private', async () => {
      const { translateText } = loadService();
      const text = 'Welcome\nRead here';
      const options = { article: true };
      mockInvoke.mockResolvedValueOnce({ data: { translatedText: 'Merged' }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: 'Bienvenida\nLee aquí' }, error: null });
      await expect(translateText(text, 'es', 'auto', options)).rejects.toThrow();
      const result = await translateText(text, 'es', 'auto', options);
      expect(result.translatedText).toBe('Bienvenida\nLee aquí');
      await expect(translateText(text, 'es', 'auto', options)).resolves.toEqual(result);
      expect(mockInvoke).toHaveBeenCalledTimes(2);
      expect(mockInvoke).toHaveBeenCalledWith('translate-text', { body: { text, targetLang: 'es', sourceLang: 'auto' } });
    });

    it('rejects cached and fresh Han translations for a non-Han target', async () => {
      const text = 'The data is solid, but it shows the opposite.';
      const wrong = '数据很可靠，但情况正好相反。';
      storage.set('dehub-translation-cache-v5', JSON.stringify([
        [`${text}::en`, { translatedText: wrong, sourceLang: 'en' }],
      ]));
      mockInvoke.mockResolvedValueOnce({ data: { translatedText: wrong }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: wrong }, error: null });
      const { translateText } = loadService();

      await expect(translateText(text, 'en')).rejects.toThrow('Translation unavailable');
      await expect(translateText(text, 'zh_tw')).resolves.toMatchObject({ translatedText: wrong });
      expect(mockInvoke).toHaveBeenCalledTimes(2);
    });

    it('returns the translation and the detected source language', async () => {
      mockInvoke.mockResolvedValue({
        data: { translatedText: 'Merhaba', detectedLanguage: { language: 'es', confidence: 1 } },
        error: null,
      });

      const { translateText } = loadService();
      const result = await translateText('Hola', 'tr', 'es');

      expect(result).toEqual({ translatedText: 'Merhaba', sourceLang: 'es', sameLanguage: false });
      // Private unless the caller says otherwise: no `public` key at all.
      expect(mockInvoke).toHaveBeenCalledWith('translate-text', {
        body: { text: 'Hola', targetLang: 'tr', sourceLang: 'es' },
      });
    });

    it('keeps unrelated example paragraphs out of a short message and its cache', async () => {
      const expanded = "Example text\n" + "Translate this example sentence. ".repeat(10);
      mockInvoke.mockResolvedValueOnce({ data: { translatedText: expanded }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: 'Deneme' }, error: null });
      const { translateText } = loadService();
      await expect(translateText('Test', 'tr')).rejects.toThrow();
      await expect(translateText('Test', 'tr')).resolves.toMatchObject({ translatedText: 'Deneme' });
    });

    it('flags the request public only when asked', async () => {
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Merhaba' }, error: null });

      const { translateText } = loadService();
      await translateText('Hola', 'tr', 'es', { isPublic: true });

      expect(mockInvoke).toHaveBeenCalledWith('translate-text', {
        body: { text: 'Hola', targetLang: 'tr', sourceLang: 'es', public: true },
      });
    });

    it('keeps an explicitly private request unflagged', async () => {
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Merhaba' }, error: null });

      const { translateText } = loadService();
      await translateText('Hola', 'tr', 'es', { isPublic: false });

      expect(mockInvoke).toHaveBeenCalledWith('translate-text', {
        body: { text: 'Hola', targetLang: 'tr', sourceLang: 'es' },
      });
    });

    it('keeps chat translations apart from regular text and separates private and public chat', async () => {
      mockInvoke.mockResolvedValueOnce({ data: { translatedText: 'Merhaba' }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: 'Selam' }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: 'Hey' }, error: null });
      const { translateText } = loadService();
      await translateText('Hola', 'tr');

      const privateChat = { isChat: true };
      await expect(translateText('Hola', 'tr', 'auto', privateChat)).resolves.toMatchObject({ translatedText: 'Selam' });
      expect(mockInvoke).toHaveBeenLastCalledWith('translate-text', {
        body: { text: 'Hola', targetLang: 'tr', sourceLang: 'auto', purpose: 'chat' },
      });
      await expect(translateText('Hola', 'tr', 'auto', { ...privateChat, isPublic: true })).resolves.toMatchObject({ translatedText: 'Hey' });
      expect(mockInvoke).toHaveBeenLastCalledWith('translate-text', {
        body: { text: 'Hola', targetLang: 'tr', sourceLang: 'auto', public: true, purpose: 'chat' },
      });
      await expect(translateText('Hola', 'tr', 'auto', privateChat)).resolves.toMatchObject({ translatedText: 'Selam' });
      expect(mockInvoke).toHaveBeenCalledTimes(3);
    });

    it('reports sameLanguage when the server says the text needed nothing', async () => {
      mockInvoke.mockResolvedValue({
        data: { translatedText: 'Hello there', sameLanguage: true },
        error: null,
      });

      const { translateText } = loadService();
      const result = await translateText('Hello there', 'en');

      // Callers use this to avoid claiming a post was translated when it was
      // handed straight back.
      expect(result.sameLanguage).toBe(true);
    });

    it('reports sameLanguage when the body comes back untouched without the flag', async () => {
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Hello there  ' }, error: null });

      const { translateText } = loadService();
      const result = await translateText('Hello there', 'en');

      expect(result.sameLanguage).toBe(true);
    });

    it('flags an unchanged answer with no matching detection as untranslated', async () => {
      mockInvoke.mockResolvedValue({ data: { translatedText: 'who be riftn', detectedLanguage: { language: 'auto', confidence: 1 } }, error: null });

      const { translateText } = loadService();
      const result = await translateText('who be riftn', 'tr');

      expect(result.sameLanguage).toBe(true);
      expect(result.untranslated).toBe(true);
    });

    it.each([false, true])('keeps English wording when the source matches the target (cached: %s)', async (cached) => {
      const text = cached ? 'The meeting starts at noon today.' : 'The meeting starts at noon tomorrow.';
      const rewrite = 'The meeting begins at midday.';
      if (cached) {
        storage.set('dehub-translation-cache-v5', JSON.stringify([
          [`${text}::en`, { translatedText: rewrite, sourceLang: 'en-US', sameLanguage: false }],
        ]));
      }
      mockInvoke.mockResolvedValue({ data: { translatedText: rewrite, detectedLanguage: { language: 'en-US' } }, error: null });
      const { translateText } = loadService();

      await expect(translateText(text, 'en')).resolves.toMatchObject({ translatedText: text, sameLanguage: true });
      expect(mockInvoke).toHaveBeenCalledTimes(cached ? 0 : 1);
    });

    it('recognizes an unlabelled echo of a chat line already in the reader language', async () => {
      const text = 'Yes, I should have a bitter coffee.';
      mockInvoke.mockResolvedValue({ data: { translatedText: text, detectedLanguage: { language: 'auto' } }, error: null });
      const { translateText } = loadService();
      const options = { isPublic: true, manualChat: true };
      const expected = { translatedText: text, sourceLang: 'en', sameLanguage: true };

      await expect(translateText(text, 'en', 'auto', options)).resolves.toEqual(expected);
      await expect(translateText(text, 'en', 'auto', options)).resolves.toEqual(expected);
      expect(mockInvoke).toHaveBeenCalledTimes(1);
    });

    it.each(['chat', 'post'])('retries stored and fresh unconfirmed %s echoes on a tap', async (kind) => {
      const chat = kind === 'chat';
      const text = 'I guess four hours of sleep is enough.';
      const echo = { translatedText: text, sourceLang: 'auto', sameLanguage: true };
      storage.set('dehub-translation-cache-v5', JSON.stringify([[`${text}::tr${chat ? '::chat-public' : ''}`, echo]]));
      mockInvoke.mockResolvedValueOnce({ data: { translatedText: text }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: 'Sanırım dört saat uyku yeterli.' }, error: null });
      const { translateText } = loadService();
      const options = chat ? { isPublic: true, isChat: true, manualChat: true } : { isPublic: true, retryUntranslated: true };

      await expect(translateText(text, 'tr', 'auto', options)).resolves.toMatchObject({ untranslated: true });
      await expect(translateText(text, 'tr', 'auto', options)).resolves.toMatchObject({
        translatedText: 'Sanırım dört saat uyku yeterli.',
        sameLanguage: false,
      });
      expect(mockInvoke).toHaveBeenCalledTimes(2);
    });

    it('does not flag text the server says is already in the target language', async () => {
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Hello there', sameLanguage: true }, error: null });

      const { translateText } = loadService();
      expect((await translateText('Hello there', 'en')).untranslated).toBeUndefined();
      expect((await translateText('Hello there', 'en', 'auto', { retryUntranslated: true })).untranslated).toBeUndefined();
      expect(mockInvoke).toHaveBeenCalledTimes(1);
    });

    it('serves a repeat request from cache without calling the function again', async () => {
      mockInvoke.mockResolvedValue({
        data: { translatedText: 'Merhaba', detectedLanguage: { language: 'es', confidence: 1 } },
        error: null,
      });

      const { translateText } = loadService();
      await translateText('Hola', 'tr', 'es');
      const second = await translateText('Hola', 'tr', 'es');

      expect(mockInvoke).toHaveBeenCalledTimes(1);
      expect(second.translatedText).toBe('Merhaba');
      expect(second.sameLanguage).toBe(false);
    });

    it('does not confuse two posts that share a long opening', async () => {
      // The cache key used to truncate at 200 characters. Persisting the cache
      // would have made a collision outlive the app, and posts sharing a long
      // prefix are reposts and templated announcements, not a thought
      // experiment.
      const shared = 'a'.repeat(400);
      mockInvoke
        .mockResolvedValueOnce({ data: { translatedText: 'first' }, error: null })
        .mockResolvedValueOnce({ data: { translatedText: 'second' }, error: null });

      const { translateText } = loadService();
      const one = await translateText(`${shared} uno`, 'tr');
      const two = await translateText(`${shared} dos`, 'tr');

      expect(one.translatedText).toBe('first');
      expect(two.translatedText).toBe('second');
      expect(mockInvoke).toHaveBeenCalledTimes(2);
    });

    it('collapses concurrent requests for the same text into one call', async () => {
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Merhaba' }, error: null });

      const { translateText } = loadService();
      const [a, b] = await Promise.all([
        translateText('Hola', 'tr', 'es'),
        translateText('Hola', 'tr', 'es'),
      ]);

      expect(mockInvoke).toHaveBeenCalledTimes(1);
      expect(a.translatedText).toBe('Merhaba');
      expect(b.translatedText).toBe('Merhaba');
    });

    it('lets a later attempt retry after a failure', async () => {
      mockInvoke
        .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
        .mockResolvedValueOnce({ data: { translatedText: 'Merhaba' }, error: null });

      const { translateText } = loadService();
      await expect(translateText('Hola', 'tr')).rejects.toThrow('boom');

      // A rejected promise must not stay pinned in the in-flight map, or every
      // later attempt at this text replays the same rejection.
      await expect(translateText('Hola', 'tr')).resolves.toMatchObject({
        translatedText: 'Merhaba',
      });
    });

    it('skips the round trip for empty text', async () => {
      const { translateText } = loadService();
      const result = await translateText('   ', 'tr');

      expect(mockInvoke).not.toHaveBeenCalled();
      expect(result.sameLanguage).toBe(true);
    });
  });

  describe('persistence', () => {
    it('reuses a translation stored by a previous launch', async () => {
      jest.useFakeTimers();
      mockInvoke.mockResolvedValue({
        data: { translatedText: 'Merhaba', detectedLanguage: { language: 'es', confidence: 1 } },
        error: null,
      });

      const first = loadService();
      await first.translateText('Hola', 'tr', 'es');
      // The write is coalesced into one timer per tick.
      jest.advanceTimersByTime(1000);
      jest.useRealTimers();

      expect(storage.getString('dehub-translation-cache-v5')).toBeTruthy();

      // A relaunch: fresh module state, same storage.
      const relaunched = loadService();
      const result = await relaunched.translateText('Hola', 'tr', 'es');

      expect(mockInvoke).toHaveBeenCalledTimes(1);
      expect(result.translatedText).toBe('Merhaba');
    });

    it('refetches a translation stored by the old provider policy', async () => {
      const legacyKey = 'dehub-translation-cache-v4';
      storage.set(legacyKey, JSON.stringify([
        ['Hola::tr', { translatedText: 'Stale answer', sourceLang: 'es' }],
      ]));
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Merhaba' }, error: null });

      const { translateText } = loadService();
      expect((await translateText('Hola', 'tr', 'es')).translatedText).toBe('Merhaba');
      expect(mockInvoke).toHaveBeenCalledTimes(1);
      expect(storage.getString(legacyKey)).toBeUndefined();
    });

    it('starts empty rather than throwing on a corrupt blob', async () => {
      storage.set('dehub-translation-cache-v5', '{not json');
      mockInvoke.mockResolvedValue({ data: { translatedText: 'Merhaba' }, error: null });

      const { translateText } = loadService();
      await expect(translateText('Hola', 'tr')).resolves.toMatchObject({
        translatedText: 'Merhaba',
      });
    });
  });

  describe('getUserLanguage', () => {
    it('follows the language chosen in Settings, not the handset', () => {
      // A Turkish reader on an English phone must not be served "translations"
      // back into English.
      const { getUserLanguage } = loadService();
      expect(getUserLanguage()).toBe('tr');
    });
  });
});
