import { useState, useCallback, useRef } from 'react';
import { useTranslation as _useCopy } from 'react-i18next';
import {
  translateImage as translateImageFn,
  type ImageTranslateResponse,
  getUserLanguage,
} from '../services/translation.service';
import { ensureAiConsent, hasAiConsent } from '../libs/ai-consent';
import { cdnImageSource } from '../libs/cdnImage';
import { errorLine } from '../libs/friendly-error';

const cache = new Map<string, ImageTranslateResponse>();

function cacheKey(imageUrl: string, lang: string): string {
  return JSON.stringify([cdnImageSource(imageUrl), lang]);
}

/** One picture of a post that has several. */
export interface ImageTranslationPage {
  url: string;
  loading: boolean;
  error: string | null;
  result: ImageTranslateResponse | null;
}

/** Pictures of one post read at the same time. */
const AT_ONCE = 3;

export function useImageTranslation() {
  const { t: _copy } = _useCopy();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImageTranslateResponse | null>(null);
  /** Set by `translateImages`: every picture of the post, in the post's order. */
  const [pages, setPages] = useState<ImageTranslationPage[]>([]);
  // Which request is current. Starting another or clearing the result moves it
  // on, so an answer that arrives after the sheet was closed (or after its card
  // moved on to another post) is dropped instead of showing up next time.
  const reqRef = useRef(0);

  const translateImage = useCallback(async (imageUrl: string) => {
    const id = ++reqRef.current;
    // Resolved per call, not once at import: the language is settled from
    // storage after boot and can change from the Settings picker. Reading it
    // at module scope pinned every OCR translation to the startup default
    // ("en"), which is why the sheet kept returning the untranslated original.
    const lang = getUserLanguage();
    const key = cacheKey(imageUrl, lang);
    const cached = cache.get(key);
    if (cached) {
      setResult(cached);
      setError(null);
      // An earlier request no longer clears the spinner itself.
      setIsLoading(false);
      return cached;
    }

    if (!hasAiConsent() && !(await ensureAiConsent())) return null;

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await translateImageFn(imageUrl, lang);
      cache.set(key, res);
      if (id === reqRef.current) setResult(res);
      return res;
    } catch (err) {
      if (id === reqRef.current) setError(errorLine(err, _copy("copy.f99f7b6a0421", { defaultValue: "Image translation failed" })));
      return null;
    } finally {
      if (id === reqRef.current) setIsLoading(false);
    }
  }, [_copy]);

  const translateImages = useCallback(async (imageUrls: string[]) => {
    const id = ++reqRef.current;
    const lang = getUserLanguage();
    setPages(imageUrls.map((url) => ({ url, loading: true, error: null, result: null })));
    const agreed = hasAiConsent() || (await ensureAiConsent());
    const settle = (at: number, page: Partial<ImageTranslationPage>) => {
      if (id !== reqRef.current) return;
      setPages((all) => all.map((one, i) => (i === at ? { ...one, ...page, loading: false } : one)));
    };
    let next = 0;
    const reader = async () => {
      while (next < imageUrls.length && id === reqRef.current) {
        const at = next++;
        const key = cacheKey(imageUrls[at], lang);
        try {
          const res = cache.get(key) ?? (await translateImageFn(imageUrls[at], lang));
          cache.set(key, res);
          settle(at, { result: res });
        } catch (err) {
          settle(at, { error: err instanceof Error ? err.message : _copy("copy.f99f7b6a0421", { defaultValue: "Image translation failed" }) });
        }
      }
    };
    if (agreed) await Promise.all(Array.from({ length: AT_ONCE }, reader));
    return agreed;
  }, [_copy]);

  const clearResult = useCallback(() => {
    reqRef.current += 1;
    setPages([]);
    setResult(null);
    setError(null);
    setIsLoading(false);
  }, []);

  return { isLoading, error, result, pages, translateImage, translateImages, clearResult };
}
