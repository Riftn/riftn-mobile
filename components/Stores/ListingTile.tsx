/** A product on the Stores screen and on a store's own page. */
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { appLocale } from "../../libs/date.util";
import { storageImageSource } from "../../libs/cdnImage";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { podProviderLabel } from "../../libs/pod-providers";
import { listingPhoto } from "../../libs/store-front";
import { fromPrice, readVariants } from "../../libs/store-variants";
import type { StoreListing } from "../../hooks/useStores";
import { useMetaGrey } from "../../theme/metaGrey";
import { ThemeIcon } from "../page/PageKit";
import { ShowTile } from "../page/Showroom";
import { TileBadge, tileStyles } from "../page/TileCard";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";

const money = (value: number) =>
  `$${(Number(value) || 0).toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function listingPrice(listing: StoreListing, fromLabel: string): string {
  const lowest = fromPrice(Number(listing.price), readVariants(listing.variants));
  return lowest != null ? `${fromLabel} ${money(lowest)}` : money(listing.price);
}

export function ListingTile({ listing, width, onPress, showStore }: { listing: StoreListing; width: number; onPress: () => void; showStore?: boolean }) {
  const { t } = useTranslation();
  const grey = useMetaGrey();
  const photo = listingPhoto(listing);
  const [broken, setBroken] = useState<string | null>(null);
  const price = listingPrice(listing, t("stores.fromPrice", "From"));
  return (
    <ShowTile
      label={`${listing.title}, ${price}`}
      width={width}
      onPress={onPress}
      onLongPress={() => holdPage({ title: listing.title, sub: listing.stores?.name || price, image: photo, url: ShareLinks.listing(listing.store_id, listing.id), open: onPress })}
      art={
        <>
          {photo && photo !== broken ? (
            <Image source={storageImageSource(photo, width)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} onError={() => setBroken(photo)} />
          ) : (
            <View style={styles.fallback}><ThemeIcon icon="stores" size={48} /></View>
          )}
          {listing.stock_quantity === 0 ? (
            <KeepDarkScope>
              <View style={[styles.fallback, { backgroundColor: "rgba(0,0,0,0.6)" }]}><Text style={styles.sold}>{t("stores.soldOut")}</Text></View>
            </KeepDarkScope>
          ) : null}
          {listing.is_digital ? <TileBadge label={t("stores.digital")} /> : null}
          {listing.external_url ? <TileBadge right={!!listing.is_digital} label={podProviderLabel(listing.pod_provider) ?? t("stores.podBadge")} /> : null}
        </>
      }
    >
      <Text style={tileStyles.title} numberOfLines={1}>{listing.title}</Text>
      {showStore && listing.stores?.name ? <Text style={[styles.store, { color: grey }]} numberOfLines={1}>{listing.stores.name}</Text> : null}
      <Text style={tileStyles.value} numberOfLines={1}>{price}</Text>
    </ShowTile>
  );
}

const styles = StyleSheet.create({
  fallback: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  sold: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  store: { fontSize: 12, lineHeight: 16 },
});
