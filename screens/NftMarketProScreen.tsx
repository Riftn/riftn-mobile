/**
 * NftMarketProScreen (riftn.com/nftmarket): the trader desk.
 *
 * Collections: every collection on one list with floor and change, Riftn
 * Posts pinned on top, a star keeps one on the watchlist. Open one for its
 * items cheapest first, the sweep bar (buy the cheapest N in one go), and
 * the offer ladder with how many sit at each price. Live: Riftn's own sales,
 * listings, offers and mints as they happen.
 *
 * iOS is view only (App Store 3.1.1), like the rest of the NFT market.
 */
import React, { useEffect, useMemo, useState } from "react";
import LoadErrorState from "../components/ui/LoadErrorState";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, Alert, BackHandler } from "react-native";
import { useNavigation, useRoute, useIsFocused } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import Slider from "@react-native-community/slider";
import Icon from "../components/ui/Icon";
import ThemeSurface from "../components/ui/ThemeSurface";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageTabs, useKitColors, PaneRow, ScenePane, useGutter, useTileGlass } from "../components/page/PageKit";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { DeHubRefreshControl } from "../components/Feed/DeHubRefreshControl";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import SmartImage from "../components/common/SmartImage";
import { KeepDarkScope } from "../libs/jsx/tone";
import { NftArt } from "../components/NftMarket/NftTile";
import NftSheet from "../components/NftMarket/NftSheet";
import { useAppTheme } from "../context/ThemeContext";
import { useRouteBusy } from "../context/RouteBusyContext";
import { useWeb3Provider } from "../hooks/use-web3";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from "../config/storefront";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { formatCount } from "../libs/format-count";
import { CHAIN_LABEL, WrongChainError, type NftTarget, type Signer } from "../services/nft-market.service";
import type { MarketActivityEvent } from "../services/collect.service";
import {
  RIFTN, buyLots, changeText, depth, moveOf, pickSweep, priceText, tapeKindOf, unitText,
  useDesk, useRankings, useRiftnRow, useTape, useWatchlist,
  type Lot, type ProBoard, type ProPeriod, type Ranked, type TapeKind,
} from "../libs/market/proMarket";
import { PersonName } from "../components/common/PersonName";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

type Tab = "collections" | "riftn" | "activity";
const ROW_H = 58;
/** The brand tag on Riftn Posts (a name, never translated). */

/** Ink for the desk. Written dark: System Light's tone pass turns the greys around. */
function useInk() {
  const { isLight } = useAppTheme();
  return {
    ink: "#FFFFFF",
    /** For native props (slider, borders) the tone pass never sees. */
    solid: isLight ? "#111114" : "#FFFFFF",
    track: isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.16)",
    muted: "rgba(255,255,255,0.68)",
    muted2: "rgba(255,255,255,0.55)",
    wash: "rgba(255,255,255,0.05)",
    hairline: "rgba(255,255,255,0.08)",
    // Colours aren't turned around, so light pages get the darker pair (AAA on paper).
    up: isLight ? "#0A7A3A" : "#3DDC84",
    down: isLight ? "#B42318" : "#FF6B78",
  };
}

