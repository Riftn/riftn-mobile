import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../../hooks/useSearchFieldMaterial";
import LoadErrorState from "../ui/LoadErrorState";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * Every open listing across every post — the market's front door. Before this
 * a fraction could only be bought by someone who already knew which post they
 * wanted.
 */
import React, { memo, useCallback, useMemo } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import { useSceneText } from "../../theme/sceneText";
import type { TFunction } from "i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { PageEmpty, useSideGap } from "../page/PageKit";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import { ChainChips, ChipRow, MarketChip } from "../NftMarket/MarketChips";
import FractionTile from "./FractionTile";
import SellerTrustBadge from "./SellerTrustBadge";
import { fmt, padGrid } from "./fractionFormat";
import { cdnImage } from "../../libs/cdnImage";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useTokenPrices } from "../../hooks/useStores";
import {
  FRACTION_SORTS,
  TOTAL_FRACTIONS,
  useFractionWallet,
  useMarketListings,
  useSellerStatsBatch,
  type FractionListing,
  type FractionSellerStats,
  type MarketSort,
} from "../../hooks/useFractionMarket";
import Avatar from "../common/Avatar";
import { sharedTitles } from "../../libs/fractionPostNumber";
import NameBadge from "../common/NameBadge";
import { usePersonLookup } from "../../hooks/usePersonName";
import { getAvatarUrl } from "../../libs/misc";
import { personHandle, personName, shortWallet } from "../../libs/person-name";
import { SceneGlass, SceneLine } from "../page/tileGlass";

interface Props {
  sort: MarketSort;
  onSort: (next: MarketSort) => void;
  /** Picked chains; none means every chain. */
  chains: number[];
  onChains: (next: number[]) => void;
  onOpenListing: (listing: FractionListing) => void;
}

// Stable stand-ins while a query has no data, so memoised props do not change every render.
const NO_LISTINGS: FractionListing[] = [];
const NO_STATS: Record<string, FractionSellerStats> = {};
const NO_ROWS: (FractionListing | null)[] = [];

const listingKey = (l: FractionListing | null, i: number) => l?.id ?? `spacer-${i}`;

/** Cents stop mattering, and stop fitting, from a thousand. */
const usd = (n: number) => {
  const cents = n >= 1000 ? 0 : 2;
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
};

/** Who sells it, drawn the way a feed post draws its author. Keeps its height while the account loads. */
function Seller({ address }: { address: string }) {
  const person = usePersonLookup(address);
  if (person === undefined) return <View style={styles.seller} />;
  const name = person ? personName(person) : shortWallet(address);
  const handle = personHandle(person);
  return (
    <View style={styles.seller}>
      <Avatar uri={getAvatarUrl(person?.avatarImageUrl)} size={28} name={name} />
      <View style={styles.sellerText}>
        <View style={styles.sellerNameRow}>
          <Text style={styles.sellerName} numberOfLines={1}>{name}</Text>
          <NameBadge address={address} user={person ? { ...person, username: person.username ?? undefined, badgeBalance: person.badgeBalance ?? undefined } : null} size={11} lineHeight={14} />
        </View>
        {handle && handle !== name ? <Text style={styles.sellerHandle} numberOfLines={1}>{handle}</Text> : null}
      </View>
    </View>
  );
}

/**
 * One listing in the grid, memoised: the search field lives in the same
 * component as the list, so every keystroke used to re-render (and re-format
 * the prices of) every tile on screen.
 */
const ListingTile = memo(function ListingTile({ item, mine, numbered, dhbUsd, stats, onOpenListing, t }: {
  item: FractionListing;
  mine: boolean;
  numbered: boolean;
  dhbUsd: number;
  stats: FractionSellerStats | undefined;
  onOpenListing: (listing: FractionListing) => void;
  t: TFunction;
}) {
  const onPress = useCallback(() => onOpenListing(item), [onOpenListing, item]);
  const available = item.quantity - item.filled_quantity;
  const totalDhb = available * item.price_per_fraction;
  const sharePct = fmt((available / TOTAL_FRACTIONS) * 100, 1);
  const free = Number(item.price_per_fraction) === 0;
  return (
    <FractionTile
      tokenId={item.token_id}
      title={item.post_title}
      imageUrl={item.post_image_url ? cdnImage(item.post_image_url, { width: 200 }) : null}
      postType={item.post_type}
      showYours={mine}
      numbered={numbered}
      onPress={onPress}
    >
      <View style={styles.priceRow}>
        {free ? (
          <Text style={styles.price}>{t("fractions.freeBadge")}</Text>
        ) : (
          <>
            <DhbCoin size={15} />
            <Text style={styles.price}>{fmt(item.price_per_fraction, 4)}</Text>
            <Text style={styles.unit} numberOfLines={1}>{t("fractions.perFractionShort")}</Text>
          </>
        )}
      </View>
      <Text style={styles.meta} numberOfLines={2}>
        {free ? t("fractions.pctOfPost", { pct: sharePct }) : t("fractions.pctForSale", { pct: sharePct, defaultValue: "{{pct}}% for sale" })}
        {!free && dhbUsd > 0 ? ` · ${usd(totalDhb * dhbUsd)}` : ""}
      </Text>
      <Seller address={item.seller_address} />
      {/* A clean record is on the buy sheet; only a late one is worth a line here. */}
      {Number(stats?.overdue_trades || 0) > 0 ? <SellerTrustBadge stats={stats} compact /> : null}
    </FractionTile>
  );
});

