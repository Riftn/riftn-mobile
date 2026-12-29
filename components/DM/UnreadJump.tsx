import React, { memo, useEffect, useRef, useSyncExternalStore } from "react";
import { Pressable, Text, TouchableOpacity, View } from "react-native";
import Animated, { LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, ZoomIn, ZoomOut } from "react-native-reanimated";
import type { createUnreadJumpCount } from "../../libs/unreadJumpCount";
import { formatCount } from "../../libs/format-count";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import Svg, { Path } from "react-native-svg";
import { HEART_PATH } from "../ui/HeartIcon";
import { useFlatPage } from "../page/openPage";
import { useAppTheme } from "../../context/ThemeContext";

// Solid fills, written as hsla() so the System Light colour pass leaves them
// alone. A see-through fill with an Android elevation shadow drew the shadow
// inside the button (a grey square with a white block behind the arrow).
const JUMP_LIGHT = { fill: "hsla(0,0%,100%,1)", rim: "hsla(0,0%,0%,0.08)", well: "hsla(0,0%,0%,0.06)", ink: "hsla(240,6%,10%,1)" };
const JUMP_DARK = { fill: "hsla(240,6%,10%,1)", rim: "hsla(0,0%,100%,0.10)", well: "hsla(0,0%,100%,0.12)", ink: "hsla(240,5%,96%,1)" };

/** Same short style as every other counter (999, 1.2K, 3.4M), never capped. */
export const formatUnreadCount = (n: number) => formatCount(Math.max(0, Math.round(n)));

// Sizes in points, not classes: a class size follows the rem, which drew the
// arrow as an oval and the "@" bubble above it smaller than the arrow.
const JUMP_SIZE = 44;
const JUMP_WELL = 36;
/** What is left round the well, inside the 1pt rim. */
const JUMP_PAD = (JUMP_SIZE - 2 - JUMP_WELL) / 2;

// Soft glassy spring for the capsule showing / hiding and for the press dip.
const GLIDE = { damping: 18, stiffness: 220, mass: 0.7 };
const PRESS = { damping: 14, stiffness: 420, mass: 0.5 };
const COUNT_SLIDE = LinearTransition.springify().damping(20).stiffness(240);

/**
 * The line a chat opens on when you missed messages: two hairlines fading in
 * toward a frosted tag saying how many came in. Same frost as the day pill
 * (dark-surface keeps it dark on paper themes) so it fits every theme.
 * Twin of riftn-web's UnreadMarker.
 */
export const UnreadMarker = memo(function UnreadMarker({ count }: { count: number }) {
  const { t } = useTranslation();
  // Only a picture behind the chat needs a ground under the words.
  const flat = useFlatPage();
  const label = count === 1
    ? t("messages.unreadMarkerOne", { defaultValue: "1 unread message" })
    : t("messages.unreadMarkerMany", { defaultValue: "{{value}} unread messages", value: formatUnreadCount(count) });
  return (
    <View className="flex-row items-center py-3 px-1" pointerEvents="none" accessibilityRole="text" accessibilityLabel={label}>
      <View className="h-px flex-1 bg-white/25" style={{ opacity: 0.9 }} />
      <View className={`mx-3 flex-row items-center px-3 py-1 ${flat ? "" : "dark-surface rounded-[8px] bg-black/55"}`}>
        <View className="mr-1.5 h-1.5 w-1.5 rounded-full bg-white/80" />
        <Text className="text-[11px] font-semibold text-white/90" style={{ letterSpacing: 0.3 }}>{label}</Text>
      </View>
      <View className="h-px flex-1 bg-white/25" style={{ opacity: 0.9 }} />
    </View>
  );
});

/**
 * Floating jump capsule: how many lines sit below you on the left, a round
 * arrow on the right that turns to point where a tap goes (up to the marker
 * until you've reached it, then down to the newest line). No count = just the
 * circle. It stays mounted and glides in and out on a spring (fade, lift,
 * scale) when `show` flips, instead of popping, and dips softly when pressed.
 * `reaction` pins a small heart on it: the tap goes up to a line of yours that
 * someone reacted to.
 */
