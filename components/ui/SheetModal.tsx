import { noteWork } from "../../libs/workNotes";
import React, { useEffect, useRef, useState } from "react";
import { Modal, Platform, StyleSheet, useWindowDimensions, View, type ModalProps } from "react-native";
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useAppTheme } from "../../context/ThemeContext";
import { OnPane } from "../../libs/jsx/pane";
import { MOTION } from "../../theme/motion";
import { plainScrim } from "./SheetBackdrop";
import { exiting, finishExits } from "./sheetExits";

export interface SheetModalProps extends Omit<ModalProps, "animationType" | "transparent" | "backdropColor"> {
  /** 0 leaves the page behind as it is (a panel that tunes what is on it). */
  dim?: 0;
  /** Drawn over the whole page in place of the plain dim (a `SheetBackdrop`). */
  backdrop?: React.ReactNode;
  /** The drawer is on its way up (Android): focus its field here, see `useRiseFocus`. */
  onRise?: () => void;
}

/**
 * The window of a bottom drawer that draws its own panel.
 *
 * A `Modal` with `animationType="slide"` moves everything in it, so the dim
 * behind the drawer came up from the bottom edge as a grey block and went down
 * again with it. Here the page behind dims where it is and only the drawer
 * travels, with the timings of every other drawer (`GlassModal`). The iPhone
 * fades the window in, as it does for those.
 *
 * Leave the dim out of the children: they are laid over it, full screen.
 */
export default function SheetModal({ visible = false, dim, backdrop, onRise, children, ...modal }: SheetModalProps) {
  const slides = Platform.OS === "android";
  const { isLight, isMinimal } = useAppTheme();
  // The height can leave out the strips behind the two system bars.
  const travel = useWindowDimensions().height + 120;
  // 1 is below the edge, 0 is in place.
  const away = useSharedValue(1);
  const veil = useSharedValue(0);
  const shown = useRef(visible);
  shown.current = visible;
  // The drawer stays through its slide out, with what it showed last.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const rise = useRef(onRise);
  rise.current = onRise;
  const last = useRef(children);
  if (visible) last.current = children;

  useEffect(() => { if (visible) noteWork("open sheet"); }, [visible]);
  useEffect(() => {
    if (!slides) {
      if (!visible) setMounted(false);
      return;
    }
    if (visible) {
      finishExits();
      veil.value = withTiming(1, { duration: MOTION.backdropIn });
      away.value = withTiming(0, { duration: MOTION.open, easing: Easing.out(Easing.cubic) });
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => rise.current?.());
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!mounted) return;
    const finish = () => {
      exiting.delete(finish);
      if (shown.current) return;
      cancelAnimation(away);
      cancelAnimation(veil);
      away.value = 1;
      veil.value = 0;
      setMounted(false);
    };
    exiting.add(finish);
    veil.value = withTiming(0, { duration: MOTION.backdropOut });
    away.value = withTiming(1, { duration: MOTION.close, easing: Easing.out(Easing.quad) }, (done) => {
      if (done) runOnJS(finish)();
    });
    return () => { exiting.delete(finish); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, slides]);

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const drawerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: away.value * travel }] }));
  const behind = backdrop ?? (dim === 0 ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: plainScrim(isLight, isMinimal) }]} />);

  return (
    <Modal
      statusBarTranslucent
      navigationBarTranslucent
      {...modal}
      visible={slides ? mounted : visible}
      transparent
      animationType={slides ? "none" : "fade"}
    >
      {behind ? (
        <Animated.View pointerEvents="none" style={slides ? [StyleSheet.absoluteFill, veilStyle] : StyleSheet.absoluteFill}>
          {behind}
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents={visible ? "box-none" : "none"} style={slides ? [styles.fill, drawerStyle] : styles.fill}>
        <OnPane.Provider value>{last.current as React.ReactNode}</OnPane.Provider>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
