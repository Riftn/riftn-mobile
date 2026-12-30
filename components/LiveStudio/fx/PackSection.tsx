/** The pack library: every look, moving, and the creator's own. The twin of the web Live Studio's PackPanel. */
import React, { useState } from "react";
import { Share, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useTranslation } from "react-i18next";
import { KitButton } from "../../page/PageKit";
import { toastError } from "../../../libs";
import { optionalSkia } from "../../../libs/skia";
import { MAX, dress, exportPack, importPack, lookOf, packOf, withLook, withPack, type CreatorPack, type StudioFx } from "../../../libs/live-overlay/fx/config";
import { PACK_IDS, PACK_NAMES, isPack } from "../../../libs/live-overlay/fx/packs";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import { FIELD } from "../WidgetSettingsForm";
import { TextButton, newId } from "./controls";

type Preview = typeof import("./PackPreview");
let preview: Preview | null | undefined;

interface Props {
  widgets: OverlayWidget[];
  fx: StudioFx;
  selected: OverlayWidget | null;
  onWidgets: (next: OverlayWidget[]) => void;
  onFx: (next: StudioFx) => void;
  /** Both at once, so it is one step to undo. */
  onBoth: (widgets: OverlayWidget[], fx: StudioFx) => void;
}

export function PackSection({ widgets, fx, selected, onWidgets, onFx, onBoth }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  // Moving previews are drawn while the library is open, and not for everyone who opens Live Studio.
  const [all, setAll] = useState(false);
  if (preview === undefined) preview = optionalSkia(() => require("./PackPreview") as Preview);
  const PackPreview = preview?.default;

  const target = selected && selected.kind !== "media" ? selected : null;
  const dressable = widgets.filter((w) => w.kind !== "media" && (w.kind !== "tip_alert" || w.settings?.style === "banner"));
  const worn = target ? packOf(target.settings) : dressable.length && dressable.every((w) => packOf(w.settings) === packOf(dressable[0].settings)) ? packOf(dressable[0].settings) : undefined;
  const wear = (pack: string | null) => onWidgets(widgets.map((w) => (target ? (w.id === target.id ? dress(w, pack, true) : w) : dress(w, pack, false))));

  const base = target ? packOf(target.settings) : null;
  const canSave = !!base && !!name.trim() && fx.packs.length < MAX.packs;
  const save = () => {
    if (!target || !base) return;
    const from = base.startsWith("my:") ? fx.packs.find((p) => `my:${p.id}` === base) : undefined;
    const root = from?.base ?? base;
    if (!isPack(root)) return;
    const own: CreatorPack = { id: newId(), name: name.trim().slice(0, 40), base: root, look: { ...from?.look, ...lookOf(target.settings) } };
    // The changes live in the pack now, so the widget no longer repeats them.
    onBoth(
      widgets.map((w) => (w.id === target.id ? { ...w, settings: withPack(withLook(w.settings, {}), `my:${own.id}`) } : w)),
      { ...fx, packs: [...fx.packs, own] },
    );
    setName("");
  };
  const remove = (pack: CreatorPack) =>
    // Widgets that wore it keep the look it came from.
    onBoth(
      widgets.map((w) => (packOf(w.settings) === `my:${pack.id}` ? { ...w, settings: withPack(withLook(w.settings, { ...pack.look, ...lookOf(w.settings) }), pack.base) } : w)),
      { ...fx, packs: fx.packs.filter((p) => p.id !== pack.id) },
    );
  const bring = async () => {
    if (fx.packs.length >= MAX.packs) return toastError(t("liveStudio.fx.packs.limit", { count: MAX.packs }));
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "application/octet-stream"], copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const file = picked.assets[0];
      const got = (file.size ?? 0) > 20_000 ? "size" : importPack(await FileSystem.readAsStringAsync(file.uri), newId());
      if (typeof got === "string") return toastError(t(`liveStudio.fx.packs.problems.${got}`));
      onFx({ ...fx, packs: [...fx.packs, got] });
    } catch {
      toastError(t("liveStudio.fx.packs.problems.format"));
    }
  };

  const card = (id: string, title: string, pack: CreatorPack["base"], own?: CreatorPack) => (
    <TouchableOpacity
      key={id}
      onPress={() => wear(id)}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected: worn === id }}
      className={`rounded-xl border p-1.5 ${worn === id ? "border-white bg-theme-neutrals-700/60" : "border-theme-neutrals-700"}`}
      style={{ width: "48.5%", minHeight: 44 }}
    >
      {PackPreview ? (
        <View pointerEvents="none">
          <PackPreview pack={pack} own={own} />
        </View>
      ) : null}
      <Text className="text-white text-sm font-medium px-1 pt-1.5 pb-0.5" numberOfLines={1}>{title}</Text>
    </TouchableOpacity>
  );
  const shown = all ? PACK_IDS : PACK_IDS.filter((id, i) => i < 4 || id === worn);

  return (
    <View className="gap-3">
      <Text className="text-theme-neutrals-400 text-sm">{target ? t("liveStudio.fx.packs.forOne", { widget: t(`liveStudio.kinds.${target.kind}`) }) : t("liveStudio.fx.packs.forAll")}</Text>
      <View className="flex-row flex-wrap justify-between" style={{ rowGap: 8 }}>
        {shown.map((id) => card(id, PACK_NAMES[id], id))}
      </View>
      <View className="flex-row flex-wrap gap-3">
        {shown.length < PACK_IDS.length || all ? <TextButton onPress={() => setAll((v) => !v)}>{t(all ? "liveStudio.fx.packs.fewer" : "liveStudio.fx.packs.all")}</TextButton> : null}
        {worn ? <TextButton onPress={() => wear(null)}>{t("liveStudio.fx.packs.none")}</TextButton> : null}
      </View>
      {fx.packs.length > 0 ? (
        <>
          <Text className="text-white text-sm font-semibold">{t("liveStudio.fx.packs.mine")}</Text>
          {fx.packs.map((p) => (
            <View key={p.id} className="flex-row items-center gap-3">
              {card(`my:${p.id}`, p.name, p.base, p)}
              <View className="flex-1">
                <TextButton label={`${t("liveStudio.fx.packs.share")}: ${p.name}`} onPress={() => void Share.share({ title: p.name, message: exportPack(p) }).catch(() => undefined)}>{t("liveStudio.fx.packs.share")}</TextButton>
                <TextButton label={`${t("common.delete")}: ${p.name}`} onPress={() => remove(p)}>{t("common.delete")}</TextButton>
              </View>
            </View>
          ))}
        </>
      ) : null}
      {base && fx.packs.length < MAX.packs ? (
        <View className="flex-row items-center gap-2">
          <TextInput className={`${FIELD} flex-1 min-w-0`} style={{ height: 44 }} value={name} maxLength={40} accessibilityLabel={t("liveStudio.fx.packs.name")} placeholder={t("liveStudio.fx.packs.name")} placeholderTextColor="#71717a" onChangeText={setName} />
          <KitButton variant="quiet" disabled={!canSave} label={t("liveStudio.fx.packs.save")} onPress={save} />
        </View>
      ) : null}
      <TextButton onPress={() => void bring()}>{t("liveStudio.fx.packs.import")}</TextButton>
    </View>
  );
}
