import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { ROW_HEIGHT, footGap } from "./CardFoot";
import { colors, tagFills, tagWord, type ActivityKind } from "./activity";

/** How far above the bottom of the foot row the words end. */
export const WORDS_OVER_FOOT = ROW_HEIGHT + 20;
export const WORD_GAP = 10;
export const TAG_HEIGHT = 22;

// hsla, not hex: System Light flips neutral hex colours.
const BLACK = "hsla(0,0%,0%,1)";
const WHITE = "hsla(0,0%,100%,1)";
type Fade = [readonly [string, string, ...string[]], readonly [number, number, ...number[]]];
const FADES: Record<"picture" | "soft" | "whole" | "stage", Fade> = {
  picture: [["rgba(0,0,0,0)", "rgba(0,0,0,0.72)", "rgba(0,0,0,1)", "rgba(0,0,0,1)"], [0.02, 0.37, 0.59, 1]],
  /** A Story of its own: the picture stays in sight behind its words. */
  soft: [["rgba(0,0,0,0)", "rgba(0,0,0,0.72)", "rgba(0,0,0,1)", "rgba(0,0,0,1)"], [0.21, 0.56, 0.84, 1]],
  whole: [["rgba(0,0,0,0)", "rgba(0,0,0,0.82)", "rgba(0,0,0,1)", "rgba(0,0,0,1)"], [0.31, 0.46, 0.56, 1]],
  stage: [["rgba(0,0,0,0)", "rgba(0,0,0,1)", "rgba(0,0,0,1)"], [0.18, 0.5, 1]],
};

/** The picture melts into its own dark colour at the foot, so the words on it always read. */
export function CardMelt({ src, kind, fade = "picture" }: { src?: string | null; kind: ActivityKind; fade?: keyof typeof FADES }) {
  const [stops, locations] = FADES[fade];
  return (
    <MaskedView pointerEvents="none" style={styles.melt} maskElement={<LinearGradient colors={stops} locations={locations} style={StyleSheet.absoluteFill} />}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: BLACK }]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors[kind][1], opacity: 0.4 }]} />
      {src ? (
        <>
          <Image source={{ uri: src }} style={styles.meltPicture} contentFit="cover" blurRadius={40} />
          <View style={[StyleSheet.absoluteFill, styles.meltShade]} />
        </>
      ) : null}
    </MaskedView>
  );
}

export function CardTag({ kind, small = false }: { kind: ActivityKind; /** Beside a name. */ small?: boolean }) {
  const { t } = useTranslation();
  const [fill, ink] = tagFills[kind];
  return (
    <View style={[styles.tag, small && styles.tagSmall, { backgroundColor: fill }]}>
      <Text style={[styles.tagText, small && styles.tagTextSmall, { color: ink }]} numberOfLines={1}>{tagWord(kind, t)}</Text>
    </View>
  );
}

/**
 * The words of a preview card, in one place on every kind: the word tag, a big
 * title and one line of facts, just above the foot. Same as web CardWords.tsx.
 */
export function CardWords({ kind, title, size, line, faces, tag, lift = 0, children }: {
  kind: ActivityKind;
  title?: React.ReactNode;
  size?: "medium" | "text";
  line?: string | null;
  /** Small pictures in front of the facts. */
  faces?: (string | null | undefined)[];
  /** In place of the word tag; null for none. */
  tag?: React.ReactNode;
  /** Room for the quick reactions, where the foot has them. */
  lift?: number;
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [broken, setBroken] = useState<string[]>([]);
  const pictures = (faces ?? []).filter((src): src is string => !!src && !broken.includes(src));
  return (
    <View style={[styles.words, { bottom: footGap(insets.bottom) + WORDS_OVER_FOOT + lift }]} pointerEvents="box-none">
      {children}
      {tag === null ? null : <View pointerEvents="none">{tag ?? <CardTag kind={kind} />}</View>}
      {typeof title === "string"
        ? title ? <View pointerEvents="none"><Text style={[styles.title, size === "medium" && styles.titleMedium, size === "text" && styles.titleText]} numberOfLines={size === "text" ? 6 : 3}>{title}</Text></View> : null
        : title}
      {line ? (
        <View style={styles.line} pointerEvents="none">
          {pictures.length ? (
            <View style={styles.faces}>
              {pictures.map(src => <Image key={src} source={{ uri: src }} style={styles.face} contentFit="cover" onError={() => setBroken(gone => [...gone, src])} />)}
            </View>
          ) : null}
          <Text style={styles.lineText} numberOfLines={2}>{line}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Someone's own words as the title: the longer they are, the smaller. Same steps as web. */
export function captionSize(text: string) {
  return text.length <= 40 ? styles.title : text.length <= 90 ? [styles.title, styles.titleMedium] : [styles.title, styles.titleLong];
}

const styles = StyleSheet.create({
  melt: { position: "absolute", left: 0, right: 0, bottom: 0, height: "63%", overflow: "hidden" },
  // As wide and tall as the page and a bit more, so its colours sit where the picture has them.
  meltPicture: { position: "absolute", left: "-15%", width: "130%", bottom: "-24%", height: "206%" },
  meltShade: { backgroundColor: "rgba(0,0,0,0.66)" },
  words: { position: "absolute", left: 16, right: 16, alignItems: "flex-start", gap: WORD_GAP },
  tag: { height: TAG_HEIGHT, paddingHorizontal: 9, borderRadius: TAG_HEIGHT / 2, justifyContent: "center" },
  tagText: { fontSize: 12, lineHeight: 16, fontWeight: "800", includeFontPadding: false },
  tagSmall: { height: 16, paddingHorizontal: 6, borderRadius: 8 },
  tagTextSmall: { fontSize: 10, lineHeight: 13 },
  title: { color: WHITE, fontSize: 32, lineHeight: 37, fontWeight: "800", letterSpacing: -0.6 },
  titleMedium: { fontSize: 27, lineHeight: 32 },
  titleText: { fontSize: 29, lineHeight: 34 },
  titleLong: { fontSize: 18, lineHeight: 24, fontWeight: "700", letterSpacing: 0 },
  line: { minHeight: 24, flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%" },
  lineText: { flexShrink: 1, color: "rgba(255,255,255,0.9)", fontSize: 14, lineHeight: 19, fontWeight: "600", fontVariant: ["tabular-nums"] },
  faces: { flexDirection: "row", gap: 4 },
  face: { width: 24, height: 24, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.2)" },
});
