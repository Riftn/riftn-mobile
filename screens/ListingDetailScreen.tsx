import { openExternalLink } from "../libs/links.utils";
import { translateCopy as _translateCopy } from '../i18n/copy';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
/**
 * ListingDetailScreen
 * ===================
 * Native port of the web ListingDetailDrawer. Listings are priced in USD and
 * settled in DHB on Base: the buyer transfers DHB directly to the seller, then
 * the order row is written with the resulting tx hash — identical to web.
 *
 * The transfer follows the same pattern as Wallet/StakingTab (ensureChain →
 * encoded ERC-20 transfer → sendTransaction → waitForTransaction), which is the
 * proven on-chain write path in this app.
 */
import { appLocale } from "../libs/date.util";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { podProviderLabel, parsePodUrl } from "../libs/pod-providers";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { DeHubLoader } from "../components/DeHubLoader";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import EarnNftStrip from "../components/Earn/EarnNft";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { CheckoutSheet } from "../components/LiveViewer/StreamShopOverlay";
import ShareLinkButton from "../components/common/ShareLinkButton";
import { ShareLinks } from "../navigation/linking.config";
import Avatar from "../components/common/Avatar";
import { theme } from "../theme";
import { useKitColors } from "../components/page/PageKit";
import { getAvatarUrl } from "../libs/misc";
import { toastError } from "../libs/toast";
import { useUser, useAuthState } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { DhbCoin } from "../components/common/DhbCoin";
import { readVariants, variantPrice } from "../libs/store-variants";
import { useSellerTakesMessages } from "../hooks/useSellerTakesMessages";
import {
  useStoreListing,
  useTokenPrices,
  useListingReviews,
  useHasPurchased,
  useCreateReview,
  averageRating,
  type StoreReview,
} from "../hooks/useStores";

/** Listings settle in DHB on Base, matching web's ListingDetailDrawer. */

