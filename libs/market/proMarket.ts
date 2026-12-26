import { tokensWord } from "../token-label";
/**
 * Pro NFT market (riftn.com/nftmarket on web, the NftMarketPro screen here):
 * the trader desk. Same data and rules as web src/lib/market/proMarket.ts.
 *
 * OpenSea collections come through /market/discover; Riftn Posts come from
 * Riftn's own Seaport book, so a Riftn sweep is one transaction.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ethers } from "ethers";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDhbSymbol } from "../dhb-symbols";
import { quote } from "./useMarketBook";
import { collect, type MarketActivityEvent } from "../../services/collect.service";
import { pollLoaded } from "../poll-loaded";
import {
  buyOpenSea,
  fillListings,
  listingPostTokenId,
  nftMarket,
  type MarketOrder,
  type OpenSeaListing,
  type Signer,
} from "../../services/nft-market.service";

export type ProBoard = "trending" | "volume" | "gainers" | "losers" | "floor" | "saved";
export type ProPeriod = "1h" | "24h" | "7d" | "30d";

export interface Ranked {
  slug?: string;
  name: string;
  image: string | null;
  chain?: string;
  verified?: boolean;
  floor?: number | null;
  unit?: string;
  change?: number | null;
  volume?: number | null;
  volumeUnit?: string;
  sales?: number | null;
  owners?: number | null;
  spark?: number[];
  offer?: number | null;
  offerUnit?: string;
  tokenId?: string;
}

export interface Lot {
  key: string;
  name: string;
  image: string | null;
  contract: string;
  tokenId: string;
  chainId: number;
  price: number | null;
  unit: string;
  rarity?: number | null;
  postTokenId?: string;
  buy: { kind: "opensea"; listing: OpenSeaListing } | { kind: "riftn"; order: MarketOrder } | null;
}

export interface OfferLevel { price: number; quantity: number; makers: number }
export interface OfferBook { unit: string; top: number | null; levels: OfferLevel[]; count: number; pooled: number }

export const RIFTN = "riftn";
export const OPENSEA_CHAIN_ID: Record<string, number> = { ethereum: 1, base: 8453 };

// Hermes builds a formatter per toLocaleString call; keep them.
let whole: Intl.NumberFormat | undefined;
let one: Intl.NumberFormat | undefined;
let three: Intl.NumberFormat | undefined;
let sig: Intl.NumberFormat | undefined;
const fmt = (f: () => Intl.NumberFormat, v: number) => {
  try { return f().format(v); } catch { return String(Math.round(v * 1000) / 1000); }
};

/** Prices read short and stay exact enough to trade on: 0.0748, 1.65, 179.3. */
export function priceText(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1000) return fmt(() => (whole ??= new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })), v);
  if (a >= 100) return fmt(() => (one ??= new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })), v);
  if (a >= 1) return fmt(() => (three ??= new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 })), v);
  return fmt(() => (sig ??= new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 })), v);
}
export const unitText = (u?: string | null) => (!u ? "" : isDhbSymbol(u) ? tokensWord() : u);
export const changeText = (v?: number | null) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`);
/** Green for up, red for down, neither for a price that did not move. */
export const moveOf = (v?: number | null): 'up' | 'down' | 'muted2' => (v == null || Math.abs(v) < 0.05 ? 'muted2' : v > 0 ? 'up' : 'down');

/** The cheapest `n` buyable lots, in one chain and one coin, at or under `maxEach`. */
export function pickSweep(lots: Lot[], n: number, maxEach?: number | null): Lot[] {
  const buyable = lots.filter((l) => l.buy && l.price != null && l.price > 0).sort((a, b) => a.price! - b.price!);
  const first = buyable[0];
  if (!first || n <= 0) return [];
  return buyable
    .filter((l) => l.chainId === first.chainId && l.unit === first.unit && l.buy!.kind === first.buy!.kind)
    .filter((l) => maxEach == null || l.price! <= maxEach)
    .slice(0, n);
}

/** Listings per price band from the floor up. */
export function depth(lots: Lot[], bands = 10): Array<{ from: number; count: number }> {
  const prices = lots.map((l) => l.price).filter((p): p is number => p != null && p > 0).sort((a, b) => a - b);
  if (!prices.length) return [];
  const lo = prices[0];
  const hi = prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.9))];
  if (hi <= lo) return [{ from: lo, count: prices.length }];
  const step = (hi - lo) / bands;
  const out = Array.from({ length: bands }, (_, i) => ({ from: lo + i * step, count: 0 }));
  for (const p of prices) out[Math.min(bands - 1, Math.floor((p - lo) / step))].count++;
  return out;
}

export function riftnOfferBook(orders: MarketOrder[]): OfferBook {
  const rows = orders
    .filter((o) => o.kind === "offer" && o.status === "active")
    .map((o) => ({ price: Number(ethers.utils.formatUnits(o.price, o.currencyDecimals)), unit: unitText(o.currencySymbol), quantity: Math.max(1, Number(o.amount) || 1) }))
    .filter((r) => r.price > 0);
  const unit = rows[0]?.unit ?? "";
  const levels: OfferLevel[] = [];
  for (const r of rows.filter((x) => x.unit === unit).sort((a, b) => b.price - a.price)) {
    const last = levels[levels.length - 1];
    if (last && last.price === r.price) { last.quantity += r.quantity; last.makers++; }
    else levels.push({ price: r.price, quantity: r.quantity, makers: 1 });
  }
  return {
    unit,
    top: levels[0]?.price ?? null,
    levels: levels.slice(0, 12),
    count: levels.reduce((s, l) => s + l.quantity, 0),
    pooled: levels.reduce((s, l) => s + l.price * l.quantity, 0),
  };
}

export function riftnLot(o: MarketOrder): Lot {
  return {
    key: `r:${o.orderHash}`,
    name: o.nftName?.trim() || `#${o.tokenId}`,
    image: o.nftImage,
    contract: o.contract,
    tokenId: o.tokenId,
    chainId: o.chainId,
    price: Number(ethers.utils.formatUnits(quote(o).toString(), o.currencyDecimals)),
    unit: unitText(o.currencySymbol),
    postTokenId: listingPostTokenId(o),
    buy: { kind: "riftn", order: o },
  };
}

