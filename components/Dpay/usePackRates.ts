import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { peerStart, type PeerRoute } from './buyMethods';
import { packRates } from './packRates';
import type { Platform } from './peerIdentityApi';
import { currencies } from './usePeerEstimate';

export function usePackRates(local: string, tokens: number) {
  const [currency, setCurrency] = useState('USD');
  const [active, setActive] = useState(false);
  const [preferred, select] = useState<Platform>();
  const [showOther, setShowOther] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const rates = useQuery({
    queryKey: ['peer-pack-rates', currency, tokens],
    enabled: active, retry: false, staleTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const abort = new AbortController();
      const stop = () => abort.abort();
      signal.addEventListener('abort', stop);
      const timer = setTimeout(stop, 14000);
      try { return await packRates(currency, tokens, abort.signal); }
      finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
    },
  });
  const expires = rates.data?.expires;
  useEffect(() => {
    setExpired(false);
    if (!expires || !active) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [active, expires, rates.dataUpdatedAt]);
  const rows = rates.data?.rows ?? [];
  const visible = rows.filter(row => row.pay !== undefined || row.platform === preferred);
  const other = rows.filter(row => !visible.includes(row));
  if (preferred && !rows.some(row => row.platform === preferred)) visible.push({ platform: preferred });
  if (preferred) visible.sort((a, b) => Number(b.platform === preferred) - Number(a.platform === preferred));
  const chosen = preferred ? rows.find(row => row.platform === preferred) : visible.find(row => !row.deposit) ?? visible[0];
  const state = rates.isFetching ? 'loading' : rates.isError ? 'error' :
    expired || (!!expires && expires <= Date.now()) ? 'expired' : rows.some(row => row.pay) ? 'ready' : 'empty';
  function change(next: string) {
    setSearch(null);
    setShowOther(false);
    setCurrency(next);
  }
  function open(route: PeerRoute) {
    const start = peerStart(route, currencies.includes(local) ? local : 'USD');
    change(start.currency);
    select(start.preferred);
    setActive(true);
  }
  return {
    currency, active, open, change, close: () => { setActive(false); setSearch(null); },
    search, setSearch, showOther, setShowOther, other, visible, chosen, select, state, expires,
    refresh: () => void rates.refetch(), preferred,
  };
}
