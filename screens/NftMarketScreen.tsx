import { ppvTokenLabel } from '../libs/token-label';
/**
 * NftMarketScreen
 * ===============
 * Native port of dehub.io/nfts: browse NFTs for sale on BNB, Base, Ethereum and Robinhood, sell
 * what you hold, and see recent sales. Orders are Seaport orders kept by the
 * Riftn API, the same ones the website shows.
 *
 * Android trades in the app. iOS is view only (App Store 3.1.1); in the US
 * storefront the sheet links out to dehub.io, which Apple allows there.
 *
 * Lives as the NFTs tab of the Fractions screen (`NftMarketView embedded`).
 * The NftMarket route stays registered so old links and notifications keep
 * working; it hands straight over to Fractions with the same params.
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ScrollView, Alert, TextInput, useWindowDimensions } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty } from "../components/page/PageKit";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl } from "../components/Feed/DeHubRefreshControl";
import NftTile, { NftArt, formatPrice } from "../components/NftMarket/NftTile";
import { useQueryClient } from "@tanstack/react-query";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { Discovery } from "../components/NftMarket/Discovery";
import { BoardRow } from "../components/NftMarket/MarketBoard";
import { assetKey, orderByPrice, quote, useMarketBook } from "../libs/market/useMarketBook";
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../hooks/useSearchFieldMaterial";
import { useMetaGrey } from "../theme/metaGrey";
import { ethers } from "ethers";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIsFocused } from "@react-navigation/native";
import NftSheet, { priceNow } from "../components/NftMarket/NftSheet";
import CreateNftPanel, { type NftMakeStart } from "../components/NftMarket/CreateNftPanel";
import { EarnTab } from "../components/Earn/EarnNft";
import CreateEarnNft from "../components/Earn/CreateEarnNft";
import { ScreenNames } from "../navigation/ScreenNames";
import { ShareLinks } from "../navigation/linking.config";
import { shareWithRef } from "../libs/shareRef";
import { theme } from "../theme";
import { useWeb3Provider } from "../hooks/use-web3";
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from "../config/storefront";
import { CHAIN_LABEL, MARKET_CHAINS, OPENSEA_CHAINS, WrongChainError, buyOpenSea, fillListings, listingPostTokenId, nftMarket, type MarketCollection, type OpenSeaListing, type MarketOrder, type ShowcaseNft, type NftTarget, type Signer } from "../services/nft-market.service";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { GlowTabButton, GlowTabs } from "../components/ui/GlowTabs";

type Tab = "rankings" | "browse" | "create" | "earn" | "mine" | "activity";
type ActivityKind = "all" | "sale" | "listing" | "offer";

/** How long ago, short: 5m, 3h, 2d. */
function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
type ChainFilter = "all" | (typeof MARKET_CHAINS)[number];

/** The one card that stands for Riftn Posts on every chain. */
const DEHUB_ALL = "dehub:all";

const TABS: { key: Tab; icon: string; labelKey: string; fallback: string }[] = [
  { key: "browse", icon: "search", labelKey: "nftMarket.tabBrowse", fallback: "Browse" },
  { key: "create", icon: "nfts", labelKey: "nftMarket.tabCreate", fallback: "Create" },
  { key: "earn", icon: "nfts", labelKey: "nftMarket.tabEarn", fallback: "Earn" },
  { key: "mine", icon: "nfts", labelKey: "nftMarket.tabMine", fallback: "Yours" },
  { key: "rankings", icon: "stats", labelKey: "market.rankings", fallback: "Rankings" },
  // NFT trades only; the Market's own Activity tab has the whole tape.
  { key: "activity", icon: "stats", labelKey: "fractions.tabActivity", fallback: "Activity" },
];

const pad = <T,>(items: T[], cols = 2): (T | null)[] => {
  const extra = (cols - (items.length % cols)) % cols;
  return extra ? [...items, ...Array<null>(extra).fill(null)] : items;
};

const fromOrder = (o: MarketOrder): NftTarget => ({
  chainId: o.chainId,
  contract: o.contract,
  tokenId: o.tokenId,
  standard: o.standard,
  name: o.nftName,
  image: o.nftImage,
  postTokenId: listingPostTokenId(o),
  collectionName: o.collectionName,
});