const BrowseFractionsTab: React.FC<Props> = ({ sort, onSort, chains, onChains, onOpenListing }) => {
  const { t } = useTranslation();
  const onScene = useSceneText();
  const insets = useSafeAreaInsets();
  const side = useSideGap();
  const wallet = useFractionWallet();
  const [search, setSearch] = useSurfaceDraft("components/Fractions/BrowseFractionsTab.tsx:search", "");
  const searchMaterial = useSearchFieldMaterial(true);
  const debounced = useDebouncedValue(search, 300);
  const { data: listings = NO_LISTINGS, isLoading, isLoadingError, refetch, isRefetching } = useMarketListings(sort, debounced, chains);
  const shared = useMemo(() => sharedTitles(listings), [listings]);
  const { data: sellerStats = NO_STATS } = useSellerStatsBatch(listings.map((l) => l.seller_address));
  const { data: prices } = useTokenPrices();
  const dhbUsd = prices?.DHB ?? 0;

  // Cheapest ask on the whole board — whether fractions are worth anything yet.
  const floor = useMemo(
    () => {
      // Free giveaways are not an asking price.
      const paid = listings.filter((l) => l.price_per_fraction > 0);
      return paid.length ? Math.min(...paid.map((l) => l.price_per_fraction)) : null;
    },
    [listings],
  );

  const renderItem = useCallback(({ item }: { item: FractionListing | null }) => {
    // The odd tile out gets an empty partner so it keeps half the row instead
    // of stretching across all of it.
    if (!item) return <View style={styles.spacer} />;
    return (
      <ListingTile
        item={item}
        mine={item.seller_address.toLowerCase() === wallet}
        numbered={shared.has(item.post_title?.trim() ?? "")}
        dhbUsd={dhbUsd}
        stats={sellerStats[item.seller_address.toLowerCase()]}
        onOpenListing={onOpenListing}
        t={t}
      />
    );
  }, [wallet, dhbUsd, sellerStats, shared, onOpenListing, t]);
  const rows = useMemo(() => (isLoading || isLoadingError ? NO_ROWS : padGrid(listings)), [isLoading, isLoadingError, listings]);

  const header = (
    <View style={styles.header}>
      <View style={[styles.searchWrap, searchMaterial.surface]}>
        <SceneGlass />
        <Icon name="Search" size={15} color="#808089" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t("fractions.searchPlaceholder")}
          placeholderTextColor="#8B8D90"
          style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
          onFocus={searchMaterial.onFocus}
          onBlur={searchMaterial.onBlur}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable accessibilityLabel={t("sidebar.clearSearch")} onPress={() => setSearch.complete(search, "")} hitSlop={8} accessibilityRole="button">
            <Icon name="X" size={15} color="#808089" />
          </Pressable>
        )}
      </View>
      <ChipRow>
        {FRACTION_SORTS.map((s) => (
          <MarketChip key={s.value} label={t(s.labelKey)} on={sort === s.value} onPress={() => onSort(s.value)} />
        ))}
      </ChipRow>
      <ChainChips value={chains} onChange={onChains} />
      {floor !== null && (
        <SceneLine style={styles.floorRow}>
          <Text style={[styles.floor, onScene]}>{t("fractions.listingsFloor", { count: listings.length })} </Text>
          <Text style={[styles.floorValue, onScene]}>{fmt(floor, 4)} </Text>
          <DhbCoin size={11} />
          <Text style={[styles.floor, onScene]}> {t("fractions.perFraction")}</Text>
        </SceneLine>
      )}
    </View>
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={listingKey}
      renderItem={renderItem}
      numColumns={2}
      columnWrapperStyle={styles.gridRow}
      ListHeaderComponent={header}
      contentContainerStyle={[styles.content, { paddingHorizontal: side, paddingBottom: insets.bottom + 96 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#fff" />}
      ListEmptyComponent={
        isLoading ? (
          <PageContentSkeleton section shape="tiles" count={6} style={{ paddingHorizontal: 0 }} />
        ) : isLoadingError ? (
          <LoadErrorState art="fractions" gutter={side} onRetry={refetch} />
        ) : (
          <PageEmpty gutter={side}
            icon="fractions"
            title={t(debounced ? "fractions.noSearchMatch" : "fractions.noneForSale")}
            body={debounced ? undefined : t("fractions.startTheMarketHint")}
          />
        )
      }
    />
  );
};

const styles = StyleSheet.create({
  content: { gap: 12 },
  gridRow: { gap: 12 },
  spacer: { flex: 1 },
  header: { gap: 10 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  floorRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  floor: { color: "#808089", fontSize: 11.5 },
  floorValue: { color: "#D4D4D8", fontSize: 11.5, fontWeight: "600" },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  price: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flexShrink: 0 },
  unit: { color: "#A1A1AA", fontSize: 12, flexShrink: 1 },
  meta: { color: "#A1A1AA", fontSize: 12, lineHeight: 16 },
  seller: { flexDirection: "row", alignItems: "center", gap: 8, height: 28, marginTop: 6 },
  sellerText: { flex: 1, minWidth: 0 },
  sellerNameRow: { flexDirection: "row", alignItems: "center" },
  sellerName: { color: "#FFFFFF", fontSize: 11, lineHeight: 14, fontWeight: "600", flexShrink: 1 },
  sellerHandle: { color: "#A1A1AA", fontSize: 11, lineHeight: 14 },
});

export default BrowseFractionsTab;
