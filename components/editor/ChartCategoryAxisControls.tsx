import React from "react";
import { Pressable, Text, View } from "react-native";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import type { ChartData } from "../../libs/editor/dataVisuals";
type CategoryAxis = Pick<ChartData, "labelEvery" | "labelAngle">;
export default function ChartCategoryAxisControls({ value, horizontal, onChange }: { value: CategoryAxis; horizontal: boolean; onChange: (value: CategoryAxis) => void }) {
  const { t } = useTranslation();
  return <View className="rounded-lg border border-white/10 p-3" style={{ gap: 12 }}><Text className="text-xs text-white/65">{t("editor.charts.labelEvery", { defaultValue: "Label every" })}: {value.labelEvery ?? 1}</Text><Slider minimumValue={1} maximumValue={10} step={1} value={value.labelEvery ?? 1} onValueChange={amount => onChange({ ...value, labelEvery: amount })} accessibilityLabel={t("editor.charts.labelEvery", { defaultValue: "Label every" })} minimumTrackTintColor="#ffffff" maximumTrackTintColor="#444444" thumbTintColor="#ffffff" />{!horizontal && <><Text className="text-xs text-white/65">{t("editor.charts.labelAngle", { defaultValue: "Category label angle" })}: {value.labelAngle ?? 0}°</Text><Slider minimumValue={-90} maximumValue={90} step={15} value={value.labelAngle ?? 0} onValueChange={amount => onChange({ ...value, labelAngle: amount })} accessibilityLabel={t("editor.charts.labelAngle", { defaultValue: "Category label angle" })} minimumTrackTintColor="#ffffff" maximumTrackTintColor="#444444" thumbTintColor="#ffffff" /></>}<Pressable accessibilityRole="button" onPress={() => onChange({ ...value, labelEvery: undefined, labelAngle: undefined })} className="min-h-[40px] justify-center rounded-lg border border-white/20 px-3"><Text className="text-xs text-white/65">{t("editor.charts.resetCategoryAxis", { defaultValue: "Reset category labels" })}</Text></Pressable></View>;
}
