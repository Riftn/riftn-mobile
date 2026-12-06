import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn } from "react-native-reanimated";
import { useBackPress } from "../../hooks/useBackPress";
import { messageMenuPlacement, type MessageBox } from "../../libs/messageMenuPlacement";
import MessageSurface from "../DM/MessageSurface";
import { measureMessageRow } from "./measureMessageRow";

const { SolidSurfaceScope } = require("../../libs/jsx/surface") as {
  SolidSurfaceScope: React.FC<{ children: React.ReactNode }>;
};

/** Android chat actions share the composer's window. The only measurement is
 * the available viewport, independent of the card and its scrollable content. */
export default function MessageActionLayer({ row, keyboardInset, onClose, children, side, radius = 20 }: {
  row?: MessageBox | null;
  keyboardInset: number;
  onClose: () => void;
  children: React.ReactNode;
  side?: "left" | "right";
  radius?: number;
}) {
  const { t } = useTranslation();
  const root = useRef<View>(null);
  const [viewport, setViewport] = useState<MessageBox | null>(null);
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
    measureMessageRow(root, ({ y, height }) => setViewport({ y, height }));
  }, []);
  const placement = viewport && viewport.height > 0
    ? messageMenuPlacement(viewport, row)
    : { bottom: 8, maxHeight: "94%" as const };

  return (
    <SolidSurfaceScope>
      <View ref={root} collapsable={false} accessibilityViewIsModal
        onLayout={event => {
          if (viewport?.height && Math.abs(event.nativeEvent.layout.height - viewport.height) > 1) onClose();
        }}
        style={[StyleSheet.absoluteFill, { bottom: Math.max(0, keyboardInset), zIndex: 1000, elevation: 1000 }]}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close")}
          style={StyleSheet.absoluteFill}>
          <Animated.View entering={appear} pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.48)" }]} />
        </Pressable>
        {viewport && (
          <View style={[
            { position: "absolute", borderRadius: radius, overflow: "hidden" },
            side ? { [side]: 12, width: "72%", maxWidth: 310 } : { left: 8, right: 8 },
            placement,
          ]}>
            {/* The base stays opaque even while the controls fade in. */}
            <MessageSurface radius={radius} material={false} />
            <ScrollView keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}
              style={{ flexGrow: 0 }} nestedScrollEnabled>
              <Animated.View entering={appear}>{children}</Animated.View>
            </ScrollView>
          </View>
        )}
      </View>
    </SolidSurfaceScope>
  );
}