function ago(iso: string, t: TFunction): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return t("fractions.justNow");
  if (mins < 60) return t("fractions.minutesAgo", { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("fractions.hoursAgo", { count: hours });
  return t("fractions.daysAgo", { count: Math.floor(hours / 24) });
}

function Chips<T extends string>({ items, value, onChange }: { items: Array<[T, string]>; value: T; onChange: (v: T) => void }) {
  return <PageTabs<T> size="sm" tabs={items.map(([id, label]) => ({ id, label }))} value={value} onChange={onChange} />;
}

export default function NftMarketProScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const focused = useIsFocused();
  const { provider, account, chainId } = useWeb3Provider();
  const signer: Signer | null = useMemo(
    () => (provider && account ? { provider, account: account.toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
  const viewer = signer?.account ?? "";
  const startSlug = String(route.params?.c ?? "");
  const [tab, setTab] = useState<Tab>(() => {
    const p = route.params?.tab;
    return p === "riftn" || p === "activity" ? p : startSlug === RIFTN ? "riftn" : "collections";
  });
  const [slug, setSlug] = useState(startSlug && startSlug !== RIFTN ? startSlug : "");
  const [board, setBoard] = useState<ProBoard>("trending");
  const [period, setPeriod] = useState<ProPeriod>("24h");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  const listView = tab === "collections" && !slug;
  // Once seen, the list stays under whatever is opened over it: coming back
  // finds the same place and the same pictures instead of the top of a new list.
  const [listed, setListed] = useState(listView);
  if (listView && !listed) setListed(true);
  const rankings = useRankings(board, period, query, focused && listView);
  useRouteBusy(rankings.isLoading);
  const riftnRow = useRiftnRow(focused);
  const watch = useWatchlist(viewer);
  const [riftnChain, setRiftnChain] = useState<number | null>(null);
  const openSlug = tab === "riftn" ? RIFTN : tab === "collections" ? slug : "";

  const rows: Ranked[] = board === "saved" && query.length < 2 ? watch.rows : rankings.data?.rows ?? [];
  const fromTable = rows.find((r) => r.slug === slug) || watch.rows.find((r) => r.slug === slug);

  // Android back closes an open collection before leaving the screen.
  useEffect(() => {
    if (!focused || !slug || tab !== "collections") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setSlug(""); return true; });
    return () => sub.remove();
  }, [focused, slug, tab]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("nftPro.title", { defaultValue: "NFT market" })}
        icon="nftmarket"
        onBackPress={slug && tab === "collections" ? () => setSlug("") : undefined}
        tabs={(
          <PageTabs<Tab>
            value={tab}
            onChange={(id) => { setTab(id); navigation.setParams({ tab: id === "collections" ? undefined : id }); }}
            tabs={[
              { id: "collections", label: t("nftPro.tabCollections", { defaultValue: "Collections" }) },
              { id: "riftn", label: t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" }) },
              { id: "activity", label: t("nftPro.tabActivity", { defaultValue: "Live" }) },
            ]}
          />
        )}
      />
      <View style={styles.flex}>
        {listed ? (
          <View
            collapsable={false}
            style={[styles.flex, !listView && styles.under]}
            pointerEvents={listView ? "auto" : "none"}
            accessibilityElementsHidden={!listView}
            importantForAccessibility={listView ? "auto" : "no-hide-descendants"}
          >
            <Rankings
              rows={rows}
              riftn={riftnRow}
              board={board}
              setBoard={setBoard}
              period={period}
              setPeriod={setPeriod}
              search={search}
              setSearch={setSearch}
              loading={rankings.isLoading}
              error={rankings.isError}
              refreshing={rankings.isRefetching}
              refresh={() => void rankings.refetch()}
              watch={watch}
              showRiftn={!query && board !== "saved"}
              onOpen={(s) => (s === RIFTN ? setTab("riftn") : setSlug(s))}
            />
          </View>
        ) : null}
        {tab === "activity" ? (
          <View style={StyleSheet.absoluteFill}><Tape active={focused} /></View>
        ) : openSlug ? (
          <View style={StyleSheet.absoluteFill}>
            <CollectionPane
              key={openSlug}
              slug={openSlug}
              fallback={openSlug === RIFTN
                ? { name: t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" }), image: null, verified: true }
                : fromTable ?? null}
              period={period}
              signer={signer}
              chainId={riftnChain ?? riftnRow.busiestChain}
              chains={riftnRow.chains}
              setChainId={setRiftnChain}
              active={focused}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Rankings({
  rows, riftn, board, setBoard, period, setPeriod, search, setSearch, loading, error, refreshing, refresh, watch, showRiftn, onOpen,
}: {
  rows: Ranked[];
  riftn: ReturnType<typeof useRiftnRow>;
  board: ProBoard; setBoard: (b: ProBoard) => void;
  period: ProPeriod; setPeriod: (p: ProPeriod) => void;
  search: string; setSearch: (s: string) => void;
  loading: boolean; error: boolean; refreshing: boolean; refresh: () => void;
  watch: ReturnType<typeof useWatchlist>;
  showRiftn: boolean;
  onOpen: (slug: string) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const c = useInk();
  const kit = useKitColors();
  const gutter = useGutter();
  const periods: ProPeriod[] = board === "volume" ? ["24h", "7d", "30d"] : ["1h", "24h", "7d", "30d"];
  const header = (
    <View style={{ gap: 2, paddingBottom: 6 }}>
      <View style={[styles.searchWrap, { paddingHorizontal: gutter }]}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t("nftPro.search", { defaultValue: "Search collections" })}
          placeholderTextColor={c.muted2}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          style={[styles.search, { color: c.ink, borderColor: kit.hairline, backgroundColor: kit.chipBg }]}
        />
      </View>
      <Chips<ProBoard>
        value={board}
        onChange={setBoard}
        items={[
          ["trending", t("nftPro.trending", { defaultValue: "Trending" })],
          ["volume", t("nftPro.topVolume", { defaultValue: "Top volume" })],
          ["gainers", t("nftPro.gainers", { defaultValue: "Gainers" })],
          ["losers", t("nftPro.losers", { defaultValue: "Losers" })],
          ["floor", t("nftPro.highestFloor", { defaultValue: "Highest floor" })],
          ["saved", t("nftPro.watchlist", { defaultValue: "Watchlist" })],
        ]}
      />
      <Chips<ProPeriod> value={period} onChange={setPeriod} items={periods.map((p) => [p, p === "24h" ? "1D" : p.toUpperCase()])} />
      {showRiftn ? (
        <PaneRow first last><Row
          rank=""
          name={t("nftMarket.dehubPostsName", { defaultValue: "Riftn Posts" })}
          image={null}
          riftn
          // Blank until known: "0 minted" is never true, and it stood there first.
          sub={riftn.loading || !(riftn.minted || riftn.listed) ? " " : t("nftPro.riftnSub", { defaultValue: "{{minted}} minted · {{listed}} for sale", minted: formatCount(riftn.minted), listed: formatCount(riftn.listed) })}
          price={riftn.loading || riftn.floor == null ? " " : `${priceText(riftn.floor)} ${riftn.unit}`}
          change={null}
          onPress={() => onOpen(RIFTN)}
        /></PaneRow>
      ) : null}
    </View>
  );
  // A tick on every row says nothing: only where some collections have none.
  const mixed = rows.some((r) => !r.verified);
  return (
    <FlatList<Ranked>
      data={rows}
      keyExtractor={(r) => (r.slug || r.name) + (r.tokenId || "")}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
      getItemLayout={(_, index) => ({ length: ROW_H, offset: ROW_H * index, index })}
      initialNumToRender={12}
      windowSize={7}
      refreshControl={<DeHubRefreshControl enabled={board !== "saved"} refreshing={refreshing} onRefresh={refresh} />}
      renderItem={({ item: r, index }) => (
        <PaneRow first={index === 0} last={index === rows.length - 1}><Row
          rank={String(index + 1)}
          name={r.name}
          image={r.image}
          verified={mixed && r.verified}
          sub={[
            r.volume != null ? `${t("nftPro.volShort", { defaultValue: "Vol" })} ${priceText(r.volume)} ${unitText(r.volumeUnit)}` : "",
            r.owners != null ? t("nftPro.ownersShort", { defaultValue: "{{n}} owners", n: formatCount(r.owners) }) : "",
          ].filter(Boolean).join(" · ")}
          price={r.floor == null ? " " : `${priceText(r.floor)} ${unitText(r.unit)}`}
          change={r.change ?? null}
          onPress={() => r.slug && onOpen(r.slug)}
          star={r.slug ? { on: watch.has(r), toggle: () => watch.toggle(r) } : undefined}
        /></PaneRow>
      )}
      ListEmptyComponent={loading ? (
        <PageContentSkeleton count={8} />
      ) : error ? (
        <LoadErrorState art="nftmarket" onRetry={refresh} />
      ) : (
        <PageEmpty icon="nftmarket" title={board === "saved" ? t("nftPro.watchEmpty", { defaultValue: "Tap a star to keep a collection here." })
          : t("nftPro.noResults", { defaultValue: "Nothing matches this yet." })} />
      )}
    />
  );
}

function Row({ rank, name, image, riftn, verified, sub, price, change, onPress, star }: {
  rank: string; name: string; image: string | null; riftn?: boolean; verified?: boolean; sub: string; price: string; change: number | null;
  onPress: () => void; star?: { on: boolean; toggle: () => void };
}) {
  const { t } = useTranslation();
  const c = useInk();
  const gutter = useGutter();
  return (
    <View style={[styles.row, { borderTopColor: c.hairline, paddingLeft: gutter }]}>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.85 : 1 }]}>
        <Text style={[styles.rank, { color: c.muted2 }]}>{rank}</Text>
        {riftn ? <RiftnArt size={36} radius={7} /> : <NftArt uri={image} width={36} style={styles.thumb} />}
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>{name}</Text>
            {verified ? <Icon name="CircleCheck" size={14} color={c.ink} /> : null}
          </View>
          <Text numberOfLines={1} style={[styles.sub, { color: c.muted2 }]}>{sub}</Text>
        </View>
        <View style={styles.right}>
          <Text numberOfLines={1} style={[styles.price, { color: c.ink }]}>{price}</Text>
          {change == null ? null : <Text style={[styles.change, { color: c[moveOf(change)] }]}>{changeText(change)}</Text>}
        </View>
      </Pressable>
      {star ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t("nftPro.watch")} accessibilityState={{ selected: star.on }} onPress={star.toggle} style={styles.star} hitSlop={6}>
          <Icon name="Star" size={17} color={star.on ? "#F5C542" : c.muted2} fill={star.on ? "#F5C542" : "transparent"} />
        </Pressable>
      ) : <View style={styles.starSpace} />}
    </View>
  );
}

function CollectionPane({ slug, fallback, period, signer, chainId, chains, setChainId, active }: {
  slug: string;
  fallback: ({ name: string; image: string | null; verified?: boolean } & Partial<Ranked>) | null;
  period: ProPeriod;
  signer: Signer | null;
  chainId: number;
  chains: number[];
  setChainId: (c: number) => void;
  active: boolean;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const qc = useQueryClient();
  const c = useInk();
  const kit = useKitColors();
  const gutter = useGutter();
  const openSignIn = useOpenSignIn();
  const linkOut = useWebPurchaseLinkAllowed();
  const canTrade = DIGITAL_PURCHASES_ENABLED;
  const riftn = slug === RIFTN;
  const desk = useDesk(slug, chainId, period, signer?.account ?? "", active);
  const head = fallback ?? desk.head ?? { name: slug, image: null };
  const [pane, setPane] = useState<"items" | "offers">("items");
  const [picked, setPicked] = useState<string[]>([]);
  const [buying, setBuying] = useState<string | null>(null);
  const [sheet, setSheet] = useState<NftTarget | null>(null);

  const shown = useMemo(() => {
    const priced = desk.lots.filter((l) => l.price != null).sort((a, b) => a.price! - b.price!);
    return [...priced, ...desk.lots.filter((l) => l.price == null)];
  }, [desk.lots]);
  const buyable = useMemo(() => pickSweep(shown, 1000), [shown]);
  const sweepMax = Math.min(buyable.length, 50);
  const chosen = useMemo(() => picked.map((k) => shown.find((l) => l.key === k)).filter((l): l is Lot => !!l), [picked, shown]);
  const total = chosen.reduce((s, l) => s + (l.price || 0), 0);
  const bands = useMemo(() => depth(desk.lots), [desk.lots]);
  const bandMax = Math.max(1, ...bands.map((b) => b.count));
  const tile = Math.floor((width - 2 * gutter - 16) / 3);
  // The list it was tapped in already showed these.
  const s = desk.stats ?? (fallback?.floor != null
    ? { floor: fallback.floor, unit: unitText(fallback.unit), volume: fallback.volume ?? null, volumeUnit: unitText(fallback.volumeUnit), owners: fallback.owners ?? null, change: fallback.change ?? null }
    : null);

  const failText = (e: unknown) => {
    const msg = e instanceof WrongChainError
      ? t("nftMarket.wrongChain", { chain: e.message, defaultValue: "Switch your wallet to {{chain}} to trade this" })
      : (e as Error)?.message || t("nftMarket.failed", { defaultValue: "That didn't go through. Try again." });
    return /user rejected|denied|cancel/i.test(msg) ? t("nftMarket.cancelled", { defaultValue: "Cancelled" }) : msg;
  };
  const toggle = (l: Lot) => {
    if (!l.buy || l.price == null || !canTrade) return open(l);
    if (picked.includes(l.key)) return setPicked(picked.filter((k) => k !== l.key));
    const first = chosen[0];
    if (first && (first.chainId !== l.chainId || first.unit !== l.unit || first.buy!.kind !== l.buy.kind)) {
      return toastInfo(t("nftMarket.cartOneCoin", { defaultValue: "One chain and one coin per cart. Clear it to switch." }));
    }
    setPicked([...picked, l.key]);
  };
  const open = (l: Lot) => {
    if (l.buy?.kind === "opensea") {
      Alert.alert(l.name, `${priceText(l.price)} ${l.unit} · ${CHAIN_LABEL[l.chainId] ?? ""}\n${t("nftMarket.openSeaNote", { defaultValue: "Listed on OpenSea. You pay the seller directly on Seaport; Riftn adds no fee." })}`);
      return;
    }
    setSheet({ chainId: l.chainId, contract: l.contract, tokenId: l.tokenId, name: l.name, image: l.image, postTokenId: l.postTokenId, standard: riftn ? "erc1155" : undefined });
  };
  const buy = async () => {
    if (buying || !chosen.length) return;
    if (!signer) return openSignIn();
    setBuying(t("nftPro.confirming", { defaultValue: "Confirm in your wallet" }));
    try {
      const done = await buyLots(signer, chosen, (d, n) => n > 1 && setBuying(t("nftPro.buyingStep", { defaultValue: "Buying {{d}} of {{n}}", d: Math.min(d + 1, n), n })));
      if (done === chosen.length) toastSuccess(t("nftMarket.cartBought", { n: done, defaultValue: "Bought {{n}}. They are in your wallet now." }));
      else toastInfo(t("market.partial", { n: done, total: chosen.length, defaultValue: "{{n}} of {{total}} purchases confirmed. Check activity for details." }));
      setPicked([]);
      void qc.invalidateQueries({ queryKey: ["nft-pro"] });
    } catch (e) {
      toastError(failText(e));
    } finally {
      setBuying(null);
    }
  };

  const stat = (label: string, value: string, color = c.ink) => (
    <View style={styles.stat} key={label}>
      <Text style={[styles.statLabel, { color: c.muted2 }]}>{label}</Text>
      <Text numberOfLines={1} style={[styles.statValue, { color }]}>{value}</Text>
    </View>
  );
  const header = (
    <ScenePane edge style={kit.flat ? undefined : styles.paneTop}><View style={[{ paddingHorizontal: gutter, gap: 10 }, kit.flat && { paddingBottom: 10 }]}>
      <View style={styles.headLine}>
        {riftn ? <RiftnArt size={48} radius={10} /> : <NftArt uri={head.image} width={48} style={styles.headArt} />}
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <Text numberOfLines={1} style={[styles.headName, { color: c.ink }]}>{head.name}</Text>
            {head.verified ? <Icon name="CircleCheck" size={15} color={c.ink} /> : null}
          </View>
          {riftn && chains.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 6 }}>
              {chains.map((id) => (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === chainId }} onPress={() => { setChainId(id); setPicked([]); }}>
                  <View style={[styles.mini, { backgroundColor: id === chainId ? kit.activeBg : kit.chipBg }]}>
                    <Text style={[styles.miniLabel, { color: id === chainId ? kit.activeInk : kit.chipInk }]}>{CHAIN_LABEL[id] ?? String(id)}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      </View>
      <View style={styles.stats}>
        {stat(t("nftPro.colFloor", { defaultValue: "Floor" }), desk.loading && s?.floor == null ? " " : `${priceText(s?.floor)} ${s?.unit ?? ""}`)}
        {/* Our own posts have no day change, volume or owner count to show. */}
        {riftn ? null : stat(period === "24h" ? "1D" : period.toUpperCase(), changeText(s?.change), c[moveOf(s?.change)])}
        {stat(t("nftPro.colTopOffer", { defaultValue: "Top offer" }), desk.book?.top != null ? `${priceText(desk.book.top)} ${unitText(desk.book.unit)}` : !desk.book && fallback?.offer != null ? `${priceText(fallback.offer)} ${unitText(fallback.offerUnit)}` : "—")}
        {riftn ? null : stat(t("nftPro.volume"), s?.volume != null ? `${priceText(s.volume)} ${s.volumeUnit}` : "—")}
        {riftn ? null : stat(t("nftPro.colOwners", { defaultValue: "Owners" }), s?.owners != null ? formatCount(s.owners) : "—")}
        {stat(t("nftPro.listed", { defaultValue: "For sale" }), desk.loading ? " " : formatCount(buyable.length))}
      </View>
      <View style={styles.paneTabs}>
        <Chips<"items" | "offers">
          value={pane}
          onChange={setPane}
          items={[["items", t("nftPro.items", { defaultValue: "Items" })], ["offers", t("nftPro.offersAndDepth", { defaultValue: "Offers and depth" })]]}
        />
      </View>
    </View></ScenePane>
  );

  const bottomPad = insets.bottom + TAB_BAR_CONTENT_INSET + (canTrade && sweepMax > 0 ? 96 : 0);
  return (
    <View style={styles.flex}>
      {pane === "items" ? (
        <FlatList<Lot>
          data={desk.loading ? [] : shown}
          key="grid"
          numColumns={3}
          keyExtractor={(l) => l.key}
          ListHeaderComponent={header}
          columnWrapperStyle={{ gap: 8, paddingHorizontal: gutter }}
          contentContainerStyle={{ gap: 8, paddingBottom: bottomPad }}
          initialNumToRender={12}
          windowSize={7}
          renderItem={({ item: l }) => {
            return <LotTile lot={l} width={tile} on={picked.includes(l.key)} onPress={() => toggle(l)} onLongPress={() => open(l)} />;
          }}
          ListEmptyComponent={desk.loading ? (
            <View style={[styles.skelGrid, { paddingHorizontal: gutter }]}>{Array.from({ length: 9 }, (_, i) => <TileWaiting key={i} width={tile} />)}</View>
          ) : desk.error ? (
            <LoadErrorState art="nftmarket" onRetry={desk.refetch} />
          ) : (
            <PageEmpty icon="nftmarket" title={t("nftPro.noneListed", { defaultValue: "Nothing for sale right now." })} />
          )}
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: bottomPad }}>
          {header}
          <ScenePane edge><View style={{ paddingHorizontal: gutter, gap: 18 }}>
            <View style={{ gap: 6 }}>
              <Text style={[styles.section, { color: c.ink }]}>{t("nftPro.forSaleByPrice", { defaultValue: "For sale by price" })}</Text>
              {bands.length ? bands.map((b) => (
                <View key={b.from} style={styles.band}>
                  <Text style={[styles.bandPrice, { color: c.muted }]}>{priceText(b.from)}</Text>
                  <View style={[styles.bar, { backgroundColor: c.wash }]}><View style={{ width: `${(b.count / bandMax) * 100}%`, height: "100%", borderRadius: 3, backgroundColor: c.up, opacity: 0.55 }} /></View>
                  <Text style={[styles.bandCount, { color: c.ink }]}>{formatCount(b.count)}</Text>
                </View>
              )) : <Text style={[styles.sub, { color: c.muted }]}>{t("nftPro.noneListed", { defaultValue: "Nothing for sale right now." })}</Text>}
            </View>
            <View style={{ gap: 4 }}>
              <Text style={[styles.section, { color: c.ink }]}>{t("nftPro.offers", { defaultValue: "Offers" })}</Text>
              <View style={styles.ladderHead}>
                <Text style={[styles.ladderCell, styles.flex, { color: c.muted2 }]}>{t("nftPro.price", { defaultValue: "Price" })}</Text>
                <Text style={[styles.ladderCell, styles.ladderNum, { color: c.muted2 }]}>{t("nftPro.size", { defaultValue: "Size" })}</Text>
                <Text style={[styles.ladderCell, styles.ladderNum, { color: c.muted2 }]}>{t("nftPro.bidders", { defaultValue: "Bidders" })}</Text>
              </View>
              {desk.book?.levels.length ? desk.book.levels.map((l) => (
                <View key={l.price} style={styles.ladderRow}>
                  <Text style={[styles.ladderValue, styles.flex, { color: c.up }]}>{priceText(l.price)} <Text style={{ color: c.muted2 }}>{unitText(desk.book!.unit)}</Text></Text>
                  <Text style={[styles.ladderValue, styles.ladderNum, { color: c.ink }]}>{formatCount(l.quantity)}</Text>
                  <Text style={[styles.ladderValue, styles.ladderNum, { color: c.muted }]}>{formatCount(l.makers)}</Text>
                </View>
              )) : <Text style={[styles.sub, { color: c.muted }]}>{t("nftPro.noOffers", { defaultValue: "No offers yet." })}</Text>}
            </View>
          </View></ScenePane>
        </ScrollView>
      )}

      {canTrade && sweepMax > 0 ? (
        <View pointerEvents="box-none" style={[styles.sweepWrap, { bottom: insets.bottom + 84 }]}>
          <View style={[styles.sweep, { borderColor: c.hairline }]}>
            <ThemeSurface radius={16} />
            <View style={styles.sweepTop}>
              <Text style={[styles.sweepTitle, { color: c.ink }]}>{t("nftPro.sweep", { defaultValue: "Sweep" })}</Text>
              <Text style={[styles.sub, { color: c.muted2 }]}>{t("nftPro.sweepHint", { defaultValue: "Cheapest first" })}</Text>
              <View style={styles.flex} />
              <Text style={[styles.sweepTotal, { color: c.ink }]}>{chosen.length ? `${priceText(total)} ${chosen[0].unit}` : "—"}</Text>
            </View>
            <View style={styles.sweepBottom}>
              <Slider
                style={styles.flex}
                minimumValue={0}
                maximumValue={sweepMax}
                step={1}
                value={Math.min(chosen.length, sweepMax)}
                onValueChange={(n) => setPicked(pickSweep(shown, Math.round(n)).map((l) => l.key))}
                accessibilityLabel={t("nftPro.sweep", { defaultValue: "Sweep" })}
                minimumTrackTintColor={c.solid}
                maximumTrackTintColor={c.track}
                thumbTintColor={c.solid}
              />
              <KitButton
                label={buying ?? t("nftPro.buyN", { defaultValue: "Buy {{n}}", n: chosen.length })}
                disabled={!chosen.length || !!buying}
                onPress={buy}
              />
            </View>
          </View>
        </View>
      ) : null}

      <NftSheet target={sheet} onClose={() => setSheet(null)} onSignIn={() => { setSheet(null); openSignIn(); }} signer={signer} canTrade={canTrade} linkOut={linkOut} />
    </View>
  );
}

