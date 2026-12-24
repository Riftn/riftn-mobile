/**
 * The Christmas Jackpot inside the Stories viewer: the tree with the newest
 * players hanging on it, the whole prize, and the clock down to the draw. The
 * draw lands here live, so whoever is watching at midnight sees who won. Same
 * as web src/components/app/jackpot/JackpotSlide.tsx.
 */
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import { DhbCoin } from "../common/DhbCoin";
import { XmasFlakes } from "../Christmas/XmasDecor";
import { useUser } from "../../context/AuthContext";
import { formatTokens, useJackpotStatus } from "../../libs/jackpot";
import { storedAvatarSources } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { MAKER_ROOM } from "./JackpotMaker";
import { GlassBauble, useCountdown } from "./JackpotParts";

const SCENE = require("../../assets/jackpot-winter.png");
const SCENE_RATIO = 1122 / 1402;
/** Where the players hang, in % of the picture: the part a phone always shows. */
const SPOTS = [[50, 25], [44, 34], [56, 37], [49, 44], [40, 48], [60, 49], [52, 55]] as const;
const BAUBLE = 34;
// hsla, not hex: System Light flips neutral hex colours.
const WHITE = "hsla(0,0%,100%,1)";

/** Goes 0 to 1 and back for as long as it is on screen. */
function useSway(duration: number) {
  const still = useReducedMotion();
  const sway = useSharedValue(0.5);
  useEffect(() => {
    if (still) return;
    sway.value = 0;
    sway.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(sway);
  }, [duration, still, sway]);
  return sway;
}

