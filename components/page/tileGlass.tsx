import React from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { CardFrost, useCardFrost } from "../theme/CardFrost";
import { OnPaneContext, useFlatPage } from "./openPage";

/**
 * A tile's own fill over a painted scene, where its words were lost in the
 * picture. Nothing on the open page, or for a tile already on a pane.
 */
export function useTilePane(): ViewStyle | undefined {
  const { skin } = useAppTheme();
  const flat = useFlatPage();
  const onPane = React.useContext(OnPaneContext);
  if (flat || onPane || !skin?.card) return undefined;
  const { backgroundColor, borderColor, borderWidth } = skin.card;
  return { backgroundColor, borderColor, borderWidth };
}

/**
 * A tile, field or chip straight on a painted scene, in the same blurred glass
 * as the sections around it: `pane` is its style, `frost` the first thing in it.
 */
export function useTileGlass(radius = 12): { pane?: ViewStyle; frost: React.ReactNode } {
  const pane = useTilePane();
  const frosted = useCardFrost() && !!pane;
  if (!frosted) return { pane, frost: null };
  return {
    pane: { ...pane, backgroundColor: "transparent" },
    frost: <CardFrost page radius={radius} tint={pane.backgroundColor} />,
  };
}

/**
 * The same glass laid inside a field, chip or card that brings its own faint
 * fill: put it first in the box. Nothing on a pane or on a theme without a scene.
 */
export function SceneGlass({ radius = 12 }: { radius?: number }) {
  const { theme } = useAppTheme();
  const { pane, frost } = useTileGlass(radius);
  if (!pane || theme.startsWith("scroller")) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, pane, { borderRadius: radius }]}>{frost}</View>;
}
