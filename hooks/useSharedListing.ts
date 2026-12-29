import { useEffect, useRef } from 'react';

// A share is a one-time navigation request. Refreshes must not reopen a dismissed listing.
export function useSharedListing<T extends { username: string }>(
  handle: string, search: string, rows: readonly T[] | undefined,
  select: (row: T | null) => void, reset: (handle: string) => void,
) {
  const pending = useRef('');
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => {
    pending.current = handle.trim().replace(/^@/, '').toLowerCase();
    if (!pending.current) return;
    select(null);
    resetRef.current(pending.current);
  }, [handle, select]);
  useEffect(() => {
    if (!pending.current || search !== pending.current) return;
    const exact = rows?.find(row => row.username.toLowerCase() === pending.current);
    if (!exact) return;
    pending.current = '';
    select(exact);
  }, [search, rows, select, handle]);
}
