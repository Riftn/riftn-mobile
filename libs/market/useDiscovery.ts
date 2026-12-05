import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { nftMarket, type OpenSeaListing } from '../../services/nft-market.service';
const request = nftMarket.discover;
const storage = {
  read: (key: string) => AsyncStorage.getItem(key),
  write: (key: string, value: string) => AsyncStorage.setItem(key, value),
};
export type Entry = {
  slug?: string; name: string; image: string | null; chain?: string; verified?: boolean;
  floor?: number | null; unit?: string; volume?: number | null; volumeUnit?: string; sales?: number | null;
  change?: number | null; owners?: number | null; tokenId?: string; contract?: string; mints?: number; chainId?: number;
  rarity?: number | null; traits?: string[][]; type?: string; price?: number | null; at?: string | number;
};
type Page = { rows: Entry[]; next?: string | null };
type History = { collection: Entry; chart?: { points: number[]; change: number | null; unit: string } };
export const boards = [
  ['trending', 'Trending'], ['floor', 'Highest floor'], ['creators', 'Riftn creators'], ['volume', 'Top volume'], ['sales', 'Most sales'],
  ['gainers', 'Gainers'], ['losers', 'Losers'], ['new', 'New collections'], ['saved', 'Watchlist'],
];
export const orders = [['listed', 'For sale'], ['all', 'All NFTs'], ['rare', 'Rarest'], ['latest', 'Newest'], ['activity', 'Activity']];
export const networks = [['', 'All chains'], ['ethereum', 'Ethereum'], ['base', 'Base']];
export const display = (v?: number | null, symbol = '') => v == null || !Number.isFinite(v) ? '—' :
  v.toLocaleString(undefined, { maximumSignificantDigits: 5 }) + (symbol ? ' ' + symbol : '');
