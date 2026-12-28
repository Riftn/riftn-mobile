import React, { useEffect } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import {
  SHEET_GLASS_FILL,
  SHEET_GLASS_FILL_BLURRED,
  SHEET_GLASS_FILL_UNBLURRED,
} from "../../theme/sheetGlass";
import { useAppTheme } from "../../context/ThemeContext";
import { MOTION } from "../../theme/motion";
import { useDrawerBlurSource } from "./FrostedBackdrop";
import { KeepDarkScope, toneColor } from "../../libs/jsx/tone";

/**
 * Android draws the page's blur a few frames after the drawer has set off, so
 * the thin wash slid up over sharp words. The drawer travels solid and turns to
 * glass once it stands still.
 */
function TravelBase() {
  const cover = useSharedValue(1);
  useEffect(() => {
    cover.value = withDelay(MOTION.open, withTiming(0, { duration: MOTION.open }));
  }, [cover]);
  const style = useAnimatedStyle(() => ({ opacity: cover.value }));
  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#0C0C0E" }, style]} />;
}

/**
 * The liquid glass layers behind a drawer's content, as on web: the page
 * behind blurred, a dark wash over it, and a faint white sheen running down
 * from the top edge. iOS blurs whatever is behind the sheet. Android blurs the
 * focused feed (Home, post page) through expo-blur's BlurTargetView, the same
 * source the floating nav pills sample; with no feed to sample it falls back
 * to a near-solid wash so text never sits on a see-through panel.
 *
 * `backdropBlurred`: the sheet's backdrop (SheetBackdrop) already blurs the
 * whole screen under the panel, so the panel keeps the blurred wash and skips
 * its own BlurView: one blur per open sheet, not two sampling the same page.
 */
function GlassLayers({ blur = true, backdropBlurred = false }: LayerProps) {
  const source = useDrawerBlurSource();
  const ios = Platform.OS === "ios";
  const own = blur && !backdropBlurred;
  const android = own && !ios && !!source;
  const fill = backdropBlurred || (ios && blur) || android ? SHEET_GLASS_FILL_BLURRED : SHEET_GLASS_FILL_UNBLURRED;
  return (
    <>
      {ios && own ? <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /> : null}
      {backdropBlurred && !ios ? <TravelBase /> : null}
      {android ? (
        <>
          {/* The blur can land a frame after the sheet appears; keep the dark
              base under it so the first frame is never see-through. */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#0C0C0E" }]} />
          <BlurView
            blurTarget={source}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={40}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        </>
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
      <LinearGradient
        colors={["rgba(255,255,255,0.07)", "rgba(255,255,255,0)"]}
        locations={[0, 0.35]}
        style={StyleSheet.absoluteFill}
      />
    </>
  );
}

/**
 * System Light's drawer frost, as web's pale glass: the same blur sources as
 * the dark glass under a pale wash. Written in light colours and kept out of
 * the colour pass, which would turn a dark wash grey. The wash is heavy (90%)
 * so post text under the sheet never ghosts through behind its labels.
 */
function LightGlassLayers({ blur = true, backdropBlurred = false }: LayerProps) {
  const source = useDrawerBlurSource();
  const ios = Platform.OS === "ios";
  const own = blur && !backdropBlurred;
  const android = own && !ios && !!source;
  const ownBlur = (ios && own) || android;
  // On Android the backdrop's blur cannot sample a playing video (the Shorts
  // viewer, a post's player), so a sheet leaning on it showed the caption
  // under it through the 90% wash. Only a blur this panel draws, or iOS's
  // backdrop blur, earns the lighter wash.
  const blurred = ownBlur || (ios && backdropBlurred);
  return (
    <KeepDarkScope>
      {android ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "#F4F4F7" }]} /> : null}
      {ownBlur ? (
        <BlurView
          {...(android ? { blurTarget: source, blurMethod: "dimezisBlurViewSdk31Plus" as const } : null)}
          intensity={50}
          tint="light"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: blurred ? "rgba(244,244,247,0.9)" : "rgba(244,244,247,0.97)" }]} />
    </KeepDarkScope>
  );
}

type LayerProps = { blur?: boolean; backdropBlurred?: boolean };