/** One NFT for sale. Its words stand on glass where the page is a painted scene. */
function LotTile({ lot, width, on, onPress, onLongPress }: { lot: Lot; width: number; on: boolean; onPress: () => void; onLongPress: () => void }) {
  const { t } = useTranslation();
  const c = useInk();
  const { pane, frost } = useTileGlass(10);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} onLongPress={onLongPress}
      style={({ pressed }) => [{ width, opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.tile, { backgroundColor: c.wash, borderColor: "transparent" }, pane, on && { borderColor: c.ink }]}>
        {frost}
        <NftArt uri={lot.image} postTokenId={lot.postTokenId} width={width} style={{ width: "100%", aspectRatio: 1 }} />
        <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
          <Text numberOfLines={1} style={[styles.tileName, { color: c.ink }]}>{lot.name}</Text>
          <Text numberOfLines={1} style={[styles.tilePrice, { color: lot.price != null ? c.ink : c.muted2 }]}>
            {lot.price != null ? `${priceText(lot.price)} ${lot.unit}` : t("nftPro.notListed", { defaultValue: "Not listed" })}
          </Text>
        </View>
        {on ? <View style={[styles.check, { backgroundColor: c.ink }]}><Icon name="Check" size={12} color="#0B0B0C" strokeWidth={3} /></View> : null}
      </View>
    </Pressable>
  );
}

