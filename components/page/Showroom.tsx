/**
 * The layout Stores, Ads and Careers share: one large picture with a single
 * button, then rows that slide sideways. Twin of riftn-web page-kit/Showroom.
 * Their title row is ScreenHeader with `appearance="plain"`.
 */
import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Image, type ImageProps } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useRouteBusy } from "../../context/RouteBusyContext";
import { useAppTheme } from "../../context/ThemeContext";
import { KeepDarkScope } from "../../libs/jsx/tone";
import type { CoverHero } from "../../libs/cover-art";
import { skeletonFill } from "../../libs/skeleton-fill";
import { themeScene } from "../../libs/theme-scene";
import { useMetaGrey } from "../../theme/metaGrey";
import { STAGE_BACKDROPS } from "../Stages/GeneratedStageCover";
import { useKitColors, ScenePane } from "./PageKit";
import { useSceneText } from "../../theme/sceneText";
import { FrostCard } from "../theme/CardFrost";

export const SHOW_GUTTER = 16;
export const SHOW_GAP = 12;
/** A product in a row, and a wider card (an ad, a company). */
export const SHOW_TILE = 158;
export const SHOW_TILE_WIDE = 250;

/** Room around a product card. */
const CARD_ROOM = 28;
const SLIDE_MS = 6000;
/** The words wait this long for a slow first picture, then come in without it. */
const PICTURE_WAIT_MS = 2500;
const heroHeight = (screen: number) => Math.round(Math.max(340, Math.min(430, screen * 0.55)));

export interface ShowSlide {
  id: string;
  picture?: ImageProps["source"];
  /** Artwork to draw in place of a picture. */
  cover?: React.ReactNode;
  content: React.ReactNode;
}

/** The large picture. With more than one slide it moves on by itself until touched. */
/** The banner before its picture: the same wash as in the page's own loading shape. */
const useBannerWash = () => {
  const { isLight, isMinimal, skin, accent } = useAppTheme();
  return skeletonFill({ isLight, isMinimal, skin, accent }, "panel");
};

/** `framed`: product photos, mostly on white, stand whole on a card on tablets instead of being cut by the wide picture. */
export function ShowHero({ slides, label, framed, onBroken }: { slides: ShowSlide[]; label: string; framed?: boolean; onBroken?: (id: string) => void }) {
  const c = useKitColors();
  const { width: screen, height: tall } = useWindowDimensions();
  const still = useReducedMotion();
  const focused = useIsFocused();
  const pager = useRef<ScrollView>(null);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  // Scroller and Immersive keep a margin around the picture, as on web.
  const inset = c.scroller || c.immersive ? SHOW_GAP : 0;
  const width = screen - inset * 2;
  const height = heroHeight(tall);
  const card = framed && width >= 700 ? height - CARD_ROOM * 2 : 0;
  const total = slides.length;
  const index = Math.min(at, total - 1);
  // The words come in with the first picture: one that turns out broken is
  // skipped (onBroken), and its name must not have been on screen by then.
  const [shown, setShown] = useState(!slides[0]?.picture);
  const wash = useBannerWash();
  // The page's own loading shape stays up until there is a picture to show:
  // it left first, and the top of the page stood empty until this faded in.
  useRouteBusy(!shown, PICTURE_WAIT_MS);
  const words = useSharedValue(shown ? 1 : 0);
  const wordsStyle = useAnimatedStyle(() => ({ opacity: words.value }));
  useEffect(() => {
    if (shown) {
      words.value = withTiming(1, { duration: 200 });
      return;
    }
    const id = setTimeout(() => setShown(true), PICTURE_WAIT_MS);
    return () => clearTimeout(id);
  }, [shown, words]);

  useEffect(() => {
    if (held || still || !focused || total < 2) return;
    const id = setTimeout(() => {
      const next = (index + 1) % total;
      pager.current?.scrollTo({ x: next * width, animated: true });
      setAt(next);
    }, SLIDE_MS);
    return () => clearTimeout(id);
  }, [held, still, focused, total, index, width]);

  return (
    <KeepDarkScope>
      <View accessibilityLabel={label} style={[styles.hero, { height, marginHorizontal: inset, borderRadius: inset }, shown ? null : { backgroundColor: wash }]}>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          scrollEnabled={total > 1}
          showsHorizontalScrollIndicator={false}
          onScrollBeginDrag={() => setHeld(true)}
          onMomentumScrollEnd={(event) => setAt(Math.round(event.nativeEvent.contentOffset.x / width))}
        >
          {slides.map((slide, spot) => (
            <View key={slide.id} style={{ width, height }}>
              {slide.cover ? <View style={StyleSheet.absoluteFill}>{slide.cover}</View> : null}
              {slide.picture ? (
                <Image source={slide.picture} style={StyleSheet.absoluteFill} blurRadius={card ? 40 : 0} contentFit="cover" contentPosition={{ left: "50%", top: "35%" }} transition={200} onLoad={spot ? undefined : () => setShown(true)} onError={() => onBroken?.(slide.id)} />
              ) : null}
              <Animated.View needsOffscreenAlphaCompositing pointerEvents={shown ? "box-none" : "none"} style={[StyleSheet.absoluteFill, wordsStyle]}>
                {card ? (
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.6)" }]}>
                    <Image source={slide.picture} style={[styles.card, { width: card, height: card }]} contentFit="cover" />
                  </View>
                ) : (
                  <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)", "rgba(0,0,0,0.86)"]} locations={[0.3, 0.62, 1]} style={StyleSheet.absoluteFill} />
                )}
                <View style={[styles.words, card ? { right: card + CARD_ROOM + SHOW_GUTTER } : null]}>{slide.content}</View>
              </Animated.View>
            </View>
          ))}
        </ScrollView>
        {total > 1 && shown ? (
          <View pointerEvents="none" style={[styles.dots, card ? { right: CARD_ROOM, bottom: (CARD_ROOM - 6) / 2 } : null]}>
            {slides.map((slide, spot) => <View key={slide.id} style={[styles.dot, spot === index && styles.dotOn]} />)}
          </View>
        ) : null}
      </View>
    </KeepDarkScope>
  );
}

