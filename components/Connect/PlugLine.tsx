import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import Icon from "../ui/Icon";
import { PlugMark, RiftnTile, useInk } from "./PlugMark";
import { CONNECT_APPS, type ConnectRow } from "../../libs/connect-apps";

/** Row height, the dot, and where the middle of the dot sits. */
const ROW = 76;
const DOT = 20;
const MIDDLE = ROW / 2;
const WIRE = 4;
const LEFT = 30;
const GLIDE = { duration: 280, easing: Easing.bezier(0.45, 0, 0.1, 1) };

/** Cursor and VS Code don't run on a phone. */
export const onComputer = (row: ConnectRow) => !row.connection && CONNECT_APPS.some((known) => known.id === row.app && "desktop" in known);

/** One piece of the line and the dot it ends in. `reach` is how far down the line is filled. */
function Stop({ index, connected, reach }: { index: number; connected: boolean; reach: SharedValue<number> }) {
  const ink = useInk();
  const top = index ? MIDDLE + DOT / 2 - ROW : 0;
  const height = index ? ROW - DOT : MIDDLE - DOT / 2;
  const start = index * ROW + top;
  const middle = index * ROW + MIDDLE;
  const fill = useAnimatedStyle(() => ({ height: Math.min(height, Math.max(0, reach.value - start)) }));
  const dot = useAnimatedStyle(() => ({ opacity: connected ? Math.min(1, Math.max(0, (reach.value - middle + DOT) / DOT)) : 0 }));
  return (
    <>
      <View style={[styles.wire, { top, height, backgroundColor: ink(0.18) }]}>
        <Animated.View style={[{ width: WIRE, backgroundColor: ink() }, fill]} />
      </View>
      <View style={[styles.dot, { borderColor: ink(0.45) }]} />
      <Animated.View style={[styles.dot, { borderColor: ink(), backgroundColor: ink() }, dot]} />
    </>
  );
}

/** Riftn, and the apps on one straight line under it. It fills down to the last connected one, and one light runs along it. */
export default function PlugLine({ rows, chosen, onChoose, loading }: { rows: ConnectRow[]; chosen: ConnectRow; onChoose: (key: string) => void; loading?: boolean }) {
  const { t, i18n } = useTranslation();
  const still = useReducedMotion();
  const ink = useInk();
  const last = rows.reduce((found, row, index) => (row.connection ? index : found), -1);
  const end = last < 0 ? 0 : last * ROW + MIDDLE;
  const at = rows.indexOf(chosen) * ROW;
  const reach = useSharedValue(0);
  const light = useSharedValue(0);
  const pick = useSharedValue(at);
  useEffect(() => { reach.value = still ? end : withTiming(end, { duration: 640, easing: Easing.bezier(0.45, 0, 0.1, 1) }); }, [end, reach, still]);
  useEffect(() => { pick.value = still ? at : withTiming(at, GLIDE); }, [at, pick, still]);
  useEffect(() => {
    light.value = 0;
    if (!end || still) return;
    light.value = withRepeat(withTiming(1, { duration: 3400, easing: Easing.linear }), -1);
    return () => cancelAnimation(light);
  }, [end, light, still]);
  const pickStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pick.value }] }));
  const lightStyle = useAnimatedStyle(() => {
    const p = light.value / 0.66;
    return { opacity: p <= 0 || p >= 1 ? 0 : Math.min(1, p * 8, (1 - p) * 8), transform: [{ translateY: Math.min(1, p) * end }] };
  }, [end]);
  const day = (ms: number) => new Date(ms).toLocaleDateString(i18n.language.replace("_", "-"), { month: "short", day: "numeric" });

  return (
    <View>
      <RiftnTile size={64} />
      <View>
        <Animated.View style={[styles.pick, { backgroundColor: ink(0.08) }, pickStyle]} />
        {rows.map((row, index) => {
          // Two of the same app, or one Riftn doesn't know: say which one this is.
          const other = !!row.connection && row.key === row.connection.id;
          const status = row.connection ? t("accountConnect.connected") : onComputer(row) ? t("plugIn.onComputer") : t("plugIn.connect");
          return (
            <View key={row.key} style={styles.row}>
              <Stop index={index} connected={!!row.connection} reach={reach} />
              <Pressable
                onPress={() => onChoose(row.key)}
                accessibilityRole="button"
                accessibilityLabel={`${row.name}, ${status}`}
                accessibilityState={{ selected: row === chosen }}
                style={({ pressed }) => [styles.press, { opacity: pressed ? 0.8 : 1 }]}
              >
                <PlugMark of={row.app} size={30} />
                <View style={other ? styles.fill : styles.known}>
                  <Text numberOfLines={1} style={styles.name}>{row.name}</Text>
                  {other && <Text numberOfLines={1} style={styles.small}>{[!row.app && row.connection!.host, row.connection!.used_at && t("accountConnect.lastUsed", { when: day(row.connection!.used_at) })].filter(Boolean).join(" · ")}</Text>}
                </View>
                {!other && <Text numberOfLines={1} style={[styles.status, { opacity: loading ? 0 : row.connection ? 1 : 0.76 }]}>{status}</Text>}
                <Icon name="ChevronRight" size={16} color="#A1A1AA" />
              </Pressable>
            </View>
          );
        })}
        {!!end && <Animated.View pointerEvents="none" style={[styles.light, { backgroundColor: ink() }, lightStyle]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: ROW },
  wire: { position: "absolute", left: LEFT, width: WIRE },
  dot: { position: "absolute", left: LEFT + WIRE / 2 - DOT / 2, top: MIDDLE - DOT / 2, width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 3 },
  light: { position: "absolute", left: LEFT + WIRE / 2 - 5, top: -5, width: 10, height: 10, borderRadius: 5 },
  pick: { position: "absolute", left: 50, right: 0, top: 8, height: ROW - 16, borderRadius: 12 },
  press: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 54, paddingRight: 12 },
  fill: { flex: 1, minWidth: 0 },
  known: { flexGrow: 1, flexShrink: 0 },
  name: { color: "#FFFFFF", fontSize: 17, lineHeight: 22, fontWeight: "600" },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  status: { flexShrink: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "500" },
});
