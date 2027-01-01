/** Whole layouts kept for another day, swapped in with one tap. */
import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { KitButton } from "../../page/PageKit";
import { toastError } from "../../../libs";
import { MAX, type LayoutPreset, type StudioFx } from "../../../libs/live-overlay/fx/config";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import { FIELD } from "../WidgetSettingsForm";
import { RemoveButton, TextButton, newId } from "./controls";

export function PresetSection({ fx, widgets, problem, onFx, onUse }: { fx: StudioFx; widgets: OverlayWidget[]; problem: (fx: StudioFx) => string | null; onFx: (fx: StudioFx) => void; onUse: (p: LayoutPreset) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const save = () => {
    if (widgets.length > MAX.presetWidgets) return toastError(t("liveStudio.fx.presets.tooMany", { count: MAX.presetWidgets }));
    const next = { ...fx, presets: [...fx.presets, { id: newId(), name: name.trim(), widgets }] };
    const full = problem(next);
    if (full) return toastError(full);
    onFx(next);
    setName("");
  };
  return (
    <View className="gap-2">
      {fx.presets.map((p) => (
        <View key={p.id} className="flex-row items-center gap-2">
          <Text className="text-white text-sm font-medium flex-1" numberOfLines={1}>{p.name}</Text>
          <TextButton label={`${t("liveStudio.fx.presets.use")}: ${p.name}`} onPress={() => onUse(p)}>{t("liveStudio.fx.presets.use")}</TextButton>
          <RemoveButton label={`${t("common.delete")}: ${p.name}`} onPress={() => onFx({ ...fx, presets: fx.presets.filter((x) => x.id !== p.id) })} />
        </View>
      ))}
      {fx.presets.length < MAX.presets ? (
        <View className="flex-row items-center gap-2">
          <TextInput className={`${FIELD} flex-1 min-w-0`} style={{ height: 44 }} value={name} maxLength={40} accessibilityLabel={t("liveStudio.fx.presets.name")} placeholder={t("liveStudio.fx.presets.name")} placeholderTextColor="#71717a" onChangeText={setName} />
          <KitButton variant="quiet" disabled={!name.trim() || !widgets.length} label={t("liveStudio.fx.presets.save")} onPress={save} />
        </View>
      ) : null}
    </View>
  );
}
