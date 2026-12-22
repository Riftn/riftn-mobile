import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import GlassModal from "../components/ui/GlassModal";
import WebPurchaseLink from "../components/common/WebPurchaseLink";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../hooks/useSearchFieldMaterial';
/**
 * StoresScreen
 * ============
 * Native port of the web StoresPage (/app/stores): Browse and My Store, same as
 * web's two tabs. Same Supabase marketplace tables — see hooks/useStores.ts.
 */
import { appLocale } from "../libs/date.util";
import React, { useCallback, useState } from "react";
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
import { DeHubLoader } from "../components/DeHubLoader";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import { podProviderLabel } from "../libs/pod-providers";
import { fromPrice, readVariants } from "../libs/store-variants";
import ScreenHeader from "../components/ScreenHeader";
import { useAppTheme } from "../context/ThemeContext";
import StoreFront from "../components/Stores/StoreFront";
import MyStoreTab, { type StoreIntent } from "../components/Stores/MyStoreTab";
import { theme } from "../theme";
import { useAuthState } from "../context/AuthContext";
import { KitButton, PageEmpty, PageTabs, ThemeIcon, useKitColors } from "../components/page/PageKit";
import { ScreenNames } from "../navigation/ScreenNames";
import {
  useMyStores,
  useBrowseListings,
  STORE_CATEGORIES,
  STORE_SORTS,
  type StoreListing,
} from "../hooks/useStores";

const browseOnly = !DIGITAL_PURCHASES_ENABLED;
const categories = STORE_CATEGORIES.filter(({ value }) =>
  !browseOnly || (value !== "digital" && value !== "service"));
const GRID_GAP = 12;
const H_PADDING = 16;

