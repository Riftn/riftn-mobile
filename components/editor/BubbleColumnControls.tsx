import React from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ChartData } from "../../libs/editor/dataVisuals";
export default function BubbleColumnControls({ names, value, onChange }: { names: readonly string[]; value: Partial<ChartData>; onChange: (value: Partial<ChartData>) => void }) {
  const { t } = useTranslation();
  if (!names.length) return <Text className="text-xs text-white/45">{t("editor.charts.bubbleSingleColumn", { defaultValue: "Turn on multiple data series to pick Y and size columns." })}</Text>;
  const chip = (name: string, active: boolean, onPress: () => void, key: string) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} className={`min-h-[40px] justify-center rounded-lg border px-3 ${active ? "border-sky-300 bg-sky-300/10" : "border-white/20"}`}><Text className="text-xs text-white/75">{name}</Text></Pressable>;
  return <View className="rounded-lg border border-white/10 p-3" style={{ gap: 12 }}><Text className="text-xs text-white/65">{t("editor.charts.bubbleYColumn", { defaultValue: "Y values from" })}</Text><View className="flex-row flex-wrap" style={{ gap: 8 }}>{names.map((name, index) => chip(name, (value.bubbleYSeries ?? 0) === index, () => onChange({ ...value, bubbleYSeries: index }), `y-${index}`))}</View><Text className="text-xs text-white/65">{t("editor.charts.bubbleSizeColumn", { defaultValue: "Bubble sizes from" })}</Text><View className="flex-row flex-wrap" style={{ gap: 8 }}>{chip(t("editor.charts.equalBubbleSizes", { defaultValue: "Equal sizes" }), (value.bubbleSizeSeries ?? (names.length > 1 ? 1 : -1)) === -1, () => onChange({ ...value, bubbleSizeSeries: -1 }), "equal")}{names.map((name, index) => chip(name, (value.bubbleSizeSeries ?? (names.length > 1 ? 1 : -1)) === index, () => onChange({ ...value, bubbleSizeSeries: index }), `size-${index}`))}</View></View>;
}