export function ShowHeroTitle({ children }: { children: React.ReactNode }) {
  return <Text accessibilityRole="header" numberOfLines={3} style={styles.heroTitle}>{children}</Text>;
}

export function ShowHeroText({ children, lines }: { children: React.ReactNode; lines?: number }) {
  return <Text numberOfLines={lines} style={styles.heroText}>{children}</Text>;
}

/** The picture is dark in every theme, so its button is always the bright one. */
export function ShowHeroButton({ label, icon, quiet, onPress }: { label: string; icon?: React.ReactNode; quiet?: boolean; onPress: () => void }) {
  const { theme } = useAppTheme();
  const c = useKitColors();
  const hazy = theme === "hazy" && !quiet;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ marginTop: 6, opacity: pressed ? 0.85 : 1 })}>
      <View style={[styles.heroButton, { borderRadius: c.scroller ? 22 : c.isMinimal ? 0 : 10 }, quiet && styles.heroButtonQuiet]}>
        {hazy ? <LinearGradient pointerEvents="none" colors={["#a391fc", "#f39bff"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} /> : null}
        {icon ?? null}
        <Text style={[styles.heroButtonLabel, hazy && { color: "#160c2b" }, quiet && { color: "#FFFFFF" }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** Nothing here yet: a brand object in front of a backdrop lit in the theme's own colour. */
export function ShowEmpty({ object, title, body, action, small }: { object: CoverHero; title: string; body?: string; action?: React.ReactNode; small?: boolean }) {
  const { themeChoice } = useAppTheme();
  const c = useKitColors();
  const { height: tall } = useWindowDimensions();
  const inset = c.scroller || c.immersive ? SHOW_GAP : 0;
  const scene = themeScene(themeChoice);
  const wash = useBannerWash();
  // The backdrop and the object come in as one, behind words that don't wait for them.
  const [left, setLeft] = useState(2);
  const ready = left <= 0;
  const arrived = () => setLeft((n) => n - 1);
  const seen = useSharedValue(0);
  const seenStyle = useAnimatedStyle(() => ({ opacity: seen.value }));
  useEffect(() => {
    if (ready) {
      seen.value = withTiming(1, { duration: 240 });
      return;
    }
    const id = setTimeout(() => setLeft(0), PICTURE_WAIT_MS);
    return () => clearTimeout(id);
  }, [ready, seen]);
  return (
    <KeepDarkScope>
      <View style={[styles.hero, { height: small ? 340 : heroHeight(tall), marginHorizontal: inset, borderRadius: inset, backgroundColor: wash }]}>
        <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" style={[StyleSheet.absoluteFill, seenStyle]}>
          <ShowArtwork art={scene.art} tint={scene.tint} onReady={arrived} />
          <Image source={{ uri: `https://riftn.com/brand-kit/icons/${object}-480.webp` }} style={styles.object} contentFit="contain" onLoad={arrived} onError={arrived} />
        </Animated.View>
        <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)", "rgba(0,0,0,0.86)"]} locations={[0.3, 0.62, 1]} style={StyleSheet.absoluteFill} />
        <View pointerEvents="box-none" style={styles.words}>
          <Text accessibilityRole="header" numberOfLines={3} style={[styles.heroTitle, small && { fontSize: 26, lineHeight: 30, letterSpacing: -0.8 }]}>{title}</Text>
          {body ? <ShowHeroText>{body}</ShowHeroText> : null}
          {action ?? null}
        </View>
      </View>
    </KeepDarkScope>
  );
}

/** Holds the large picture's space while it loads, so the page below stays put. */
export function ShowHeroWait() {
  const c = useKitColors();
  const wash = useBannerWash();
  const { height: tall } = useWindowDimensions();
  const inset = c.scroller || c.immersive ? SHOW_GAP : 0;
  return <View testID="show-hero-wait" style={{ height: heroHeight(tall), marginHorizontal: inset, borderRadius: inset, backgroundColor: wash }} />;
}

/** The smoky brand artwork, in a colour of its own when given one. */
export function ShowArtwork({ art, tint, onReady }: { art: string; tint?: string; onReady?: () => void }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: tint ?? "#0b0b0d" }]}>
      <Image source={STAGE_BACKDROPS[`bg-${art}`]} style={[StyleSheet.absoluteFill, tint ? { opacity: 0.4 } : null]} contentFit="cover" onLoad={onReady} onError={onReady} />
    </View>
  );
}

