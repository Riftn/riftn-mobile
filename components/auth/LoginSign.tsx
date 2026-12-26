import React, { useCallback, useEffect, useRef, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Reanimated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { KeepDarkScope } from "../../libs/jsx/tone";

const WORDMARK = require("../../assets/login-stack/wordmark.png");
const SHADE = require("../../assets/login-stack/wordmark-shade.png");
const MARK_W = 210;
const MARK_H = 62;
const SHADE_PAD = 20;
const MARK_GAP = 18;

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const };

/** How wide each headline is on one line and the room it had, so the next opening draws it at its size at once. */
const widths = new Map<string, number>();
let lastBoxW = 0;
/** Letters do not shrink evenly on Android: a headline cut to fit exactly still broke onto a third line. */
const FIT = 0.96;

/** Keep the original artwork visible on Android without waiting for a mask redraw. */
export default function LoginSign({ text, theme, isLight, onArrived }: { text: string; theme: string; isLight: boolean; onArrived?: () => void }) {
  const { t } = useTranslation();
  const ink = isLight ? "#0B0B0D" : theme === "hazy" ? "#EFE4FF" : theme === "osaka" ? "#FFE1F0" : "#FFFFFF";
  const lip = theme === "hazy" ? "#B7B5C7" : theme === "osaka" ? "#BFB4C0" : "#BFC1C7";
  const [boxW, setBoxW] = useState(lastBoxW);
  const [natural, setNatural] = useState(() => widths.get(text) ?? 0);
  const fit = boxW > 2 && natural ? Math.min(1, (boxW * FIT) / natural) : 1;
  const size = { fontSize: 30 * fit, lineHeight: 32 * fit };
  // The logo and the words arrive together: the words alone stood in the
  // logo's place for a few frames. Measuring first also avoids a flash of
  // wrapped text in longer translations.
  const [drawn, setDrawn] = useState(false);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 250);
    return () => clearTimeout(id);
  }, []);
  const shown = (boxW > 0 && natural > 0 && drawn) || late;
  const arrived = useSharedValue(0);
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  const tell = useCallback(() => onArrivedRef.current?.(), []);
  useEffect(() => {
    if (shown) arrived.value = withTiming(1, { duration: 180 }, () => runOnJS(tell)());
  }, [shown, arrived, tell]);
  const arrival = useAnimatedStyle(() => ({ opacity: arrived.value }));
  return (
    <KeepDarkScope>
      <Reanimated.View style={arrival}>
        <View style={styles.mark} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={t("maintenance.brand")}>
          {/* The lip and the shade lift white letters off the pictures. Black ones on white stay flat. */}
          {isLight ? null : <Image source={SHADE} fadeDuration={0} resizeMode="contain" style={styles.shade} {...hidden} />}
          {isLight ? null : <Image source={WORDMARK} fadeDuration={0} resizeMode="contain" style={[styles.markImg, { tintColor: lip, top: 1 }]} {...hidden} />}
          <Image source={WORDMARK} fadeDuration={0} onLoad={() => setDrawn(true)} resizeMode="contain" style={[styles.markImg, { tintColor: ink }]} {...hidden} />
        </View>
        <View onLayout={(e) => { lastBoxW = Math.round(e.nativeEvent.layout.width); setBoxW(lastBoxW); }}>
          <View style={styles.measure} pointerEvents="none" {...hidden}>
            <Text style={styles.text} onLayout={(e) => {
              const wide = Math.ceil(e.nativeEvent.layout.width);
              widths.set(text, wide);
              setNatural(wide);
            }}>{text}</Text>
          </View>
          {isLight ? null : <Text style={[styles.text, size, styles.edge, { color: lip }]} {...hidden}>{text}</Text>}
          <Text style={[styles.text, size, { color: ink }]}>{text}</Text>
        </View>
      </Reanimated.View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  mark: { position: "absolute", alignSelf: "center", bottom: "100%", marginBottom: MARK_GAP, width: MARK_W, height: MARK_H },
  markImg: { position: "absolute", left: 0, top: 0, width: MARK_W, height: MARK_H },
  shade: {
    position: "absolute", left: -SHADE_PAD, top: 6 - SHADE_PAD, tintColor: "#000000", opacity: 0.65,
    width: MARK_W + SHADE_PAD * 2, height: MARK_H + SHADE_PAD * 2,
  },
  text: { fontSize: 30, lineHeight: 32, fontWeight: "800", textAlign: "center" },
  edge: {
    position: "absolute", left: 0, right: 0, top: -23, paddingVertical: 24,
    textShadowColor: "rgba(0,0,0,0.65)", textShadowOffset: { width: 0, height: 5 }, textShadowRadius: 14,
  },
  measure: { position: "absolute", left: 0, top: 0, width: 2000, opacity: 0, alignItems: "flex-start" },
});
