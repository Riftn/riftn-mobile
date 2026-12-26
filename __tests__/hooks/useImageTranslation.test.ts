import { act, renderHook } from '@testing-library/react-native';
import { useImageTranslation } from '../../hooks/useImageTranslation';
import { getUserLanguage, translateImage } from '../../services/translation.service';

jest.mock('../../services/translation.service', () => ({
  getUserLanguage: jest.fn(() => 'en'),
  translateImage: jest.fn(),
}));
jest.mock('../../libs/ai-consent', () => ({ hasAiConsent: () => true }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: jest.fn() }) }));
jest.mock('../../config/env', () => ({ CDN_BASE_URL: 'https://images.invalid' }));
jest.mock('../../libs/storage', () => ({ storage: {} }));

it('keeps distinct sources with the same URL tail separate across cache hits and languages', async () => {
  const tail = 'x'.repeat(60) + '.jpg';
  const first = 'https://images.invalid/first/' + tail;
  const second = 'https://images.invalid/second/' + tail;
  jest.mocked(translateImage).mockImplementation(async (url, lang) => ({
    extractedText: url === first ? 'un' : 'deux',
    translatedText: lang === 'de' ? 'eins' : url === first ? 'one' : 'two',
    sourceLang: 'fr',
    hasText: true,
  }));

  const { result } = renderHook(() => useImageTranslation());
  async function read(url: string) {
    await act(async () => { await result.current.translateImage(url); });
    return result.current.result?.translatedText;
  }

  expect(await read(first)).toBe('one');
  expect(await read(second)).toBe('two');
  expect(await read(first)).toBe('one');
  expect(await read(first + '.w400.webp')).toBe('one');
  expect(translateImage).toHaveBeenCalledTimes(2);

  jest.mocked(getUserLanguage).mockReturnValueOnce('de');
  expect(await read(first)).toBe('eins');
  expect(await read(first)).toBe('one');
  expect(translateImage).toHaveBeenCalledTimes(3);
});
