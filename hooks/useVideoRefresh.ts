import { useCallback, useLayoutEffect, useRef, useState } from 'react';

interface Video {
  tokenId?: number;
  id?: string | number;
  postType?: string;
}

interface Page<T> {
  page: number;
  hasMore: boolean;
  items: T[];
}

interface VideoWindow<T> extends Page<T> {
  seen: Set<string>;
}

const key = (item: Video) => String(item.tokenId ?? item.id ?? '');

// The screen owns the initial results and ordinary scrolling. After a refresh,
// continue from the same server cursor for both refresh and load more.
export function useVideoRefresh<T extends Video>(
  scope: string | null,
  initial: Page<T>,
  fetchPage: (page: number) => Promise<Page<T>>,
  filter: (items: T[]) => T[],
) {
  const [results, setResults] = useState<VideoWindow<T> | null>(null);
  const [pending, setPending] = useState<'refresh' | 'append' | null>(null);
  const [notice, setNotice] = useState<'end' | 'more' | 'error' | null>(null);
  const owner = useRef<symbol | null>(null);

  // Keep the scroll observer stable while the screen renders.
  const inputs = useRef({ scope, initial, fetchPage, filter });
  useLayoutEffect(() => {
    inputs.current = { scope, initial, fetchPage, filter };
  });

  useLayoutEffect(() => {
    setResults(null);
    setPending(null);
    setNotice(null);
    return () => { owner.current = null; inputs.current.scope = null; };
  }, [scope]);

  const advance = useCallback(async (append = false) => {
    const { initial, fetchPage, filter } = inputs.current;
    if (!scope || inputs.current.scope !== scope || owner.current) return;
    const current = results ?? initial;
    if (!current.hasMore) {
      setNotice('end');
      return;
    }
    const request = Symbol();
    owner.current = request;
    setPending(append ? 'append' : 'refresh');
    setNotice(null);
    const seen = new Set(results?.seen ?? initial.items.map(key));
    try {
      // Sparse author and category matches can span several keyword pages.
      // Bound each gesture and retain progress even across empty pages.
      for (let step = 1; step <= 3; step++) {
        const page = await fetchPage(current.page + step);
        if (owner.current !== request) return;
        if (page.page !== current.page + step) throw new Error('Unexpected search page');
        const fresh = filter(page.items).filter(item => {
          const id = key(item);
          if (!id || seen.has(id) || (item.postType && item.postType !== 'video')) return false;
          seen.add(id);
          return true;
        });
        if (fresh.length || !page.hasMore || step === 3) {
          const items = !fresh.length ? current.items : append ? [...current.items, ...fresh] : fresh;
          setResults({ ...page, items, seen });
          if (!fresh.length) setNotice(page.hasMore ? 'more' : 'end');
          return;
        }
      }
    } catch {
      if (owner.current === request) setNotice('error');
    } finally {
      if (owner.current === request) {
        owner.current = null;
        setPending(null);
      }
    }
  }, [scope, results]);

  return { results: scope ? results : null, pending, notice, advance };
}
