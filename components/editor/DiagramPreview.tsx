import React, { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useDiagramPreview } from "../../libs/editor/useDiagramPreview";
import type { DiagramContent, DiagramTemplateId } from "../../libs/editor/diagramTemplates";
export default function DiagramPreview({ projectId, preset, value, width, height, background, active = true }: { projectId: string; preset: DiagramTemplateId; value: DiagramContent | null; width: number; height: number; background: string; active?: boolean }) {
  const { t } = useTranslation(), [open, setOpen] = useState(false), result = useDiagramPreview(projectId, preset, value, width, height, background, open && active);
  return <View className="rounded-lg border border-white/10 p-2" style={{ gap: 8 }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} className="min-h-[40px] justify-center"><Text className="text-xs font-medium text-white/75">{t("editor.diagrams.preview", { defaultValue: "Preview diagram" })} {open ? "−" : "+"}</Text></Pressable>{open && <View accessibilityState={{ busy: result.busy }} style={{ gap: 8 }}>{!!result.image && <Image source={{ uri: result.image }} accessibilityLabel={t("editor.diagrams.previewAlt", { defaultValue: "Draft diagram layout" })} resizeMode="contain" style={{ width: "100%", height: 160, opacity: result.busy ? 0.5 : 1 }} />}</View>}</View>;
}
