import { act, renderHook } from '@testing-library/react-native';
import { useImageTranslation } from '../../hooks/useImageTranslation';
import { translateImage } from '../../services/translation.service';

const mockConsent = { given: true };
jest.mock('../../services/translation.service', () => ({
  getUserLanguage: jest.fn(() => 'tr'),
  translateImage: jest.fn(),
}));
jest.mock('../../libs/ai-consent', () => ({ hasAiConsent: () => mockConsent.given, ensureAiConsent: async () => mockConsent.given }));
jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock('../../config/env', () => ({ CDN_BASE_URL: 'https://images.invalid' }));
jest.mock('../../libs/storage', () => ({ storage: {} }));

const words = (text: string) => ({ extractedText: text, translatedText: `${text}-tr`, sourceLang: 'en', hasText: true });
const pic = (post: string, n: number) => `https://images.invalid/${post}/${n}.jpg`;

beforeEach(() => { mockConsent.given = true; jest.mocked(translateImage).mockReset(); });

it('reads every picture of a post, in order, and one failure leaves the others alone', async () => {
  jest.mocked(translateImage).mockImplementation(async (url) => {
    if (url === pic('a', 2)) throw new Error('nope');
    return words(url.slice(-5, -4));
  });
  const { result } = renderHook(() => useImageTranslation());
  await act(async () => { await result.current.translateImages([1, 2, 3, 4, 5].map((n) => pic('a', n))); });
  expect(result.current.pages.map((p) => p.result?.translatedText ?? p.error)).toEqual(['1-tr', 'nope', '3-tr', '4-tr', '5-tr']);
  expect(result.current.pages.some((p) => p.loading)).toBe(false);
});

it('closing the sheet stops the pictures not read yet', async () => {
  const waiting: (() => void)[] = [];
  jest.mocked(translateImage).mockImplementation((url) => new Promise((done) => waiting.push(() => done(words(url)))));
  const { result } = renderHook(() => useImageTranslation());
  await act(async () => { void result.current.translateImages([1, 2, 3, 4, 5].map((n) => pic('b', n))); });
  expect(waiting).toHaveLength(3);
  act(() => result.current.clearResult());
  await act(async () => { waiting.forEach((go) => go()); });
  expect(translateImage).toHaveBeenCalledTimes(3);
  expect(result.current.pages).toEqual([]);
});

it('sends nothing when the reader says no', async () => {
  mockConsent.given = false;
  const { result } = renderHook(() => useImageTranslation());
  let agreed: boolean | undefined;
  await act(async () => { agreed = await result.current.translateImages([pic('c', 1), pic('c', 2)]); });
  expect(agreed).toBe(false);
  expect(translateImage).not.toHaveBeenCalled();
});