type OsLot = { slug: string; chain: string; contract: string; tokenId: string; name: string; image: string | null; rarity?: number | null; price: number; unit: string; listing: OpenSeaListing | null };
export function openSeaLot(r: OsLot): Lot {
  return {
    key: `o:${r.contract}:${r.tokenId}`,
    name: r.name,
    image: r.image,
    contract: r.contract,
    tokenId: r.tokenId,
    chainId: OPENSEA_CHAIN_ID[r.chain] ?? 0,
    price: r.price,
    unit: unitText(r.unit),
    rarity: r.rarity,
    buy: r.listing ? { kind: "opensea", listing: r.listing } : null,
  };
}

export function useRankings(board: ProBoard, period: ProPeriod, search: string, active: boolean) {
  const mode = search.length >= 2 ? "search" : board;
  const window = mode === "volume" && period === "1h" ? "24h" : period;
  return useQuery({
    queryKey: ["nft-pro", "rankings", mode, window, search],
    queryFn: () => nftMarket.discover<{ rows: Ranked[] }>({ mode, period: window, rich: "1", ...(mode === "search" ? { search } : {}) }),
    enabled: active && mode !== "saved",
    staleTime: 60_000,
    refetchInterval: pollLoaded(active ? 90_000 : false),
    // Typing keeps the last results. Another board or window is another list:
    // the old one stood there for seconds as if nothing had been picked.
    placeholderData: (prev, asked) => (mode === "search" && asked?.queryKey[2] === "search" ? prev : undefined),
  });
}

