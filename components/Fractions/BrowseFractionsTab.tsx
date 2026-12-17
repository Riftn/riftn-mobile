import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../../hooks/useSearchFieldMaterial";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * Every open listing across every post — the market's front door. Before this
 * a fraction could only be bought by someone who already knew which post they
 * wanted.
 */
import React, { memo, useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ScrollView, TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import { DeHubLoader } from "../DeHubLoader";
import { PageEmpty } from "../page/PageKit";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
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
import { PersonName } from "../../components/common/PersonName";

interface Props {
  onOpenListing: (listing: FractionListing) => void;
}

// Stable stand-ins while a query has no data, so memoised props do not change every render.
const NO_LISTINGS: FractionListing[] = [];
const NO_STATS: Record<string, FractionSellerStats> = {};
const NO_ROWS: (FractionListing | null)[] = [];

const listingKey = (l: FractionListing | null, i: number) => l?.id ?? `spacer-${i}`;

/**
 * One listing in the grid, memoised: the search field lives in the same
 * component as the list, so every keystroke used to re-render (and re-format
 * the prices of) every tile on screen.
 */
const ListingTile = memo(function ListingTile({ item, mine, dhbUsd, stats, onOpenListing, t }: {
  item: FractionListing;
  mine: boolean;
  dhbUsd: number;
  stats: FractionSellerStats | undefined;
  onOpenListing: (listing: FractionListing) => void;
  t: TFunction;
}) {
  const onPress = useCallback(() => onOpenListing(item), [onOpenListing, item]);
  const available = item.quantity - item.filled_quantity;
  const totalDhb = available * item.price_per_fraction;
  const sharePct = ((available / TOTAL_FRACTIONS) * 100).toFixed(1);
  const free = Number(item.price_per_fraction) === 0;
  return (
    <FractionTile
      tokenId={item.token_id}
      title={item.post_title}
      imageUrl={item.post_image_url ? cdnImage(item.post_image_url, { width: 200 }) : null}
      postType={item.post_type}
      units={available}
      showYours={mine}
      showFree={free}
      onPress={onPress}
    >
      <View style={styles.inline}>
        <Icon name="Users" size={11} color="#808089" />
        <Text style={styles.creator} numberOfLines={1}>
          <PersonName address={item.seller_address} person={{ username: item.creator_username }} />
        </Text>
      </View>
      {free ? (
        <>
          <Text style={styles.price}>{t("fractions.claim")}</Text>
          <Text style={styles.meta} numberOfLines={2}>
            {t("fractions.freeShare", { pct: sharePct })}
          </Text>
        </>
      ) : (
        <>
          <View style={styles.inline}>
            <DhbCoin size={14} />
            <Text style={styles.price}>{fmt(item.price_per_fraction, 4)}</Text>
            <Text style={styles.unit}>{t("fractions.perFractionShort")}</Text>
          </View>
          <Text style={styles.meta} numberOfLines={2}>
            {fmt(totalDhb)} <DhbCoin size={10} /> {t("fractions.forShareOfPost", { pct: sharePct })}
            {dhbUsd > 0 ? ` · $${fmt(totalDhb * dhbUsd)}` : ""}
          </Text>
        </>
      )}
      <SellerTrustBadge stats={stats} compact />
    </FractionTile>
  );
});

const BrowseFractionsTab: React.FC<Props> = ({ onOpenListing }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const wallet = useFractionWallet();
  const [sort, setSort] = useState<MarketSort>("newest");
  const [search, setSearch] = useSurfaceDraft("components/Fractions/BrowseFractionsTab.tsx:search", "");
  const searchMaterial = useSearchFieldMaterial();
  const debounced = useDebouncedValue(search, 300);
  const { data: listings = NO_LISTINGS, isLoading, isError, refetch, isRefetching } = useMarketListings(sort, debounced);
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
        dhbUsd={dhbUsd}
        stats={sellerStats[item.seller_address.toLowerCase()]}
        onOpenListing={onOpenListing}
        t={t}
      />
    );
  }, [wallet, dhbUsd, sellerStats, onOpenListing, t]);
  const rows = useMemo(() => (isLoading || isError ? NO_ROWS : padGrid(listings)), [isLoading, isError, listings]);

  const header = (
    <View style={styles.header}>
      <View style={[styles.searchWrap, searchMaterial.surface]}>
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
          <Pressable onPress={() => setSearch.complete(search, "")} hitSlop={8} accessibilityRole="button">
            <Icon name="X" size={15} color="#808089" />
          </Pressable>
        )}
      </View>
      {/* flexGrow: 0 is load-bearing — a horizontal ScrollView grows by default
          and would squash the grid below it. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
        {FRACTION_SORTS.map((s) => (
          <Pressable
            key={s.value}
            onPress={() => setSort(s.value)}
            style={[styles.chip, sort === s.value && styles.chipActive]}
            accessibilityRole="button"
          >
            <Text style={[styles.chipText, sort === s.value && styles.chipTextActive]}>{t(s.labelKey)}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {floor !== null && (
        <View style={styles.floorRow}>
          <Text style={styles.floor}>{t("fractions.listingsFloor", { count: listings.length })} </Text>
          <Text style={styles.floorValue}>{fmt(floor, 4)} </Text>
          <DhbCoin size={11} />
          <Text style={styles.floor}> {t("fractions.perFraction")}</Text>
        </View>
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
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#fff" />}
      ListEmptyComponent={
        isLoading ? (
          <View style={styles.center}>
            <DeHubLoader size={56} />
          </View>
        ) : (
          <PageEmpty
            icon="fractions"
            title={
              isError
                ? t("fractions.loadFailed")
                : t(debounced ? "fractions.noSearchMatch" : "fractions.noneForSale")
            }
            body={!debounced && !isError ? t("fractions.startTheMarketHint") : undefined}
          />
        )
      }
    />
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 12 },
  gridRow: { gap: 12 },
  spacer: { flex: 1 },
  header: { gap: 2 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  chipScroll: { flexGrow: 0, marginHorizontal: -16 },
  chipRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 10, alignItems: "center" },
  chip: {
    paddingHorizontal: 14,
    // A fixed height, not vertical padding: text-only chips in a centred
    // horizontal ScrollView were measured into the strip's leftover height on
    // Android and rendered with their labels cut through the middle.
    height: 30,
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  chipActive: { backgroundColor: "rgba(255,255,255,0.16)", borderColor: "rgba(255,255,255,0.5)" },
  chipText: { color: "#A1A1AA", fontSize: 12, lineHeight: 16, fontWeight: "600", flexShrink: 0 },
  chipTextActive: { color: "#FFFFFF" },
  floorRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", paddingBottom: 4 },
  floor: { color: "#808089", fontSize: 11.5 },
  floorValue: { color: "#D4D4D8", fontSize: 11.5, fontWeight: "600" },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  creator: { flex: 1, color: "#A1A1AA", fontSize: 11 },
  price: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", flexShrink: 0 },
  unit: { color: "#808089", fontSize: 10, flexShrink: 0 },
  meta: { color: "#808089", fontSize: 10, lineHeight: 14 },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 56, gap: 10 },
  emptyText: { color: "#A1A1AA", fontSize: 13, textAlign: "center" },
  emptyHint: { color: "#808089", fontSize: 12, textAlign: "center", paddingHorizontal: 24 },
});

export default BrowseFractionsTab;
