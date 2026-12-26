import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

type Side = "front" | "back";

/** Front or back camera, picked before going live. */
export function CameraSideSwitch({ value, onChange }: { value: Side; onChange: (side: Side) => void }) {
  const { t } = useTranslation();
  const sides = [
    { side: "front", label: t("goLive.frontCamera") },
    { side: "back", label: t("goLive.backCamera") },
  ] as const;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("goLive.camera")}
      className="flex-row rounded-xl border border-white/15 p-1 mt-2"
      style={{ height: 46, gap: 4, backgroundColor: "rgba(255,255,255,0.04)" }}
    >
      {sides.map(({ side, label }) => (
        <TouchableOpacity
          key={side}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === side }}
          onPress={() => onChange(side)}
          activeOpacity={0.8}
          className="flex-1 items-center justify-center rounded-lg px-2"
          style={{ backgroundColor: value === side ? "rgba(255,255,255,0.14)" : "transparent" }}
        >
          <Text className={`text-xs font-medium ${value === side ? "text-white" : "text-white/60"}`} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
