import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Polyline } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { ppvTokenLabel } from "../../libs/token-label";
import { quote, type MarketBook } from "../../libs/market/useMarketBook";
import { CHAIN_LABEL, listingPostTokenId, type MarketCollection, type MarketOrder } from "../../services/nft-market.service";
import Icon from "../ui/Icon";
import { NftArt, formatPrice } from "./NftTile";

const price = (o?: MarketOrder) => o ? formatPrice(quote(o).toString(), o.currencyDecimals) + " " + ppvTokenLabel(o.currencySymbol) : "—";

function Analytics({ book }: { book: MarketBook }) {
  const { t } = useTranslation();
  const { history, points, group, top, levels } = book.stats;
  const max = Math.max(1, ...levels.map(([, n]) => n));
  return (
    <View style={s.panel}>
      <View style={s.line}>
        <Text numberOfLines={1} style={[s.heading, s.grow]}>{t("market.sales", { defaultValue: "Sale prices" })}</Text>
        {[1, 7, 30].map(n => (
          <Pressable key={n} onPress={() => book.setDays(n)} accessibilityRole="button" accessibilityState={{ selected: book.days === n }} style={[s.range, book.days === n && s.active]}>
            <Text style={s.text}>{t("market.dayRange", { defaultValue: "{{n}}D", n })}</Text>
          </Pressable>
        ))}
      </View>
      {group && <Text numberOfLines={1} style={s.muted}>{group.isDehub ? book.postsName : group.collectionName || group.contract} · {CHAIN_LABEL[group.chainId]}</Text>}
      {history.length ? <Text style={s.heading}>{price(history[history.length - 1])}</Text> : null}
      {history.length > 1 ? (
        <Svg width="100%" height={86} viewBox="0 0 300 82" preserveAspectRatio="none">
          <Polyline points={points} stroke="#438aff" strokeWidth={2} fill="none" strokeLinejoin="round" />
        </Svg>
      ) : <Text style={s.muted}>{book.sales.isLoading ? "…" : book.sales.isError ? t("market.noData", { defaultValue: "Data unavailable" }) : t("market.noHistory", { defaultValue: "Waiting for more sales" })}</Text>}
      {book.section === "bids" && top ? (
        <>
          <Text style={s.heading}>{t("market.depth", { defaultValue: "Bid depth" })}</Text>
          {levels.map(([amount, n]) => (
            <View key={amount} style={s.line}>
              <View style={[s.depth, { width: `${100 * n / max}%` }]} />
              <Text style={[s.text, s.grow]}>{formatPrice(amount, top.currencyDecimals)} {ppvTokenLabel(top.currencySymbol)}</Text>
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
      <View style={s.switcher}>
        {[false, true].map(mode => (
          <Pressable key={String(mode)} accessibilityRole="button" accessibilityState={{ selected: pro === mode }}
            style={[s.mode, pro === mode && s.modeOn]}
            onPress={() => {
              if (mode === pro) return;
              reset();
              book.setSection("items");
              book.setPro(mode);
            }}>
            <Text style={mode === pro ? s.dark : s.text}>{mode ? t("market.pro", { defaultValue: "Pro" }) : t("market.collect", { defaultValue: "Collect" })}</Text>
          </Pressable>
        ))}
      </View>
      {collections.length ? (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={s.line}>
          <Pressable accessibilityRole="button" onPress={() => onChange(null)} style={[s.chip, !current && s.selected]}>
            <Text style={s.text}>{t("nftMarket.showAll", { defaultValue: "Show all" })}</Text>
          </Pressable>
          {collections.map(c => (
            <Pressable key={c.chainId + c.contract} accessibilityRole="button" onPress={() => onChange(c)} style={[s.chip, current?.contract === c.contract && current.chainId === c.chainId && s.selected]}>
              <NftArt uri={c.image} width={24} style={s.small} />
              <Text numberOfLines={1} style={[s.text, { maxWidth: 170 }]}>{c.name || c.contract.slice(0, 8)}{c.chainId ? " · " + CHAIN_LABEL[c.chainId] : ""}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={s.line}>
        <View style={[s.line, s.grow, s.search]}>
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
      <View style={s.line}>
        {(["items", "bids", "sales"] as const).map((id, i) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: section === id }} style={[s.tab, section === id && s.underline]}
            onPress={() => {
              if (section === id) return;
              reset();
              book.setSection(id);
            }}>
            <Text style={s.heading}>{tabs[i]}</Text>
          </Pressable>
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

export function BoardRow({ order, book, table, width, own, canTrade, selected, selecting, saved, onSave, onToggle, onOpen }: RowProps) {
  const { t } = useTranslation();
  const name = order.isCollection ? t("nftMarket.anyInCollection", { defaultValue: "Any in collection" }) : order.nftName || "#" + order.tokenId;
  const pick = canTrade && !own && book.section === "items" && (selecting || book.pro);
  const lot = (order.items?.length ?? 1) > 1 ? t("nftMarket.bundleBadge", { defaultValue: "Bundle ×{{n}}", n: order.items!.length }) : order.amount !== "1" ? "×" + order.amount : "";
  const check = pick && (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{ checked: selected }} hitSlop={7} onPress={onToggle} style={[s.check, selected && s.active]}>
      {selected ? <Icon name="Check" color="#fff" size={15} /> : null}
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
      <Pressable onPress={pick ? onToggle : onOpen} accessibilityRole="button">
        <NftArt uri={order.nftImage} postTokenId={listingPostTokenId(order)} width={width} style={s.art} />
        <KeepDarkScope><Text style={s.badge}>{CHAIN_LABEL[order.chainId]} {lot}</Text></KeepDarkScope>
        <Text numberOfLines={1} style={[s.heading, s.name]}>{name}</Text>
        <View style={[s.line, s.meta]}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.heading, s.grow]}>{price(order)}</Text>
          {canTrade && !own && !selecting && <View style={s.buy}><Text style={s.text}>{t("nftMarket.buy", { defaultValue: "Buy" })}</Text></View>}
        </View>
      </Pressable>
      <View style={s.corner}>
        {selecting ? check : (
          <Pressable accessibilityRole="button" accessibilityLabel={t("market.watch", { defaultValue: "Watchlist" })} accessibilityState={{ selected: saved }} onPress={onSave} hitSlop={8}>
            <Icon name="Heart" size={20} color={saved ? "#589cff" : "#fff"} />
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
  heading: { color: "#fff", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  right: { textAlign: "right" },
  column: { width: "23%", textAlign: "right" },
  offer: { backgroundColor: "#fff", borderRadius: 22, paddingHorizontal: 14, paddingVertical: 8, marginTop: 5, alignSelf: "flex-start" },
  switcher: { flexDirection: "row", borderRadius: 13, backgroundColor: "#27272a", padding: 4 },
  mode: { flex: 1, borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  modeOn: { backgroundColor: "#fff" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, backgroundColor: "#18181b", padding: 8 },
  tap: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  search: { borderRadius: 12, borderWidth: 1, borderColor: "#52525b", paddingHorizontal: 10 },
  panel: { borderRadius: 16, padding: 12, gap: 7, backgroundColor: "#18181b" },
  depth: { position: "absolute", top: 0, bottom: 0, backgroundColor: "rgba(16,185,129,0.22)" },
  range: { padding: 7, borderRadius: 8 },
  active: { backgroundColor: "#2563eb", borderColor: "#2563eb" },
  selected: { backgroundColor: "rgba(37,99,235,0.2)" },
  tab: { paddingHorizontal: 4, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: "transparent" },
  underline: { borderBottomColor: "#438aff" },
  row: { paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#52525b" },
  card: { borderRadius: 14, overflow: "hidden", backgroundColor: "#18181b", borderWidth: StyleSheet.hairlineWidth, borderColor: "#3f3f46" },
  name: { marginHorizontal: 9, marginTop: 8 },
  meta: { paddingHorizontal: 9, paddingVertical: 8, minHeight: 40 },
  art: { width: "100%", aspectRatio: 1 },
  thumb: { width: 36, height: 36, borderRadius: 8 },
  small: { width: 24, height: 24, borderRadius: 6 },
  corner: { position: "absolute", right: 10, top: 10 },
  check: { height: 21, width: 21, borderWidth: 1, borderColor: "#a1a1aa", alignItems: "center", justifyContent: "center", borderRadius: 5 },
  badge: { position: "absolute", left: 7, top: 8, color: "#fff", backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 5, paddingVertical: 3, paddingHorizontal: 5, fontSize: 10 },
  buy: { backgroundColor: "#2563eb", paddingVertical: 4, paddingHorizontal: 8, borderRadius: 7 },
});