export const keyOf = (r: Entry) => [r.slug, r.chain, r.chainId, r.contract, r.tokenId, r.type, r.at].join(':');
export const changeText = (v?: number | null) => v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
export const dateText = (at?: string | number) => {
  const d = new Date(/^\d+$/.test(String(at)) ? Number(at) * (Number(at) < 1e12 ? 1000 : 1) : String(at));
  return Number.isFinite(+d) ? d.toLocaleString() : '';
};
export function useDiscovery(viewer: string, active: boolean, canTrade: boolean) {
  const [board, setBoard] = useState('trending');
  const [period, setPeriod] = useState('24h');
  const [chain, setChain] = useState('');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [collection, setCollection] = useState<Entry | null>(null);
  const [item, setItem] = useState<Entry | null>(null);
  const [order, setOrder] = useState('listed');
  const [filters, setFilters] = useState({ trait: '', value: '', rarity: '' });
  const [draft, setDraft] = useState(filters);
  const [saved, setSaved] = useState<{ key: string; rows: Entry[] }>({ key: '', rows: [] });
  const [saveError, setSaveError] = useState(false);
  const storageKey = 'riftn:collection-watch:1:' + (viewer || 'guest');
  const watch = useMemo(() => saved.key === storageKey ? saved.rows : [], [saved, storageKey]);
  useEffect(() => {
    let current = true;
    storage.read(storageKey).then(raw => {
      const rows = JSON.parse(raw || '[]');
      if (current) setSaved({ key: storageKey, rows: Array.isArray(rows) ? rows.filter(x => x && typeof x.slug === 'string') : [] });
    }).catch(() => { if (current) { setSaved({ key: storageKey, rows: [] }); setSaveError(true); } });
    return () => { current = false; };
  }, [storageKey]);
  const watching = (r: Entry) => watch.some(c => c.slug === r.slug);
  const toggle = (r: Entry) => {
    if (!r.slug || saved.key !== storageKey) return;
    const { name, image, slug, chain, verified } = r;
    const rows = watching(r) ? watch.filter(c => c.slug !== slug) : [{ name, image, slug, chain, verified }, ...watch];
    setSaved({ key: storageKey, rows });
    setSaveError(false);
    storage.write(storageKey, JSON.stringify(rows)).catch(() => setSaveError(true));
  };
  useEffect(() => {
    const id = setTimeout(() => setSearch(input.trim()), 380);
    return () => clearTimeout(id);
  }, [input]);
  const clear = () => {
    const reset = { trait: '', value: '', rarity: '' };
    setDraft(reset); setFilters(reset);
  };
  const select = (mode: string) => {
    setBoard(mode); setInput(''); setSearch('');
    if (mode === 'new' && !chain) setChain('ethereum');
    if (['sales', 'volume'].includes(mode) && period === '1h') setPeriod('24h');
  };
  const open = (r: Entry) => {
    if (r.tokenId) { setItem(r); return; }
    setCollection(r); setOrder('listed'); clear();
  };
  const back = () => {
    if (item) { setItem(null); return; }
    if (['sales', 'volume'].includes(board) && period === '1h') setPeriod('24h');
    setCollection(null);
  };
  const slug = collection?.slug || '';
  const mode = slug ? order === 'activity' ? 'activity' : 'items' : search.length >= 2 ? 'search' : board;
  const network = mode === 'creators' ? '' : slug ? (networks.some(([v]) => v === collection?.chain) ? collection?.chain || '' : '') : chain;
  const periods = (['sales', 'volume'].includes(mode) ? ['24h','7d','30d'] : ['1h','24h','7d','30d']).map(v => [v, v.toUpperCase()]);
  const params: Record<string, string> = { mode, chain: network, ...(!slug ? { period } : {}), ...(slug ? { slug } : {}), ...(mode === 'items' ? { sort: order, ...filters } : {}),
    ...(mode === 'search' ? { search } : {}) };
  const busy = !slug && (input.trim() !== search || search.length === 1);
  const feed = useInfiniteQuery({
    queryKey: ['nft-market', 'discover', params, viewer],
    initialPageParam: '', queryFn: ({ pageParam }) => request<Page>({ ...params, cursor: pageParam }),
    getNextPageParam: (last, _pages, _param, params) => last.next && !params.includes(last.next) ? last.next : undefined,
    enabled: active && !busy && mode !== 'saved' && !item, retry: 1, staleTime: mode === 'activity' ? 15000 : 90000,
    refetchInterval: query => active && mode === 'activity' && !item && (query.state.data?.pages.length ?? 0) <= 1 ? 30000 : false, refetchOnWindowFocus: false,
  });
  const details = useQuery({ queryKey: ['nft-market', 'history', slug, network, period, viewer],
    queryFn: () => request<History>({ mode: 'history', slug, chain: network, period }),
    enabled: active && !!slug, retry: 1, staleTime: 120000 });
  const quote = useQuery({ queryKey: ['nft-market', 'quote', item && keyOf(item), viewer],
    queryFn: () => request<{ listing: OpenSeaListing | null }>({ mode: 'quote', slug: item!.slug!, tokenId: item!.tokenId!,
      contract: item!.contract!, chain: item!.chain || '' }),
    enabled: active && canTrade && !!item?.slug && !!item.tokenId && !!item.contract && ['', 'base', 'ethereum'].includes(item.chain || ''),
    retry: false, staleTime: 0, gcTime: 0 });
  const listing = canTrade && item && !quote.isError && !quote.isFetching && quote.data?.listing ? { ...quote.data.listing, nftName: item.name, nftImage: item.image,
    collectionName: collection?.name || quote.data.listing.collectionName } : null;
  const rows = useMemo(() => {
    if (mode === 'saved') return watch;
    if (busy) return [];
    const seen = new Set<string>();
    return (feed.data?.pages || []).flatMap(p => p.rows).filter(row => {
      const k = keyOf(row);
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
  }, [feed.data, busy, mode, watch]);
  const movers = mode === 'gainers' || mode === 'losers';
  const hint = movers ? 'Floor movement among the top 20 trending collections' :
    mode === 'creators' ? 'Ranked by public Riftn mints · Open the latest mint' :
    mode === 'saved' ? 'Collections saved on this device' :
    mode === 'search' ? 'OpenSea collections and NFTs' :
    mode === 'activity' ? (feed.data?.pages.length ?? 0) > 1 ? 'Sales and listings · Viewing older activity' : 'Sales and listings · Refreshes every 30 seconds' :
    mode === 'new' ? 'Recently created on OpenSea' : 'OpenSea';
  const canApply = !!draft.trait.trim() === !!draft.value.trim() && (!draft.rarity || /^[1-9]\d{0,8}$/.test(draft.rarity));
  const apply = () => { if (canApply) setFilters({ trait: draft.trait.trim(), value: draft.value.trim(), rarity: draft.rarity }); };
  const filterBy = (trait: string, value: string) => {
    const next = { trait, value, rarity: '' };
    setDraft(next); setFilters(next); setItem(null); setOrder('all');
  };
  const status = busy ? input.trim().length === 1 ? 'Type at least two characters' : 'Searching…' :
    mode === 'saved' ? !rows.length ? 'Tap a star to save a collection here' : '' :
    feed.isLoading ? 'Loading…' : feed.isError ? 'Market data unavailable. Try again.' :
    !rows.length ? feed.hasNextPage ? 'No visible matches on this page' : 'No results for these filters' : '';
  const more = () => { if (feed.hasNextPage && !feed.isFetching && !busy && mode !== 'saved') void feed.fetchNextPage(); };
  return { board, select, period, periods, setPeriod, chain, setChain, input, setInput, search, collection, item, open, back,
    order, setOrder, filters, draft, setDraft, clear, canApply, apply, filterBy, watching, toggle, saveError, mode, movers, hint,
    rows, feed, details, quote, listing, status, more, busy, params };
}