export const UnreadJumpButton = memo(function UnreadJumpButton({
  count,
  up,
  onPress,
  show = true,
  reaction = false,
}: {
  count: number;
  up: boolean;
  onPress: () => void;
  show?: boolean;
  reaction?: boolean;
}) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const reduce = useReducedMotion();
  const c = isLight ? JUMP_LIGHT : JUMP_DARK;
  const turn = useSharedValue(up ? 180 : 0);
  const shown = useSharedValue(show ? 1 : 0);
  const press = useSharedValue(1);
  // Keep the last figure while gliding out so the capsule doesn't snap shut mid-fade.
  const lastCount = useRef(count);
  if (show) lastCount.current = count;
  const figure = show ? count : lastCount.current;
  useEffect(() => {
    turn.value = withTiming(up ? 180 : 0, { duration: 280 });
  }, [up, turn]);
  useEffect(() => {
    shown.value = reduce ? (show ? 1 : 0) : withSpring(show ? 1 : 0, GLIDE);
  }, [show, shown, reduce]);
  const arrowStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const glideStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, shown.value)),
    transform: [
      { translateY: (1 - shown.value) * 14 },
      { scale: (0.86 + 0.14 * shown.value) * press.value },
    ],
  }));
  const label = reaction
    ? t("messages.jumpToReaction", { defaultValue: "Jump to new reaction" })
    : up
    ? t("messages.jumpToUnread", { defaultValue: "Jump to first unread message" })
    : t("messages.jumpToLatest", { defaultValue: "Jump to latest message" });
  return (
    <Animated.View style={glideStyle} pointerEvents={show ? "auto" : "none"}>
      <Pressable
        onPress={onPress}
        onPressIn={() => { press.value = withSpring(0.92, PRESS); }}
        onPressOut={() => { press.value = withSpring(1, PRESS); }}
        hitSlop={8}
        disabled={!show}
        accessibilityRole="button"
        accessibilityElementsHidden={!show}
        importantForAccessibility={show ? "auto" : "no-hide-descendants"}
        accessibilityLabel={figure > 0 ? `${label} (${formatUnreadCount(figure)})` : label}
      >
        <Animated.View
          layout={reduce ? undefined : COUNT_SLIDE}
          className="dark-surface"
          style={{
            height: JUMP_SIZE,
            minWidth: JUMP_SIZE,
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: c.fill,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: c.rim,
            shadowColor: "#000",
            shadowOpacity: isLight ? 0.12 : 0.3,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          }}
        >
          {figure > 0 ? (
            <Text className="pl-3.5 pr-1 text-sm font-semibold" style={{ color: c.ink, fontVariant: ["tabular-nums"] }}>
              {formatUnreadCount(figure)}
            </Text>
          ) : null}
          <View
            className="items-center justify-center"
            style={{ width: JUMP_WELL, height: JUMP_WELL, margin: JUMP_PAD, borderRadius: JUMP_WELL / 2, backgroundColor: c.well }}
          >
            <Animated.View style={arrowStyle}>
              <Icon name="ArrowDown" size={16} color={c.ink} />
            </Animated.View>
          </View>
          {reaction ? (
            <Animated.View
              entering={reduce ? undefined : ZoomIn.duration(180)}
              exiting={reduce ? undefined : ZoomOut.duration(160)}
              pointerEvents="none"
              style={{ position: "absolute", top: -5, right: -5 }}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path d={HEART_PATH} fill="#FF2D55" />
              </Svg>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

/**
 * Telegram's "@" bubble: lines that reply to you or tag you, which arrived
 * since you last read the room. A tap goes to the oldest one; the count says
 * how many are left.
 */
export const MentionJumpButton = memo(function MentionJumpButton({
  count,
  onPress,
}: {
  count: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const c = isLight ? JUMP_LIGHT : JUMP_DARK;
  const label = t("liveChat.jumpToMentions", { defaultValue: "Jump to replies and mentions" });
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${label} (${formatUnreadCount(count)})`}
      className="dark-surface items-center justify-center"
      style={{
        width: JUMP_SIZE,
        height: JUMP_SIZE,
        backgroundColor: c.fill,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: c.rim,
        shadowColor: "#000",
        shadowOpacity: isLight ? 0.12 : 0.3,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 6,
      }}
    >
      <Text className="text-base font-bold" style={{ color: c.ink }}>@</Text>
      <View
        pointerEvents="none"
        style={{
          position: "absolute", top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9,
          paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: "hsla(217,91%,60%,1)",
        }}
      >
        <Text style={{ color: "hsla(0,0%,100%,1)", fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
          {formatUnreadCount(count)}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

/** Keep high-frequency count changes local to the capsule. The screen still
 * owns the read boundary, auto-scroll behavior and jump destination. */
export function ThreadJumpButton({
  counter, hideCount, showIfUnread, show, ...props
}: Omit<React.ComponentProps<typeof UnreadJumpButton>, "count"> & {
  counter: ReturnType<typeof createUnreadJumpCount>;
  hideCount: boolean;
  showIfUnread?: boolean;
}) {
  const current = useSyncExternalStore(counter.subscribe, counter.getSnapshot, counter.getSnapshot);
  const count = hideCount ? 0 : current;
  return <UnreadJumpButton {...props} count={count} show={show || (!!showIfUnread && count > 0)} />;
}
