import { useTranslation as _useCopy } from 'react-i18next';
import { withAlpha } from "../ui/glow";
import React, { memo, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import Reanimated, { Easing, ReduceMotion, cancelAnimation, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import { Gesture, GestureDetector, TextInput as GestureTextInput } from "react-native-gesture-handler";
import { BlurView } from "expo-blur";
import Icon, { type IconName } from "../ui/Icon";
import { androidFrostSupported, useFrostedSource } from "../ui/FrostedBackdrop";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { useAppTheme } from "../../context/ThemeContext";
import { feedSearchTabFor, homeFeedOrder, type FeedSearchTab } from "../../libs/feed-search";
import { storage } from "../../libs/storage";
import { SNAP_SPRING } from "../../theme/motion";

/**
 * The feed search on the colour themes (everything but System and Minimal),
 * as on web's FeedSearchLens. The lit tab's glass drops out of the pill and
 * lands as a round search lens above the keyboard, with the feed blurred
 * behind it. Once there are words it floats up and docks under the pill, and
 * the results grid shows below it.
 *
 *   [feed icon] [filters] [search box .........] [↑]
 *
 * Closing: the ↑ button, dragging the lens up, tapping the blur, or tapping
 * the lit tab again. The feed icon opens a row of the other feeds.
 */

const ICONS: Record<FeedSearchTab, IconName> = { home: "House", shorts: "Shorts", images: "Image", videos: "Video", text: "Quote", music: "Mic" };
const LABELS: Record<FeedSearchTab, string> = { home: "Home", shorts: "Shorts", images: "Images", videos: "Videos", text: "Text", music: "Music" };
export const LENS_HEIGHT = 52;
/** Room the results keep free under the docked lens. */
export const LENS_DOCK_SPACE = LENS_HEIGHT + 20;
const DROP = { damping: 26, stiffness: 190, mass: 0.9 };
const DRAG_CLOSE = 70;
/** A quick flick up closes too, even when it travels less than DRAG_CLOSE. */
const FLICK_CLOSE = 700;

/**
 * How tall the keyboard was last time. The lens goes straight to the spot above
 * it: it used to drop to the middle of the screen, where the keyboard then
 * covered it, so Android pushed the whole page up and the lens jumped back.
 */
const KEYBOARD_KEY = "keyboard-height";
let keyboardSeen = storage.getNumber(KEYBOARD_KEY) ?? 0;
/** Before the first keyboard: a guess that is never too low on Android, where the page would be pushed up. */
const keyboardGuess = (height: number) => Platform.OS === "android" ? Math.min(height * 0.54, 430) : height * 0.44;

interface FeedSearchLensProps {
  tab: FeedSearchTab;
  query: string;
  onChangeQuery: (q: string) => void;
  onClose: () => void;
  onPickFeed: (tab: FeedSearchTab) => void;
  onFilterPress: () => void;
  filterActive: boolean;
  /** Bottom of the feed pill (screen y): where the lens docks. */
  dockY: number;
  /** The lit tab's centre (screen coords): where the lens drops from. */
  fromX: number;
  fromY: number;
  /** The theme's colour, for the rim glow. */
  accent: string;
  /** A search is on its way: a lit arc runs slowly round the rim. */
  loading?: boolean;
}

const AnimatedRect = Reanimated.createAnimatedComponent(Rect);

/** The lit arc that runs round the rim while results load, as on web. */
const RimSpinner: React.FC<{ width: number; color: string; loading: boolean }> = ({ width, color, loading }) => {
  // Centred on the 1.5px border: the rect runs along the border's middle.
  const w = width - 1.5;
  const h = LENS_HEIGHT - 1.5;
  const perimeter = 2 * (w - h) + Math.PI * h;
  const arc = perimeter * 0.22;
  const run = useSharedValue(0);
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(loading ? 1 : 0, { duration: 240 });
    if (loading) {
      run.value = 0;
      run.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false);
    } else {
      cancelAnimation(run);
    }
  }, [loading, run, shown]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: -run.value * perimeter }));
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  if (width <= 0) return null;
  return (
    <Reanimated.View pointerEvents="none" style={[styles.spinner, { width: w + 4, height: h + 4 }, fade]}>
      <Svg width={w + 4} height={h + 4}>
        <AnimatedRect
          x={2} y={2} width={w} height={h} rx={h / 2} ry={h / 2}
          fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round"
          strokeDasharray={[arc, perimeter - arc]}
          animatedProps={props}
        />
      </Svg>
    </Reanimated.View>
  );
};