export function useRiftnRow(active: boolean) {
  const collections = useQuery({ queryKey: ["nft-pro", "riftn-collections"], queryFn: () => nftMarket.collections({ limit: 12 }), enabled: active, staleTime: 60_000 });
  const showcase = useQuery({ queryKey: ["nft-pro", "riftn-showcase-head"], queryFn: () => nftMarket.showcase({ limit: 1 }), enabled: active, staleTime: 120_000 });
  return useMemo(() => {
    const dehub = (collections.data?.items ?? []).filter((c) => c.isDehub);
    const per = showcase.data?.collections ?? [];
    const cheapest = dehub.filter((c) => c.floor).sort((a, b) => b.listed - a.listed)[0];
    return {
      loading: collections.isLoading || showcase.isLoading,
      floor: cheapest?.floor ? Number(ethers.utils.formatUnits(cheapest.floor.amount, cheapest.floor.decimals)) : null,
      unit: unitText(cheapest?.floor?.symbol),
      listed: dehub.reduce((s, c) => s + (c.listed || 0), 0),
      minted: per.reduce((s, c) => s + (c.minted || 0), 0),
      sales: dehub.reduce((s, c) => s + (c.sales || 0), 0),
      chains: [...new Set([...dehub.map((c) => c.chainId), ...per.map((c) => c.chainId)])].filter(Boolean),
      busiestChain: [...dehub].sort((a, b) => b.listed - a.listed)[0]?.chainId ?? per[0]?.chainId ?? 56,
    };
  }, [collections.data, collections.isLoading, showcase.data, showcase.isLoading]);
}

export interface Desk {
  lots: Lot[];
  loading: boolean;
  error: boolean;
  refetch: () => unknown;
  book: OfferBook | null;
  head: { name: string; image: string | null; verified?: boolean } | null;
  stats: { floor: number | null; unit: string; volume: number | null; volumeUnit: string; owners: number | null; change: number | null } | null;
}

export function useDesk(slug: string, chainId: number, period: ProPeriod, viewer: string, active: boolean): Desk {
  const riftn = slug === RIFTN;
  const os = !riftn && !!slug;
  const listings = useQuery({
    queryKey: ["nft-pro", "lots", slug, riftn ? chainId : 0],
    queryFn: async (): Promise<Lot[]> => {
      if (!riftn) return (await nftMarket.discover<{ rows: OsLot[] }>({ mode: "listings", slug })).rows.map(openSeaLot);
      const [listed, minted] = await Promise.all([
        nftMarket.orders({ kind: "listing", status: "active", dehub: "true", chainId, sort: "price_asc", limit: 60 }),
        nftMarket.showcase({ chainId, limit: 30 }).catch(() => ({ items: [], collections: [] })),
      ]);
      const forSale = listed.items.filter((o) => (o.items?.length ?? 1) === 1).map(riftnLot);
      const seen = new Set(forSale.map((l) => `${l.contract}:${l.tokenId}`));
      const rest: Lot[] = minted.items
        .filter((n) => !seen.has(`${n.contract}:${n.tokenId}`))
        .map((n) => ({ key: `m:${n.contract}:${n.tokenId}`, name: n.name?.trim() || `#${n.tokenId}`, image: n.image, contract: n.contract, tokenId: n.tokenId, chainId: n.chainId, price: null, unit: "", postTokenId: n.tokenId, buy: null }));
      return [...forSale, ...rest];
    },
    enabled: active && !!slug,
    staleTime: 15_000,
    refetchInterval: pollLoaded(active ? 30_000 : false),
  });
  const offers = useQuery({
    queryKey: ["nft-pro", "offers", slug, riftn ? chainId : 0],
    queryFn: async (): Promise<OfferBook> => riftn
      ? riftnOfferBook((await nftMarket.orders({ kind: "offer", status: "active", dehub: "true", chainId, limit: 60 })).items)
      : (await nftMarket.discover<{ book: OfferBook }>({ mode: "offers", slug })).book,
    enabled: active && !!slug,
    staleTime: 30_000,
    refetchInterval: pollLoaded(active ? 45_000 : false),
  });
  const history = useQuery({
    queryKey: ["nft-pro", "history", slug, period],
    queryFn: () => nftMarket.discover<{ collection: Ranked; chart?: { change: number | null } }>({ mode: "history", slug, period }),
    enabled: active && os,
    staleTime: 120_000,
  });
  const lots = useMemo(() => (listings.data ?? []).filter((l) => !(l.buy?.kind === "riftn" && l.buy.order.maker.toLowerCase() === viewer)), [listings.data, viewer]);
  const c = history.data?.collection;
  const stats = useMemo(() => {
    if (os) {
      if (!c) return null;
      return { floor: c.floor ?? null, unit: unitText(c.unit), volume: c.volume ?? null, volumeUnit: unitText(c.volumeUnit), owners: c.owners ?? null, change: history.data?.chart?.change ?? null };
    }
    const listed = lots.filter((l) => l.price != null);
    return lots.length ? { floor: listed[0]?.price ?? null, unit: listed[0]?.unit ?? "", volume: null, volumeUnit: "", owners: null, change: null } : null;
  }, [os, c, history.data, lots]);
  return {
    lots,
    loading: listings.isLoading,
    error: listings.isError,
    refetch: listings.refetch,
    book: offers.data ?? null,
    head: c ? { name: c.name, image: c.image, verified: c.verified } : null,
    stats,
  };
}

