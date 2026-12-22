/**
 * StoreDetailScreen
 * =================
 * Native port of the web StoreDetailPage (/app/stores/:storeId): a store's
 * banner, identity and its active listings.
 */
import EntityCover from "../components/covers/EntityCover";
import { appLocale } from "../libs/date.util";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  ScrollView,
  useWindowDimensions,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { DeHubLoader } from "../components/DeHubLoader";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import { podProviderLabel } from "../libs/pod-providers";
import ScreenHeader from "../components/ScreenHeader";
import ShareLinkButton from "../components/common/ShareLinkButton";
import { ShareLinks } from "../navigation/linking.config";
import Avatar from "../components/common/Avatar";
import { fromPrice, readVariants } from "../libs/store-variants";
import { useSellerTakesMessages } from "../hooks/useSellerTakesMessages";
import { useAuthState } from "../context/AuthContext";

/** Category slugs in the order a store page lists them. */
const CATEGORY_ORDER = ["merch", "art", "digital", "service", "other"] as const;
import { theme } from "../theme";
import { getAvatarUrl } from "../libs/misc";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { KitButton, PageEmpty, PageSection, useFlatPage } from "../components/page/PageKit";
import { useStoreById, useStoreListings, type StoreListing } from "../hooks/useStores";

const GRID_GAP = 10;
const H_PADDING = 16;

function StoreBanner({ store, width }: { store: { id: string; name?: string | null; banner_url?: string | null }; width: number }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = store.banner_url;
  return (
    <View style={styles.banner}>
      {uri && failedUri !== uri ? (
        <Image source={storageImageSource(uri, width)} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailedUri(uri)} />
      ) : (
        <EntityCover kind="store" source={{ id: store.id, title: store.name }} variant="scene" />
      )}
    </View>
  );
}

function StoreThumbnail({ uri, width }: { uri: string | null; width: number }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  return (
    <>
      <View style={styles.thumbFallback}>
        <Icon name="Package" size={24} color="#3F3F46" />
      </View>
      {!!uri && failedUri !== uri && (
        <Image source={storageImageSource(uri, width)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} onError={() => setFailedUri(uri)} />
      )}
    </>
  );
}