function money(n: number): string {
  const v = Number(n) || 0;
  return `$${v.toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const ListingImage: React.FC<{ uri: string; width: number; height: number }> = ({ uri, width, height }) => {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="Package" size={48} color="#52525B" />
    </View>
  ) : (
    <Image source={storageImageSource(uri, width)} style={{ width, height }} contentFit="cover" transition={200} onError={() => setFailed(true)} />
  );
};

const Stars: React.FC<{ value: number; size?: number; onPick?: (n: number) => void }> = ({
  value,
  size = 14,
  onPick,
}) => (
  <View style={{ flexDirection: "row", gap: 2 }}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Pressable
        key={n}
        onPress={onPick ? () => onPick(n) : undefined}
        disabled={!onPick}
        hitSlop={onPick ? 11 : 4}
        accessibilityRole={onPick ? "button" : undefined}
        accessibilityLabel={onPick ? _translateCopy("copy.084d8c213a85", { defaultValue: "Rate {{value1}} of 5", value1: n }) : undefined}
      >
        <Icon
          name="Star"
          size={size}
          color={n <= Math.round(value) ? "#D4D4D8" : "#3F3F46"}
          fill={n <= Math.round(value) ? "#D4D4D8" : "transparent"}
        />
      </Pressable>
    ))}
  </View>
);

const ReviewRow: React.FC<{ review: StoreReview }> = ({ review }) => (
  <View style={styles.reviewRow}>
    <View style={styles.reviewHead}>
      <Text style={styles.reviewAuthor}>{shortAddr(review.reviewer_address)}</Text>
      <Stars value={review.rating} size={12} />
    </View>
    {!!review.comment && <Text style={styles.reviewBody}>{review.comment}</Text>}
  </View>
);

export default function ListingDetailScreen() {
  const { t } = useTranslation();
  const kit = useKitColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.ListingDetail>>();
  const { listingId, listing: seed } = route.params;
  const { width: screenW } = useWindowDimensions();

  const user = useUser() as any;
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;
  const myWallet: string = (user?.walletAddress || user?.address || "").toLowerCase();
  const { showUserProfile } = useUserProfileSheet();

  const { data: listing, isLoading, refetch, isRefetching } = useStoreListing(listingId, seed);
  const { data: prices } = useTokenPrices();
  const reviews = useListingReviews(listingId);
  const hasPurchased = useHasPurchased(listingId);
  const createReview = useCreateReview();

  const [imgIdx, setImgIdx] = useState(0);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useSurfaceDraft("screens/ListingDetailScreen.tsx:reviewText", "");

  const dhbPrice = prices?.DHB ?? 0;
  const variants = useMemo(() => readVariants(listing?.variants), [listing?.variants]);
  const variant = variants.find((v) => v.id === variantId) ?? null;
  // Pre-pick the first option in stock so Buy works straight away.
  useEffect(() => {
    if (variants.length === 0) return;
    setVariantId((cur) => (cur && variants.some((v) => v.id === cur) ? cur : (variants.find((v) => v.stock !== 0) ?? variants[0]).id));
  }, [variants]);
  const priceUsd = variantPrice(Number(listing?.price ?? 0), variant);
  // Round up so a fractional DHB price never underpays the seller.
  const priceDhb = dhbPrice > 0 ? Math.ceil(priceUsd / dhbPrice) : 0;

  const images = useMemo(
    () => (Array.isArray(listing?.images) ? (listing!.images as string[]) : []),
    [listing],
  );
  const sellerAddress = (listing?.wallet_address || listing?.stores?.wallet_address || "").toLowerCase();
  const isSelf = !!myWallet && myWallet === sellerAddress;
  const soldOut = variant ? variant.stock === 0 : listing?.stock_quantity === 0;
  const takesMessages = useSellerTakesMessages(sellerAddress);
  const messageSeller = () => {
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    navigation.navigate(ScreenNames.Chat, {
      targetAddress: sellerAddress,
      title: listing?.stores?.name || shortAddr(sellerAddress),
      targetUser: { address: sellerAddress, displayName: listing?.stores?.name },
    });
  };
  // Print-on-demand listings are bought on the provider's site, never through DHB checkout.
  const podUrl = listing?.external_url ? parsePodUrl(listing.external_url) : null;
  const { avg, count } = averageRating(reviews.data);

  const handleBuy = () => {
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    setCheckoutOpen(true);
  };

  const submitReview = useCallback(() => {
    if (!rating) {
      toastError(t("stores.detail.pickRating"));
      return;
    }
    createReview.mutate(
      { listing_id: listingId, rating, comment: reviewText.trim() || undefined },
      {
        onSuccess: () => {
          setRating(0);
          setReviewText.complete(reviewText, "");
        },
      },
    );
  }, [rating, reviewText, createReview, listingId, t, setReviewText]);

  if (isLoading && !listing) {
    return (
      <View style={[styles.root, styles.center]}>
        <DeHubLoader size={56} />
      </View>
    );
  }

  if (!listing) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={t("stores.detail.listing")} />
        <View style={styles.center}>
          <Icon name="Package" size={40} color="#3F3F46" />
          <Text style={styles.emptyText}>{t("stores.detail.unavailable")}</Text>
        </View>
      </View>
    );
  }

  const heroH = Math.round(screenW * 0.82);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={listing.title}
        rightContent={
          <ShareLinkButton
            url={ShareLinks.listing(listing.store_id, listing.id)}
            title={listing.title}
          />
        }
      />

      <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <DeHubRefreshControl
            refreshing={isRefetching}
            onRefresh={refetch}
            tintColor={theme.colors.accent}
          />
        }
      >
        {/* Images */}
        <View style={{ height: heroH, backgroundColor: "#0A0A0A" }}>
          {images.length > 0 ? (
            <>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) =>
                  setImgIdx(Math.round(e.nativeEvent.contentOffset.x / screenW))
                }
              >
                {images.map((uri, i) => (
                  <ListingImage
                    key={`${uri}-${i}`}
                    uri={uri}
                    width={screenW}
                    height={heroH}
                  />
                ))}
              </ScrollView>
              {images.length > 1 && (
                <View style={styles.dots}>
                  {images.map((_, i) => (
                    <View key={i} style={[styles.dot, i === imgIdx && styles.dotActive]} />
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.center}>
              <Icon name="Package" size={40} color="#3F3F46" />
            </View>
          )}
        </View>

        <View style={{ padding: 16 }}>
          <Text style={styles.title}>{listing.title}</Text>

          <View style={styles.priceRow}>
            <Text style={styles.priceUsd}>{money(priceUsd)}</Text>
            {priceDhb > 0 && (
              <Text style={styles.priceDhb}>≈ {priceDhb.toLocaleString(appLocale())} <DhbCoin /></Text>
            )}
          </View>

          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>
                {t(`stores.categories.${listing.category}`, { defaultValue: listing.category })}
              </Text>
            </View>
            {!!listing.condition && (
              <View style={styles.tag}>
                <Text style={styles.tagText}>
                  {t(`stores.conditions.${listing.condition}`, { defaultValue: listing.condition })}
                </Text>
              </View>
            )}
            <View style={styles.tag}>
              <Text style={styles.tagText}>
                {listing.is_digital ? t("stores.digital") : t("stores.detail.physical")}
              </Text>
            </View>
            {typeof (variant ? variant.stock : listing.stock_quantity) === "number" && (
              <View style={styles.tag}>
                <Text style={styles.tagText}>
                  {t("stores.detail.inStock", { count: (variant ? variant.stock : listing.stock_quantity) as number })}
                </Text>
              </View>
            )}
          </View>

          {variants.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.optionsTitle}>{t("stores.pickOption", "Pick an option")}</Text>
              <View style={styles.optionWrap} accessibilityRole="radiogroup">
                {variants.map((v) => {
                  const selected = v.id === variantId;
                  const out = v.stock === 0;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => setVariantId(v.id)}
                      disabled={out}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected, disabled: out }}
                      style={out ? { opacity: 0.45 } : undefined}
                    >
                      {/* Fill sits on an inner View: Pressable fills get repainted by the theme pass. */}
                      <View style={[styles.option, selected && { backgroundColor: kit.activeBg, borderColor: kit.activeBg }]}>
                        <Text style={[styles.optionText, selected && { color: kit.activeInk }]}>
                          {v.label}
                          {v.price != null ? `  ${money(v.price)}` : ""}
                          {out ? ` · ${t("stores.soldOut")}` : ""}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {count > 0 && (
            <View style={styles.ratingRow}>
              <Stars value={avg} />
              <Text style={styles.ratingText}>
                {avg.toFixed(1)} ({count})
              </Text>
            </View>
          )}

          {/* Seller */}
          {!!listing.stores && (
            <Pressable
              style={styles.sellerRow}
              onPress={() =>
                listing.store_id
                  ? navigation.navigate(ScreenNames.StoreDetail, { storeId: listing.store_id })
                  : showUserProfile(sellerAddress)
              }
            >
              <Avatar
                uri={getAvatarUrl(listing.stores.avatar_url)}
                size={32}
                name={listing.stores.name}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.sellerName} numberOfLines={1}>
                  {listing.stores.name}
                </Text>
                <Text style={styles.sellerAddr}>{shortAddr(sellerAddress)}</Text>
              </View>
              <Icon name="ChevronRight" size={16} color="#52525B" />
            </Pressable>
          )}

          {!!listing.description && <Text style={styles.desc}>{listing.description}</Text>}

          {!!listing.shipping_info && (
            <View style={styles.infoBox}>
              <Icon name="Truck" size={14} color="#A1A1AA" />
              <Text style={styles.infoText}>{listing.shipping_info}</Text>
            </View>
          )}

          {/* Buy */}
          {podUrl ? (
            <>
              <View style={styles.infoBox}>
                <Icon name="Package" size={14} color="#A1A1AA" />
                <Text style={styles.infoText}>
                  {t("stores.podNote", { provider: podProviderLabel(listing.pod_provider) ?? podUrl.hostname })}
                </Text>
              </View>
              <Pressable
                onPress={() => void openExternalLink(podUrl.href)}
                style={styles.buyBtn}
              >
                <Icon name="ExternalLink" size={17} color="#000000" />
                <Text style={styles.buyBtnText}>
                  {t("stores.podBuyOn", { provider: podProviderLabel(listing.pod_provider) ?? podUrl.hostname })}
                </Text>
              </Pressable>
            </>
          ) : isSelf ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteText}>{t("stores.detail.ownListing")}</Text>
            </View>
          ) : soldOut ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteText}>{t("stores.soldOut")}</Text>
            </View>
          ) : (
            <Pressable onPress={handleBuy} style={styles.buyBtn}>
              <Icon name="ShoppingCart" size={17} color="#000000" />
              <Text style={styles.buyBtnText}>{t("liveShop.buyNow")}</Text>
            </Pressable>
          )}
          {takesMessages && (
            <Pressable onPress={messageSeller} style={styles.messageBtn} accessibilityRole="button">
              <Icon name="MessageSquare" size={16} color="#FFFFFF" />
              <Text style={styles.messageBtnText}>{t("stores.messageSeller", "Message seller")}</Text>
            </Pressable>
          )}
          <EarnNftStrip action="buy_product" targetId={listing.id} style={{ marginTop: 16 }} />
          {/* Reviews */}
          <Text style={styles.sectionTitle}>
            {t("stores.detail.reviewCount", { count })}
          </Text>

          {hasPurchased.data && (
            <View style={styles.reviewComposer}>
              <Stars value={rating} size={22} onPick={setRating} />
              <TextInput
                value={reviewText}
                onChangeText={setReviewText}
                placeholder={t("stores.detail.reviewPlaceholder")}
                placeholderTextColor="#8B8D90"
                style={[styles.input, { marginTop: 10 }]}
                multiline
              />
              <Pressable
                onPress={submitReview}
                disabled={createReview.isPending}
                style={[styles.reviewBtn, createReview.isPending && styles.buyBtnDisabled]}
              >
                {createReview.isPending ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <Text style={styles.reviewBtnText}>{t("stores.detail.postReview")}</Text>
                )}
              </Pressable>
            </View>
          )}

          {(reviews.data ?? []).length === 0 ? (
            <Text style={styles.emptyText}>{t("stores.detail.noReviews")}</Text>
          ) : (
            (reviews.data ?? []).map((r) => <ReviewRow key={r.id} review={r} />)
          )}
        </View>
      </ScrollView>
      </View>
      <CheckoutSheet
        tokenId={null}
        listing={listing}
        variantId={variant?.id ?? null}
        visible={checkoutOpen}
        onClose={() => {
          setCheckoutOpen(false);
          void hasPurchased.refetch();
          void refetch();
        }}
      />
      <DeHubRefreshMark refreshing={isRefetching} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  dots: {
    position: "absolute",
    bottom: 10,
    alignSelf: "center",
    flexDirection: "row",
    gap: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.35)" },
  dotActive: { backgroundColor: "#FFFFFF" },

  title: { color: "#FFFFFF", fontSize: 19, fontWeight: "700", lineHeight: 25 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 10, marginTop: 8 },
  priceUsd: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  priceDhb: { color: "#A1A1AA", fontSize: 13, fontWeight: "600" },

  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  tag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  tagText: { color: "#A1A1AA", fontSize: 11, fontWeight: "600", textTransform: "capitalize" },

  ratingRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 12 },
  ratingText: { color: "#A1A1AA", fontSize: 12.5, fontWeight: "600" },

  sellerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 16,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  sellerName: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  sellerAddr: { color: "#A1A1AA", fontSize: 11, marginTop: 2 },

  desc: { color: "#D4D4D8", fontSize: 13.5, lineHeight: 20, marginTop: 16 },

  infoBox: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    marginTop: 14,
    padding: 11,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  infoText: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 18, flex: 1 },

  noteBox: {
    marginTop: 18,
    padding: 13,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    alignItems: "center",
  },
  noteText: { color: "#A1A1AA", fontSize: 13, fontWeight: "600" },

  fieldLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", marginTop: 16, marginBottom: 6 },
  input: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 14,
  },

  buyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 18,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    paddingVertical: 14,
  },
  buyBtnDisabled: { opacity: 0.45 },
  buyBtnText: { color: "#000000", fontSize: 15, fontWeight: "700" },
  optionsTitle: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", marginBottom: 8 },
  optionWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  optionText: { color: "#E4E4E7", fontSize: 13, fontWeight: "600" },
  messageBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  messageBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  buyHint: { color: "#808089", fontSize: 12, textAlign: "center", marginTop: 8 },

  sectionTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 26,
    marginBottom: 10,
  },
  reviewComposer: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    marginBottom: 14,
  },
  reviewBtn: {
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    paddingVertical: 10,
    alignItems: "center",
  },
  reviewBtnText: { color: "#000000", fontSize: 13.5, fontWeight: "700" },

  reviewRow: {
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.07)",
  },
  reviewHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  reviewAuthor: { color: "#E4E4E7", fontSize: 12.5, fontWeight: "600" },
  reviewBody: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, marginTop: 5 },

  emptyText: { color: "#A1A1AA", fontSize: 13, marginTop: 8, textAlign: "center" },
});
