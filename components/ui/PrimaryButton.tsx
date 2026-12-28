import React from "react";
import { ActivityIndicator, TouchableOpacity, Text, ViewStyle, StyleSheet } from "react-native";
import AccentButtonGradient, { useKeyInk } from "./AccentButtonGradient";
import Icon from "./Icon";
import { useAppTheme } from "../../context/ThemeContext";

type PrimaryButtonProps = {
  title: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  disabled?: boolean;
  className?: string;
  style?: ViewStyle;
  /** The quiet one. `"fixed"` keeps System's grey on every theme (the maintenance page). */
  neutral?: boolean | "fixed";
  /** The full-width call to action at the foot of a first-run step. */
  large?: boolean;
  /** icon keeps the compact 36pt toolbar size. iconRegular is the 40pt form action. */
  size?: "sm" | "icon" | "iconRegular";
  icon?: React.ComponentProps<typeof Icon>["name"];
  loading?: boolean;
  hitSlop?: number;
  /** One line, 30 tall, shrinks to fit: for a bar inside a 36pt header pill. */
  compact?: boolean;
};

/** Shared primary action using the active theme's existing chrome. */
const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  title, accessibilityLabel, onPress, disabled, className, style, neutral: asQuiet = false, large = false, size, icon, loading = false, hitSlop, compact = false,
}) => {
  const { skin, theme, isMinimal } = useAppTheme();
  // A theme with a look of its own gives every button one material, as KitButton does.
  const ownLook = theme !== "scroller" && theme !== "immersive" && (!!skin || isMinimal);
  const neutral = asQuiet === "fixed" || (asQuiet && !ownLook);
  const iconOnly = size === "icon" || size === "iconRegular";
  const scroller = theme === "scroller" && !neutral && !iconOnly;
  const blocked = disabled || loading;
  // A square with only an icon stands beside the main button: it keeps the soft key.
  const solid = !iconOnly || !!skin;
  const keyInk = useKeyInk();
  const foreground = solid && !neutral ? keyInk : "#FFFFFF";
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (iconOnly || loading ? title : undefined)}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      hitSlop={hitSlop ?? (iconOnly ? 4 : undefined)}
      activeOpacity={0.85}
      className={`overflow-hidden ${large ? "rounded-2xl" : "rounded-xl"} ${blocked ? "opacity-60" : ""} ${className || ""}`}
      style={scroller || (compact && !iconOnly) ? [compact && { flexShrink: 1, minWidth: 0 }, scroller && styles.scroller, style] : style}
    >
      <AccentButtonGradient
        inked={solid}
        style={[styles.fill, size === "sm" && styles.fillSmall, iconOnly && styles.fillIcon, size === "iconRegular" && styles.fillRegularIcon, large && styles.fillLarge, compact && (iconOnly ? styles.fillCompactIcon : styles.fillCompact)]}
        borderRadius={scroller ? 22 : large ? 16 : 12}
        neutral={neutral}
      >
        {loading ? <ActivityIndicator size="small" color={foreground} /> : icon && <Icon name={icon} size={16} color={foreground} />}
        {!iconOnly && (
          <Text numberOfLines={compact ? 1 : undefined} style={[styles.label, large && styles.labelLarge, compact && styles.labelCompact, { color: foreground }]}>
            {title}
          </Text>
        )}
      </AccentButtonGradient>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  scroller: { borderRadius: 22, borderWidth: 0 },
  fill: {
    height: 40,
    paddingHorizontal: 16,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.30)",
  },
  fillSmall: { height: 36, paddingHorizontal: 12 },
  fillRegularIcon: { width: 40, height: 40 },
  fillIcon: { width: 36, height: 36, paddingHorizontal: 0 },
  fillCompact: { height: 30, paddingHorizontal: 10 },
  fillCompactIcon: { width: 30, height: 30, paddingHorizontal: 0 },
  fillLarge: {
    height: 54,
    borderRadius: 16,
  },
  labelLarge: {
    fontSize: 17,
    fontWeight: "600",
  },
  label: {
    fontSize: 14,
    fontWeight: "500",
  },
  labelCompact: { fontSize: 13, flexShrink: 1 },
});

export default PrimaryButton;
