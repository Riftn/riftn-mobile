/**
 * Shop board
 * ==========
 * What a creator is selling or pointing at, behind a Shop button on the post.
 * Two kinds of row:
 *
 *  - **Listings** from their own Riftn shop, which check out in-app through
 *    `live-checkout` — server-quoted and chain-verified, the same path the live
 *    shopping overlay uses.
 *  - **Affiliate links**, which leave the app.
 *
 * Listings come first. Something a viewer can buy here without going anywhere
 * is worth more to both sides than a link that hands them to Amazon, and the
 * ordering is the only place that preference gets expressed.
 *
 * **The listing rows are fetched on open, never with the feed.** An always-on
 * `useStreamProducts` per card is a Supabase query and a realtime channel per
 * card, to answer a question the post's `shopListingCount` already answers off
 * the feed payload. So the button is right before anything is fetched, and the
 * query starts on the tap.
 *
 * That count is a hint and can be stale. The rows come from `stream_products`,
 * which is ownership-checked, so a stale count shows a shorter board rather
 * than something the creator does not sell.
 *
 * An RN `<Modal>`, not a `transparentModal` screen: a transparent modal screen
 * leaves the surface below visible but NOT interactive (CardStack gives it
 * `activityState = 1`), which would freeze a live stream's chat and reactions
 * behind an open board — the same trap StreamShopOverlay documents.
 *
 * Every affiliate row is disclosed as one. That is a disclosure the creator
 * would otherwise have to remember, so the surface makes it.
 *
 * Renders nothing when the post has no board at all, so it is safe to drop into
 * any card or player.
 */

import { openExternalLink } from "../../libs/links.utils";
import LoadErrorState from "../ui/LoadErrorState";
import React, { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, TouchableOpacity, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SmartImage from "./SmartImage";
import { storageImage } from "../../libs/cdnImage";
import Icon from "../ui/Icon";
import { useStreamProducts, effectivePrice } from "../../hooks/useStreamShopping";
import type { StreamProduct } from "../../hooks/useStreamShopping";
import type { ShopLink } from "../../services/nft.service";
import { CheckoutSheet } from "../LiveViewer/StreamShopOverlay";
import PageContentSkeleton from "./PageContentSkeleton";
import SheetModal from "../ui/SheetModal";
import SheetGlass from "../ui/SheetGlass";

interface ShopBoardProps {
  /** The post's tokenId — what `stream_products` is keyed on. */
  tokenId?: string | number | null;
  links?: ShopLink[] | null;
  /**
   * How many store listings the post claims, straight off the feed payload.
   * Lets the button be right before a single row is fetched.
   */
  listingCount?: number | null;
  /**
   * `overlay` floats the button over a player, bottom-left and clear of the
   * controls on the right — live, where not leaving the stream is the point.
   * `inline` puts the button in the flow of a feed card.
   */
  variant?: "overlay" | "inline";
}

/** `https://www.amazon.co.uk/dp/x?tag=…` reads as `amazon.co.uk` under the label. */
function hostOf(url: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(url);
  return match ? match[1].replace(/^www\./i, "") : url;
}

/** Below this, say how many are left — urgency is only fair when it is true. */
const LOW_STOCK_THRESHOLD = 10;

/**
 * Prices are never compacted. formatCompactNumber turns 1200 into "1.2K",
 * which is right for viewer counts and wrong for something someone is about to
 * pay.
 */
function money(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  const [intPart, decPart] = (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)).split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart ? `${grouped}.${decPart}` : grouped;
}

const ListingRow = memo(function ListingRow({
  product,
  onBuy,
}: {
  product: StreamProduct;
  onBuy: () => void;
}) {
  const { t } = useTranslation();
  const listing = product.store_listings;
  const stock = listing?.stock_quantity;
  const image = listing?.images?.[0];

  return (
    <TouchableOpacity
      onPress={onBuy}
      activeOpacity={0.8}
      className="flex-row items-center py-3"
    >
      <View
        style={{ width: 40, height: 40, borderRadius: 10 }}
        className="bg-white/10 overflow-hidden items-center justify-center mr-3"
      >
        {image ? (
          <SmartImage source={{ uri: storageImage(image, 40) }} recyclingKey={image} style={{ width: 40, height: 40 }} contentFit="cover" />
        ) : (
          <Icon name="Package" size={16} color="#808089" />
        )}
      </View>
      <View className="flex-1 mr-3">
        <Text className="text-white text-sm" numberOfLines={1}>
          {listing?.title}
        </Text>
        <View className="flex-row items-center">
          {/* Display only — the amount a buyer signs for is quoted when the
              checkout sheet opens. */}
          <Text className="text-theme-neutrals-400 text-xs">${money(effectivePrice(product))}</Text>
          {stock !== null && stock !== undefined && stock <= LOW_STOCK_THRESHOLD ? (
            <Text className="text-amber-400 text-xs font-semibold ml-2">
              {stock === 1 ? t("liveShop.lastOne") : t("liveShop.stockLeft", { count: stock })}
            </Text>
          ) : null}
        </View>
      </View>
      <Text className="text-white/70 text-xs font-medium">{t("wallet.buy")}</Text>
    </TouchableOpacity>
  );
});

