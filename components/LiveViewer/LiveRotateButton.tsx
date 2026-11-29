/**
 * The one control left on screen once the live viewer's chrome is cleared:
 * a small round button that flips the picture between portrait and landscape.
 * The web viewer's LiveClearedLayer draws the same.
 *
 * It sits in the TOP corner. It used to sit bottom-right, exactly where the
 * like button is: tapping likes fast, one tap that missed the button cleared
 * the screen and the next ones landed here and turned the live sideways.
 * Taps in the first moment after it appears are ignored for the same reason.
 */
import React, { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";

/** A tap this soon after the button appears was aimed at what was there before. */
export const ROTATE_ARM_MS = 700;

export default function LiveRotateButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const shownAt = useRef(Date.now());
  return (
    <Pressable
      testID="live-rotate"
      accessibilityRole="button"
      accessibilityLabel={t("liveViewer.rotate")}
      onPress={() => {
        if (Date.now() - shownAt.current < ROTATE_ARM_MS) return;
        onPress();
      }}
      hitSlop={10}
      style={[
        styles.button,
        { right: Math.max(insets.right, 12) + 4, top: Math.max(insets.top, 12) + 8 },
      ]}
    >
      <Icon name="RotateCw" size={18} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
  },
});
