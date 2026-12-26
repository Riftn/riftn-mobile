import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { useAppTheme } from '../../context/ThemeContext';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { MINIMAL_HAIRLINE } from '../../theme/minimal';
import { GRAIN } from '../../theme/skins';
import { Image } from 'expo-image';
import { useTileGlass } from '../page/tileGlass';
import { OnPaneContext } from '../page/openPage';

const SURFACE = "#18181B";
const SHEEN = "rgba(255,255,255,0.06)";

interface LiquidGlassProps {
  children: React.ReactNode;
  className?: string;
  style?: ViewStyle;
  /** Retained for existing callers; panels use static theme materials. */
  intensity?: number;
  tint?: "light" | "dark" | "default";
  noBlur?: boolean;
}

/** Bounded panels use the active card material without sampling lists. */
const LiquidGlass: React.FC<LiquidGlassProps> = ({
  children,
  className = "",
  style,
}) => {
  const { skin, isMinimal, isLight } = useAppTheme();
  // The panel clips its own corners, so the blur inside needs none.
  const glass = useTileGlass(0);
  const material = skin ? {
    backgroundColor: skin.card.backgroundColor,
    borderWidth: skin.card.borderWidth,
    borderColor: skin.card.borderColor,
    borderTopColor: skin.card.borderTopColor,
  } : isMinimal ? { backgroundColor: isLight ? LIGHT_PAGE_FILL : '#000', borderWidth: 1, borderColor: MINIMAL_HAIRLINE } : undefined;
  return (
  <View className={`overflow-hidden ${className}`} style={[style, material, !!glass.frost && glass.pane]}>
    {!material ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SURFACE }]} /> : null}
    {!material ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SHEEN }]} /> : null}
    {glass.frost}
    {skin?.grain ? <Image source={GRAIN} contentFit="cover" style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
    <View style={{ position: "relative" }}>{skin ? <OnPaneContext.Provider value>{children}</OnPaneContext.Provider> : children}</View>
  </View>
  );
};

export default LiquidGlass;
