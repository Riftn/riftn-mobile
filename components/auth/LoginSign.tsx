import React, { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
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
/** The logo and the headline come in over this long. */
const ARRIVE_MS = 180;

/** A little wider than the longest line really is at 30, until it has been measured. */
const guessWidth = (text: string) =>
  Math.max(...text.split("\n").map((line) => [...line].reduce((sum, letter) => sum + (letter > "\u2E7F" ? 31 : 13.2), 0)));

/** Keep the original artwork visible on Android without waiting for a mask redraw. */
export default function LoginSign({ text, theme, isLight, onArrived }: { text: string; theme: string; isLight: boolean; onArrived?: () => void }) {
  const { t } = useTranslation();
  const ink = isLight ? "#0B0B0D" : theme === "hazy" ? "#EFE4FF" : theme === "osaka" ? "#FFE1F0" : "#FFFFFF";
  const lip = theme === "hazy" ? "#B7B5C7" : theme === "osaka" ? "#BFB4C0" : "#BFC1C7";
  const { width } = useWindowDimensions();
  const [boxW, setBoxW] = useState(lastBoxW || width - 48);
  const [natural, setNatural] = useState(() => widths.get(text) ?? 0);
  const fit = Math.min(1, (boxW * FIT) / (natural || guessWidth(text)));
  const size = { fontSize: 30 * fit, lineHeight: 32 * fit };
  // The fade belongs to the phone, not to this code: it used to wait for the
  // logo to report itself, and on a busy phone the page stood there without a
  // name for seconds.
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  useEffect(() => {
    const id = setTimeout(() => onArrivedRef.current?.(), ARRIVE_MS);
    return () => clearTimeout(id);
  }, []);
  return (
    <KeepDarkScope>
      <Reanimated.View entering={FadeIn.duration(ARRIVE_MS)}>
        <View style={styles.mark} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={t("maintenance.brand")}>
          {/* The lip and the shade lift white letters off the pictures. Black ones on white stay flat. */}
          {isLight ? null : <Image source={SHADE} fadeDuration={0} resizeMode="contain" style={styles.shade} {...hidden} />}
          {isLight ? null : <Image source={WORDMARK} fadeDuration={0} resizeMode="contain" style={[styles.markImg, { tintColor: lip, top: 1 }]} {...hidden} />}
          <Image source={WORDMARK} fadeDuration={0} resizeMode="contain" style={[styles.markImg, { tintColor: ink }]} {...hidden} />
        </View>
        <View onLayout={(e) => {
          const wide = Math.round(e.nativeEvent.layout.width);
          if (wide <= 2) return;
          lastBoxW = wide;
          setBoxW(wide);
        }}>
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
