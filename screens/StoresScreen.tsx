import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useAfterSheet } from "../hooks/useAfterSheet";
import LoadErrorState from "../components/ui/LoadErrorState";
import GlassModal from "../components/ui/GlassModal";
import WebPurchaseLink from "../components/common/WebPurchaseLink";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../hooks/useSearchFieldMaterial';
/**
 * StoresScreen
 * ============
 * Native port of the web StoresPage (/app/stores): the shop front, with My
 * Store behind the bag button. Same Supabase marketplace tables — see
 * hooks/useStores.ts.
 */
import React, { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  ScrollView,
  TextInput,
  useWindowDimensions,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { listingPhoto, shopRows } from "../libs/store-front";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { ChipRow, MarketChip } from "../components/NftMarket/MarketChips";
import { ListingTile, listingPrice } from "../components/Stores/ListingTile";
import { SHOW_TILE, ShowHeading, ShowHeroWait, ShowShelf } from "../components/page/Showroom";
import StoreFront from "../components/Stores/StoreFront";
import MyStoreTab, { type StoreIntent } from "../components/Stores/MyStoreTab";
import { theme } from "../theme";
import { useAuthState } from "../context/AuthContext";
import { KitButton, PageEmpty, useKitColors, useTileGlass } from "../components/page/PageKit";
import { ScreenNames } from "../navigation/ScreenNames";
import {
  useMyStores,
  useBrowseListings,
  STORE_CATEGORIES,
  STORE_SORTS,
  type StoreListing,
} from "../hooks/useStores";
import { wallRows } from "../components/common/RowWall";
import { SceneGlass } from "../components/page/tileGlass";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const browseOnly = !DIGITAL_PURCHASES_ENABLED;
/** Running your own store is not a purchase: iPhone sellers get the same tools. */
const canSell = TOKEN_SPENDING_ENABLED;
const categories = STORE_CATEGORIES.filter(({ value }) =>
  !browseOnly || (value !== "digital" && value !== "service"));
const GRID_GAP = 12;
const H_PADDING = 16;

/** App Store catalog. Details stay in the catalog, outside the payment routes. */
function ProductPreview({ item, close }: { item: StoreListing; close: () => void }) {
  const { t } = useTranslation();
  const image = listingPhoto(item);
  const { height } = useWindowDimensions();
  return (
    <GlassModal visible onClose={close} presentation="bottom">
      <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={{ padding: 20, gap: 12 }}>
        {image && (
          <Image source={storageImageSource(image, 560)} contentFit="contain"
            style={{ width: "100%", aspectRatio: 1, borderRadius: 16 }} />
        )}
        <Text className="text-white font-semibold text-xl">{item.title}</Text>
        {!!item.stores?.name && <Text className="text-white/70">{item.stores.name}</Text>}
        <Text className="text-white font-semibold text-lg">
          {listingPrice(item, t("stores.fromPrice", "From"))}
        </Text>
        {!!item.description && <Text className="text-white/90">{item.description}</Text>}
        {!!item.shipping_info && <Text className="text-white/70">{item.shipping_info}</Text>}
        {item.stock_quantity === 0 ? <Text className="text-white/70">{t("stores.soldOut")}</Text> : (
          <WebPurchaseLink path={`/stores/${encodeURIComponent(item.store_id)}?listing=${encodeURIComponent(item.id)}`} />
        )}
        <KitButton label={t("common.close", "Close")} onPress={close} />
      </ScrollView>
    </GlassModal>
  );
}

export default function StoresScreen() {
  const { t } = useTranslation();
  const searchMaterial = useSearchFieldMaterial(true);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { width: screenW } = useWindowDimensions();
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;

  // Orders and purchases live inside My Store as sub-tabs, as on web.
  const [tab, setTab] = useState<"browse" | "my-store">("browse");
  const [preview, setPreview] = useState<StoreListing | null>(null);
  // The + opens one sheet for both jobs; My Store does the work.
  const [plusOpen, setPlusOpen] = useState(false);
  const [intent, setIntent] = useState<StoreIntent | null>(null);
  const { data: myStores = [] } = useMyStores();
  const afterPlus = useAfterSheet();
  const create = useCallback((kind: StoreIntent["kind"]) => {
    setTab("my-store");
    setIntent({ kind, at: Date.now() });
  }, []);
  const createFromPlus = (kind: StoreIntent["kind"]) => {
    setPlusOpen(false);
    afterPlus.run(() => create(kind));
  };
  const onPlus = useCallback(() => {
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    setPlusOpen(true);
  }, [isAuthed, navigation]);
  const [category, setCategory] = useState<string>("all");
  const [sort, setSort] = useState<string>("newest");
  const [sortOpen, setSortOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const kit = useKitColors();
  const { pane, frost } = useTileGlass(10);
  // Not debounced — web's BrowseTab passes `search` straight to the query and
  // relies on keepPreviousData to avoid a skeleton flash. Same here.
  const [search, setSearch] = useSurfaceDraft("screens/StoresScreen.tsx:search", "");

  const {
    data: listings = [],
    isLoading,
    isLoadingError,
    refetch,
    isRefetching,
    hasNextPage,
    fetchNextPage,
    isFetching,
  } = useBrowseListings(category, sort, search, browseOnly);

  // Two columns, accounting for the outer padding and the inter-column gap.
  const cardWidth = (screenW - H_PADDING * 2 - GRID_GAP) / 2;

  const openListing = useCallback(
    (listing: StoreListing) => {
      if (browseOnly) {
        if (listing.is_digital === false) setPreview(listing);
        return;
      }
      navigation.navigate(ScreenNames.ListingDetail, { listingId: listing.id, listing });
    },
    [navigation],
  );

  const openStore = useCallback(
    (storeId: string) => navigation.navigate(ScreenNames.StoreDetail, { storeId }),
    [navigation],
  );
  const selling = canSell && tab === "my-store";
  // The large picture and the rows belong to the shop front, not to a search.
  const rows = useMemo(() => shopRows(listings), [listings]);
  const plain = category === "all" && sort === "newest" && !search.trim();
  const front = plain && listings.length > 0;
  const shelves = front && rows.shops.length > 0;
  // Under a shop's own name the products don't say that name again.
  const tile = (listing: StoreListing, showStore = true) => (
    <ListingTile key={listing.id} showStore={showStore} listing={listing} width={SHOW_TILE} onPress={() => openListing(listing)} />
  );
  const toggleSearch = () => {
    if (searching && search) setSearch.complete(search, "");
    setSearching(!searching);
  };
  const listHeader = (
    <View style={styles.header}>
      {searching ? (
        <View style={[styles.searchWrap, searchMaterial.surface, kit.scroller && { borderRadius: 8 }]}>
          <SceneGlass />
          <Icon name="Search" size={15} color="#808089" />
          <TextInput
            autoFocus
            value={search}
            onChangeText={setSearch}
            placeholder={t("stores.searchPlaceholder")}
            placeholderTextColor="#8B8D90"
            style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
            onFocus={searchMaterial.onFocus}
            onBlur={searchMaterial.onBlur}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <Pressable
              onPress={() => setSearch.complete(search, "")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("sidebar.clearSearch")}
            >
              <Icon name="X" size={15} color="#808089" />
            </Pressable>
          )}
        </View>
      ) : null}
      {plain && isLoading ? <View style={styles.bleed}><ShowHeroWait /></View> : null}
      {plain && !isLoading && !isLoadingError ? (
        <View style={styles.bleed}>
          <StoreFront
            listings={listings}
            width={screenW}
            onOpen={openListing}
            buttonLabel={browseOnly ? t("careers.view") : t("stores.buyNow")}
            onOpenStore={!canSell ? undefined : () => (isAuthed ? create("store") : navigation.navigate(ScreenNames.SignIn))}
          />
        </View>
      ) : null}
      <View style={styles.filters}>
        <View style={{ flex: 1 }}>
          <ChipRow inset={0}>
            {categories.map(({ value }) => (
              <MarketChip key={value} label={t(`stores.categories.${value}`)} on={category === value} onPress={() => setCategory(value)} />
            ))}
          </ChipRow>
        </View>
        <Pressable onPress={() => setSortOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("stores.sortBy", "Sort by")}>
          <View style={[styles.sortBtn, { backgroundColor: kit.chipBg, borderColor: kit.hairline }, pane]}>
            {frost}
            <Icon name="SlidersHorizontal" size={16} color="#fff" />
            {sort !== "newest" && <View style={styles.sortDot} />}
          </View>
        </Pressable>
      </View>
      {shelves ? (
        <>
          <View style={styles.bleed}><ShowShelf title={t("stores.justDropped")}>{rows.fresh.map((listing) => tile(listing))}</ShowShelf></View>
          {rows.shops.map((shop) => (
            <View key={shop.id} style={styles.bleed}>
              <ShowShelf title={shop.name} onAll={browseOnly ? undefined : () => openStore(shop.id)}>{shop.listings.map((listing) => tile(listing, false))}</ShowShelf>
            </View>
          ))}
          {rows.rest.length > 0 ? <ShowHeading>{t("stores.moreToSee")}</ShowHeading> : null}
        </>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        appearance="plain"
        title={selling ? (myStores.length > 1 ? t("stores.myStores") : t("stores.myStore")) : t("screens.stores")}
        icon="stores"
        onBackPress={selling ? () => setTab("browse") : undefined}
        rightContent={
          <View style={styles.actions}>
            {selling ? null : (
              <Pressable onPress={toggleSearch} hitSlop={4} accessibilityRole="button" accessibilityLabel={t("common.search")} accessibilityState={{ expanded: searching }}>
                <Icon name={searching ? "X" : "Search"} size={21} color="#FFFFFF" />
              </Pressable>
            )}
            {selling || !canSell ? null : (
              <Pressable onPress={() => setTab("my-store")} hitSlop={4} accessibilityRole="button" accessibilityLabel={t("stores.myStore")}>
                <Icon name="ShoppingBag" size={21} color="#FFFFFF" />
              </Pressable>
            )}
            {!canSell ? null : (
              <Pressable onPress={onPlus} hitSlop={4} accessibilityRole="button" accessibilityLabel={t("stores.plusLabel", "Open a store or add a product")}>
                <Icon name="Plus" size={22} color="#FFFFFF" />
              </Pressable>
            )}
          </View>
        }
      />

      {!selling ? (
        <FlatList
          data={shelves ? rows.rest : listings}
          ListHeaderComponent={listHeader}
          ListFooterComponent={hasNextPage ? <KitButton label={t("explorePage.loadMore")} disabled={isFetching} onPress={() => fetchNextPage()} /> : null}
          keyExtractor={(l) => l.id}
          numColumns={2}
          columnWrapperStyle={{ gap: GRID_GAP }}
          keyboardShouldPersistTaps="handled"
          renderItem={wallRows(({ item }) => (
            <ListingTile showStore listing={item} width={cardWidth} onPress={() => openListing(item)} />
          ), "shop")}
          contentContainerStyle={{
            paddingHorizontal: H_PADDING,
            paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET,
            gap: 16,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <DeHubRefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={theme.colors.accent}
            />
          }
          ListEmptyComponent={
            shelves ? null : isLoading ? (
              <PageContentSkeleton section shape="tiles" count={4} style={{ paddingHorizontal: 0 }} />
            ) : isLoadingError ? (
              <LoadErrorState art="stores" onRetry={refetch} />
            ) : plain && canSell ? null : (
              // The large picture already says it when there is nothing at all.
              <PageEmpty
                icon="stores"
                title={search ? t("stores.noSearchResults") : t("stores.noListings")}
              />
            )
          }
        />
      ) : (
        <MyStoreTab
          isAuthed={isAuthed}
          onSignIn={() => navigation.navigate(ScreenNames.SignIn)}
          intent={intent}
        />
      )}
      <GlassModal visible={sortOpen} onClose={() => setSortOpen(false)} presentation="bottom" dragFromContent>
        <Text style={styles.sheetTitle}>{t("stores.sortBy", "Sort by")}</Text>
        {STORE_SORTS.map((s) => (
          <Pressable
            key={s.value}
            onPress={() => { setSort(s.value); setSortOpen(false); }}
            accessibilityRole="radio"
            accessibilityState={{ checked: sort === s.value }}
            style={styles.createRow}
          >
            <Text style={[styles.createTitle, { flex: 1 }]}>{t(`stores.sorts.${s.value}`)}</Text>
            {sort === s.value && <Icon name="Check" size={18} color="#fff" />}
          </Pressable>
        ))}
      </GlassModal>
      {canSell && (
        <GlassModal visible={plusOpen} onClose={() => setPlusOpen(false)} onDismiss={afterPlus.onDismiss} presentation="bottom" dragFromContent>
          <Text style={styles.sheetTitle}>{t("stores.create", "Create")}</Text>
          <Pressable onPress={() => createFromPlus("store")} accessibilityRole="button" style={styles.createRow}>
            <Icon name="Store" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.createTitle}>{t("stores.openStore", "Open a store")}</Text>
              <Text style={styles.createHint}>{t("stores.openStoreHint", "Your own shop with one link to share")}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
          <Pressable onPress={() => createFromPlus("product")} accessibilityRole="button" style={styles.createRow}>
            <Icon name="Package" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.createTitle}>{t("stores.addProduct", "Add a product")}</Text>
              <Text style={styles.createHint}>
                {myStores.length > 0
                  ? t("stores.addProductHint", "Photos, price and stock")
                  : t("stores.addProductNoStoreHint", "Set up your store first, then add it")}
              </Text>
            </View>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
        </GlassModal>
      )}
      {browseOnly && preview && <ProductPreview item={preview} close={() => setPreview(null)} />}
      <DeHubRefreshMark refreshing={isRefetching} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },

  actions: { flexDirection: "row", alignItems: "center" },
  sheetTitle: { color: "#fff", fontSize: 17, fontWeight: "700", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  createRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 },
  createTitle: { color: "#fff", fontSize: 15, fontWeight: "600" },
  createHint: { color: "rgba(255,255,255,0.55)", fontSize: 12, marginTop: 2 },

  header: { gap: 20 },
  bleed: { marginHorizontal: -H_PADDING },
  filters: { flexDirection: "row", alignItems: "center", gap: 8 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  sortBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  sortDot: { position: "absolute", top: 6, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: "#FFFFFF" },
});
