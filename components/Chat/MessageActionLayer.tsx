import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useBackPress } from "../../hooks/useBackPress";
import { messageMenuPlacement, type MessageBox } from "../../libs/messageMenuPlacement";
import MessageSurface from "../DM/MessageSurface";
import { MenuInViewport } from "./MenuViewport";
import { measureMessageRow } from "./measureMessageRow";

const { SolidSurfaceScope } = require("../../libs/jsx/surface") as {
  SolidSurfaceScope: React.FC<{ children: React.ReactNode }>;
};

/** Android chat actions share the composer's window. The only measurement is
 * the available viewport, independent of the card and its scrollable content. */
type Props = {
  replyDrawer?: boolean;
  dimBackdrop?: boolean;
  row?: MessageBox | null;
  /** Auto clips only the part of a nested or already resized panel behind the IME. */
  keyboardInset: number | "auto";
  onClose: () => void;
  children: React.ReactNode;
  side?: "left" | "right";
  radius?: number;
  /** A draggable reaction drawer moves as one piece, including its surface. */
  drawerStyle?: React.ComponentProps<typeof Animated.View>["style"];
  /** Extra room kept under a bottom-docked drawer, e.g. for the floating tab bar. */
  bottomInset?: number;
};

export default function MessageActionLayer(props: Props) {
  return <MenuInViewport close={props.onClose}><Actions {...props} /></MenuInViewport>;
}

function Actions({ replyDrawer, dimBackdrop, row, keyboardInset, onClose, children, side, radius = 20, drawerStyle, bottomInset = 0 }: Props) {
  const { t } = useTranslation();
  const root = useRef<View>(null);
  const [viewport, setViewport] = useState<(MessageBox & { covered: number }) | null>(null);
  // The menu moves in whole, its words with it. Fading only the words in left
  // an empty pane standing there first.
  const enter = useMemo(() => replyDrawer
    ? FadeInDown.duration(170)
    : FadeInDown.duration(120).withInitialValues({ opacity: 1, transform: [{ translateY: 8 }] }), [replyDrawer]);
  const appear = useMemo(() => FadeIn.duration(100), []);
  useBackPress(onClose);
  useEffect(() => {
    // Android can give Back to the IME first. The row's old coordinates
    // are no longer valid when the keyboard changes the chat viewport.
    const hide = Keyboard.addListener("keyboardDidHide", onClose);
    const show = Keyboard.addListener("keyboardDidShow", onClose);
    return () => { hide.remove(); show.remove(); };
  }, [onClose]);

  useLayoutEffect(() => {
    // Use the same one-shot fallback as the row. If native measurement
    // fails, the menu is still scrollable within the inline container.
    measureMessageRow(root, ({ y, height }) => {
      const ime = keyboardInset === "auto" ? Keyboard.metrics?.() : undefined;
      const covered = ime && ime.height > 0 && ime.screenY > 0
        ? Math.min(Math.max(0, height - 1), Math.max(0, y + height + (StatusBar?.currentHeight ?? 0) - ime.screenY))
        : 0;
      setViewport({ y, height, covered });
    });
  }, [keyboardInset]);
  // The keyboard or a floating bar over the bottom of the chat: the menu is
  // placed in the space above it, so its last rows never sit underneath.
  const reserved = viewport ? Math.max(viewport.covered, bottomInset) : 0;
  const placement = viewport && viewport.height > 0
    ? messageMenuPlacement({ y: viewport.y, height: Math.max(1, viewport.height - reserved) }, replyDrawer ? null : row)
    : { bottom: 8, maxHeight: "94%" as const };

  return (
    <SolidSurfaceScope>
      <View ref={root} collapsable={false} accessibilityViewIsModal
        onLayout={event => {
          if (viewport?.height && Math.abs(event.nativeEvent.layout.height - viewport.height) > 1) onClose();
        }}
        style={[StyleSheet.absoluteFill, { bottom: keyboardInset === "auto" ? 0 : Math.max(0, keyboardInset), zIndex: 1000, elevation: 1000 }]}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close")}
          style={StyleSheet.absoluteFill}>
          {(!replyDrawer || dimBackdrop) && <Animated.View testID="action-backdrop" entering={appear} pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.48)" }]} />}
        </Pressable>
        {viewport && (
          <Animated.View entering={enter} style={[
            { position: "absolute", borderRadius: radius, overflow: "hidden" },
            drawerStyle || replyDrawer ? { alignSelf: "center", width: "94%", maxWidth: 520 } :
            side ? { [side]: 12, width: "72%", maxWidth: 310 } : { left: 8, right: 8 },
            drawerStyle,
            "bottom" in placement ? { ...placement, bottom: placement.bottom + reserved } : placement,
          ]}>
            {/* The base is opaque from the first frame. The full
                material, not the flush-bar tint: on frosted themes
                (Winter) that tint is see-through, and the page read
                straight through the actions. */}
            <MessageSurface radius={radius} />
            <ScrollView keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}
              style={{ flexGrow: 0 }} nestedScrollEnabled>
              {children}
            </ScrollView>
          </Animated.View>
        )}
      </View>
    </SolidSurfaceScope>
  );
}
