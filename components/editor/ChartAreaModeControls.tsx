import React from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ChartData } from "../../libs/editor/dataVisuals";
type AreaStyle = Pick<ChartData, "areaMode" | "areaOpacity" | "lineStyle" | "showGrid" | "showAxisValues">;
export default function ChartAreaModeControls({ value, onChange }: { value: AreaStyle; onChange: (value: AreaStyle) => void }) {
  const { t } = useTranslation();
  return <View className="rounded-lg border border-white/10 p-3" style={{ gap: 8 }}><Text className="text-xs text-white/65">{t("editor.charts.areaMode", { defaultValue: "Area chart layout" })}</Text><View className="flex-row flex-wrap" style={{ gap: 8 }}>{(["overlay", "stacked", "percent", "stream"] as const).map(mode => <Pressable key={mode} accessibilityRole="button" accessibilityState={{ selected: (value.areaMode ?? "overlay") === mode }} onPress={() => { if ((value.areaMode ?? "overlay") === mode) return; onChange({ ...value, areaMode: mode, areaOpacity: value.areaOpacity ?? (mode === "overlay" ? 0.15 : 0.8), ...(mode === "stream" ? { lineStyle: value.lineStyle ?? "smooth", showGrid: value.showGrid ?? false, showAxisValues: value.showAxisValues ?? false } : {}) }); }} className={`min-h-[40px] justify-center rounded-lg border px-3 ${(value.areaMode ?? "overlay") === mode ? "border-white bg-white/10" : "border-white/20"}`}><Text className="text-xs text-white/75">{t(`editor.charts.areaMode.${mode}`, { defaultValue: ({ overlay: "Overlapping areas", stacked: "Stacked areas", percent: "Proportional (100%)", stream: "Centred streamgraph" })[mode] })}</Text></Pressable>)}</View></View>;
}
