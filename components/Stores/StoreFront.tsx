/** The top of the Stores screen: a big banner of new products, then a row of stores. */
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { storageImageSource } from "../../libs/cdnImage";
import { featuredListings, listingPhoto } from "../../libs/store-front";
import { useStoreRow, type StoreListing } from "../../hooks/useStores";

const GUTTER = 16;
const BANNER_GAP = 12;
const LOGO = 72;

type Props = {
  listings: StoreListing[];
  width: number;
  onOpen: (listing: StoreListing) => void;
  /** Left out where the store pages themselves are not offered. */
  onOpenStore?: (storeId: string) => void;
};

export default function StoreFront({ listings, width, onOpen, onOpenStore }: Props) {
  const { t } = useTranslation();
  const { data: stores = [] } = useStoreRow(!!onOpenStore);
  const [broken, setBroken] = useState<readonly string[]>([]);
  const featured = featuredListings(listings).filter((listing) => !broken.includes(listing.id));
  const many = featured.length > 1;
  const bannerWidth = width - GUTTER * 2 - (many ? 48 : 0);

  return (
    <View style={styles.front}>
      {featured.length > 0 && (
        <ScrollView
          horizontal
          scrollEnabled={many}
          showsHorizontalScrollIndicator={false}
          snapToInterval={bannerWidth + BANNER_GAP}
          decelerationRate="fast"
          style={styles.bleed}
          contentContainerStyle={{ gap: BANNER_GAP, paddingHorizontal: GUTTER }}
        >
          {featured.map((listing) => (
            <Pressable key={listing.id} accessibilityRole="button" accessibilityLabel={listing.title} onPress={() => onOpen(listing)}>
              <View className="dark-surface" style={[styles.banner, { width: bannerWidth, height: Math.round(bannerWidth / 1.9) }]}>
                <Image
                  source={storageImageSource(listingPhoto(listing) as string, bannerWidth)}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={200}
                  onError={() => setBroken((ids) => [...ids, listing.id])}
                />
                <LinearGradient colors={["transparent", "rgba(0,0,0,0.78)"]} style={styles.words}>
                  <Text style={styles.bannerTitle} numberOfLines={1}>{listing.title}</Text>
                  {!!listing.stores?.name && (
                    <Text style={styles.bannerBy} numberOfLines={1}>
                      {t("stores.newFrom", { defaultValue: "New from {{store}}", store: listing.stores.name })}
                    </Text>
                  )}
                </LinearGradient>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {!!onOpenStore && stores.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text style={styles.heading}>{t("screens.stores")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={{ gap: 14, paddingHorizontal: GUTTER }}>
            {stores.map((store) => (
              <Pressable key={store.id} accessibilityRole="button" accessibilityLabel={store.name} onPress={() => onOpenStore(store.id)}>
                <View style={{ width: LOGO, gap: 6 }}>
                  <View style={styles.logo}>
                    <Text style={styles.letter}>{store.name.trim().charAt(0).toUpperCase() || "S"}</Text>
                    {!!store.avatar_url && (
                      <Image source={storageImageSource(store.avatar_url, LOGO)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                    )}
                  </View>
                  <Text style={styles.storeName} numberOfLines={1}>{store.name}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  front: { gap: 20, paddingTop: 12, paddingBottom: 8 },
  bleed: { marginHorizontal: -GUTTER, flexGrow: 0 },
  banner: { borderRadius: 16, overflow: "hidden", backgroundColor: "#18181B", justifyContent: "flex-end" },
  words: { paddingHorizontal: 16, paddingTop: 48, paddingBottom: 14, gap: 2 },
  bannerTitle: { color: "#FFFFFF", fontSize: 20, lineHeight: 26, fontWeight: "700" },
  bannerBy: { color: "#FFFFFF", fontSize: 13, lineHeight: 18 },
  heading: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  logo: { width: LOGO, height: LOGO, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  letter: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  storeName: { color: "#FFFFFF", fontSize: 12, lineHeight: 16, textAlign: "center" },
});