export type TapeKind = "all" | "sale" | "listing" | "offer" | "mint";
export const tapeKindOf = (verb: MarketActivityEvent["verb"]): TapeKind | null =>
  verb === "bought" || verb === "won" || verb === "claimed" ? "sale"
    : verb === "listed" || verb === "fractioned" || verb === "auctioned" ? "listing"
    : verb === "offered" ? "offer"
    : verb === "minted" || verb === "dropped" ? "mint"
    : null;

export function useTape(active: boolean) {
  return useQuery({
    queryKey: ["nft-pro", "tape"],
    queryFn: () => collect.activity({ includePayments: false, limit: 40 }),
    enabled: active,
    staleTime: 10_000,
    refetchInterval: pollLoaded(active ? 15_000 : false),
  });
}

/** Collections starred on this device. */
export function useWatchlist(viewer: string) {
  const key = "riftn:collection-watch:1:" + (viewer || "guest");
  const [state, setState] = useState<{ key: string; rows: Ranked[] }>({ key: "", rows: [] });
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key).then((raw) => {
      const list = JSON.parse(raw || "[]");
      if (live) setState({ key, rows: Array.isArray(list) ? list.filter((x) => x && typeof x.slug === "string") : [] });
    }).catch(() => { if (live) setState({ key, rows: [] }); });
    return () => { live = false; };
  }, [key]);
  const rows = state.key === key ? state.rows : [];
  const has = (r: Ranked) => !!r.slug && rows.some((c) => c.slug === r.slug);
  const toggle = (r: Ranked) => {
    if (!r.slug || state.key !== key) return;
    const { name, image, slug, chain, verified } = r;
    const next = has(r) ? rows.filter((c) => c.slug !== slug) : [{ name, image, slug, chain, verified }, ...rows];
    setState({ key, rows: next });
    void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
  };
  return { rows, has, toggle };
}

/** Riftn listings in one Seaport transaction; OpenSea ones one after another. */
export async function buyLots(s: Signer, lots: Lot[], onStep?: (done: number, total: number) => void): Promise<number> {
  if (!lots.length) return 0;
  if (lots.every((l) => l.buy?.kind === "riftn")) {
    let confirmed = 0;
    await fillListings(s, lots.map((l) => (l.buy as { kind: "riftn"; order: MarketOrder }).order), (n) => { confirmed = n; });
    onStep?.(confirmed, lots.length);
    return confirmed;
  }
  let done = 0;
  for (const l of lots) {
    if (l.buy?.kind !== "opensea") continue;
    onStep?.(done, lots.length);
    try {
      await buyOpenSea(s, l.buy.listing);
      done++;
    } catch (e) {
      if (done === 0) throw e;
      break;
    }
  }
  onStep?.(done, lots.length);
  return done;
}