/** A tile on its way, on the glass its picture will sit on: a bare wash was lost in the scenery. */
function TileWaiting({ width }: { width: number }) {
  const { pane, frost } = useTileGlass(10);
  return (
    <View style={[styles.tile, { width, aspectRatio: 0.7, borderColor: "transparent" }, pane]}>
      {frost}
      <SkeletonBlock style={{ flex: 1, borderRadius: 0 }} />
    </View>
  );
}

/** Riftn posts wear our own mark: the newest mint stood in for it, and that is often a black frame. */
function RiftnArt({ size, radius }: { size: number; radius: number }) {
  return (
    <KeepDarkScope>
      <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
        <SmartImage source={require("../assets/web-icons/dehub-mark.png")} contentFit="contain" style={{ width: size * 0.6, height: size * 0.6 }} />
      </View>
    </KeepDarkScope>
  );
}

function Tape({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const c = useInk();
  const gutter = useGutter();
  const tape = useTape(active);
  const [kind, setKind] = useState<TapeKind>("all");
  const label: Record<Exclude<TapeKind, "all">, string> = {
    sale: t("nftPro.kindSale", { defaultValue: "Sale" }),
    listing: t("nftPro.kindListing", { defaultValue: "Listed" }),
    offer: t("nftPro.kindOffer", { defaultValue: "Offer" }),
    mint: t("nftPro.kindMint", { defaultValue: "Mint" }),
  };
  const tint: Record<Exclude<TapeKind, "all">, string> = { sale: c.up, listing: c.ink, offer: c.ink, mint: c.muted };
  const rows = useMemo(
    () => (tape.data?.items ?? [])
      .map((e) => ({ e, k: tapeKindOf(e.verb) }))
      .filter((r): r is { e: MarketActivityEvent; k: Exclude<TapeKind, "all"> } => r.k != null && (kind === "all" || r.k === kind)),
    [tape.data, kind],
  );
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.e.id}
      contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
      refreshControl={<DeHubRefreshControl refreshing={tape.isRefetching} onRefresh={() => void tape.refetch()} />}
      ListHeaderComponent={(
        <Chips<TapeKind>
          value={kind}
          onChange={setKind}
          items={[
            ["all", t("nftPro.tapeAll", { defaultValue: "All" })],
            ["sale", t("nftPro.tapeSales", { defaultValue: "Sales" })],
            ["listing", t("nftPro.tapeListings", { defaultValue: "Listings" })],
            ["offer", t("nftPro.tapeOffers", { defaultValue: "Offers" })],
            ["mint", t("nftPro.tapeMints", { defaultValue: "Mints" })],
          ]}
        />
      )}
      renderItem={({ item: { e, k }, index }) => (
        <PaneRow first={index === 0} last={index === rows.length - 1}><Pressable
          accessibilityRole="button"
          onPress={() => e.item.postId && navigation.navigate("PostInfo", { postId: e.item.postId })}
          style={({ pressed }) => [styles.tapeRow, { paddingHorizontal: gutter, borderTopColor: c.hairline, opacity: pressed ? 0.85 : 1 }]}
        >
          <NftArt uri={e.item.image} width={32} style={styles.tapeArt} />
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[styles.tileName, { color: c.ink, fontSize: 13 }]}>{e.item.name?.trim() || (e.item.postId ? t("fractions.postNumber", { id: e.item.postId }) : `#${e.item.tokenId ?? ""}`)}</Text>
            <Text numberOfLines={1} style={[styles.sub, { color: c.muted2 }]}>
              <Text style={{ color: tint[k] }}>{label[k]}</Text>
              {" · "}
              <PersonName handle address={e.actor.address} person={e.actor} />
            </Text>
          </View>
          <View style={styles.right}>
            <Text style={[styles.price, { color: c.ink, fontSize: 13 }]}>
              {e.amount != null && e.amount > 0 ? `${priceText(e.amount)} ${unitText(e.symbol || "DHB")}` : e.amount === 0 ? t("fractions.freeBadge") : ""}
            </Text>
            <Text style={[styles.sub, { color: c.muted2 }]}>{ago(e.at, t)}</Text>
          </View>
        </Pressable></PaneRow>
      )}
      ListEmptyComponent={tape.isLoading ? <PageContentSkeleton count={8} /> : tape.isLoadingError ? <LoadErrorState art="nftmarket" onRetry={tape.refetch} /> : <PageEmpty icon="nftmarket" title={t("nftPro.tapeEmpty", { defaultValue: "Quiet right now." })} />}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  searchWrap: { paddingTop: 4 },
  search: { height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 15 },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, paddingRight: 4, gap: 10 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, height: "100%" },
  rank: { width: 16, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  thumb: { width: 36, height: 36, borderRadius: 7 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 5, minWidth: 0 },
  name: { fontSize: 14, fontWeight: "700", flexShrink: 1 },
  sub: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  right: { alignItems: "flex-end", maxWidth: 120 },
  price: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  change: { fontSize: 12, fontWeight: "700", marginTop: 2, fontVariant: ["tabular-nums"] },
  star: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  starSpace: { width: 40 },
  headLine: { flexDirection: "row", alignItems: "center", gap: 12 },
  headArt: { width: 48, height: 48, borderRadius: 10 },
  headName: { fontSize: 17, fontWeight: "800", flexShrink: 1 },
  mini: { height: 28, paddingHorizontal: 10, borderRadius: 8, justifyContent: "center" },
  miniLabel: { fontSize: 12, fontWeight: "600" },
  stats: { flexDirection: "row", flexWrap: "wrap", rowGap: 8 },
  stat: { width: "33.3%", paddingRight: 8 },
  statLabel: { fontSize: 11, fontWeight: "600" },
  statValue: { fontSize: 14, fontWeight: "800", marginTop: 2, fontVariant: ["tabular-nums"] },
  paneTop: { marginTop: 8 },
  // The tabs bring their own 12px, on top of the header's.
  paneTabs: { marginHorizontal: -12 },
  tile: { borderRadius: 10, overflow: "hidden", borderWidth: 2 },
  tileName: { fontSize: 12, fontWeight: "700" },
  tilePrice: { fontSize: 13, fontWeight: "800", marginTop: 1, fontVariant: ["tabular-nums"] },
  check: { position: "absolute", top: 6, left: 6, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  under: { opacity: 0 },
  skelGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  section: { fontSize: 13, fontWeight: "800" },
  band: { flexDirection: "row", alignItems: "center", gap: 8 },
  bandPrice: { width: 60, textAlign: "right", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  bar: { flex: 1, height: 12, borderRadius: 3, overflow: "hidden" },
  bandCount: { width: 32, textAlign: "right", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  ladderHead: { flexDirection: "row", gap: 12, paddingTop: 4 },
  ladderCell: { fontSize: 11, fontWeight: "700" },
  ladderNum: { width: 56, textAlign: "right" },
  ladderRow: { flexDirection: "row", gap: 12, paddingVertical: 2 },
  ladderValue: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  sweepWrap: { position: "absolute", left: 12, right: 12 },
  sweep: { borderRadius: 16, overflow: "hidden", borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  sweepTop: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  sweepTitle: { fontSize: 13, fontWeight: "800" },
  sweepTotal: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  sweepBottom: { flexDirection: "row", alignItems: "center", gap: 10 },
  tapeRow: { height: 56, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  tapeArt: { width: 32, height: 32, borderRadius: 6 },
});
