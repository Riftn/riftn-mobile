import React, { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTextCompositionPreview, type CompositionContent } from "../../libs/editor/useTextCompositionPreview";
export default function TextCompositionPreview({ projectId, preset, value, width, height, background }: { projectId: string; preset: import("../../libs/editor/textCompositions").TextCompositionId; value: CompositionContent | null; width: number; height: number; background: string }) {
  const { t } = useTranslation(), [open, setOpen] = useState(false), result = useTextCompositionPreview(projectId, preset, value, width, height, background, open);
  return <View className="rounded-lg border border-white/10 p-2" style={{ gap: 6 }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} className="min-h-[40px] justify-center"><Text className="text-xs font-semibold text-white/75">{t("editor.compositions.preview", { defaultValue: "Preview selected combination" })} {open ? "−" : "+"}</Text></Pressable>{open && <>{result.image && <Image source={{ uri: result.image }} accessibilityLabel={t("editor.compositions.previewAlt", { defaultValue: "Draft typography layout preview" })} resizeMode="contain" style={{ width: "100%", height: 140, opacity: result.busy ? 0.5 : 1 }} />}</>}</View>;
}
