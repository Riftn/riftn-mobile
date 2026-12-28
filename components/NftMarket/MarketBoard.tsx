import { TokenWord } from "../common/TokenAmount";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Polyline } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { ppvTokenLabel } from "../../libs/token-label";
import { formatCount } from "../../libs/format-count";
import { quote, type MarketBook } from "../../libs/market/useMarketBook";
import { CHAIN_LABEL, listingPostTokenId, type MarketCollection, type MarketOrder } from "../../services/nft-market.service";
import Icon from "../ui/Icon";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import { NftArt, formatPrice } from "./NftTile";
import { GlowTabButton, GlowTabs } from "../ui/GlowTabs";
import { useMetaGrey } from "../../theme/metaGrey";
import { usePersonName } from "../../hooks/usePersonName";
import { shortWallet } from "../../libs/person-name";
import { SceneGlass } from "../page/tileGlass";

const price = (o?: MarketOrder) => o ? formatPrice(quote(o).toString(), o.currencyDecimals) + " " + ppvTokenLabel(o.currencySymbol) : "—";

function Analytics({ book }: { book: MarketBook }) {
  const { t } = useTranslation();
  const { history, points, group, top, levels } = book.stats;
  const max = Math.max(1, ...levels.map(([, n]) => n));
  return (
    <View style={s.panel}>
      <SceneGlass radius={16} />
      <View style={s.line}>
        <Text numberOfLines={1} style={[s.heading, s.grow]}>{t("market.sales", { defaultValue: "Sale prices" })}</Text>
        {[1, 7, 30].map(n => (
          <GlowTabButton key={n} on={book.days === n} onPress={() => book.setDays(n)} label={t("market.dayRange", { defaultValue: "{{n}}D", n })} />
        ))}
      </View>
      {group && <Text numberOfLines={1} style={s.muted}>{group.isDehub ? book.postsName : group.collectionName || group.contract} · {CHAIN_LABEL[group.chainId]}</Text>}
      {history.length ? <Text style={s.heading}>{price(history[history.length - 1])}</Text> : null}
      {history.length > 1 ? (
        <Svg width="100%" height={86} viewBox="0 0 300 82" preserveAspectRatio="none">
          <Polyline points={points} stroke="#438aff" strokeWidth={2} fill="none" strokeLinejoin="round" />
        </Svg>
      ) : <Text style={s.muted}>{book.sales.isLoading ? " " : book.sales.isError ? t("market.noData", { defaultValue: "Data unavailable" }) : t("market.noHistory", { defaultValue: "Waiting for more sales" })}</Text>}
      {book.section === "bids" && top ? (
        <>
          <Text style={s.heading}>{t("market.depth", { defaultValue: "Bid depth" })}</Text>
          {levels.map(([amount, n]) => (
            <View key={amount} style={s.line}>
              <View style={[s.depth, { width: `${100 * n / max}%` }]} />
              <Text style={[s.text, s.grow]}>{formatPrice(amount, top.currencyDecimals)} <TokenWord symbol={top.currencySymbol} /></Text>
              <Text style={s.text}>{t("market.bidCount", { defaultValue: "{{n}} bids", n })}</Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

interface HeaderProps {
  book: MarketBook;
  collections: MarketCollection[];
  current: MarketCollection | null;
  onChange: (collection: MarketCollection | null) => void;
  listings: MarketOrder[];
  image?: string | null;
  reset: () => void;
  offer?: () => void;
  canTrade: boolean;
  selecting: boolean;
  toggleSelect: () => void;
}

export function BoardHeader({ book, collections, current, onChange, listings, image, reset, offer, canTrade, selecting, toggleSelect }: HeaderProps) {
  const { t } = useTranslation();
  const { section, stats, pro } = book;
  const cover = current?.image || (!current && collections[0]?.image) || listings[0]?.nftImage || image;
  const coverPost = listings[0] && cover === listings[0].nftImage ? listingPostTokenId(listings[0]) : undefined;
  const title = current?.name || t("nftMarket.collections", { defaultValue: "Collections" });
  const watchLabel = t("market.watch", { defaultValue: "Watchlist" });
  const tabs = [
    pro ? t("market.listings", { defaultValue: "Listings" }) : t("market.items", { defaultValue: "Items" }),
    t("market.bids", { defaultValue: "Bids" }),
    t("nftMarket.actSales", { defaultValue: "Sales" }),
  ];
  return (
    <View style={s.stack}>
      <KeepDarkScope>
        <View style={[s.banner, pro && { minHeight: 92 }]}>
          {cover ? <NftArt uri={cover} postTokenId={coverPost} width={820} style={StyleSheet.absoluteFillObject} /> : null}
          <LinearGradient colors={["rgba(0,0,0,0.87)", "rgba(0,0,0,0.08)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFillObject} />
          <Text numberOfLines={2} style={s.title}>{title}</Text>
          <Text numberOfLines={1} style={s.text}>{current?.chainId ? CHAIN_LABEL[current.chainId] : "Riftn"}</Text>
          {offer && <Pressable style={s.offer} onPress={offer} accessibilityRole="button"><Text style={s.dark}>{t("nftMarket.collectionOffer", { defaultValue: "Offer on any" })}</Text></Pressable>}
        </View>
      </KeepDarkScope>
      {current?.chainId || pro ? (
        <View style={s.line}>
          {[
            [t("market.low", { defaultValue: "Lowest shown" }), price(stats.floor)],
            [t("market.topBid", { defaultValue: "Top bid" }), price(stats.top)],
            [t("market.listed", { defaultValue: "Listed" }), String(current?.listed ?? listings.length)],
          ].map(([label, value]) => (
            <View key={label} style={s.grow}>
              <Text numberOfLines={1} style={s.muted}>{label}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={s.heading}>{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <GlowTabs value={pro ? "pro" : "collect"}
        tabs={[{ id: "collect", label: t("market.collect", { defaultValue: "Collect" }) }, { id: "pro", label: t("market.pro", { defaultValue: "Pro" }) }]}
        onChange={(v) => {
          const mode = v === "pro";
          if (mode === pro) return;
          reset();
          book.setSection("items");
          book.setPro(mode);
        }} />
      {collections.length ? (
        <GlowTabs
          value={current ? current.chainId + ":" + current.contract : "all"}
          onChange={(id) => onChange(id === "all" ? null : collections.find(c => c.chainId + ":" + c.contract === id) ?? null)}
          tabs={[{ id: "all", label: t("nftMarket.showAll", { defaultValue: "Show all" }) }, ...collections.map(c => ({
            id: c.chainId + ":" + c.contract,
            label: (c.name || c.contract.slice(0, 8)) + (c.chainId ? " · " + CHAIN_LABEL[c.chainId] : ""),
            icon: <NftArt uri={c.image} width={20} style={s.small} />,
          }))]} />
      ) : null}
      <View style={s.line}>
        <View style={[s.line, s.grow, s.search]}>
          <SceneGlass />
          <Icon name="Search" size={15} color="#a1a1aa" />
          <TextInput value={book.search} onChangeText={book.setSearch} autoCorrect={false} autoCapitalize="none"
            placeholder={t("market.search", { defaultValue: "Search loaded items and creators" })} placeholderTextColor="#a1a1aa"
            style={[s.text, s.grow, { paddingVertical: 8 }]} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={watchLabel} accessibilityState={{ selected: book.savedOnly }}
          onPress={() => book.setSavedOnly(!book.savedOnly)} style={s.tap}>
          <Icon name="Heart" size={20} color={book.savedOnly ? "#478cff" : "#a1a1aa"} />
        </Pressable>
      </View>
      {pro && <Analytics book={book} />}
      <View style={[s.line, { gap: 0, marginLeft: -12 }]}>
        {(["items", "bids", "sales"] as const).map((id, i) => (
          <GlowTabButton key={id} on={section === id} label={tabs[i]}
            onPress={() => {
              if (section === id) return;
              reset();
              book.setSection(id);
            }} />
        ))}
        {canTrade && !pro && section === "items" && (listings.length > 1 || selecting) && (
          <Pressable style={s.grow} accessibilityRole="button" onPress={toggleSelect}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[s.text, s.right]}>{selecting ? t("nftMarket.cancel", { defaultValue: "Cancel" }) : t("nftMarket.buySeveral", { defaultValue: "Buy several" })}</Text>
          </Pressable>
        )}
      </View>
      {pro || section !== "items" ? (
        <View style={s.line}>
          <Text style={[s.grow, s.muted]}>{t("market.item", { defaultValue: "Item" })}</Text>
          <Text style={[s.column, s.muted]}>{t("market.price", { defaultValue: "Price" })}</Text>
          <Text style={[s.column, s.muted]}>{section === "items" ? t("market.topBid", { defaultValue: "Top bid" }) : t("market.network", { defaultValue: "Network" })}</Text>
        </View>
      ) : null}
    </View>
  );
}

interface RowProps {
  order: MarketOrder;
  book: MarketBook;
  table: boolean;
  width: number;
  own: boolean;
  canTrade: boolean;
  selected: boolean;
  selecting: boolean;
  saved: boolean;
  onSave: () => void;
  onToggle: () => void;
  onOpen: () => void;
}

/**
 * Who sold it, on a sale card: their name (looked up by wallet when the order
 * carries no profile), then the wallet itself as a small grey line.
 */
function SellerLines({ address, known, grey, chain }: { address: string; known: MarketOrder["makerProfile"] | null; grey: string; chain?: string }) {
  const name = usePersonName(address, known ?? null, "");
  const wallet = shortWallet(address);
  return (
    <>
      {name && name !== wallet ? <Text numberOfLines={1} style={[s.creator, s.seller]}>{name}</Text> : null}
      <Text numberOfLines={1} style={[s.wallet, { color: grey }]}>{[wallet, chain].filter(Boolean).join(" · ")}</Text>
    </>
  );
}

export function BoardRow({ order, book, table, width, own, canTrade, selected, selecting, saved, onSave, onToggle, onOpen }: RowProps) {
  const { t } = useTranslation();
  const name = order.isCollection ? t("nftMarket.anyInCollection", { defaultValue: "Any in collection" }) : order.nftName || "#" + order.tokenId;
  // Who listed it, like the creator line on a fraction tile.
  const creator = order.makerProfile?.username ? "@" + order.makerProfile.username : order.makerProfile?.displayName || order.collectionName || null;
  const metaGrey = useMetaGrey();
  // On a sale the seller is the listing's maker, or the taker of a filled offer.
  const seller = book.section === "sales" ? (order.kind === "offer" ? order.taker : order.maker) : null;
  const pick = canTrade && !own && book.section === "items" && (selecting || book.pro);
  const lot = (order.items?.length ?? 1) > 1 ? t("nftMarket.bundleBadge", { defaultValue: "Bundle ×{{n}}", n: formatCount(order.items!.length) }) : order.amount !== "1" ? "×" + formatCount(Number(order.amount)) : "";
  const check = pick && (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{ checked: selected }} hitSlop={7} onPress={onToggle} style={[s.check, selected && s.active]}>
      {selected ? <Icon name="Check" color="#09090b" size={15} /> : null}
    </Pressable>
  );
  if (table) return (
    <View style={[s.line, s.row, selected && s.selected]}>
      {check}
      <Pressable disabled={!!order.isCollection} onPress={onOpen} style={[s.line, s.grow]} accessibilityRole="button">
        <NftArt uri={order.nftImage} width={36} style={s.thumb} postTokenId={listingPostTokenId(order)} />
        <View style={s.grow}>
          <Text numberOfLines={1} style={s.text}>{name}</Text>
          <Text numberOfLines={1} style={s.muted}>{lot} {order.collectionName || CHAIN_LABEL[order.chainId]}</Text>
        </View>
      </Pressable>
      <Text numberOfLines={2} adjustsFontSizeToFit style={[s.column, s.text]}>{book.section === "sales" && order.endPrice && order.endPrice !== order.price ? "—" : price(order)}</Text>
      <Text numberOfLines={2} adjustsFontSizeToFit style={[s.column, s.text]}>{book.section === "items" ? price(book.stats.best(order)) : CHAIN_LABEL[order.chainId]}</Text>
    </View>
  );
  return (
    <View style={[s.grow, s.card, selected && s.selected]}>
      <SceneGlass radius={14} />
      <Pressable onPress={pick ? onToggle : onOpen} accessibilityRole="button">
        <NftArt uri={order.nftImage} postTokenId={listingPostTokenId(order)} width={width} style={s.art} />
        {lot ? <KeepDarkScope><Text style={s.badge}>{lot}</Text></KeepDarkScope> : null}
        <Text numberOfLines={1} style={[s.heading, s.name]}>{name}</Text>
        {seller ? (
          <SellerLines address={seller} known={order.kind === "offer" ? null : order.makerProfile} grey={metaGrey} chain={CHAIN_LABEL[order.chainId]} />
        ) : <Text numberOfLines={1} style={[s.creator, { color: metaGrey }]}>{[creator, CHAIN_LABEL[order.chainId]].filter(Boolean).join(" · ")}</Text>}
        <View style={[s.line, s.meta]}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.heading, s.grow]}>{price(order)}</Text>
          {canTrade && !own && !selecting && <View style={s.buy}><Text style={s.text}>{t("nftMarket.buy", { defaultValue: "Buy" })}</Text></View>}
        </View>
      </Pressable>
      <View style={s.corner}>
        {selecting ? check : (
          <Pressable accessibilityRole="button" accessibilityLabel={t("market.watch", { defaultValue: "Watchlist" })} accessibilityState={{ selected: saved }} onPress={onSave} hitSlop={8}>
            <MediaControlIcon name="Heart" size={20} />
            {saved && <KeepDarkScope><View style={StyleSheet.absoluteFill}><Icon name="Heart" size={20} color="#fff" fill="#fff" /></View></KeepDarkScope>}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  stack: { gap: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  banner: { overflow: "hidden", minHeight: 148, padding: 16, justifyContent: "center", gap: 5, borderRadius: 16, backgroundColor: "#18181b" },
  title: { color: "#fff", fontWeight: "800", fontSize: 26 },
  dark: { color: "#09090b", fontSize: 14, fontWeight: "700" },
  text: { color: "#fff", fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] },
  muted: { color: "#a1a1aa", fontSize: 12 },
  creator: { fontSize: 12, marginHorizontal: 9, marginTop: 2 },
  seller: { color: "#fff", fontWeight: "600" },
  wallet: { fontSize: 11, marginHorizontal: 9, marginTop: 1, fontVariant: ["tabular-nums"] },
  heading: { color: "#fff", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  right: { textAlign: "right" },
  column: { width: "23%", textAlign: "right" },
  offer: { backgroundColor: "#fff", borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8, marginTop: 5, alignSelf: "flex-start" },
  tap: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  search: { borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", paddingHorizontal: 12 },
  panel: { borderRadius: 16, padding: 12, gap: 7, backgroundColor: "rgba(255,255,255,0.08)" },
  depth: { position: "absolute", top: 0, bottom: 0, backgroundColor: "rgba(16,185,129,0.22)" },
  active: { backgroundColor: "#fff", borderColor: "#fff" },
  selected: { backgroundColor: "rgba(255,255,255,0.08)" },
  row: { paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.1)" },
  card: { borderRadius: 14, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", borderWidth: StyleSheet.hairlineWidth, borderColor: "#3f3f46" },
  name: { marginHorizontal: 9, marginTop: 8 },
  meta: { paddingHorizontal: 9, paddingVertical: 8, minHeight: 40 },
  art: { width: "100%", aspectRatio: 1 },
  thumb: { width: 36, height: 36, borderRadius: 8 },
  small: { width: 20, height: 20, borderRadius: 5 },
  corner: { position: "absolute", right: 10, top: 10 },
  check: { height: 21, width: 21, borderWidth: 1, borderColor: "#a1a1aa", alignItems: "center", justifyContent: "center", borderRadius: 5 },
  badge: { position: "absolute", left: 7, top: 8, color: "#fff", backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 5, paddingVertical: 3, paddingHorizontal: 5, fontSize: 10 },
  buy: { backgroundColor: "rgba(255,255,255,0.1)", paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8 },
});
