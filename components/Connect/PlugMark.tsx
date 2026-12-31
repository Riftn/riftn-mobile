import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import Icon from "../ui/Icon";
import { CONNECT_MARKS } from "./connectMarks";
import { useAppTheme } from "../../context/ThemeContext";
import type { ConnectAppId } from "../../libs/connect-apps";

const COLOUR: Partial<Record<keyof typeof CONNECT_MARKS, string>> = { claude: "#D97757", vscode: "#2F9CF0" };

/** The page's own ink. Written as hsla so the light tone pass, which can't see animated styles, leaves it alone everywhere. */
export function useInk() {
  const { isLight } = useAppTheme();
  return (alpha = 1) => (isLight ? `hsla(240,8%,5%,${alpha})` : `hsla(0,0%,100%,${alpha})`);
}

/** An app's own mark, or a plug for one Riftn doesn't know. */
export function PlugMark({ of, size = 26 }: { of?: ConnectAppId; size?: number }) {
  const ink = useInk();
  if (!of) return <Icon name="Plug" size={size} color="#FFFFFF" />;
  return <Svg width={size} height={size} viewBox="0 0 24 24">{CONNECT_MARKS[of].map((d, i) => <Path key={i} d={d} fillRule="evenodd" fill={COLOUR[of] ?? ink()} />)}</Svg>;
}

/** The Riftn mark on a solid tile. */
export function RiftnTile({ size }: { size: number }) {
  const { isLight } = useAppTheme();
  const ink = useInk();
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size / 4, backgroundColor: ink() }]}>
      <Svg width={size * 0.66} height={size * 0.66} viewBox="351 223 1210 1210">
        {CONNECT_MARKS.riftn.map((d, i) => <Path key={i} d={d} fillRule="evenodd" fill={isLight ? "hsla(0,0%,100%,1)" : "hsla(240,8%,5%,1)"} />)}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ tile: { alignItems: "center", justifyContent: "center" } });
