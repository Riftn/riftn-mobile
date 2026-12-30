import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";

import { ButtonLoader } from "../DeHubLoader";
import Icon from "../ui/Icon";
import { Moonlight } from "./Moonlight";

export const STREET_NIGHT = "#020513";

interface Props {
  onBack?: () => void;
  /** Another place than the street: its name, its night and the picture of its door. */
  name?: string;
  night?: string;
  picture?: string;
  /** Room for the clock, when this fills the whole screen. */
  top?: number;
  /** The page behind shows its own lights coming on: only Back and the name stay. */
  lit?: boolean;
  /** Only the street opens under the moon. A game keeps its own picture and loader. */
  moonlight?: boolean;
  /** In place of the mark, when the place could not be reached. */
  children?: React.ReactNode;
}

/**
 * The street before it is there: its own night, with its Back and its name
 * where the street puts them, so nothing moves when it arrives.
 */
export default function StreetWait({ onBack, name, night = STREET_NIGHT, picture, top = 0, lit = false, moonlight = false, children }: Props) {
  const { t } = useTranslation();
  return (
    <View style={[styles.night, { paddingTop: top }]}>
      {!lit && (
        <Animated.View exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, { backgroundColor: night }]} pointerEvents="none">
          {moonlight && <Moonlight />}
        </Animated.View>
      )}
      {!!picture && (
        <>
          <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: night, opacity: 0.55 }]} />
        </>
      )}
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.goBack")} onPress={onBack} style={styles.back}>
          <Icon name="ArrowLeft" size={22} color="hsla(0,0%,100%,1)" />
        </Pressable>
        <Text style={styles.name}>{name ?? t("nav.arcade")}</Text>
      </View>
      {!lit && (!moonlight || children != null) && (
        <Animated.View exiting={FadeOut.duration(220)} style={styles.mark} pointerEvents="box-none">
          {children ?? <ButtonLoader size={40} />}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  night: { flex: 1 },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, padding: 6 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  name: { color: "hsla(0,0%,100%,1)", fontSize: 18, fontWeight: "600" },
  mark: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
});
