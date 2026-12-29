/**
 * StoreDetailScreen
 * =================
 * Native port of the web StoreDetailPage (/app/stores/:storeId): a store's
 * banner, identity and its active listings.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import LoadErrorState from "../components/ui/LoadErrorState";
import {
  View,
  StyleSheet,
  FlatList,
  useWindowDimensions,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import ShareLinkButton from "../components/common/ShareLinkButton";
import { ShareLinks } from "../navigation/linking.config";
import Avatar from "../components/common/Avatar";
import { useSellerTakesMessages } from "../hooks/useSellerTakesMessages";
import { useAuthState } from "../context/AuthContext";

/** Category slugs in the order a store page lists them. */
const CATEGORY_ORDER = ["merch", "art", "digital", "service", "other"] as const;
import { theme } from "../theme";
import { getAvatarUrl } from "../libs/misc";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { KitButton, PageEmpty } from "../components/page/PageKit";
import { SHOW_TILE, ShowArtwork, ShowHero, ShowHeroButton, ShowHeroText, ShowHeroTitle, ShowShelf } from "../components/page/Showroom";
import { ListingTile } from "../components/Stores/ListingTile";
import { useStoreById, useStoreListing, useStoreListings, type StoreListing } from "../hooks/useStores";
import { isShortKey, isStoreKey } from "../libs/store-links";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const GRID_GAP = 12;
const H_PADDING = 16;

function StoreBanner({ store, width }: { store: { id: string; name?: string | null; banner_url?: string | null }; width: number }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = store.banner_url;
  return uri && failedUri !== uri ? (
    <Image source={storageImageSource(uri, width)} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailedUri(uri)} />
  ) : (
    <ShowArtwork art="16" />
  );
}

export default function StoreDetailScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.StoreDetail>>();
  const { storeId: shop, listing: linkedListingId } = route.params;
  // A short item link carries only the shop's name, so the item says which shop it is in.
  const byItem = !!linkedListingId && !isStoreKey(shop);
  const { data: linkedItem, isLoading: linkedLoading } = useStoreListing(byItem ? linkedListingId : undefined);
  const storeId = byItem ? linkedItem?.store_id : shop;
  const { width: screenW } = useWindowDimensions();

  const {
    data: store,
    isLoading: shopLoading,
    isLoadingError: storeError,
    refetch: refetchStore,
    isRefetching: storeRefetching,
  } = useStoreById(storeId);
  const {
    data: listings = [],
    isLoading,
    isLoadingError: listingsError,
    refetch,
    isRefetching,
  } = useStoreListings(store?.id ?? (isShortKey(storeId) ? undefined : storeId));
  const storeLoading = shopLoading || linkedLoading;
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

  const header = store ? (
    <View style={styles.hero}>
      <ShowHero
        label={store.name || t("stores.store")}
        slides={[{
          id: store.id,
          cover: <StoreBanner store={store} width={screenW} />,
          content: (
            <>
              <Avatar uri={getAvatarUrl(store.avatar_url, 56)} size={56} name={store.name || t("stores.store")} />
              <ShowHeroTitle>{store.name || t("stores.store")}</ShowHeroTitle>
              {store.description ? <ShowHeroText lines={3}>{store.description}</ShowHeroText> : null}
              {takesMessages ? (
                <ShowHeroButton
                  label={t("stores.messageSeller", "Message seller")}
                  icon={<Icon name="MessageSquare" size={16} color="#111114" />}
                  onPress={messageSeller}
                />
              ) : null}
            </>
          ),
        }]}
      />
    </View>
  ) : null;

  const renderCard = (item: StoreListing, width: number) => (
    <ListingTile
      key={item.id}
      listing={item}
      width={width}
      onPress={() => navigation.navigate(ScreenNames.ListingDetail, { listingId: item.id, listing: item })}
    />
  );
  const renderItem = ({ item }: { item: StoreListing }) => renderCard(item, cardWidth);
  const renderGroup = ({ item: group }: { item: (typeof groups)[number] }) => (
    <View style={{ marginHorizontal: -H_PADDING }}>
      <ShowShelf title={t(`stores.categories.${group.category}`, { defaultValue: group.category })}>
        {group.items.map((item) => renderCard(item, SHOW_TILE))}
      </ShowShelf>
    </View>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        appearance="plain"
        title={store?.name || t("stores.store")}
        icon="stores"
        rightContent={store ? <View style={styles.share}><ShareLinkButton url={ShareLinks.store(store)} title={store.name || undefined} size={21} /></View> : undefined}
      />

      {storeLoading || (isLoading && listings.length === 0) ? (
        <PageContentSkeleton shape="tiles" count={6} />
      ) : storeError && !store ? (
        <LoadErrorState art="stores" onRetry={onRefresh} />
      ) : store === null ? (
        <PageEmpty
          icon="stores"
          title={t("stores.storeNotFound")}
          action={<KitButton label={t("common.goBack")} onPress={leave} />}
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
            paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET,
            gap: 16,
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
              <LoadErrorState art="stores" gutter={H_PADDING} onRetry={refetch} />
            ) : (
              <PageEmpty gutter={H_PADDING} icon="stores" title={t("stores.noActiveListings")} />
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

  hero: { marginHorizontal: -H_PADDING, marginBottom: 4 },
  share: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
