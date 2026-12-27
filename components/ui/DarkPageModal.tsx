import React from "react";
import { Modal, type ModalProps } from "react-native";
import { useLightClock } from "../../hooks/useLightClock";

/** A full page that stays black on every theme, with a clock you can read on it. */
export default function DarkPageModal({ visible = true, ...page }: ModalProps) {
  const bars = useLightClock(visible);
  return <Modal {...page} visible={visible && bars} />;
}
