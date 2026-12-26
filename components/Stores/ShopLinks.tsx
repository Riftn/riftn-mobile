import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { usePublicShops } from "../../hooks/useStores";
import { shopInitials, type ShopSummary } from "../../libs/store-front";
import { storageImageSource } from "../../libs/cdnImage";
import { KitButton, useKitColors } from "../page/PageKit";

type Props = { onOpen: (id: string) => void };

function ShopLink({ shop, onOpen }: Props & { shop: ShopSummary }) {
  const [failed, setFailed] = useState<string>();
  const kit = useKitColors();
  const avatar = shop.avatar_url;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={shop.name} onPress={() => onOpen(shop.id)}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}>
      <View style={[styles.avatar, { backgroundColor: kit.chipBg, borderColor: kit.hairline }]}>
        {avatar && avatar !== failed
          ? <Image source={storageImageSource(avatar, 64)} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} onError={() => setFailed(avatar)} />
          : <Text style={styles.initials}>{shopInitials(shop.name)}</Text>}
      </View>
      <Text numberOfLines={1} style={styles.label}>{shop.name}</Text>
    </Pressable>
  );
}

export default function ShopLinks({ onOpen }: Props) {
  const { t } = useTranslation();
  const { data, isError, hasNextPage, isFetching, fetchNextPage, refetch } = usePublicShops();
  const shops = data?.pages.flatMap(page => page.shops) ?? [];
  if (!isError && !shops.length && !hasNextPage) return null;
  return (
    <ScrollView horizontal contentContainerStyle={styles.row} accessibilityLabel={t("screens.stores")}>
      {!isError && shops.map(shop => <ShopLink key={shop.id} shop={shop} onOpen={onOpen} />)}
      {(isError || hasNextPage) && (
        <KitButton label={isError ? t("common.retry") : t("explorePage.loadMore")} disabled={isFetching}
          onPress={() => isError ? refetch() : fetchNextPage()} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "center", gap: 12 },
  link: { width: 80, alignItems: "center", gap: 8 },
  avatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  initials: { color: "#FFFFFF", fontWeight: "600", fontSize: 18 },
  label: { color: "#FFFFFF", fontWeight: "500", fontSize: 12 },
});