export default memo(function ShopBoard({
  tokenId,
  links,
  listingCount,
  variant = "inline",
}: ShopBoardProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [checkout, setCheckout] = useState<StreamProduct | null>(null);
  // Before the early return below, so the hook order never changes.
  const insets = useSafeAreaInsets();

  const linkRows = links ?? [];
  const claimedListings = Math.max(0, listingCount ?? 0);

  // Only once the board is open — see the note at the top of the file.
  const { sellable, isLoading, failed, refetch } = useStreamProducts(tokenId ?? null, open && claimedListings > 0);

  // The button draws off the claim, so it is right before anything is fetched.
  const total = linkRows.length + claimedListings;
  if (total === 0) return null;

  const overlay = variant === "overlay";

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
        className="flex-row items-center px-3 py-2 rounded-xl dark-surface border self-start"
        style={[
          { backgroundColor: "rgba(0,0,0,0.6)", borderColor: "rgba(255,255,255,0.15)" },
          overlay ? { position: "absolute", left: 12, bottom: 12, zIndex: 20 } : { marginTop: 8 },
        ]}
      >
        <Icon name="ShoppingBag" size={15} color="#fff" />
        <Text className="text-white text-sm font-medium ml-1.5">{t("upload.shop")}</Text>
        <Text className="text-theme-neutrals-500 text-xs ml-1.5">{total}</Text>
      </TouchableOpacity>

      <SheetModal visible={open} onRequestClose={() => setOpen(false)}>
        <View className="flex-1 justify-end">
          {/* The dim area above the board closes it — a bottom sheet that can
              only be dismissed by its own small X is the one people get stuck
              in. */}
          <TouchableOpacity className="flex-1" activeOpacity={1} onPress={() => setOpen(false)} />

          <View
            className="dark-surface overflow-hidden"
            style={{ borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "70%" }}
          >
            <SheetGlass />
            <View className="flex-row items-center justify-between px-4 pt-4 pb-2">
              <View className="flex-row items-center">
                <Icon name="ShoppingBag" size={16} color="#fff" />
                <Text className="text-white text-base font-semibold ml-2">{t("upload.shop")}</Text>
              </View>
              <TouchableOpacity onPress={() => setOpen(false)} activeOpacity={0.7} hitSlop={10}>
                <Icon name="X" size={18} color="#A1A1AA" />
              </TouchableOpacity>
            </View>

            {/* The Modal is edge-to-edge. The inset goes on the content, not the
                ScrollView, so a long board still ends clear of the nav bar. */}
            <ScrollView
              className="px-3"
              contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 16) }}
            >
              {claimedListings > 0 && isLoading ? (
                <PageContentSkeleton section style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
              ) : null}

              {sellable.map((product) => (
                <ListingRow key={product.id} product={product} onBuy={() => setCheckout(product)} />
              ))}

              {linkRows.length > 0 ? (
                <>
                  {sellable.length > 0 ? (
                    <View className="h-px bg-white/10 my-2" />
                  ) : null}
                  <Text className="px-1 pb-2 text-theme-neutrals-500 text-xs leading-4">
                    {t("liveShop.affiliateDisclosure")}
                  </Text>
                  {linkRows.map((link, index) => (
                    <TouchableOpacity
                      key={`${link.url}-${index}`}
                      onPress={() => void openExternalLink(link.url)}
                      activeOpacity={0.8}
                      className="flex-row items-center py-3"
                    >
                      <View className="flex-1 mr-3">
                        <Text className="text-white text-sm" numberOfLines={1}>
                          {link.label}
                        </Text>
                        <Text className="text-theme-neutrals-500 text-xs mt-0.5" numberOfLines={1}>
                          {hostOf(link.url)}
                        </Text>
                      </View>
                      <Icon name="ExternalLink" size={15} color="#808089" />
                    </TouchableOpacity>
                  ))}
                </>
              ) : null}

              {/* The count said there was something and nothing resolved — a
                  listing sold out, was de-listed, or came off the rail since
                  this post was published. Saying so beats an empty panel. */}
              {failed ? <LoadErrorState compact onRetry={refetch} /> : !isLoading && sellable.length === 0 && linkRows.length === 0 ? (
                <Text className="py-4 text-center text-theme-neutrals-500 text-xs">
                  {t("liveShop.nothingOnSale")}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </SheetModal>

      {checkout ? (
        <CheckoutSheet
          tokenId={tokenId ?? null}
          listing={checkout?.store_listings ?? null}
          visible={!!checkout}
          onClose={() => setCheckout(null)}
        />
      ) : null}
    </>
  );
});