/** The panel it sits in must have a transparent background of its own. */
export default function SheetGlass({ blur = true, backdropBlurred = false, everyTheme = false }: LayerProps & {
  /** Glass in the themes whose drawers are otherwise solid, pale where the theme is light. */
  everyTheme?: boolean;
}) {
  const { theme, colors, isLight, skin } = useAppTheme();
  // Over scenery every drawer wears the theme's glass, a player's or a live's too.
  if (skin && !everyTheme) {
    const ThemeSurface = require("./ThemeSurface").default;
    return <ThemeSurface />;
  }
  if (everyTheme && isLight) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <LightGlassLayers blur={blur} backdropBlurred={backdropBlurred} />
      </View>
    );
  }
  if (theme === "immersive" && blur && !everyTheme) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }]} />;
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <GlassLayers blur={blur} backdropBlurred={backdropBlurred} />
    </View>
  );
}

/** SHEET_GLASS_FILL as System Light's tone pass hands it over: the pass rewrites
 * the style on every element, this one included, so the plain value never
 * arrives and every sheet fell back to an 80% white veil over the post. */
const SHEET_GLASS_FILL_TONED = toneColor(SHEET_GLASS_FILL, true);

/**
 * Drop-in for a drawer's own absolute-fill background view. Where that view
 * is painted SHEET_GLASS_FILL it becomes liquid glass in the default dark
 * theme and pale frost in System Light, and the theme's own drawer material on
 * the scenery themes, as every other drawer there. Minimal keeps the view
 * exactly as styled (the colour pass repaints the fill for it).
 * `allThemes` keeps the glass under every theme.
 * `blur={false}` for a sheet drawn inside the feed itself (inline Shorts);
 * `backdropBlurred` when its SheetBackdrop already blurs the page.
 */
export function SheetGlassFill({ style, blur = true, backdropBlurred = false, allThemes = false }: { style: StyleProp<ViewStyle>; allThemes?: boolean } & LayerProps) {
  const { skin, isMinimal, isLight, theme, colors } = useAppTheme();
  const fill = StyleSheet.flatten(style)?.backgroundColor;
  // allThemes: glass under the canvas themes and Minimal too (the bell
  // drawer), dark or pale by the theme's tone.
  const glass = (allThemes || (!skin && !isMinimal)) && (fill === SHEET_GLASS_FILL || fill === SHEET_GLASS_FILL_TONED || allThemes);
  // The scenery themes' other drawers wear the theme's colour: near black,
  // these looked like they came from another theme.
  if (skin && (skin.pillTint || !allThemes)) {
    const ThemeSurface = require("./ThemeSurface").default;
    return <View pointerEvents="none" style={[style, styles.clear]}><ThemeSurface /></View>;
  }
  if (!glass) return <View pointerEvents="none" style={style} />;
  if (theme === "immersive" && blur) {
    return <View pointerEvents="none" style={[style, { backgroundColor: colors.card }]} />;
  }
  return (
    <View pointerEvents="none" style={[style, styles.clear]}>
      {isLight
        ? <LightGlassLayers blur={blur} backdropBlurred={backdropBlurred} />
        : <GlassLayers blur={blur} backdropBlurred={backdropBlurred} />}
    </View>
  );
}

/** True where drawers take liquid glass: the default dark theme. */
export function useDrawerGlass(): boolean {
  const { skin, isMinimal, isLight } = useAppTheme();
  return !skin && !isMinimal && !isLight;
}

/** Spread onto a drawer panel that draws <SheetGlass /> as its first child. */
export const GLASS_PANEL_CLEAR: ViewStyle = { backgroundColor: "transparent", overflow: "hidden" };

/**
 * A drawer's background in any theme: liquid glass in the default dark theme,
 * the theme's own sheet material under the canvas themes, Minimal and Light.
 */
export function DrawerSurface({ backdropBlurred = false, blur = true }: LayerProps) {
  if (useDrawerGlass()) return <SheetGlass blur={blur} backdropBlurred={backdropBlurred} />;
  // Required here, as GlassModal does, so the glass alone stays light to load.
  const ThemeSurface = require("./ThemeSurface").default;
  return <ThemeSurface />;
}

const styles = StyleSheet.create({
  clear: { backgroundColor: "transparent", overflow: "hidden" },
});
