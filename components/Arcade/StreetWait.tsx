import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { ButtonLoader } from "../DeHubLoader";
import Icon from "../ui/Icon";

export const STREET_NIGHT = "#070912";

/**
 * The street before it is there: its own night, with its Back and its name
 * where the street puts them, so nothing moves when it arrives.
 */
export default function StreetWait({ onBack }: { onBack?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.night}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.goBack")} onPress={onBack} style={styles.back}>
          <Icon name="ArrowLeft" size={22} color="hsla(0,0%,100%,1)" />
        </Pressable>
        <Text style={styles.name}>{t("nav.arcade")}</Text>
      </View>
      <View style={styles.mark} pointerEvents="none">
        <ButtonLoader size={40} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  night: { flex: 1, backgroundColor: STREET_NIGHT },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, padding: 6 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  name: { color: "hsla(0,0%,100%,1)", fontSize: 18, fontWeight: "600" },
  mark: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
});