function money(n: number): string {
  const v = Number(n) || 0;
  return `$${v.toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function listingPrice(listing: StoreListing, fromLabel: string): string {
  const lowest = fromPrice(Number(listing.price), readVariants(listing.variants));
  return lowest != null ? `${fromLabel} ${money(lowest)}` : money(listing.price);
}

function firstImage(l: StoreListing): string | null {
  const imgs = l.images;
  if (Array.isArray(imgs) && imgs.length > 0) return imgs[0];
  return null;
}

const ListingCard: React.FC<{ listing: StoreListing; width: number; onPress: () => void }> = ({
  listing,
  width,
  onPress,
}) => {
  const { t } = useTranslation();
  const img = firstImage(listing);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const soldOut = listing.stock_quantity === 0;

  return (
    <Pressable style={{ width }} onPress={onPress}>
      <View style={[styles.thumbWrap, { height: width }]}>
        {img && img !== failedImage ? (
          <Image source={storageImageSource(img, width)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} onError={() => setFailedImage(img)} />
        ) : (
          <View style={styles.thumbFallback}>
            <ThemeIcon icon="stores" size={48} />
          </View>
        )}
        {listing.is_digital && (
          <View className="dark-surface" style={styles.digitalPill}>
            <Text style={styles.digitalText}>{t("stores.digital")}</Text>
          </View>
        )}
        {!!listing.external_url && (
          <View className="dark-surface" style={styles.podPill}>
            <Text style={styles.podText} numberOfLines={1}>
              {podProviderLabel(listing.pod_provider) ?? t("stores.podBadge")}
            </Text>
          </View>
        )}
        {soldOut && (
          <View className="dark-surface" style={styles.soldOverlay}>
            <Text style={styles.soldText}>{t("stores.soldOut")}</Text>
          </View>
        )}
      </View>

      <View style={styles.cardWords}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {listing.title}
        </Text>
        <Text style={styles.cardPrice}>
          {listingPrice(listing, t("stores.fromPrice", "From"))}
        </Text>
        {!!listing.stores?.name && (
          <Text style={styles.cardStore} numberOfLines={1}>
            {listing.stores.name}
          </Text>
        )}
      </View>
    </Pressable>
  );
};

/** App Store catalog. Details stay in the catalog, outside the payment routes. */
function ProductPreview({ item, close }: { item: StoreListing; close: () => void }) {
  const { t } = useTranslation();
  const image = firstImage(item);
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
  const scroller = useAppTheme().theme === "scroller";
  const { t } = useTranslation();
  const searchMaterial = useSearchFieldMaterial();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { width: screenW } = useWindowDimensions();
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;

  // Web's StoresPage has exactly these two tabs; orders/purchases live inside
  // My Store as sub-tabs, same as web's MyStoreTab.
  const [tab, setTab] = useState<"browse" | "my-store">("browse");
  const [preview, setPreview] = useState<StoreListing | null>(null);
  // The + opens one sheet for both jobs; My Store does the work.
  const [plusOpen, setPlusOpen] = useState(false);
  const [intent, setIntent] = useState<StoreIntent | null>(null);
  const { data: myStores = [] } = useMyStores();
  const startCreate = useCallback((kind: StoreIntent["kind"]) => {
    setPlusOpen(false);
    setTab("my-store");
    // Let the sheet slide away first: iOS shows one modal at a time.
    setTimeout(() => setIntent({ kind, at: Date.now() }), 320);
  }, []);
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
  const kit = useKitColors();
  // Not debounced — web's BrowseTab passes `search` straight to the query and
  // relies on keepPreviousData to avoid a skeleton flash. Same here.
  const [search, setSearch] = useSurfaceDraft("screens/StoresScreen.tsx:search", "");

  const {
    data: listings = [],
    isLoading,
    isError,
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
  // The shop front is the plain page: a search or a filter goes straight to its results.
  const showFront = category === "all" && sort === "newest" && !search;
  const listHeader = (
    <>
      {showFront && (
        <StoreFront listings={listings} width={screenW} onOpen={openListing} onOpenStore={browseOnly ? undefined : openStore} />
      )}
      <View style={styles.filterRow}>
        <View style={{ flex: 1 }}>
          <PageTabs
            value={category}
            onChange={setCategory}
            tabs={categories.map((c) => ({ id: c.value as string, label: t(`stores.categories.${c.value}`) }))}
            style={styles.tabs}
          />
        </View>
        <Pressable onPress={() => setSortOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("stores.sortBy", "Sort by")}>
          <View style={[styles.sortBtn, { backgroundColor: kit.chipBg, borderColor: kit.hairline }]}>
            <Icon name="SlidersHorizontal" size={16} color="#fff" />
            {sort !== "newest" && <View style={styles.sortDot} />}
          </View>
        </Pressable>
      </View>
    </>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("screens.stores")}
        subtitle={browseOnly ? t("stores.physicalCatalog", "Browse physical products") : t("stores.subtitle")}
        icon="stores"
        rightContent={browseOnly ? undefined : (
          <Pressable
            onPress={onPlus}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("stores.plusLabel", "Open a store or add a product")}
          >
            <View style={styles.islandBtn}>
              <Icon name="Plus" size={18} color={theme.colors.accent} />
            </View>
          </Pressable>
        )}
        tabs={browseOnly ? undefined : (
          <PageTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "browse", label: t("stores.browse"), icon: "stores" },
              { id: "my-store", label: t("stores.myStore"), icon: "profile" },
            ]}
          />
        )}
      />

      {browseOnly || tab === "browse" ? (
        <>
          <View style={[styles.searchWrap, searchMaterial.surface, scroller && styles.scrollerSearch]}>
            <Icon name="Search" size={15} color="#808089" />
            <TextInput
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

          {isLoading ? (
            <View style={styles.center}>
              <DeHubLoader size={56} />
            </View>
          ) : isError ? (
            <PageEmpty
              icon="stores"
              title={t("stores.loadFailed")}
              action={<KitButton label={t("common.retry")} onPress={() => refetch()} />}
            />
          ) : (
            <FlatList
              data={listings}
              ListHeaderComponent={listHeader}
              ListFooterComponent={hasNextPage ? <KitButton label={t("explorePage.loadMore")} disabled={isFetching} onPress={() => fetchNextPage()} /> : null}
              keyExtractor={(l) => l.id}
              numColumns={2}
              columnWrapperStyle={{ gap: GRID_GAP }}
              renderItem={({ item }) => (
                <ListingCard listing={item} width={cardWidth} onPress={() => openListing(item)} />
              )}
              contentContainerStyle={{
                paddingHorizontal: H_PADDING,
                paddingBottom: insets.bottom + 24,
                gap: 18,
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
                <PageEmpty
                  icon="stores"
                  title={search ? t("stores.noSearchResults") : t("stores.noListings")}
                />
              }
            />
          )}
        </>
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
      {!browseOnly && (
        <GlassModal visible={plusOpen} onClose={() => setPlusOpen(false)} presentation="bottom" dragFromContent>
          <Text style={styles.sheetTitle}>{t("stores.create", "Create")}</Text>
          <Pressable onPress={() => startCreate("store")} accessibilityRole="button" style={styles.createRow}>
            <Icon name="Store" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.createTitle}>{t("stores.openStore", "Open a store")}</Text>
              <Text style={styles.createHint}>{t("stores.openStoreHint", "Your own shop with one link to share")}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
          <Pressable onPress={() => startCreate("product")} accessibilityRole="button" style={styles.createRow}>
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

  tabsWrap: { marginBottom: 8, flexGrow: 0 },
  islandBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  sheetTitle: { color: "#fff", fontSize: 17, fontWeight: "700", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  createRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 },
  createTitle: { color: "#fff", fontSize: 15, fontWeight: "600" },
  createHint: { color: "rgba(255,255,255,0.55)", fontSize: 12, marginTop: 2 },

  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: H_PADDING,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  scrollerSearch: { marginTop: 12, marginHorizontal: 12, borderRadius: 8 },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },

  filterRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12 },
  tabs: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0 },
  sortBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  sortDot: { position: "absolute", top: 6, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: "#FFFFFF" },

  thumbWrap: { width: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.07)" },
  thumbFallback: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  digitalPill: {
    position: "absolute",
    top: 7,
    left: 7,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  digitalText: { color: "#E4E4E7", fontSize: 12, fontWeight: "700" },
  podPill: {
    position: "absolute",
    top: 7,
    right: 7,
    maxWidth: "70%",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  podText: { color: "#E4E4E7", fontSize: 12, fontWeight: "700" },
  soldOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  soldText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },

  cardWords: { gap: 2, paddingHorizontal: 2, paddingTop: 8 },
  cardTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", lineHeight: 19 },
  cardPrice: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", lineHeight: 18 },
  cardStore: { color: "#A1A1AA", fontSize: 12, lineHeight: 17 },

  orderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  orderThumb: {
    width: 46,
    height: 46,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#0A0A0A",
    alignItems: "center",
    justifyContent: "center",
  },
  orderTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  orderMeta: { color: "#A1A1AA", fontSize: 12, marginTop: 3, textTransform: "capitalize" },

  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 64 },
  emptyText: { color: "#A1A1AA", fontSize: 13, marginTop: 12, textAlign: "center" },
  retryBtn: {
    marginTop: 14,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#27272A",
  },
  retryText: { color: "#FAFAFA", fontSize: 13, fontWeight: "600" },
});
