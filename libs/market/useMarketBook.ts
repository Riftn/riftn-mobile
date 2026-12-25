import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { currentPrice } from "./seaport";
import { nftMarket, type MarketOrder, type MarketCollection } from "../../services/nft-market.service";

export type BookTab = "items" | "bids" | "sales";

export function quote(order: MarketOrder) {
  return order.endPrice && order.endPrice !== order.price && order.status === "active"
    ? currentPrice(order.components)
    : BigInt(order.price);
}

export const assetKey = (o: MarketOrder) => [o.chainId, o.contract, o.tokenId].join("/");
const currencyKey = (o: MarketOrder) => [o.chainId, o.currency, o.currencyDecimals].join("/");
const single = (o: MarketOrder) => (o.items?.length ?? 1) === 1 && o.amount === "1";
const fixed = (o: MarketOrder) => !o.endPrice || o.endPrice === o.price;

function comparePrice(a: MarketOrder, b: MarketOrder) {
  const left = quote(a);
  const right = quote(b);
  return left === right ? 0 : left < right ? -1 : 1;
}

// Never rank ETH against RIFT or compare different networks by their raw amounts.
export function orderByPrice(rows: MarketOrder[], descending = false) {
  return [...rows].sort((a, b) => currencyKey(a).localeCompare(currencyKey(b))
    || (descending ? comparePrice(b, a) : comparePrice(a, b)));
}

export function marketStats(asks: MarketOrder[], bids: MarketOrder[], sales: MarketOrder[], days: number) {
  const units = asks.filter(single);
  const group = units[0] ?? asks[0] ?? bids[0] ?? sales[0];
  const sameMarket = (o: MarketOrder) => group && o.chainId === group.chainId && o.contract === group.contract;
  const prices = units.filter(o => sameMarket(o) && currencyKey(o) === currencyKey(group));
  const floor = prices.sort(comparePrice)[0];
  const offers = orderByPrice(bids.filter(o => sameMarket(o) && single(o)), true);
  const top = offers[0];
  const levels = new Map<string, number>();
  for (const bid of offers) {
    if (currencyKey(bid) !== currencyKey(top)) continue;
    levels.set(bid.price, (levels.get(bid.price) ?? 0) + 1);
  }
  // A falling listing's start price is not the settled price. Only chart known fills.
  const recent = sales.filter(o => sameMarket(o) && single(o) && fixed(o) && !!o.filledAt);
  const series = recent.filter(o => currencyKey(o) === currencyKey(recent[0]));
  const history = series.filter(o => Date.parse(o.filledAt!) >= Date.now() - days * 86400000).reverse();
  const values = history.map(o => Number(o.price));
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const points = values.map((n, i) => [i * 300 / Math.max(1, values.length - 1), range ? 76 - 70 * (n - min) / range : 41].join(",")).join(" ");
  const last = new Map<string, MarketOrder>();
  for (const sale of sales) {
    if (single(sale) && fixed(sale) && !last.has(assetKey(sale))) last.set(assetKey(sale), sale);
  }
  const best = (item: MarketOrder) => {
    if (!single(item)) return;
    const eligible = bids.filter(b => b.chainId === item.chainId && b.contract === item.contract && single(b)
      && b.standard === item.standard && (b.isCollection || b.tokenId === item.tokenId));
    const same = eligible.filter(b => currencyKey(b) === currencyKey(item));
    const comparable = same.length ? same : eligible;
    if (new Set(comparable.map(currencyKey)).size > 1) return;
    return comparable.sort((a, b) => comparePrice(b, a))[0];
  };
  return { group, floor, top, best, last, history, points, levels: [...levels].slice(0, 5) };
}

export function useMarketBook(
  listings: MarketOrder[], collection: MarketCollection | null, chain: number | "all",
  riftnOnly: boolean, enabled: boolean, viewer: string,
) {
  const { t } = useTranslation();
  const postsName = t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" });
  const [pro, setPro] = useState(false);
  const [section, setSection] = useState<BookTab>("items");
  const [search, setSearch] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [days, setDays] = useState(7);
  const scope = {
    chainId: collection?.chainId ?? (chain === "all" ? undefined : chain),
    contract: collection?.contract,
    dehub: riftnOnly ? "true" : undefined,
    limit: 60,
  };
  const bids = useQuery({
    queryKey: ["nft-market", "book-bids", scope, viewer],
    queryFn: () => nftMarket.orders({ ...scope, kind: "offer" }),
    enabled: enabled && (pro || section === "bids" || !!collection),
    staleTime: 15000,
    refetchInterval: pro ? 30000 : false,
  });
  const sales = useQuery({
    queryKey: ["nft-market", "book-sales", scope, viewer],
    queryFn: () => nftMarket.orders({ ...scope, kind: "listing", status: "filled" }),
    enabled: enabled && (pro || section === "sales" || !!collection),
    staleTime: 30000,
    refetchInterval: pro ? 60000 : false,
  });
  const active = useMemo(() => {
    const byHash = new Map(listings.map(o => [o.orderHash, o]));
    return [...byHash.values()].filter(o => Date.parse(o.endTime) > Date.now());
  }, [listings]);
  const offers = useMemo(() => orderByPrice((bids.data?.items ?? []).filter(o => Date.parse(o.endTime) > Date.now()), true), [bids.data]);
  const stats = useMemo(() => marketStats(active, offers, sales.data?.items ?? [], days), [active, offers, sales.data, days]);
  const query = section === "bids" ? bids : section === "sales" ? sales : null;
  const needle = search.trim().toLowerCase();
  const matches = (...parts: (string | null | undefined)[]) => !needle || parts.some(s => s?.toLowerCase().includes(needle));
  const rows = (section === "items" ? active : section === "bids" ? offers : sales.data?.items ?? [])
    .map(o => o.isDehub ? { ...o, collectionName: postsName } : o)
    .filter(o => matches(o.nftName, o.collectionName, o.contract, "#" + o.tokenId, o.makerProfile?.username));
  return { postsName, savedOnly, setSavedOnly, pro, setPro, section, setSection, search, setSearch, days, setDays, rows, stats, matches, query, bids, sales };
}

export type MarketBook = ReturnType<typeof useMarketBook>;
