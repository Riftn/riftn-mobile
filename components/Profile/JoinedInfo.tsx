/**
 * The joined date on a profile, folded behind a small info icon so the
 * counts row stays short. Tap the icon to show or hide it.
 */
import React, { useState } from "react";
import { Text, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";

export default function JoinedInfo({ date }: { date?: string | null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!date) return null;
  const text = `${t("profile.joined")} ${date}`;
  return (
    <TouchableOpacity
      testID="profile-joined-info"
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ expanded: open }}
      activeOpacity={0.7}
      hitSlop={10}
      onPress={() => setOpen((v) => !v)}
      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
    >
      <Ionicons name="information-circle-outline" size={15} color="hsla(240, 5%, 65%, 1)" />
      {open ? <Text className="text-zinc-400 text-xs">{text}</Text> : null}
    </TouchableOpacity>
  );
}