const FeedSearchLens: React.FC<FeedSearchLensProps> = ({
  tab, query, onChangeQuery, onClose, onPickFeed, onFilterPress, filterActive, dockY, fromX, fromY, accent, loading = false,
}) => {
  const [rimWidth, setRimWidth] = useState(0);
  const { t: _copy } = _useCopy();
  const { shorts: shortsEnabled } = useAppPrefs();
  const { theme, skin } = useAppTheme();
  const order = homeFeedOrder(theme === "immersive" && !skin, shortsEnabled);
  const { width, height } = useWindowDimensions();
  const inputRef = useRef<TextInput>(null);
  const [keyboard, setKeyboard] = useState(0);
  const [picking, setPicking] = useState(false);
  const docked = query.trim().length > 0;
  const blurSource = useFrostedSource();

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => {
      const tall = e.endCoordinates.height;
      if (tall !== keyboardSeen) storage.set(KEYBOARD_KEY, tall);
      keyboardSeen = tall;
      setKeyboard(tall);
    });
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Resting spot: just above the keyboard, here or on its way, never above the pill.
  const keys = keyboard || keyboardSeen || keyboardGuess(height);
  const restY = Math.max(dockY + 24, Math.min(height - keys - LENS_HEIGHT - 64, height * 0.45));
  const targetY = docked ? dockY + 10 : restY;

  const open = useSharedValue(0);
  const top = useSharedValue(fromY - LENS_HEIGHT / 2);
  const drag = useSharedValue(0);
  const closing = useRef(false);

  useEffect(() => {
    open.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    const id = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!closing.current) top.value = withSpring(targetY, DROP);
  }, [targetY, top]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    setPicking(false);
    inputRef.current?.blur();
    top.value = top.value + drag.value;
    drag.value = 0;
    top.value = withTiming(fromY - LENS_HEIGHT / 2, { duration: 230, easing: Easing.in(Easing.quad) });
    open.value = withTiming(0, { duration: 230, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(onClose)(); });
  };

  // Drag up closes from anywhere: the whole lens (its text box and buttons
  // too, not just the thin rim between them) and the blurred feed behind it.
  // Before, the pan only won when the finger landed on the rim's few spare
  // pixels, so dragging the bar itself did nothing.
  const dragUp = () =>
    Gesture.Pan()
      .activeOffsetY([-10, 10])
      .failOffsetX([-24, 24])
      .shouldCancelWhenOutside(false)
      .onUpdate((e) => { drag.value = Math.min(0, e.translationY); })
      .onEnd((e) => {
        if (e.translationY < -DRAG_CLOSE || (e.translationY < -16 && e.velocityY < -FLICK_CLOSE)) {
          runOnJS(close)();
        } else {
          drag.value = withSpring(0, SNAP_SPRING);
        }
      });
  const lensPan = dragUp();
  const blurPan = dragUp();

  const lensStyle = useAnimatedStyle(() => ({
    top: top.value + drag.value,
    opacity: Math.min(1, open.value * 1.6),
    transform: [
      { translateX: (fromX - width / 2) * (1 - open.value) },
      { scale: 0.18 + 0.82 * open.value },
    ],
  }));
  const blurStyle = useAnimatedStyle(() => ({ opacity: open.value }));

  const placeholder = {
    home: _copy("copy.57e2faa5ec63", { defaultValue: "Search Riftn" }),
    shorts: _copy("copy.e8756c6865a5", { defaultValue: "Search shorts" }),
    images: _copy("copy.9e13d826baaf", { defaultValue: "Search images" }),
    videos: _copy("copy.c7661da99c41", { defaultValue: "Search videos" }),
    text: _copy("textFeed.searchPlaceholder"),
    music: _copy("copy.cbf6f228327c", { defaultValue: "Search music" }),
  }[tab];

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {!docked ? (
        <GestureDetector gesture={blurPan}>
        <Reanimated.View style={[StyleSheet.absoluteFill, { top: dockY }, blurStyle]}>
          {Platform.OS === "ios" || (androidFrostSupported && blurSource) ? (
            <BlurView
              blurTarget={Platform.OS === "android" ? blurSource : undefined}
              blurMethod="dimezisBlurViewSdk31Plus"
              intensity={40}
              tint="dark"
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "ios" || blurSource ? "rgba(0,0,0,0.28)" : "rgba(0,0,0,0.62)" }]}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={_copy("copy.55656b5e434f", { defaultValue: "Close search" })}
          />
        </Reanimated.View>
        </GestureDetector>
      ) : null}

      <Reanimated.View style={[styles.lensHost, lensStyle]} pointerEvents="box-none">
        <GestureDetector gesture={lensPan}>
          <View
            style={[
              styles.rim,
              // Web: a 22px glow in the tab colour and a soft drop shadow.
              // boxShadow draws on Android too; elevation drew a grey ring there.
              { borderColor: accent, boxShadow: `0px 0px 22px ${withAlpha(accent, 0.35)}, 0px 10px 30px rgba(0,0,0,0.45)` },
            ]}
            onLayout={(e) => setRimWidth(e.nativeEvent.layout.width)}
          >
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.halo, { borderColor: accent }]} />
            <RimSpinner width={rimWidth} color={accent} loading={loading && docked} />
            <Pressable
              onPress={() => setPicking((v) => !v)}
              style={styles.round}
              accessibilityRole="button"
              accessibilityLabel={_copy("copy.1aa9d734f2ee", { defaultValue: "Choose what to search" })}
              accessibilityState={{ expanded: picking }}
            >
              <Icon name={ICONS[tab]} size={16} color="#FFFFFF" strokeWidth={2} />
            </Pressable>
            <Pressable
              onPress={onFilterPress}
              style={[styles.slot, filterActive ? styles.round : null]}
              accessibilityRole="button"
              accessibilityLabel={_copy("copy.57702fa51a5e", { defaultValue: "Feed filters" })}
              accessibilityState={{ expanded: filterActive }}
            >
              <Icon name="Settings2" size={16 * 1.18} color={filterActive ? "#FFFFFF" : "#A1A1AA"} strokeWidth={filterActive ? 2 : 1.8} />
            </Pressable>
            <GestureTextInput
              ref={inputRef as unknown as React.Ref<any>}
              value={query}
              onChangeText={onChangeQuery}
              placeholder={placeholder}
              placeholderTextColor="#A1A1AA"
              accessibilityLabel={placeholder}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
              onSubmitEditing={() => inputRef.current?.blur()}
              style={styles.input}
            />
            <Pressable
              onPress={close}
              style={styles.slot}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={_copy("copy.55656b5e434f", { defaultValue: "Close search" })}
            >
              <Icon name="ArrowUp" size={18} color="#D4D4D8" strokeWidth={1.9} />
            </Pressable>
          </View>
        </GestureDetector>
        {picking ? (
          <View style={styles.picker}>
            {order.map(feedSearchTabFor).filter((v): v is FeedSearchTab => !!v).map((v) => (
              <Pressable
                key={v}
                onPress={() => { setPicking(false); onPickFeed(v); }}
                style={[styles.pick, v === tab ? styles.round : null]}
                accessibilityRole="button"
                accessibilityLabel={LABELS[v]}
                accessibilityState={{ selected: v === tab }}
              >
                <Icon name={ICONS[v]} size={16} color={v === tab ? "#FFFFFF" : "#A1A1AA"} strokeWidth={2} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </Reanimated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  lensHost: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  rim: {
    width: "100%",
    maxWidth: 560,
    height: LENS_HEIGHT,
    borderRadius: LENS_HEIGHT / 2,
    borderWidth: 1.5,
    backgroundColor: "rgba(14,14,18,0.86)",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    gap: 4,
  },
  spinner: { position: "absolute", left: -2.75, top: -2.75 },
  halo: { margin: -5, borderRadius: LENS_HEIGHT / 2 + 5, borderWidth: 4, opacity: 0.16 },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.32)",
  },
  slot: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minWidth: 0, height: 40, fontSize: 15, color: "#FFFFFF", paddingHorizontal: 6, paddingVertical: 0 },
  picker: {
    marginTop: 6,
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 24,
    backgroundColor: "rgba(24,24,27,0.95)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
  },
  pick: { width: 44, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});

export default memo(FeedSearchLens);
