jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('../services/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
jest.mock('../contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'en' }) }));

import { needsTranslation, translateTitle } from '../lib/translateTitle';
import { supabase } from '../services/supabase';

describe('needsTranslation', () => {
  it('skips plain English for English readers', () => {
    expect(needsTranslation('Morning stream', 'en')).toBe(false);
    expect(needsTranslation('123 456', 'tr')).toBe(false);
  });
  it('translates Turkish for English readers and English for others', () => {
    expect(needsTranslation('GÜNAYDIN', 'en')).toBe(true);
    expect(needsTranslation('Morning stream', 'tr')).toBe(true);
  });
});

describe('translateTitle', () => {
  it('asks once and caches', async () => {
    const invoke = supabase.functions.invoke as jest.Mock;
    invoke.mockResolvedValue({ data: { translatedText: 'Good morning' }, error: null });
    expect(await translateTitle('GÜNAYDIN', 'en')).toBe('Good morning');
    expect(await translateTitle('GÜNAYDIN', 'en')).toBe('Good morning');
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1].body).toMatchObject({ targetLang: 'en', public: true });
  });
  it('keeps the original when the answer is a paragraph', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({ data: { translatedText: 'a\nb' }, error: null });
    expect(await translateTitle('İyi akşamlar', 'en')).toBe('İyi akşamlar');
  });
});
