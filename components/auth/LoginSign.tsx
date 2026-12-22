import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { KeepDarkScope } from "../../libs/jsx/tone";

const WORDMARK = require("../../assets/login-stack/wordmark.png");
const SHADE = require("../../assets/login-stack/wordmark-shade.png");
const MARK_W = 210;
const MARK_H = 62;
const SHADE_PAD = 20;
const MARK_GAP = 18;

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const };

/** Keep the original artwork visible on Android without waiting for a mask redraw. */
export default function LoginSign({ text, theme, isLight }: { text: string; theme: string; isLight: boolean }) {
  const { t } = useTranslation();
  const ink = isLight ? "#0B0B0D" : theme === "hazy" ? "#EFE4FF" : theme === "osaka" ? "#FFE1F0" : "#FFFFFF";
  const lip = isLight ? "rgba(0,0,0,0.22)" : theme === "hazy" ? "#B7B5C7" : theme === "osaka" ? "#BFB4C0" : "#BFC1C7";
  const shadow = isLight ? 0.22 : 0.65;
  const [boxW, setBoxW] = useState(0);
  const [natural, setNatural] = useState(0);
  const fit = boxW > 2 && natural ? Math.min(1, (boxW - 2) / natural) : 1;
  const size = { fontSize: 30 * fit, lineHeight: 32 * fit };
  // Avoid a flash of wrapped text while measuring longer translations.
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 250);
    return () => clearTimeout(id);
  }, []);
  return (
    <KeepDarkScope>
      <View>
        <View style={styles.mark} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={t("maintenance.brand")}>
          <Image source={SHADE} resizeMode="contain" style={[styles.shade, { opacity: shadow }]} {...hidden} />
          <Image source={WORDMARK} resizeMode="contain" style={[styles.markImg, { tintColor: lip, top: 1 }]} {...hidden} />
          <Image source={WORDMARK} resizeMode="contain" style={[styles.markImg, { tintColor: ink }]} {...hidden} />
        </View>
        <View onLayout={(e) => setBoxW(Math.round(e.nativeEvent.layout.width))} style={{ opacity: (boxW && natural) || late ? 1 : 0 }}>
          <View style={styles.measure} pointerEvents="none" {...hidden}>
            <Text style={styles.text} onLayout={(e) => setNatural(Math.ceil(e.nativeEvent.layout.width))}>{text}</Text>
          </View>
          <Text style={[styles.text, size, styles.edge, { color: lip, textShadowColor: `rgba(0,0,0,${shadow})` }]} {...hidden}>{text}</Text>
          <Text style={[styles.text, size, { color: ink }]}>{text}</Text>
        </View>
      </View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  mark: { position: "absolute", alignSelf: "center", bottom: "100%", marginBottom: MARK_GAP, width: MARK_W, height: MARK_H },
  markImg: { position: "absolute", left: 0, top: 0, width: MARK_W, height: MARK_H },
  shade: {
    position: "absolute", left: -SHADE_PAD, top: 6 - SHADE_PAD, tintColor: "#000000",
    width: MARK_W + SHADE_PAD * 2, height: MARK_H + SHADE_PAD * 2,
  },
  text: { fontSize: 30, lineHeight: 32, fontWeight: "800", textAlign: "center" },
  edge: {
    position: "absolute", left: 0, right: 0, top: -23, paddingVertical: 24,
    textShadowOffset: { width: 0, height: 5 }, textShadowRadius: 14,
  },
  measure: { position: "absolute", left: 0, top: 0, width: 2000, opacity: 0, alignItems: "flex-start" },
});
