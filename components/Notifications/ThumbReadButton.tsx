import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { readButtonSpot, saveReadButtonSpot, useReadButtonPlace } from "../../libs/readButton";

// hsla(), so the System Light colour pass leaves them alone.
const LIGHT = { fill: "hsla(0,0%,100%,1)", rim: "hsla(0,0%,0%,0.14)", ink: "hsla(240,6%,10%,1)" };
const DARK = { fill: "hsla(240,6%,12%,1)", rim: "hsla(0,0%,100%,0.2)", ink: "hsla(240,5%,96%,1)" };
const SIZE = 52;

/** "Mark all read" by the thumb: left, right, or dragged anywhere. Off until picked in the notification settings. */
export default function ThumbReadButton({ show, top, bottom, onPress }: { show: boolean; top: number; bottom: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const place = useReadButtonPlace();
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const c = isLight ? LIGHT : DARK;
  const movable = place === "move";
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const { width, height } = room;

  React.useEffect(() => {
    if (!width) return;
    const spot = movable ? readButtonSpot() : { x: place === "left" ? 0 : 1, y: 0.75 };
    x.value = spot.x * width;
    y.value = spot.y * height;
  }, [movable, place, width, height, x, y]);

  const gesture = useMemo(() => {
    const tap = Gesture.Tap().maxDuration(10000).onEnd(() => { runOnJS(onPress)(); });
    if (!movable) return tap;
    const pan = Gesture.Pan().minDistance(6)
      .onStart(() => { fromX.value = x.value; fromY.value = y.value; })
      .onUpdate((e) => {
        x.value = Math.min(width, Math.max(0, fromX.value + e.translationX));
        y.value = Math.min(height, Math.max(0, fromY.value + e.translationY));
      })
      .onEnd(() => { runOnJS(saveReadButtonSpot)(x.value / Math.max(1, width), y.value / Math.max(1, height)); });
    return Gesture.Race(pan, tap);
  }, [movable, width, height, onPress, x, y, fromX, fromY]);
  const at = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));

  if (!show || place === "off") return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, top, bottom }}
      onLayout={({ nativeEvent: { layout } }) => setRoom({ width: Math.max(0, layout.width - SIZE), height: Math.max(0, layout.height - SIZE) })}>
      {width ? (
        <GestureDetector gesture={gesture}>
          <Animated.View testID="thumb-read" className="dark-surface" accessible accessibilityRole="button" accessibilityLabel={t("notifications.markAllRead")}
            accessibilityActions={[{ name: "activate" }]} onAccessibilityAction={onPress}
            style={[{ position: "absolute", width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1, borderColor: c.rim, backgroundColor: c.fill, alignItems: "center", justifyContent: "center" }, at]}>
            <Icon name="CheckCheck" size={24} color={c.ink} />
          </Animated.View>
        </GestureDetector>
      ) : null}
    </View>
  );
}
