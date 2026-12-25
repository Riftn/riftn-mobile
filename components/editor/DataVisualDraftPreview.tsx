import React, { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useDataVisualDraftPreview, type DataVisualDraft } from "../../libs/editor/useDataVisualDraftPreview";
function DataVisualDraftPreview({ projectId, value, width, height, background }: { projectId: string; value: DataVisualDraft | null; width: number; height: number; background: string }) {
  const { t } = useTranslation(), [open, setOpen] = useState(false), result = useDataVisualDraftPreview(projectId, value, width, height, background, open);
  return <View className="rounded-lg border border-white/10 p-2" style={{ gap: 6 }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} className="min-h-[40px] justify-center"><Text className="text-xs font-semibold text-white/75">{t("editor.dataVisual.preview", { defaultValue: "Preview graphic" })} {open ? "−" : "+"}</Text></Pressable>{open && <>{result.image && <Image source={{ uri: result.image }} accessibilityLabel={t("editor.dataVisual.previewAlt", { defaultValue: "Draft chart or table preview" })} resizeMode="contain" style={{ width: "100%", height: 140, opacity: result.busy ? 0.5 : 1 }} />}</>}</View>;
}
// The draft value is memoised by the panel; skip its re-renders when nothing shown here changed.
export default React.memo(DataVisualDraftPreview);
