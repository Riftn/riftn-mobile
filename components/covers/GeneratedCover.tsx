/**
 * GeneratedCover: the banner something gets when nobody added a picture, in
 * the house banner style. The words and the art come from libs/event-cover and
 * libs/entity-cover, so the same thing shows the same banner on web and in the
 * app.
 *
 * It fills whatever frame it is given. Sizes are in `u`: 1% of the width of
 * the largest 16:9 box that fits, so a wide card strip and a full page keep
 * the same composition. Small frames drop the fine print. The
 * backdrops are bundled; the chrome object and the logo come from riftn.com's
 * brand kit and stay in the image cache.
 *
 * `variant`: "banner" (title), "day" (the date as headline, for tiles whose
 * title sits underneath), "scene" (the banner's art without words, for a
 * header or row that writes the name itself) or "art" (one big object, for a
 * tall page).
 *
 * A banner in a tall frame (a vertical live) turns into "art" by itself.
 */

import React, { useState } from "react";
import { Image as RNImage, Platform, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { COVER_HEROES, coverTitleSize, type DrawnCover } from "../../libs/cover-art";
import { GRAIN } from "../../theme/skins";
import { STAGE_BACKDROPS } from "../Stages/GeneratedStageCover";

const KIT = "https://riftn.com/brand-kit";
const LOGO = { uri: `${KIT}/brand/riftn-logo-white.png` };
const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const CHROME = ["#a4a4ab", "#ffffff", "#d8d8dd"] as const;
const SPARKLE = ["rgba(255,255,255,0)", "#ffffff", "rgba(255,255,255,0)"] as const;
const CORNERS: ViewStyle[] = [
  { left: 0, top: 0, borderLeftWidth: 1, borderTopWidth: 1 },
  { right: 0, top: 0, borderRightWidth: 1, borderTopWidth: 1 },
  { left: 0, bottom: 0, borderLeftWidth: 1, borderBottomWidth: 1 },
  { right: 0, bottom: 0, borderRightWidth: 1, borderBottomWidth: 1 },
];

export type CoverVariant = "banner" | "day" | "scene" | "art";

export interface GeneratedCoverProps {
  cover: DrawnCover;
  /** What this is, in the corner bracket of a big banner: "event", "shop"… */
  tag?: string;
  variant?: CoverVariant;
  style?: StyleProp<ViewStyle>;
}

/** The headline, filled with a left-to-right chrome sweep. */
function ChromeText({ text, size, lines }: { text: string; size: number; lines: number }) {
  const style = [styles.headline, { fontSize: size, lineHeight: size * 1.04, letterSpacing: size * -0.022 }];
  // No MaskedView on web (the screenshot preview); flat chrome.
  if (Platform.OS === "web") return <Text style={[style, { color: "#f0f0f3" }]} numberOfLines={lines}>{text}</Text>;
  return (
    <View>
      <Text style={[style, { opacity: 0 }]} numberOfLines={lines}>{text}</Text>
      <MaskedView style={StyleSheet.absoluteFill} maskElement={<Text style={style} numberOfLines={lines}>{text}</Text>}>
        <LinearGradient colors={CHROME} locations={[0, 0.66, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      </MaskedView>
    </View>
  );
}

const GeneratedCover: React.FC<GeneratedCoverProps> = ({ cover: m, tag, variant = "banner", style }) => {
  const { t } = useTranslation();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    const h = Math.round(e.nativeEvent.layout.height);
    if (w !== box.w || h !== box.h) setBox({ w, h });
  };

  const { w, h } = box;
  const art = variant === "art" || (variant === "banner" && h > w * 1.2);
  const banner = variant === "banner" && !art;
  const words = banner || variant === "day";
  const u = art ? w / 100 : Math.min(w / 100, (h * 16) / 900);
  const small = w <= 420 || h <= 200;
  const heroW = (art ? 96 : 47) * u;
  const heroH = heroW * COVER_HEROES[m.hero];
  const headline = (variant === "day" ? m.day : m.title).toUpperCase();
  const logoH = (small ? 5.4 : 4) * u;

  return (
    <View
      className="dark-surface"
      style={[styles.frame, style]}
      onLayout={onLayout}
      accessible={!!m.title}
      accessibilityRole="image"
      accessibilityLabel={m.title ? t("copy.99ca327a47b5", { defaultValue: "Cover graphic for {{value1}}", value1: m.title }) : undefined}
    >
      {w > 0 && h > 0 && (
        <>
          <Image source={STAGE_BACKDROPS[m.background]} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={["rgba(5,5,6,0.72)", "rgba(5,5,6,0.4)", "rgba(5,5,6,0.2)"]} locations={[0, 0.6, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          <Image
            source={{ uri: `${KIT}/icons/${m.hero}-480.webp` }}
            contentFit="contain"
            style={{
              position: "absolute",
              width: heroW,
              height: heroH,
              right: (art ? -14 : -5) * u,
              ...(art ? { top: h * 0.2 } : { bottom: -7 * u }),
              transform: [{ rotate: `${m.tilt}deg` }],
            }}
          />
          {m.sparkles.map((sp, i) => {
            const size = Math.max(6, sp.size * u);
            return (
              <View key={i} style={{ position: "absolute", left: sp.x * w - size / 2, top: sp.y * h - size / 2, width: size, height: size }}>
                <LinearGradient colors={SPARKLE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: "absolute", left: 0, right: 0, top: size / 2, height: 1 }} />
                <LinearGradient colors={SPARKLE} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: "absolute", top: 0, bottom: 0, left: size / 2, width: 1 }} />
              </View>
            );
          })}
          <RNImage source={GRAIN} resizeMode="repeat" style={[StyleSheet.absoluteFill, { opacity: 0.08 }]} />

          {words && (
            <View style={[styles.copy, { left: 5 * u, top: 4 * u, bottom: (banner ? 13 : 4) * u, width: banner ? w - 42 * u : w * 0.7, gap: 1.6 * u }]}>
              {banner && !!m.when && (
                <Text style={[styles.when, { fontSize: small ? Math.max(3.6 * u, 9) : 2.5 * u }]} numberOfLines={1}>{m.when.toUpperCase()}</Text>
              )}
              {!!headline && <ChromeText text={headline} size={(banner ? coverTitleSize(headline) : 17) * u} lines={banner ? 4 : 1} />}
              {banner && !small && m.facts.length > 0 && (
                <Text style={[styles.mono, { fontSize: 1.8 * u, color: "rgba(255,255,255,0.62)" }]} numberOfLines={1}>
                  {m.facts.map(([name, value], i) => (
                    <Text key={name}>{i > 0 ? " · " : ""}{name} = <Text style={styles.white}>{value}</Text></Text>
                  ))}
                </Text>
              )}
            </View>
          )}
          {banner && (
            <Image source={LOGO} contentFit="contain" contentPosition="left" style={{ position: "absolute", left: 5 * u, bottom: 4.6 * u, height: logoH, width: logoH * 6 }} />
          )}
          {banner && !small && (
            <>
              {!!tag && <View style={[styles.tag, { right: 4.2 * u, top: 4.2 * u, paddingHorizontal: 1.5 * u, paddingVertical: 0.9 * u }]}>
                {CORNERS.map((pos, i) => <View key={i} style={[styles.corner, { width: u, height: 0.8 * u }, pos]} />)}
                <Text style={[styles.mono, { fontSize: 1.6 * u, color: "rgba(255,255,255,0.55)" }]}>{"// type ="}</Text>
                <Text style={[styles.mono, styles.white, { fontSize: 1.6 * u }]}>{`"${tag.toLowerCase()}"`}</Text>
              </View>}
              <View pointerEvents="none" style={[styles.edge, { left: 1.4 * u, top: 1.4 * u, right: 1.4 * u, bottom: 1.4 * u, borderRadius: 1.8 * u }]} />
            </>
          )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { width: "100%", height: "100%", overflow: "hidden", backgroundColor: "#050506" },
  copy: { position: "absolute", justifyContent: "center" },
  headline: { color: "#000000", fontFamily: "Manrope_700Bold", fontWeight: "700", textAlign: "left" },
  when: { color: "rgba(255,255,255,0.86)", fontFamily: "Manrope_500Medium", fontWeight: "500" },
  mono: { fontFamily: MONO },
  white: { color: "#ffffff" },
  tag: { position: "absolute", backgroundColor: "rgba(5,5,6,0.8)" },
  corner: { position: "absolute", borderColor: "rgba(255,255,255,0.5)" },
  edge: { position: "absolute", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" },
});

export default React.memo(GeneratedCover);