function Hanging({ index, children }: { index: number; children: React.ReactNode }) {
  const sway = useSway(2100 + index * 170);
  const side = index % 2 ? 1 : -1;
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${(sway.value * 8 - 4) * side}deg` }] }), [side]);
  return (
    <Animated.View style={[styles.bauble, { left: `${SPOTS[index][0]}%`, top: `${SPOTS[index][1]}%` }, style]}>{children}</Animated.View>
  );
}

function StarGlow() {
  const sway = useSway(1600);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + sway.value * 0.45 }));
  return <Animated.View style={[styles.star, style]} />;
}

export default function JackpotSlide({ onReady }: { onReady: () => void }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { data } = useJackpotStatus(!!useUser());
  const clock = useCountdown(data?.drawAt, data?.offset ?? 0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const id = setTimeout(onReady, 4000);
    return () => clearTimeout(id);
  }, [onReady]);

  const winner = data?.result?.winner;
  const drawing = !!data && !winner && (data.status === "locked" || (data.status === "open" && clock.left <= 0));
  const cells = [
    ...(clock.days > 0 ? [[clock.days, t("jackpotPage.days", { defaultValue: "Days" })] as const] : []),
    [clock.hours, t("jackpotPage.hours", { defaultValue: "Hours" })] as const,
    [clock.minutes, t("jackpotPage.minutes", { defaultValue: "Min" })] as const,
    [clock.seconds, t("jackpotPage.seconds", { defaultValue: "Sec" })] as const,
  ];
  const prize = data ? formatTokens(data.result?.prize ?? data.pot, i18n.language) : "";
  const size = Math.min(66, ((box.width - 24) * 1.3) / Math.max(1, prize.length));
  const height = box.height * 0.8;
  const width = height * SCENE_RATIO;
  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} onLayout={e => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {height > 0 ? (
        <View style={{ position: "absolute", top: insets.top + 44, left: (box.width - width) / 2, width, height }}>
          <Image source={SCENE} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onReady} onError={onReady} />
          <LinearGradient pointerEvents="none" colors={["rgba(10,38,115,1)", "rgba(10,38,115,0)"]} style={styles.sky} />
          <StarGlow />
          {(data?.recent ?? []).slice(0, box.height < 720 ? SPOTS.length - 1 : SPOTS.length).map((p, i) => (
            <Hanging key={p.address} index={i}>
              <Avatar {...storedAvatarSources(p.avatar, p.address, 48)} size={BAUBLE} radius={BAUBLE / 2} name={personName(p).replace("@", "")} />
              <GlassBauble gold={false} index={i} />
            </Hanging>
          ))}
        </View>
      ) : null}
      <XmasFlakes />
      <LinearGradient pointerEvents="none" colors={["rgba(7,20,46,0.5)", "rgba(7,20,46,0)", "rgba(7,20,46,0)", "rgba(20,6,14,0.72)", "rgba(20,6,11,1)", "rgba(20,6,11,1)"]}
        locations={[0, 0.14, 0.38, 0.58, 0.76, 1]} style={StyleSheet.absoluteFill} />
      {data ? (
        <View style={[styles.words, { bottom: insets.bottom + 78 + MAKER_ROOM }]} pointerEvents="none">
          {winner ? (
            <>
              <View style={styles.winner}>
                <Avatar {...storedAvatarSources(winner.avatar, winner.address, 96)} size={84} radius={42} name={personName(winner).replace("@", "")} />
              </View>
              <Text style={styles.label}>{t("jackpotPage.winnerTitle", { defaultValue: "We have a Christmas winner!" })}</Text>
              <Text style={styles.name} numberOfLines={1}>{personName(winner)}</Text>
            </>
          ) : <Text style={styles.label}>{t("jackpotPage.eyebrow", { defaultValue: "One night. One winner." })}</Text>}
          <View style={styles.prize}>
            <MaskedView maskElement={<Text style={[styles.amount, { fontSize: size, lineHeight: size * 1.2 }]}>{prize}</Text>}>
              <LinearGradient colors={["#fff8dc", "#f8d57e", "#d9962f"]} locations={[0.15, 0.5, 0.9]}>
                <Text style={[styles.amount, styles.unseen, { fontSize: size, lineHeight: size * 1.2 }]}>{prize}</Text>
              </LinearGradient>
            </MaskedView>
            <DhbCoin size={size * 0.62} />
          </View>
          {drawing ? <Text style={[styles.line, styles.drawing]} accessibilityLiveRegion="polite">{t("jackpotPage.drawing", { defaultValue: "Drawing the winner…" })}</Text>
            : !winner && data.status === "open" ? (
              <>
                <Text style={styles.small}>{t("jackpotPage.drawIn", { defaultValue: "Draw in" })}</Text>
                <View style={styles.clock} accessibilityRole="timer">
                  {cells.map(([value, label]) => (
                    <View key={label} style={styles.cell}>
                      <Text style={styles.digits}>{String(value).padStart(2, "0")}</Text>
                      <Text style={styles.unit}>{label}</Text>
                    </View>
                  ))}
                </View>
              </>
            ) : null}
          {winner ? <Text style={styles.line}>{t("jackpotPage.merry", { defaultValue: "Merry Christmas!" })}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: "rgba(10,38,115,1)", overflow: "hidden" },
  sky: { position: "absolute", left: 0, right: 0, top: 0, height: "9%" },
  star: { position: "absolute", left: "50%", top: "8%", width: 60, height: 60, marginLeft: -30, marginTop: -30, borderRadius: 30, backgroundColor: "rgba(255,226,140,0.28)", boxShadow: "0 0 44px 22px rgba(255,214,110,0.4)" },
  bauble: { position: "absolute", width: BAUBLE, height: BAUBLE, marginLeft: -BAUBLE / 2, marginTop: -BAUBLE / 2, transformOrigin: "50% -30%" },
  words: { position: "absolute", left: 12, right: 12, alignItems: "center" },
  label: { color: "#f6dc9a", fontSize: 14, fontWeight: "600", textAlign: "center" },
  winner: { padding: 3, borderRadius: 45, backgroundColor: "#f3c969", marginBottom: 12 },
  name: { maxWidth: "100%", color: WHITE, fontSize: 24, fontWeight: "700", lineHeight: 30, marginTop: 2 },
  prize: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 2, marginBottom: 12 },
  amount: { fontWeight: "800", letterSpacing: -1.5, fontVariant: ["tabular-nums"], writingDirection: "ltr" },
  unseen: { opacity: 0 },
  small: { color: "rgba(255,255,255,0.8)", fontSize: 13, fontWeight: "600" },
  clock: { flexDirection: "row", gap: 8, width: "100%", maxWidth: 340, marginTop: 8 },
  cell: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: "rgba(246,220,154,0.28)", backgroundColor: "rgba(255,255,255,0.09)" },
  digits: { color: WHITE, fontSize: 32, lineHeight: 36, fontWeight: "700", fontVariant: ["tabular-nums"] },
  unit: { color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "600" },
  line: { color: WHITE, fontSize: 16, fontWeight: "600" },
  drawing: { paddingVertical: 14 },
});
