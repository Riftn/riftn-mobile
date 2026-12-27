import React from "react";
import { Modal, View, type ModalProps } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { useLightClock } from "../../hooks/useLightClock";

/**
 * A full page that stays black on every theme, with a clock you can read on it.
 * What is on it stays white on black too: a light theme would turn it to ink.
 * A page that follows the theme belongs in a plain `Modal`.
 */
export default function DarkPageModal({ visible = true, children, ...page }: ModalProps) {
  const { isLight } = useAppTheme();
  const bars = useLightClock(visible);
  return (
    <Modal {...page} visible={visible && bars}>
      <View className={isLight ? "page-surface dark-surface" : "page-surface"} style={{ flex: 1 }}>{children}</View>
    </Modal>
  );
}