export function ShowHeading({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text accessibilityRole="header" numberOfLines={1} style={[styles.heading, useSceneText(), style]}>{children}</Text>;
}

/** A heading and a row that slides sideways, right across the screen. */
export function ShowShelf({ title, onAll, children }: { title: string; onAll?: () => void; children: React.ReactNode }) {
  const { t } = useTranslation();
  const grey = useMetaGrey();
  return (
    <View>
      <View style={styles.headingRow}>
        <ShowHeading style={{ flexShrink: 1 }}>{title}</ShowHeading>
        {onAll ? (
          <Pressable onPress={onAll} hitSlop={14} accessibilityRole="link" accessibilityLabel={`${t("show.seeAll")}, ${title}`}>
            <Text style={[styles.all, { color: grey }]}>{t("show.seeAll")}</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>{children}</ScrollView>
    </View>
  );
}

/** One line of words with a button at its end. */
export function ShowLine({ children, action }: { children: React.ReactNode; action: React.ReactNode }) {
  const { hairline, flat, cardMaterial } = useKitColors();
  const onScene = !flat && !!cardMaterial;
  return (
    <ScenePane edge style={[styles.line, { borderBottomColor: hairline }]}>
      <View style={{ flex: 1, paddingLeft: onScene ? 12 : 0 }}>{children}</View>
      {onScene ? <View style={{ paddingRight: 12 }}>{action}</View> : action}
    </ScenePane>
  );
}

/** A picture with its words under it: no box, except over a painted scene, where the words need a surface. */
export function ShowTile({ label, width, wide, art, onPress, onLongPress, children }: {
  label: string;
  width: number;
  wide?: boolean;
  art: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  children: React.ReactNode;
}) {
  const c = useKitColors();
  const pane = c.flat ? undefined : c.cardMaterial;
  const frame: ViewStyle = { width: "100%", aspectRatio: wide ? 1.6 : 1, borderRadius: c.isMinimal || pane ? 0 : 12, overflow: "hidden", backgroundColor: c.chipBg };
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width, opacity: pressed ? 0.85 : 1 })}>
      <FrostCard style={pane && [pane, styles.tilePane]}>
        <View style={frame}>{art}</View>
        <View style={[styles.tileWords, pane && styles.paneWords]}>{children}</View>
      </FrostCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: "hidden", backgroundColor: "#16181d" },
  words: { position: "absolute", left: SHOW_GUTTER, right: SHOW_GUTTER, bottom: 24, alignItems: "flex-start", gap: 8 },
  object: { position: "absolute", top: "6%", alignSelf: "center", width: "46%", height: "42%", transform: [{ rotate: "-8deg" }] },
  heroTitle: { color: "#FFFFFF", fontSize: 34, lineHeight: 38, fontWeight: "800", letterSpacing: -1.1 },
  heroText: { color: "rgba(255,255,255,0.92)", fontSize: 14, lineHeight: 20 },
  heroButton: { minHeight: 44, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, overflow: "hidden", backgroundColor: "#FFFFFF" },
  heroButtonQuiet: { backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)" },
  heroButtonLabel: { color: "#111114", fontSize: 14, fontWeight: "600" },
  card: { position: "absolute", right: CARD_ROOM, top: CARD_ROOM, borderRadius: 12 },
  dots: { position: "absolute", right: SHOW_GUTTER, bottom: 16, flexDirection: "row", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.5)" },
  dotOn: { width: 20, backgroundColor: "#FFFFFF" },
  heading: { color: "#FFFFFF", fontSize: 17, lineHeight: 22, fontWeight: "700", letterSpacing: -0.3 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: SHOW_GUTTER, marginBottom: 10 },
  all: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  shelf: { gap: SHOW_GAP, paddingHorizontal: SHOW_GUTTER },
  line: { flexDirection: "row", alignItems: "center", gap: 16, marginHorizontal: SHOW_GUTTER, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  tileWords: { paddingTop: 9, gap: 1 },
  tilePane: { borderRadius: 12, overflow: "hidden" },
  paneWords: { paddingHorizontal: 10, paddingBottom: 10 },
});
