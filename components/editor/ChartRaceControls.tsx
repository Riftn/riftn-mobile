import React from "react";
import { Text, View } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import type { ChartData } from "../../libs/editor/dataVisuals";
export default function ChartRaceControls({ value, onChange }: { value: Partial<ChartData>; onChange: (value: Partial<ChartData>) => void }) {
  const { t } = useTranslation();
  return <View className="border-t border-white/10 py-3" style={{ gap: 12 }}><Text className="text-xs font-semibold text-white/75">{t("editor.charts.raceSettings", { defaultValue: "Ranking animation" })}</Text><View className="flex-row items-center" style={{ gap: 8 }}><CustomSwitch value={value.raceAnimate !== false} onValueChange={raceAnimate => onChange({ ...value, raceAnimate })} accessibilityLabel={t("editor.charts.raceAnimate", { defaultValue: "Animate across the graphic’s timeline duration" })} /><Text className="flex-1 text-xs text-white/65">{t("editor.charts.raceAnimate", { defaultValue: "Animate across the graphic’s timeline duration" })}</Text></View>{(["raceTop", "racePoster"] as const).map(key => <View key={key} style={{ gap: 6 }}><Text className="text-xs text-white/65">{t(`editor.charts.${key}`, { defaultValue: key === "raceTop" ? "Visible rankings" : "Still-image / SVG frame" })}: {key === "raceTop" ? value.raceTop ?? 10 : `${Math.round((value.racePoster ?? 0) * 100)}%`}</Text><Slider minimumValue={key === "raceTop" ? 1 : 0} maximumValue={key === "raceTop" ? 20 : 100} step={1} value={key === "raceTop" ? value.raceTop ?? 10 : Math.round((value.racePoster ?? 0) * 100)} onValueChange={amount => onChange({ ...value, [key]: amount / (key === "raceTop" ? 1 : 100) })} accessibilityLabel={t(`editor.charts.${key}`, { defaultValue: key === "raceTop" ? "Visible rankings" : "Still-image / SVG frame" })} minimumTrackTintColor="#ffffff" maximumTrackTintColor="#444444" thumbTintColor="#ffffff" /></View>)}</View>;
}
