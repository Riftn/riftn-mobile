/**
 * Producer Shop Button
 * ====================
 * Host-side shopping controls while broadcasting from the phone: attach
 * listings from your store, put one "on air", take it off, remove it.
 *
 * A floating button plus its own sheet, rather than another prop on
 * ProducerControlsBar — the controls bar is a fixed row of circular buttons
 * with a settled layout, and widening its contract for a feature most streams
 * do not use would touch every caller.
 *
 * Attaching is deliberately limited to listings that already exist. Creating a
 * listing needs the image-upload pipeline that mobile's store tooling has not
 * ported yet, and mid-broadcast is the worst possible time to ask someone to
 * photograph a product.
 */

import React, { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import SmartImage from "../common/SmartImage";
import { storageImage } from "../../libs/cdnImage";
import ShoppingBag from "lucide-react-native/dist/esm/icons/shopping-bag";
import { X } from "../ui/cut-icons";
import Package from "lucide-react-native/dist/esm/icons/package";
import { Radio } from "../ui/cut-icons";
import { Trash2 } from "../ui/cut-icons";
import {
  useStreamProducts,
  useStreamProductActions,
  effectivePrice,
} from "../../hooks/useStreamShopping";
import type { StreamProduct } from "../../hooks/useStreamShopping";
import { useMyListings } from "../../hooks/useStores";
import SheetModal from "../ui/SheetModal";
import SheetGlass from "../ui/SheetGlass";
import LoadErrorState from "../ui/LoadErrorState";

// The sheet's small pill buttons are about 25pt tall. No slop to the right:
// each has another control beside it there.
const ROW_BUTTON_SLOP = { top: 10, bottom: 10, left: 8 } as const;

const Thumb = memo(function Thumb({ uri, size }: { uri?: string; size: number }) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: 10 }}
      className="bg-white/10 overflow-hidden items-center justify-center"
    >
      {uri ? (
        <SmartImage source={{ uri: storageImage(uri, size) }} recyclingKey={uri} style={{ width: size, height: size }} contentFit="cover" />
      ) : (
        <Package size={size * 0.4} color="#808089" />
      )}
    </View>
  );
});

interface Props {
  tokenId: string | number | null | undefined;
  /** Hidden along with the rest of the chrome when the host taps to clear the UI. */
  visible?: boolean;
}

export default function ProducerShopButton({ tokenId, visible = true }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const { products } = useStreamProducts(tokenId);
  const { attach, detach, pin, unpin } = useStreamProductActions(tokenId);
  const { data: listings = [], isLoading, isLoadingError, refetch } = useMyListings();

  if (!visible || tokenId == null) return null;

  const attachedIds = new Set(products.map((p) => p.listing_id));
  // `any` matches how the rest of the stores surface types listing rows: the
  // generated Row types `images` as Json, which fights every consumer.
  const available = (listings as any[]).filter(
    (l) => l.status === "active" && !attachedIds.has(l.id),
  );
  const pinnedId = products.find((p) => p.is_pinned)?.listing_id || null;

  const renderAttached = (product: StreamProduct) => {
    const soldOut = product.store_listings?.stock_quantity === 0;
    const isPinned = product.listing_id === pinnedId;
    return (
      <View
        key={product.id}
        className={`flex-row items-center p-2 mb-1 rounded-lg ${isPinned ? "bg-white/10" : ""}`}
      >
        <Thumb uri={product.store_listings?.images?.[0]} size={44} />
        <View className="flex-1 mx-2.5">
          <Text className="text-white text-xs" numberOfLines={1}>
            {product.store_listings?.title}
          </Text>
          <Text className="text-zinc-400 text-xs mt-0.5">
            ${effectivePrice(product)}
            {product.live_price != null ? `  ·  ${t("live.livePrice")}` : ""}
            {soldOut ? `  ·  ${t("live.soldOut")}` : ""}
          </Text>
        </View>

        {/* One product is on air at a time — the partial unique index in the
            schema guarantees it, so this moves the pin rather than stacking. */}
        <TouchableOpacity
          onPress={() => (isPinned ? unpin.mutate() : pin.mutate(product.listing_id))}
          disabled={soldOut || pin.isPending || unpin.isPending}
          hitSlop={ROW_BUTTON_SLOP}
          className={`flex-row items-center px-2.5 py-1.5 rounded-lg ${
            isPinned ? "bg-white" : "bg-white/10"
          } ${soldOut ? "opacity-40" : ""}`}
        >
          <Radio size={11} color={isPinned ? "#09090B" : "#d4d4d8"} />
          <Text
            className={`text-xs font-semibold ml-1 ${
              isPinned ? "text-[#09090B]" : "text-zinc-300"
            }`}
          >
            {isPinned ? t("liveShop.onAir") : t("live.shopPutOnAir")}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => detach.mutate(product.listing_id)}
          disabled={detach.isPending}
          hitSlop={8}
          className="ml-2 w-7 h-7 items-center justify-center"
        >
          <Trash2 size={14} color="#808089" />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.85}
        hitSlop={8}
        className="flex-row items-center rounded-xl bg-zinc-900/60 px-3 py-2"
      >
        <ShoppingBag size={14} color="#ffffff" />
        {products.length > 0 ? (
          <Text className="text-white text-[11px] font-semibold ml-1.5">{products.length}</Text>
        ) : null}
      </TouchableOpacity>

      <SheetModal visible={open} onRequestClose={() => setOpen(false)}>
        <View className="flex-1 justify-end dark-surface">
          <View className="overflow-hidden rounded-t-[20px] px-4 pt-4 pb-8 max-h-[75%]">
            <SheetGlass />
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-white font-semibold text-base">
                {adding ? t("live.shopAddToStream") : t("live.shopTitle")}
              </Text>
              <View className="flex-row items-center">
                <TouchableOpacity
                  onPress={() => setAdding((v) => !v)}
                  hitSlop={ROW_BUTTON_SLOP}
                  className="bg-white/10 rounded-lg px-3 py-1.5 mr-3"
                >
                  <Text className="text-white text-xs font-semibold">
                    {adding ? t("common.done") : t("live.shopAdd")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setOpen(false)} hitSlop={10}>
                  <X size={20} color="#a1a1aa" />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView>
              {adding ? (
                isLoading ? (
                  <PageContentSkeleton section count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
                ) : isLoadingError ? (
                  <LoadErrorState compact onRetry={refetch} />
                ) : !available.length ? (
                  <Text className="text-zinc-500 text-xs text-center py-8">
                    {listings.length
                      ? t("live.shopAllAttached")
                      : t("live.shopNoListings")}
                  </Text>
                ) : (
                  available.map((listing) => (
                    <View
                      key={listing.id}
                      className="flex-row items-center p-2 mb-1"
                    >
                      <Thumb uri={listing.images?.[0]} size={44} />
                      <View className="flex-1 mx-2.5">
                        <Text className="text-white text-xs" numberOfLines={1}>
                          {listing.title}
                        </Text>
                        <Text className="text-zinc-400 text-xs mt-0.5">${listing.price}</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => attach.mutate({ listingId: listing.id })}
                        disabled={attach.isPending}
                        hitSlop={ROW_BUTTON_SLOP}
                        className="bg-white rounded-lg px-3 py-1.5"
                      >
                        <Text className="text-[#09090B] text-[11px] font-semibold">{t("live.shopAdd")}</Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )
              ) : !products.length ? (
                <Text className="text-zinc-500 text-xs text-center py-8">
                  {t("live.shopEmpty")}
                </Text>
              ) : (
                products.map(renderAttached)
              )}
            </ScrollView>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