export default function NftMarketScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  useEffect(() => {
    const p = route.params ?? {};
    const { tab: oldTab, ...rest } = p;
    navigation.replace(ScreenNames.Fractions, {
      ...rest,
      tab: "nfts",
      ...(oldTab && oldTab !== "browse" ? { view: oldTab } : null),
    });
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <View style={styles.root} />;
}

export function NftMarketView({ embedded = false, initialOpen }: { embedded?: boolean; /** An NFT to open on arrival (a tile on the Fractions main view). */ initialOpen?: NftTarget }) {
  const linkOut = useWebPurchaseLinkAllowed();
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const openSignIn = useOpenSignIn();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  // Tile widths for the CDN size: 16pt page gutters, 6pt (3-up) / 12pt (2-up) gaps.
  const tile3 = Math.ceil((screenW - 32 - 12) / 3);
  const tile2 = Math.ceil((screenW - 32 - 12) / 2);
  const { provider, account, chainId } = useWeb3Provider();
  const canTrade = DIGITAL_PURCHASES_ENABLED;
  const searchMaterial = useSearchFieldMaterial();
  const metaGrey = useMetaGrey();

  const [tab, setTab] = useState<Tab>(() => {
    const v = route.params?.view;
    // Browse is the first section and the default (Request 01a530f5).
    if (v === "rankings") return "rankings";
    if (v === "sales" || v === "activity") return "activity";
    if (v === "earn" || route.params?.make === "earn") return "earn";
    return v === "mine" || (v === "create" && DIGITAL_PURCHASES_ENABLED) ? v : "browse";
  });
  // "Create NFT" from the + menu opens the maker at once (make: pick | nft | fraction).
  const [makeStart] = useState<NftMakeStart | null>(() => {
    const m = route.params?.make;
    return m === "nft" || m === "fraction" ? m : m && m !== "earn" ? "pick" : null;
  });
  // Earn tab: the list, or the earned NFT maker.
  const [earnMaking, setEarnMaking] = useState(() => route.params?.make === "earn");
  useEffect(() => {
    if (route.params?.make) navigation.setParams({ make: undefined });
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [chain, setChain] = useState<ChainFilter>("all");
  const [sort, setSort] = useState<"newest" | "price_asc" | "price_desc">("newest");
  // Collections first: pick one from the trending row to see only its NFTs.
  const [coll, setColl] = useState<MarketCollection | null>(null);
  const [collOffer, setCollOffer] = useState<NftTarget | null>(null);
  // Chains and sort sit behind one button so the top stays slim.
  const [showFilters, setShowFilters] = useState(false);
  const [dehubOnly, setDehubOnly] = useState(false);
  const [open, setOpen] = useState<NftTarget | null>(() => {
    if (initialOpen) return initialOpen;
    const p = route.params ?? {};
    return p.chain && p.contract && p.token ? { chainId: Number(p.chain), contract: String(p.contract), tokenId: String(p.token) } : null;
  });

  const signer: Signer | null = useMemo(
    () => (provider && account ? { provider, account: account.toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
  const walletChain = signer?.chainId ?? 8453;

  const focused = useIsFocused();
  const me = signer?.account ?? "";
  const listings = useInfiniteQuery({
    queryKey: ["nft-market", "browse-pages", chain, sort, coll?.chainId, coll?.contract, dehubOnly, me],
    queryFn: ({ pageParam }) => nftMarket.orders({
      kind: "listing",
      status: "active",
      chainId: coll ? coll.chainId : chain === "all" ? undefined : chain,
      contract: coll?.contract,
      dehub: dehubOnly ? "true" : undefined,
      sort,
      limit: 24,
      offset: pageParam,
    }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => last.hasMore && pages.length * 24 <= 5000 ? pages.length * 24 : undefined,
    enabled: focused && tab === "browse",
    refetchInterval: 45000,
  });
  const collections = useQuery({
    queryKey: ["nft-market", "collections", chain],
    queryFn: () => nftMarket.collections({ chainId: chain === "all" ? undefined : chain, limit: 12 }),
    enabled: tab === "browse",
    staleTime: 30_000,
  });
  // Minted Riftn posts, listed or not, so the market never looks empty.
  const showcase = useQuery({
    queryKey: ["nft-market", "showcase", chain],
    queryFn: () => nftMarket.showcase({ chainId: chain === "all" ? undefined : chain, limit: 30 }),
    enabled: tab === "browse",
    staleTime: 60_000,
  });
  // Riftn Posts live on every chain as one contract each; show them as one
  // collection, not one card per chain. Other collections keep their own card.
  const dehubTotals = useMemo(() => {
    const per = showcase.data?.collections ?? [];
    const listedDehub = (collections.data?.items ?? []).filter((c) => c.isDehub);
    return {
      minted: per.reduce((s, c) => s + (c.minted ?? 0), 0),
      listed: listedDehub.reduce((s, c) => s + c.listed, 0),
      image: per[0]?.image ?? listedDehub[0]?.image ?? null,
      any: per.length > 0 || listedDehub.length > 0,
    };
  }, [collections.data, showcase.data]);
  const allCollections = useMemo<MarketCollection[]>(() => {
    const others = (collections.data?.items ?? []).filter((c) => !c.isDehub);
    if (!dehubTotals.any) return others;
    const dehub: MarketCollection = {
      chainId: 0,
      contract: DEHUB_ALL,
      name: t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" }),
      image: dehubTotals.image,
      isDehub: true,
      listed: dehubTotals.listed,
      floor: null,
      minted: dehubTotals.minted,
    };
    return [dehub, ...others];
  }, [collections.data, dehubTotals, t]);
  const pickCollection = (c: MarketCollection | null) => {
    book.setSearch("");
    book.setSavedOnly(false);
    if (c?.contract === DEHUB_ALL) {
      setColl(null);
      setDehubOnly((v) => !v);
      return;
    }
    setDehubOnly(false);
    setColl(c);
  };
  const pickedCollection = dehubOnly ? allCollections.find(c => c.contract === DEHUB_ALL) ?? null : coll;
  const showcaseItems = useMemo<ShowcaseNft[]>(() => {
    const items = showcase.data?.items ?? [];
    return coll ? items.filter((n) => n.chainId === coll.chainId && n.contract === coll.contract) : items;
  }, [showcase.data, coll]);
  const showcaseTarget = (n: ShowcaseNft): NftTarget => ({
    chainId: n.chainId,
    contract: n.contract,
    tokenId: n.tokenId,
    standard: "erc1155",
    name: n.name,
    image: n.image,
    collectionName: t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" }),
  });
  const titleOf = (name: string | null | undefined, tokenId: string) => name?.trim() || `#${tokenId}`;
  const listedItems = useMemo(() => {
    const items = listings.data?.pages.flatMap(p => p.items) ?? [];
    return sort === "newest" ? items : orderByPrice(items, sort === "price_desc");
  }, [listings.data, sort]);
  const book = useMarketBook(listedItems, coll, chain, dehubOnly, focused && tab === "browse", me);
  const gridMints = showcaseItems.filter(n => book.matches(n.name, n.contract, "#" + n.tokenId));
  const storageKey = "riftn:market:saved:" + (me || "guest");
  const [watch, setWatch] = useState<{ key: string; ids: string[] }>({ key: "", ids: [] });
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      const ids = JSON.parse(raw || "[]");
      if (active) setWatch({ key: storageKey, ids: Array.isArray(ids) ? ids : [] });
    }).catch(() => {
      if (active) setWatch({ key: storageKey, ids: [] });
    });
    return () => { active = false; };
  }, [storageKey]);
  const saved = watch.key === storageKey ? watch.ids : [];
  const save = (id: string) => {
    if (watch.key !== storageKey) return;
    const ids = saved.includes(id) ? saved.filter(v => v !== id) : [...saved, id];
    setWatch({ key: storageKey, ids });
    void AsyncStorage.setItem(storageKey, JSON.stringify(ids)).catch(() => undefined);
  };
  const rows = book.savedOnly ? book.rows.filter(o => saved.includes(assetKey(o))) : book.rows;
  const table = book.pro || book.section !== "items";
  const showExtras = !table && !book.savedOnly;
  const offerTarget = coll && !coll.isDehub ? listedItems.find(o => (o.items?.length ?? 1) === 1) : undefined;

  // A chain change can hide the picked collection; drop it then.
  useEffect(() => {
    if (coll && chain !== "all" && coll.chainId !== chain) setColl(null);
  }, [chain, coll]);
  // Activity: sales, new listings and offers on one tape, newest first.
  const [activityKind, setActivityKind] = useState<ActivityKind>("all");
  const activity = useQuery({
    queryKey: ["nft-market", "activity", chain],
    queryFn: async () => {
      const chainId = chain === "all" ? undefined : chain;
      const [sold, listed, offered] = await Promise.all([
        nftMarket.orders({ status: "filled", chainId, limit: 40 }),
        nftMarket.orders({ kind: "listing", chainId, limit: 40 }),
        nftMarket.orders({ kind: "offer", chainId, limit: 40 }).catch(() => ({ items: [] as MarketOrder[], hasMore: false })),
      ]);
      const rows = [
        ...sold.items.map((o) => ({ type: "sale" as const, at: o.filledAt ?? o.createdAt, o })),
        ...listed.items.map((o) => ({ type: "listing" as const, at: o.createdAt, o })),
        ...offered.items.map((o) => ({ type: "offer" as const, at: o.createdAt, o })),
      ];
      return rows.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    },
    enabled: tab === "activity",
    staleTime: 30_000,
  });
  const activityRows = useMemo(
    () => (activity.data ?? []).filter((r) => activityKind === "all" || r.type === activityKind),
    [activity.data, activityKind],
  );

  // Cart: pick several listings, buy them in one transaction (one chain, one coin).
  const queryClient = useQueryClient();
  const [cartMode, setCartMode] = useState(false);
  const [cart, setCart] = useState<MarketOrder[]>([]);
  const [buying, setBuying] = useState(false);
  useEffect(() => {
    setCartMode(false);
    setCart([]);
  }, [me, coll, chain, dehubOnly, tab]);
  const cartFits = (o: MarketOrder) =>
    o.maker.toLowerCase() !== me && (!cart.length || (o.chainId === cart[0].chainId && o.currency === cart[0].currency));
  const toggleCart = (o: MarketOrder) => {
    if (buying) return;
    if (cart.some((c) => c.orderHash === o.orderHash)) {
      setCart((list) => list.filter((c) => c.orderHash !== o.orderHash));
      return;
    }
    if (o.maker.toLowerCase() === me) return toastInfo(t("nftMarket.cartOwn", { defaultValue: "That one is yours" }));
    if (!cartFits(o)) return toastInfo(t("nftMarket.cartOneCoin", { defaultValue: "One chain and one coin per cart. Clear it to switch." }));
    if (cart.length >= 20) return toastInfo(t("nftMarket.cartFull", { defaultValue: "Up to 20 at a time" }));
    setCart((list) => [...list, o]);
  };
  const cartTotal = cart.reduce((sum, o) => sum + BigInt(priceNow(o)), 0n);
  const exitCart = () => {
    setCartMode(false);
    setCart([]);
  };
  const buyCart = async () => {
    if (buying || !cart.length) return;
    if (!signer) return signIn();
    setBuying(true);
    try {
      let confirmed = 0;
      await fillListings(signer, cart, count => { confirmed = count; });
      if (confirmed === cart.length) {
        toastSuccess(t("nftMarket.cartBought", { n: confirmed, defaultValue: "Bought {{n}}. They are in your wallet now." }));
      } else {
        toastInfo(t("market.partial", { n: confirmed, total: cart.length, defaultValue: "{{n}} of {{total}} purchases confirmed. Check activity for details." }));
      }
      exitCart();
      void queryClient.invalidateQueries({ queryKey: ["nft-market"] });
    } catch (e) {
      const msg = e instanceof WrongChainError
        ? t("nftMarket.wrongChain", { chain: e.message, defaultValue: "Switch your wallet to {{chain}} to trade this" })
        : (e as Error)?.message || t("nftMarket.failed", { defaultValue: "That didn't go through. Try again." });
      toastError(/user rejected|denied|cancel/i.test(msg) ? t("nftMarket.cancelled", { defaultValue: "Cancelled" }) : msg);
    } finally {
      setBuying(false);
    }
  };
  const reviewSweep = () => {
    if (buying || !cart.length) return;
    const first = cart[0];
    const unit = ppvTokenLabel(first.currencySymbol);
    const amount = (value: string) => ethers.utils.formatUnits(value, first.currencyDecimals) + " " + unit;
    const total = cart.reduce((sum, o) => sum + BigInt(o.price), 0n);
    const lines = cart.map(o => {
      const items = o.items?.length ? o.items : [o];
      const lot = items.map(item => "#" + item.tokenId + " ×" + item.amount).join(", ");
      return (o.nftName || o.collectionName || CHAIN_LABEL[o.chainId]) + " · " + lot + " · " + amount(o.price);
    });
    Alert.alert(t("market.review", { defaultValue: "Review sweep" }), [
      CHAIN_LABEL[first.chainId],
      ...lines,
      t("market.max", { defaultValue: "Maximum before gas" }) + " " + amount(total.toString()),
    ].join("\n"), [
      { text: t("nftMarket.cancel", { defaultValue: "Cancel" }), style: "cancel" },
      { text: t("nftMarket.buyAll", { defaultValue: "Buy all" }), onPress: buyCart },
    ]);
  };
  const wallet = useQuery({
    queryKey: ["nft-market", "wallet", signer?.account, walletChain],
    queryFn: () => nftMarket.wallet(signer!.account, walletChain),
    enabled: tab === "mine" && !!signer,
  });
  // Best open offer on each NFT you hold.
  const bestOffers = useQuery({
    queryKey: ["nft-market", "best-offers", walletChain, (wallet.data?.items ?? []).map((n) => `${n.contract}:${n.tokenId}`).join(",")],
    queryFn: () => nftMarket.bestOffers(walletChain, (wallet.data?.items ?? []).map((n) => ({ contract: n.contract, tokenId: n.tokenId }))),
    enabled: tab === "mine" && !!wallet.data?.items.length,
    staleTime: 30_000,
  });
  const offerOn = useMemo(() => {
    const m = new Map<string, { amount: string; decimals: number; symbol: string }>();
    for (const o of bestOffers.data?.items ?? []) m.set(`${o.contract}:${o.tokenId}`, { amount: o.price, decimals: o.currencyDecimals, symbol: o.currencySymbol });
    return m;
  }, [bestOffers.data]);

  // OpenSea's best listings on their top collections, buyable here.
  const osChains: number[] = chain === "all" ? [...OPENSEA_CHAINS] : (OPENSEA_CHAINS as readonly number[]).includes(chain as number) ? [chain as number] : [];
  const openSea = useQuery({
    queryKey: ["nft-market", "opensea", osChains.join(",")],
    queryFn: async () => (await Promise.all(osChains.map((c) => nftMarket.openSea(c).then((r) => r.items, () => [] as OpenSeaListing[])))).flat(),
    enabled: tab === "browse" && canTrade && osChains.length > 0,
    staleTime: 5 * 60_000,
  });
  const buyFromOpenSea = (l: OpenSeaListing) => {
    if (!signer) return signIn();
    const name = l.nftName || `${l.collectionName ?? ""} #${l.tokenId}`;
    Alert.alert(
      t("nftMarket.buyConfirm", { name, defaultValue: "Buy {{name}}?" }),
      `${formatPrice(l.price, l.currencyDecimals)} ${ppvTokenLabel(l.currencySymbol)} · ${CHAIN_LABEL[l.chainId]}\n${t("nftMarket.openSeaNote", { defaultValue: "Listed on OpenSea. You pay the seller directly on Seaport; Riftn adds no fee." })}`,
      [
        { text: t("nftMarket.cancel", { defaultValue: "Cancel" }), style: "cancel" },
        {
          text: t("nftMarket.buyNow", { defaultValue: "Buy now" }),
          onPress: async () => {
            try {
              await buyOpenSea(signer, l);
              toastSuccess(t("nftMarket.bought", { defaultValue: "Bought. It is in your wallet now." }));
              void queryClient.invalidateQueries({ queryKey: ["nft-market"] });
            } catch (e) {
              const msg = e instanceof WrongChainError
                ? t("nftMarket.wrongChain", { chain: e.message, defaultValue: "Switch your wallet to {{chain}} to trade this" })
                : (e as Error)?.message || t("nftMarket.failed", { defaultValue: "That didn't go through. Try again." });
              toastError(/user rejected|denied|cancel/i.test(msg) ? t("nftMarket.cancelled", { defaultValue: "Cancelled" }) : msg);
            }
          },
        },
      ],
    );
  };

  const myOrders = useQuery({
    queryKey: ["nft-market", "orders", "mine", signer?.account],
    queryFn: () => nftMarket.orders({ maker: signer!.account, status: "active", limit: 60 }),
    enabled: tab === "mine" && !!signer,
  });
  const listedByMe = useMemo(() => {
    const map = new Map<string, MarketOrder>();
    for (const o of myOrders.data?.items ?? []) if (o.kind === "listing") map.set(`${o.chainId}:${o.contract}:${o.tokenId}`, o);
    return map;
  }, [myOrders.data]);

  const share = () => {
    const url = ShareLinks.nfts();
    void shareWithRef({ message: `${t("nftMarket.shareMessage", { defaultValue: "Buy and sell NFTs on Riftn" })}\n${url}`, url });
  };
  const signIn = () => {
    setOpen(null);
    openSignIn();
  };

  const chips = (
    <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
      {(["all", ...MARKET_CHAINS] as ChainFilter[]).map((c) => (
        <Chip key={String(c)} label={c === "all" ? t("nftMarket.allChains", { defaultValue: "All chains" }) : CHAIN_LABEL[c]} active={chain === c} onPress={() => setChain(c)} />
      ))}
      {tab === "browse" ? (
        <>
          <View style={styles.divider} />
          <Chip label={t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" })} active={dehubOnly} onPress={() => { setColl(null); setDehubOnly((v) => !v); }} />
        </>
      ) : null}
    </ScrollView>
  );

  const loading = <View style={styles.center}><DeHubLoader size={56} /></View>;

  // Browse: the same layout as the Fractions grid. Search, sort chips, the
  // listing count with the floor, then the cards. Prices stay in the coin
  // each NFT is listed in (ETH, BNB, POL).
  const floor = useMemo(() => {
    // Mixed coins cannot be compared: use the coin most listings are in.
    const byCoin = new Map<string, MarketOrder[]>();
    for (const o of rows) {
      if (!o.price || o.price === "0") continue;
      const key = `${o.chainId}:${o.currencySymbol}`;
      byCoin.set(key, [...(byCoin.get(key) ?? []), o]);
    }
    let best: MarketOrder[] = [];
    for (const list of byCoin.values()) if (list.length > best.length) best = list;
    if (!best.length) return null;
    const cheapest = best.reduce((m, o) => (quote(o) < quote(m) ? o : m), best[0]);
    return `${formatPrice(quote(cheapest).toString(), cheapest.currencyDecimals)} ${ppvTokenLabel(cheapest.currencySymbol)}`;
  }, [rows]);
  const browseHeader = (
    <View style={styles.headerStack}>
      {showFilters ? chips : null}
      <View style={[styles.searchWrap, searchMaterial.surface]}>
        <Icon name="Search" size={15} color={metaGrey} />
        <TextInput
          value={book.search}
          onChangeText={book.setSearch}
          placeholder={t("fractions.searchPlaceholder")}
          placeholderTextColor={metaGrey}
          style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
          onFocus={searchMaterial.onFocus}
          onBlur={searchMaterial.onBlur}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {book.search.length > 0 ? (
          <Pressable onPress={() => book.setSearch("")} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("common.clear", { defaultValue: "Clear" })}>
            <Icon name="X" size={15} color={metaGrey} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={[styles.chipRow, { paddingTop: 0 }]}>
        {(["newest", "price_asc", "price_desc"] as const).map((v) => (
          <Chip
            key={v}
            label={t(v === "newest" ? "fractions.sortNewest" : v === "price_asc" ? "fractions.sortCheapest" : "fractions.sortPriciest")}
            active={sort === v}
            onPress={() => setSort(v)}
          />
        ))}
      </ScrollView>
      {floor ? (
        <Text style={[styles.floorLine, { color: metaGrey }]}>
          {t("fractions.listingsFloor", { count: rows.length })} <Text style={styles.floorValue}>{floor}</Text>
        </Text>
      ) : null}
    </View>
  );

  // Minted Riftn posts under the listings (or instead of them when none are for sale).
  const showcaseFooter =
    showExtras && !cartMode && gridMints.length && (!coll || !listedItems.length) ? (
      <View style={styles.showcase}>
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>
            {coll ? t("nftMarket.openToOffers", { defaultValue: "Open to offers" }) : t("nftMarket.latestMints", { defaultValue: "Latest mints" })}
          </Text>
          {canTrade ? <Text style={styles.sectionHint}>{t("nftMarket.tapToOffer", { defaultValue: "Tap one to make an offer" })}</Text> : null}
        </View>
        {Array.from({ length: Math.ceil(gridMints.length / 3) }, (_, r) => (
          <View key={r} style={[styles.gridRowTight, { flexDirection: "row" }]}>
            {pad(gridMints.slice(r * 3, r * 3 + 3), 3).map((n, i) =>
              n ? (
                <NftTile
                  key={`${n.chainId}:${n.contract}:${n.tokenId}`}
                  compact
                  artWidth={tile3}
                  name={titleOf(n.name, n.tokenId)}
                  image={n.image}
                  chainId={n.chainId}
                  onPress={() => setOpen(showcaseTarget(n))}
                />
              ) : (
                <View key={`s-${i}`} style={styles.spacer} />
              ),
            )}
          </View>
        ))}
      </View>
    ) : null;

  const [previewCount, setPreviewCount] = useState(24);
  useEffect(() => { setPreviewCount(24); }, [chain]);
  const osItems = showExtras && !dehubOnly && !book.search.trim() && !coll && !cartMode ? (openSea.data ?? []).slice(0, previewCount) : [];
  const openSeaFooter = osItems.length ? (
    <View style={styles.showcase}>
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>{t("nftMarket.fromOpenSea", { defaultValue: "Top collections on OpenSea" })}</Text>
        <Pressable accessibilityRole="button" onPress={() => setTab("rankings")}><Text style={styles.actName}>{t('market.discovery.allCollections', { defaultValue: 'All collections' })}</Text></Pressable>
      </View>
      {Array.from({ length: Math.ceil(osItems.length / 3) }, (_, r) => (
        <View key={r} style={[styles.gridRowTight, { flexDirection: "row" }]}>
          {pad(osItems.slice(r * 3, r * 3 + 3), 3).map((l, i) =>
            l ? (
              <NftTile
                key={l.orderHash}
                compact
                artWidth={tile3}
                name={l.nftName || `${l.collectionName ?? ""} #${l.tokenId}`}
                image={l.nftImage}
                chainId={l.chainId}
                price={{ amount: l.price, decimals: l.currencyDecimals, symbol: l.currencySymbol }}
                onPress={() => buyFromOpenSea(l)}
              />
            ) : (
              <View key={`o-${i}`} style={styles.spacer} />
            ),
          )}
        </View>
      ))}
      {(openSea.data?.length ?? 0) > previewCount && <Pressable style={styles.signIn} accessibilityRole="button" onPress={() => setPreviewCount(n => n + 12)}><Text style={styles.signInText}>{t('nftMarket.loadMore', { defaultValue: 'Load more' })}</Text></Pressable>}
    </View>
  ) : null;

  const activeQuery = book.query ?? listings;
  const orderGrid = (
    <FlatList<MarketOrder | null>
      key={table ? "table" : "gallery"}
      data={table ? rows : pad(rows, 2)}
      keyExtractor={(o, i) => o?.orderHash ?? "blank-" + i}
      numColumns={table ? 1 : 2}
      columnWrapperStyle={table ? undefined : styles.gridRow}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={browseHeader}
      ListFooterComponent={
        <>
          {book.section === "items" && listings.hasNextPage ? (
            <Pressable style={styles.signIn} disabled={listings.isFetchingNextPage} onPress={() => listings.fetchNextPage()} accessibilityRole="button">
              <Text style={styles.signInText}>{listings.isFetchingNextPage ? "…" : t("nftMarket.loadMore", { defaultValue: "Load more" })}</Text>
            </Pressable>
          ) : null}
          {showcaseFooter}
          {openSeaFooter}
        </>
      }
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + (cart.length ? 180 : 96) }]}
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={activeQuery.isRefetching && !listings.isFetchingNextPage} onRefresh={() => {
        void listings.refetch();
        if (book.pro || book.section === "bids") void book.bids.refetch();
        if (book.pro || book.section === "sales") void book.sales.refetch();
      }} tintColor="#fff" />}
      renderItem={({ item }) => item ? (
        <BoardRow
          order={item}
          book={book}
          table={table}
          width={tile2}
          own={item.maker.toLowerCase() === me}
          canTrade={canTrade}
          selected={cart.some(c => c.orderHash === item.orderHash)}
          selecting={cartMode}
          saved={saved.includes(assetKey(item))}
          onSave={() => save(assetKey(item))}
          onToggle={() => toggleCart(item)}
          onOpen={() => setOpen(fromOrder(item))}
        />
      ) : <View style={styles.spacer} />}
      ListEmptyComponent={activeQuery.isLoading ? loading : (!activeQuery.isError && (showcaseFooter || openSeaFooter)) ? null : (
        <PageEmpty icon="nfts" title={activeQuery.isError
          ? t("nftMarket.loadFailed", { defaultValue: "Couldn't load the market. Pull to retry." })
          : t("market.noMatches", { defaultValue: "No matching orders" })} />
      )}
    />
  );

  const activityList = (
    <FlatList
      data={activity.isLoading || activity.isError ? [] : activityRows}
      keyExtractor={(r) => `${r.type}:${r.o.orderHash}`}
      ListHeaderComponent={
        <View>
          {chips}
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={[styles.chipRow, { paddingTop: 0 }]}>
            {(["all", "sale", "listing", "offer"] as ActivityKind[]).map((k) => (
              <Chip
                key={k}
                label={
                  k === "all" ? t("nftMarket.actAll", { defaultValue: "All" })
                  : k === "sale" ? t("nftMarket.actSales", { defaultValue: "Sales" })
                  : k === "listing" ? t("nftMarket.actListings", { defaultValue: "Listings" })
                  : t("nftMarket.actOffers", { defaultValue: "Offers" })
                }
                active={activityKind === k}
                onPress={() => setActivityKind(k)}
              />
            ))}
          </ScrollView>
        </View>
      }
      contentContainerStyle={[styles.content, { gap: 0, paddingBottom: insets.bottom + 96 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={activity.isRefetching} onRefresh={activity.refetch} tintColor="#fff" />}
      renderItem={({ item: { type, at, o } }) => (
        <Pressable onPress={() => setOpen(fromOrder(o))} style={({ pressed }) => [styles.actRow, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <NftArt uri={o.nftImage} postTokenId={listingPostTokenId(o)} style={styles.actArt} width={44} />
          <View style={styles.actMid}>
            <Text numberOfLines={1} style={styles.actName}>{o.isCollection ? o.collectionName || t("nftMarket.anyInCollection", { defaultValue: "Any in collection" }) : titleOf(o.nftName, o.tokenId)}</Text>
            <Text numberOfLines={1} style={styles.actMeta}>
              <Text style={styles.actKind}>
                {type === "sale"
                  ? t("nftMarket.actSale", { defaultValue: "Sale" })
                  : type === "listing"
                    ? t("nftMarket.actListed", { defaultValue: "Listed" })
                    : o.isCollection
                      ? t("nftMarket.actCollectionOffer", { defaultValue: "Collection offer" })
                      : t("nftMarket.actOffer", { defaultValue: "Offer" })}
              </Text>
              {` · ${CHAIN_LABEL[o.chainId] ?? o.chainId}`}
            </Text>
          </View>
          <View style={styles.actRight}>
            <Text numberOfLines={1} style={styles.actPrice}>{`${formatPrice(o.price, o.currencyDecimals)} ${ppvTokenLabel(o.currencySymbol)}`}</Text>
            <Text style={styles.actAgo}>{ago(at)}</Text>
          </View>
        </Pressable>
      )}
      ListEmptyComponent={activity.isLoading ? loading : (
        <PageEmpty icon="stats" title={activity.isError ? t("nftMarket.loadFailed", { defaultValue: "Couldn't load the market. Pull to retry." }) : t("nftMarket.noActivity", { defaultValue: "Nothing here yet" })} />
      )}
    />
  );

  const mine = !signer ? (
    <PageEmpty
      icon="nfts"
      title={t("nftMarket.signInTitle", { defaultValue: "Sign in to see your NFTs" })}
      action={<Pressable onPress={signIn} style={styles.signIn} accessibilityRole="button"><Text style={styles.signInText}>{t("nftMarket.signIn", { defaultValue: "Sign in" })}</Text></Pressable>}
    />
  ) : (
    <FlatList
      data={wallet.isLoading || wallet.isError ? [] : pad(wallet.data?.items ?? [])}
      keyExtractor={(n, i) => (n ? `${n.contract}:${n.tokenId}` : `spacer-${i}`)}
      numColumns={2}
      columnWrapperStyle={styles.gridRow}
      ListHeaderComponent={
        <Text style={styles.hint}>
          {t("nftMarket.walletOn", { chain: CHAIN_LABEL[walletChain] ?? walletChain, defaultValue: "NFTs in your wallet on {{chain}}" })}
        </Text>
      }
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={wallet.isRefetching} onRefresh={() => { void wallet.refetch(); void myOrders.refetch(); }} tintColor="#fff" />}
      renderItem={({ item }) => {
        if (!item) return <View style={styles.spacer} />;
        const listed = listedByMe.get(`${walletChain}:${item.contract.toLowerCase()}:${item.tokenId}`);
        return (
          <NftTile
            artWidth={tile2}
            name={item.name ?? `#${item.tokenId}`}
            collection={item.collectionName}
            image={item.image}
            chainId={walletChain}
            price={listed ? { amount: listed.price, decimals: listed.currencyDecimals, symbol: listed.currencySymbol } : offerOn.get(`${item.contract.toLowerCase()}:${item.tokenId}`) ?? null}
            priceLabel={listed ? t("nftMarket.listedAt", { defaultValue: "Listed" }) : offerOn.has(`${item.contract.toLowerCase()}:${item.tokenId}`) ? t("nftMarket.bestOffer", { defaultValue: "Best offer" }) : undefined}
            badge={item.standard === "erc1155" && item.balance !== "1" ? `×${item.balance}` : null}
            onPress={() => setOpen({ chainId: walletChain, contract: item.contract, tokenId: item.tokenId, standard: item.standard, name: item.name, image: item.image, collectionName: item.collectionName })}
          />
        );
      }}
      ListEmptyComponent={wallet.isLoading ? loading : (
        <PageEmpty icon="nfts" title={wallet.isError ? t("nftMarket.loadFailed", { defaultValue: "Couldn't load the market. Pull to retry." }) : t("nftMarket.noneHeld", { defaultValue: "No NFTs in this wallet yet" })} />
      )}
    />
  );

  const islandButtons = (
    <View style={styles.islandRow}>
      {tab === "browse" ? (
        <Pressable
          onPress={() => setShowFilters((v) => !v)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ selected: showFilters }}
          accessibilityLabel={t("nftMarket.filters", { defaultValue: "Filters" })}
        >
          <View style={[styles.islandBtn, (showFilters || chain !== "all" || dehubOnly) && styles.islandBtnOn]}>
            <Icon name="SlidersHorizontal" size={18} color={theme.colors.accent} />
          </View>
        </Pressable>
      ) : null}
      {/* Embedded: the Fractions header already has the share button. */}
      {embedded ? null : (
        <Pressable onPress={share} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("nftMarket.share", { defaultValue: "Share" })}>
          <View style={styles.islandBtn}>
            <Icon name="Share2" size={18} color={theme.colors.accent} />
          </View>
        </Pressable>
      )}
    </View>
  );
  const subTabs = <GlowTabs value={tab} onChange={(v) => { setTab(v); if (v !== "earn") setEarnMaking(false); }} tabs={TABS.filter(({ key }) => key !== "create" || canTrade).map(({ key, labelKey, fallback }) => ({ id: key, label: t(labelKey, { defaultValue: fallback }) }))} />;

  return (
    <View style={styles.root}>
      {embedded ? (
        <View style={styles.embeddedBar}>
          <View style={styles.embeddedTabs}>{subTabs}</View>
          {islandButtons}
        </View>
      ) : (
        <ScreenHeader
          title={t("nftMarket.shortTitle", { defaultValue: "NFTs" })}
          icon="nfts"
          rightContent={islandButtons}
          tabs={subTabs}
        />
      )}
      <View style={styles.body}>
        {tab === "create" && canTrade
          ? <CreateNftPanel onOpen={setOpen} onSignIn={signIn} start={makeStart} bottomInset={insets.bottom + 120} onEarn={() => { setEarnMaking(true); setTab("earn"); }} />
          : tab === "earn"
            ? earnMaking
              ? <CreateEarnNft onBack={() => setEarnMaking(false)} onDone={() => setEarnMaking(false)} onSignIn={signIn} bottomInset={insets.bottom + 120} />
              : <EarnTab onMake={() => setEarnMaking(true)} bottomInset={insets.bottom + 120} />
          : tab === "rankings"
            ? <Discovery viewer={me} focused={focused} canTrade={canTrade} bottom={insets.bottom + 96} onBuy={buyFromOpenSea}
                onNative={r => setOpen({ chainId: r.chainId!, contract: r.contract!, tokenId: r.tokenId!, postTokenId: r.tokenId, image: r.image })} />
          : tab === "browse"
          ? orderGrid
          : tab === "activity"
            ? activityList
            : mine}
      </View>
      {tab === "browse" && (cartMode || book.pro) && cart.length ? (
        <View style={[styles.cartWrap, { bottom: insets.bottom + 84 }]} pointerEvents="box-none">
          <View style={styles.cartBar}>
            <View style={styles.cartThumbs}>
              {cart.slice(0, 3).map((o, i) => (
                <NftArt key={o.orderHash} uri={o.nftImage} postTokenId={listingPostTokenId(o)} width={32} style={[styles.cartThumb, i > 0 && { marginLeft: -10 }]} />
              ))}
            </View>
            <View style={styles.actMid}>
              <Text style={styles.actName}>{t("nftMarket.cartCount", { n: cart.length, defaultValue: "{{n}} in cart" })}</Text>
              <Text numberOfLines={1} style={styles.actMeta}>{`${formatPrice(cartTotal.toString(), cart[0].currencyDecimals)} ${ppvTokenLabel(cart[0].currencySymbol)} · ${CHAIN_LABEL[cart[0].chainId] ?? ""}`}</Text>
            </View>
            <Pressable onPress={reviewSweep} disabled={buying} style={({ pressed }) => [styles.signIn, (pressed || buying) && { opacity: 0.8 }]} accessibilityRole="button">
              {buying ? <DeHubLoader size={22} /> : <Text style={styles.signInText}>{t("market.review", { defaultValue: "Review sweep" })}</Text>}
            </Pressable>
          </View>
        </View>
      ) : null}
      <NftSheet target={open} onClose={() => setOpen(null)} onSignIn={signIn} signer={signer} canTrade={canTrade} linkOut={linkOut} />
      <NftSheet target={collOffer} collectionOffer onClose={() => setCollOffer(null)} onSignIn={signIn} signer={signer} canTrade={canTrade} linkOut={linkOut} />
    </View>
  );
}

// Picked = the glowing underline (like Messages tabs), never a filled chip.
const Chip: React.FC<{ label: string; active: boolean; onPress: () => void }> = ({ label, active, onPress }) => (
  <GlowTabButton label={label} on={active} onPress={onPress} />
);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  body: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  gridRow: { gap: 12 },
  gridRowTight: { gap: 6 },
  sectionTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", paddingTop: 10, paddingBottom: 6 },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  sectionHint: { color: "#808089", fontSize: 11.5 },
  headerStack: { gap: 10 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "hsla(0,0%,100%,0.06)",
    borderWidth: 1,
    borderColor: "hsla(0,0%,100%,0.08)",
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  floorLine: { fontSize: 12 },
  floorValue: { color: "#FFFFFF", fontWeight: "600" },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  statValue: { color: "#FFFFFF", fontSize: 19, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statCta: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  statLabel: { color: "#808089", fontSize: 11, marginTop: 3 },
  showcase: { gap: 6, paddingTop: 4 },
  islandRow: { flexDirection: "row", gap: 6 },
  actRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.1)" },
  actArt: { width: 44, height: 44, borderRadius: 8, overflow: "hidden" },
  actMid: { flex: 1, minWidth: 0 },
  actName: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  actMeta: { color: "#A1A1AA", fontSize: 12, marginTop: 2 },
  actKind: { color: "#E4E4E7", fontWeight: "700" },
  actRight: { alignItems: "flex-end" },
  actPrice: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "700", fontVariant: ["tabular-nums"] },
  actAgo: { color: "#A1A1AA", fontSize: 11, marginTop: 2, fontVariant: ["tabular-nums"] },
  cartWrap: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  cartBar: { width: "100%", maxWidth: 440, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, backgroundColor: "#18181B", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  cartThumbs: { flexDirection: "row" },
  cartThumb: { width: 32, height: 32, borderRadius: 8, overflow: "hidden", borderWidth: 2, borderColor: "#18181B" },
  embeddedBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  embeddedTabs: { flex: 1, minWidth: 0 },
  islandBtnOn: { backgroundColor: "rgba(255,255,255,0.18)" },
  collBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingBottom: 2 },
  collTitle: { flex: 1, color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  collCount: { color: "#808089", fontWeight: "400" },
  spacer: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 56 },
  hint: { color: "#808089", fontSize: 12, paddingVertical: 8 },
  chipScroll: { flexGrow: 0, marginHorizontal: -16 },
  chipRow: { gap: 0, paddingHorizontal: 4, paddingTop: 6, paddingBottom: 4, alignItems: "center" },
  divider: { width: 1, height: 18, backgroundColor: "rgba(255,255,255,0.12)" },
  signIn: { paddingHorizontal: 18, height: 40, borderRadius: 10, justifyContent: "center", backgroundColor: "#F4F4F5" },
  signInText: { color: "#09090B", fontWeight: "700", fontSize: 14 },
  islandBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.07)",
  },
});
