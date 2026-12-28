import React from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";

/** For the scroller itself: Android fades its own edge, and only while there is more below. */
export const fadeEdge = (size: number) => ({ start: 0, end: size });

/**
 * A list on glass that ends above something (a typing box, the end of a
 * panel) fades out there. There is no edge to see, so a plain cut looked like
 * a row sliced in half. Give the scroller `fadingEdgeLength={fadeEdge(size)}`.
 */
export default function ListFade({ size, style, children }: { size: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  if (Platform.OS === "web") {
    return <View style={[style, { maskImage: `linear-gradient(180deg,#000 calc(100% - ${size}px),transparent)` } as object]}>{children}</View>;
  }
  // A mask turned into a black box for as long as the page itself was fading.
  if (Platform.OS === "android") return <View style={style}>{children}</View>;
  return (
    <MaskedView
      style={style}
      maskElement={
        <View style={StyleSheet.absoluteFill}>
          <View style={{ flex: 1, backgroundColor: "#000" }} />
          <LinearGradient colors={["#000", "transparent"]} style={{ height: size }} />
        </View>
      }
    >
      {children}
    </MaskedView>
  );
}
