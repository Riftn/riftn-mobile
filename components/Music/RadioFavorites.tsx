/**
 * Radio favourites: the heart on a station and the Favourites row at the top
 * of Radio. Port of riftn-web components/app/radio/RadioFavorites. The list
 * lives in libs/radioFavorites and is pushed to the account on every change,
 * so it follows the person to riftn.com and their other phones.
 *
 * @module components/Music/RadioFavorites
 */

import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import { useUser } from "../../context/AuthContext";
import { toastSuccess } from "../../libs/toast";
import { toggleRadioStation, useRadioPlayer } from "../../libs/radio-player";
import type { RadioStation } from "../../libs/radio-browser";
import { stationLogo } from "../../libs/radio-logo";
import {
  migrateLegacyLikedStations,
  toggleRadioFavorite,
  useIsRadioFavorite,
  useRadioFavorites,
} from "../../libs/radioFavorites";

const HEART_ON = "#EF4444";

function useWallet(): string | null {
  const user = useUser() as { walletAddress?: string; address?: string } | null;
  return (user?.walletAddress || user?.address || "").toLowerCase() || null;
}

/** Toggle one station, save it to the account, say what happened. */
export function useToggleRadioFavorite() {
  const { t } = useTranslation();
  const wallet = useWallet();
  return useCallback(
    (station: RadioStation) => {
      const on = toggleRadioFavorite(station, wallet);
      toastSuccess(
        on
          ? t("music.radioFavoriteAdded", { defaultValue: "Added to favourites" })
          : t("music.radioFavoriteRemoved", { defaultValue: "Removed from favourites" }),
      );
    },
    [wallet, t],
  );
}

/** The heart: its own 44pt target, so a tap never also plays the station. */
export const RadioFavoriteButton: React.FC<{
  station: RadioStation;
  size?: number;
  /** Colour of the empty heart. */
  idleColor?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}> = ({ station, size = 20, idleColor = "rgba(255,255,255,0.7)", style, children }) => {
  const { t } = useTranslation();
  const on = useIsRadioFavorite(station.stationuuid);
  const toggle = useToggleRadioFavorite();
  return (
    <Pressable
      onPress={() => toggle(station)}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={
        on
          ? t("music.radioRemoveFavorite", { defaultValue: "Remove {{name}} from favourites", name: station.name })
          : t("music.radioAddFavorite", { defaultValue: "Add {{name}} to favourites", name: station.name })
      }
      style={({ pressed }) => [styles.heart, style, pressed && styles.pressed]}
    >
      {children}
      <View>
        <Icon name="Heart" size={size} color={on ? HEART_ON : idleColor} fill={on ? HEART_ON : undefined} />
      </View>
    </Pressable>
  );
};

const FavoriteTile: React.FC<{ station: RadioStation }> = ({ station }) => {
  const { t } = useTranslation();
  const { station: current, isPlaying } = useRadioPlayer();
  const [failed, setFailed] = useState(false);
  const isCurrent = current?.stationuuid === station.stationuuid;
  const playing = isCurrent && isPlaying;
  const logo = failed ? null : stationLogo(station);
  return (
    <Pressable
      onPress={() => toggleRadioStation(station)}
      accessibilityRole="button"
      accessibilityState={{ selected: isCurrent }}
      accessibilityLabel={
        playing
          ? t("copy.7a4ebea4b617", { defaultValue: "Pause {{value1}}", value1: station.name })
          : t("copy.f2598220db3e", { defaultValue: "Play {{value1}}", value1: station.name })
      }
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={[styles.tileLogo, isCurrent && styles.tileLogoOn]}>
        {logo ? (
          <Image source={{ uri: logo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} onError={() => setFailed(true)} />
        ) : (
          <Icon name="Radio" size={22} color="#808089" />
        )}
        {playing && (
          <View style={styles.nowPlaying}>
            {[0.6, 1, 0.4, 0.8].map((h, i) => (
              <View key={i} style={[styles.eqBar, { height: 16 * h }]} />
            ))}
          </View>
        )}
      </View>
      <Text style={styles.tileName} numberOfLines={1}>
        {station.name?.trim() || t("copy.84ec629c3faa", { defaultValue: "Unnamed station" })}
      </Text>
    </Pressable>
  );
};

/**
 * The Favourites row at the top of Radio. Hidden until the first heart, so
 * nobody gets an empty shelf.
 */
export const RadioFavoritesRow: React.FC<{ style?: StyleProp<ViewStyle>; inset?: number }> = ({ style, inset = 0 }) => {
  const { t } = useTranslation();
  const favorites = useRadioFavorites();
  const wallet = useWallet();

  useEffect(() => {
    void migrateLegacyLikedStations(wallet);
  }, [wallet]);

  if (!favorites.length) return null;
  return (
    <View style={style} accessibilityLabel={t("music.radioFavorites", { defaultValue: "Favourites" })}>
      <View style={[styles.titleRow, { paddingHorizontal: inset }]}>
        <Icon name="Heart" size={15} color={HEART_ON} fill={HEART_ON} />
        <Text style={styles.title}>{t("music.radioFavorites", { defaultValue: "Favourites" })}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.tiles, { paddingHorizontal: inset }]}
      >
        {favorites.map((station) => (
          <FavoriteTile key={station.stationuuid} station={station} />
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  heart: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  pressed: {
    opacity: 0.85,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingBottom: 8,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
  tiles: {
    gap: 12,
    paddingBottom: 4,
  },
  tile: {
    width: 76,
    alignItems: "center",
    gap: 6,
  },
  tileLogo: {
    width: 64,
    height: 64,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#18181B",
    alignItems: "center",
    justifyContent: "center",
  },
  tileLogoOn: {
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.85)",
  },
  tileName: {
    width: "100%",
    textAlign: "center",
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "500",
  },
  nowPlaying: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  eqBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: "#FFFFFF",
  },
});
