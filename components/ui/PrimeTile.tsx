import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import Icon, { type IconName } from "./Icon";

/**
 * The one filled tile of a hold menu (Reply, Change): the theme colour on
 * picture themes, white on System and ink on System Light, as on web.
 *
 * The fill sits on a plain view inside the button, not on the button: the
 * button's own view is drawn without the class, so the control pass repainted
 * a neutral fill there as the theme's glass and left a white label on a white
 * sheet under System Light. The tile opts out of the theme passes
 * (dark-surface), so its daylight colours are written here.
 */
export function PrimeTile({ icon, label, onPress, side = 4 }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  side?: number;
}) {
  const { skin, accent, isLight } = useAppTheme();
  const fill = skin ? `rgb(${accent[0]}, ${accent[1]}, ${accent[2]})` : isLight ? "#0b0b0d" : "#ffffff";
  const ink = skin
    ? (accent[0] * 0.299 + accent[1] * 0.587 + accent[2] * 0.114 > 150 ? "#000000" : "#ffffff")
    : isLight ? "#ffffff" : "#000000";
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ borderRadius: 16 }}
    >
      <View
        className="dark-surface"
        style={{ borderRadius: 16, paddingTop: 12, paddingBottom: 10, paddingHorizontal: side, alignItems: "center", gap: 6, backgroundColor: fill }}
      >
        <Icon name={icon} size={20} color={ink} />
        <Text numberOfLines={1} style={{ color: ink, fontSize: 12, fontWeight: "700" }}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
}
