/** A store as visitors will see it, filled in right on the picture. Twin of riftn-web stores/StoreLook. */
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { storageImageSource } from "../../libs/cdnImage";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { storePath } from "../../libs/store-links";
import { useMetaGrey } from "../../theme/metaGrey";
import Icon from "../ui/Icon";
import { ThemeIcon } from "../page/PageKit";
import { ShowArtwork } from "../page/Showroom";

export type StorePicture = "avatar" | "banner";

const GUTTER = 12;

const SHELF = [
  { icon: "gift", label: "stores.categories.merch" },
  { icon: "camera", label: "stores.categories.art" },
  { icon: "gamepad", label: "stores.categories.digital" },
  { icon: "suitcase", label: "stores.categories.service" },
];

export function StoreLook({ id, name, description, avatarUrl, bannerUrl, uploading, onName, onDescription, onPick }: {
  id: string;
  name: string;
  description: string;
  avatarUrl: string;
  bannerUrl: string;
  uploading: StorePicture | null;
  onName: (name: string) => void;
  onDescription: (description: string) => void;
  onPick: (which: StorePicture) => void;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const { isLight, isMinimal } = useAppTheme();
  const grey = useMetaGrey();
  const corner = isMinimal ? 0 : 16;
  const pencil = (which: StorePicture, size: number) =>
    uploading === which ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Icon name="Pencil" size={size} color="#FFFFFF" />;

  return (
    <View>
      <KeepDarkScope>
        <Pressable
          onPress={() => onPick("banner")}
          disabled={!!uploading}
          accessibilityRole="button"
          accessibilityLabel={t("stores.banner")}
        >
          <View style={[styles.cover, { borderRadius: corner }]}>
            {bannerUrl
              ? <Image source={storageImageSource(bannerUrl, width)} style={StyleSheet.absoluteFill} contentFit="cover" />
              : <ShowArtwork art="16" />}
            <View style={styles.coverPencil}>{pencil("banner", 20)}</View>
          </View>
        </Pressable>
        <Pressable
          onPress={() => onPick("avatar")}
          disabled={!!uploading}
          accessibilityRole="button"
          accessibilityLabel={t("dex.pool.changeImage")}
          style={styles.logoSpot}
        >
          <View style={[styles.logo, { borderRadius: corner, borderColor: isLight ? "#FFFFFF" : "#000000" }]}>
            {avatarUrl
              ? <Image source={storageImageSource(avatarUrl, 88)} style={StyleSheet.absoluteFill} contentFit="cover" />
              : <ThemeIcon icon="stores" size={50} />}
            <View style={styles.logoPencil}>{pencil("avatar", 16)}</View>
          </View>
        </Pressable>
      </KeepDarkScope>
      <TextInput
        value={name}
        onChangeText={onName}
        placeholder={t("stores.storeName")}
        accessibilityLabel={t("stores.storeName")}
        placeholderTextColor={grey}
        maxLength={80}
        style={styles.name}
      />
      <TextInput
        value={description}
        onChangeText={onDescription}
        placeholder={t("stores.storeDescriptionPlaceholder")}
        accessibilityLabel={t("stores.description")}
        placeholderTextColor={grey}
        multiline
        style={styles.about}
      />
      <Text style={[styles.link, { color: grey }]}>{`riftn.com${storePath({ id, name })}`}</Text>
    </View>
  );
}

/** What a store can hold, drawn as the shelf it will have. */
export function StoreShelfPreview() {
  const { t } = useTranslation();
  const { isMinimal } = useAppTheme();
  return (
    <View style={styles.shelf}>
      {SHELF.map(({ icon, label }) => (
        <View key={icon} style={styles.tile}>
          <View style={[styles.tileArt, { borderRadius: isMinimal ? 0 : 12 }]}>
            <Image source={{ uri: `https://riftn.com/brand-kit/icons/${icon}-480.webp` }} style={styles.tileIcon} contentFit="contain" />
          </View>
          <Text style={styles.tileName} numberOfLines={1}>{t(label)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { width: "100%", aspectRatio: 16 / 9, overflow: "hidden", backgroundColor: "#16181d" },
  coverPencil: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  logoSpot: { width: 88, height: 88, marginTop: -52, marginLeft: GUTTER },
  logo: { width: 88, height: 88, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#1c1c20", borderWidth: 3 },
  logoPencil: { position: "absolute", right: 0, bottom: 0, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  name: { color: "#FFFFFF", fontSize: 26, fontWeight: "800", letterSpacing: -0.6, minHeight: 44, marginTop: 8, paddingHorizontal: GUTTER, paddingVertical: 4 },
  about: { color: "#FFFFFF", fontSize: 15, lineHeight: 21, maxHeight: 160, paddingHorizontal: GUTTER, paddingTop: 2, paddingBottom: 2, textAlignVertical: "top" },
  link: { fontSize: 13, lineHeight: 18, paddingHorizontal: GUTTER, paddingTop: 8 },
  shelf: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 18 },
  tile: { width: "48.2%" },
  tileArt: { aspectRatio: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" },
  tileIcon: { width: "46%", height: "46%" },
  tileName: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "700", paddingTop: 9 },
});