function money(n: number): string {
  const v = Number(n) || 0;
  return `$${v.toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function StoreDetailScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.StoreDetail>>();
  const { storeId, listing: linkedListingId } = route.params;
  const { width: screenW } = useWindowDimensions();
  const flat = useFlatPage();

  const {
    data: store,
    isLoading: storeLoading,
    isError: storeError,
    refetch: refetchStore,
    isRefetching: storeRefetching,
  } = useStoreById(storeId);
  const {
    data: listings = [],
    isLoading,
    isError: listingsError,
    refetch,
    isRefetching,
  } = useStoreListings(storeId);
  const refreshing = isRefetching || storeRefetching;
  const onRefresh = () => Promise.all([refetchStore(), refetch()]);
  const leave = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate(ScreenNames.Stores);

  // A shared item link is `/app/stores/<id>?listing=<id>` — the same URL the
  // web app uses, where the query opens the item's drawer over the store. Here
  // it pushes the item screen once, so the shared link lands on the item rather
  // than on the shop it happens to live in.
  const openedLinkedListing = useRef(false);
  useEffect(() => {
    if (!linkedListingId || openedLinkedListing.current) return;
    openedLinkedListing.current = true;
    navigation.navigate(ScreenNames.ListingDetail, { listingId: linkedListingId });
  }, [linkedListingId, navigation]);

  const cardWidth = (screenW - H_PADDING * 2 - GRID_GAP) / 2;
  // Two or more categories: one sideways row of cards per category.
  const groups = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({
        category,
        items: listings.filter((l) => ((CATEGORY_ORDER as readonly string[]).includes(l.category) ? l.category : "other") === category),
      })).filter((g) => g.items.length > 0),
    [listings],
  );
  const grouped = groups.length > 1;
  const rowCardWidth = Math.round(cardWidth * 0.9);

  const { isSignedIn, needsUsername } = useAuthState();
  const sellerAddress = String(store?.wallet_address || "").toLowerCase();
  const takesMessages = useSellerTakesMessages(sellerAddress);
  const messageSeller = () => {
    if (!isSignedIn || needsUsername) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    navigation.navigate(ScreenNames.Chat, {
      targetAddress: sellerAddress,
      title: store?.name || t("stores.store"),
      targetUser: { address: sellerAddress, displayName: store?.name },
    });
  };

  const header = (
    // The page's gutter is cancelled so the section runs as wide as the kit
    // draws it (full width on System and minimal, an 8pt card elsewhere).
    <PageSection flush style={[styles.headerSection, { marginHorizontal: flat ? -H_PADDING : 8 - H_PADDING }]}>
      {!!store && <StoreBanner store={store} width={screenW} />}
      <View style={styles.identity}>
        <Avatar
          uri={getAvatarUrl(store?.avatar_url, 54)}
          size={54}
          name={store?.name || t("stores.store")}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.storeName} numberOfLines={1}>
            {store?.name || t("stores.store")}
          </Text>
          <Text style={styles.storeMeta}>
            {t("stores.listingCount", { count: listings.length })}
          </Text>
        </View>
      </View>
      {!!store?.description && <Text style={styles.storeDesc}>{store.description}</Text>}
      {takesMessages && (
        <Pressable onPress={messageSeller} style={styles.messageBtn} accessibilityRole="button">
          <Icon name="MessageSquare" size={16} color="#FFFFFF" />
          <Text style={styles.messageBtnText}>{t("stores.messageSeller", "Message seller")}</Text>
        </Pressable>
      )}
      <View style={{ height: 16 }} />
    </PageSection>
  );

  const renderCard = (item: StoreListing, width: number) => {
    const imgs = Array.isArray(item.images) ? item.images : [];
    const img = imgs[0] ?? null;
    const lowest = fromPrice(Number(item.price), readVariants(item.variants));
    return (
      <Pressable
        key={item.id}
        style={[styles.card, { width }]}
        onPress={() =>
          navigation.navigate(ScreenNames.ListingDetail, { listingId: item.id, listing: item })
        }
      >
        <View style={[styles.thumbWrap, { height: width }]}>
          <StoreThumbnail uri={img} width={width} />
          {!!item.external_url && (
            <View className="dark-surface" style={styles.podPill}>
              <Text style={styles.podText} numberOfLines={1}>
                {podProviderLabel(item.pod_provider) ?? t("stores.podBadge")}
              </Text>
            </View>
          )}
          {item.stock_quantity === 0 && (
            <View className="dark-surface" style={styles.soldOverlay}>
              <Text style={styles.soldText}>{t("stores.soldOut")}</Text>
            </View>
          )}
        </View>
        <View style={{ padding: 9 }}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.cardPrice}>
            {lowest != null ? `${t("stores.fromPrice", "From")} ${money(lowest)}` : money(item.price)}
          </Text>
        </View>
      </Pressable>
    );
  };
  const renderItem = ({ item }: { item: StoreListing }) => renderCard(item, cardWidth);
  const renderGroup = ({ item: group }: { item: (typeof groups)[number] }) => (
    <View>
      <Text style={styles.groupTitle}>
        {t(`stores.categories.${group.category}`, { defaultValue: group.category })} · {group.items.length}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -H_PADDING }}
        contentContainerStyle={{ gap: GRID_GAP, paddingHorizontal: H_PADDING }}
        snapToInterval={rowCardWidth + GRID_GAP}
        decelerationRate="fast"
      >
        {group.items.map((item) => renderCard(item, rowCardWidth))}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={store?.name || t("stores.store")}
        subtitle={store ? t("stores.listingCount", { count: listings.length }) : undefined}
        icon="stores"
        rightContent={
          store ? (
            <View style={styles.islandBtn}>
              <ShareLinkButton url={ShareLinks.store(store.id)} title={store.name || undefined} size={18} />
            </View>
          ) : undefined
        }
      />

      {storeLoading || (isLoading && listings.length === 0) ? (
        <View style={styles.center}>
          <DeHubLoader size={56} />
        </View>
      ) : storeError && !store ? (
        <PageEmpty
          icon="stores"
          title={t("common.somethingWentWrong")}
          action={<KitButton label={t("common.retry")} onPress={onRefresh} />}
        />
      ) : store === null ? (
        <PageEmpty
          icon="stores"
          title={t("stores.storeNotFound")}
          action={<KitButton variant="quiet" label={t("common.goBack")} onPress={leave} />}
        />
      ) : (
        <FlatList<any>
          key={grouped ? "rows" : "grid"}
          data={grouped ? groups : listings}
          keyExtractor={(row: any) => (grouped ? row.category : row.id)}
          numColumns={grouped ? 1 : 2}
          columnWrapperStyle={grouped ? undefined : { gap: GRID_GAP }}
          ListHeaderComponent={header}
          renderItem={grouped ? (renderGroup as any) : (renderItem as any)}
          contentContainerStyle={{
            paddingHorizontal: H_PADDING,
            paddingBottom: insets.bottom + 24,
            gap: GRID_GAP,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          ListEmptyComponent={
            listingsError ? (
              <PageEmpty
                icon="stores"
                title={t("stores.loadFailed")}
                action={<KitButton label={t("common.retry")} onPress={() => refetch()} />}
              />
            ) : (
              <PageEmpty icon="stores" title={t("stores.noActiveListings")} />
            )
          }
        />
      )}
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 60 },

  headerSection: { marginBottom: 4 },
  groupTitle: { color: "#D4D4D8", fontSize: 12, fontWeight: "600", marginBottom: 8, marginTop: 4 },
  messageBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    gap: 8,
    marginTop: 12,
    marginHorizontal: 16,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  messageBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  islandBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  banner: {
    width: "100%",
    height: 110,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  identity: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, paddingHorizontal: 16 },
  storeName: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  storeMeta: { color: "#A1A1AA", fontSize: 12, marginTop: 2 },
  storeDesc: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, marginTop: 12, paddingHorizontal: 16 },

  card: {
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  thumbWrap: { width: "100%", backgroundColor: "#0A0A0A" },
  thumbFallback: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  podPill: {
    position: "absolute",
    top: 7,
    right: 7,
    maxWidth: "70%",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  podText: { color: "#E4E4E7", fontSize: 12, fontWeight: "700" },
  soldOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  soldText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },
  cardTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", lineHeight: 17 },
  cardPrice: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", marginTop: 5 },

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
