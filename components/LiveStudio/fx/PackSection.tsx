/** The pack library: every look, moving, and the creator's own. The twin of the web Live Studio's PackPanel. */
import React, { useState } from "react";
import { Share, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KitButton, PageTabs } from "../../page/PageKit";
import { toastError, toastSuccess } from "../../../libs";
import { isContentModerator } from "../../../libs/content-moderator";
import { optionalSkia } from "../../../libs/skia";
import { MAX, dress, exportPack, importPack, lookOf, packOf, withFont, withLook, withPack, type CreatorPack, type StudioFx } from "../../../libs/live-overlay/fx/config";
import { PACK_IDS, PACK_NAMES, isPack } from "../../../libs/live-overlay/fx/packs";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import { errorCode, isMissing, myShared, packVersions, sameLook, sharePack, stopSharing, takePack, type MySharedPack, type SharedPack } from "../../../services/overlay-packs.service";
import { FIELD } from "../WidgetSettingsForm";
import { TextButton, newId } from "./controls";
import { PackGallery, galleryKey } from "./PackGallery";

const mySharedKey = ["my-shared-packs"] as const;
const TABS = ["riftn", "mine", "community"] as const;
type Tab = (typeof TABS)[number];
const REFUSED: Record<string, string> = { PACK_REMOVED: "removed", PACK_HELD: "held", PACK_COPY: "copy" };

type Preview = typeof import("./PackPreview");
let preview: Preview | null | undefined;

interface Props {
  widgets: OverlayWidget[];
  fx: StudioFx;
  selected: OverlayWidget | null;
  wallet?: string | null;
  /** Both at once, so one undo takes back both. */
  onChange: (next: { widgets?: OverlayWidget[]; fx?: StudioFx }) => void;
}

export function PackSection({ widgets, fx, selected, wallet, onChange }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("riftn");
  const [name, setName] = useState("");
  // Moving previews are drawn while the library is open, and not for everyone who opens Live Studio.
  const [all, setAll] = useState(false);
  if (preview === undefined) preview = optionalSkia(() => require("./PackPreview") as Preview);
  const PackPreview = preview?.default;

  const target = selected && selected.kind !== "media" ? selected : null;
  const dressable = widgets.filter((w) => w.kind !== "media" && (w.kind !== "tip_alert" || w.settings?.style === "banner"));
  const worn = target ? packOf(target.settings) : dressable.length && dressable.every((w) => packOf(w.settings) === packOf(dressable[0].settings)) ? packOf(dressable[0].settings) : undefined;
  const wear = (pack: string | null) => onChange({ widgets: widgets.map((w) => (target ? (w.id === target.id ? dress(w, pack, true) : w) : dress(w, pack, false))) });

  const base = target ? packOf(target.settings) : null;
  const canSave = !!base && !!name.trim() && fx.packs.length < MAX.packs;
  const save = () => {
    if (!target || !base) return;
    const from = base.startsWith("my:") ? fx.packs.find((p) => `my:${p.id}` === base) : undefined;
    const root = from?.base ?? base;
    if (!isPack(root)) return;
    const own: CreatorPack = { id: newId(), name: name.trim().slice(0, 40), base: root, look: { ...from?.look, ...lookOf(target.settings) } };
    onChange({
      fx: { ...fx, packs: [...fx.packs, own] },
      // The changes live in the pack now, so the widget no longer repeats them.
      widgets: widgets.map((w) => (w.id === target.id ? { ...w, settings: withPack(withLook(w.settings, {}), `my:${own.id}`) } : w)),
    });
    setName("");
    setTab("mine");
  };
  /** The pack the selected widget wears, when the widget has changes the pack does not. */
  const changed = base?.startsWith("my:") && target && Object.keys(lookOf(target.settings)).length ? fx.packs.find((p) => `my:${p.id}` === base) : undefined;
  const keep = (pack: CreatorPack) => {
    // Changed by this creator, it is theirs: it no longer follows the one it was added from.
    const { from: _, ...own } = pack;
    onChange({
      fx: { ...fx, packs: fx.packs.map((p) => (p.id === pack.id ? { ...own, look: { ...pack.look, ...lookOf(target!.settings) } } : p)) },
      widgets: widgets.map((w) => (w.id === target!.id ? { ...w, settings: withLook(w.settings, {}) } : w)),
    });
  };
  const remove = (pack: CreatorPack) => {
    // Widgets that wore it keep the look it came from.
    onChange({
      widgets: widgets.map((w) => (packOf(w.settings) === `my:${pack.id}` ? { ...w, settings: withPack(withLook(w.settings, { ...pack.look, ...lookOf(w.settings) }), pack.base) } : w)),
      fx: { ...fx, packs: fx.packs.filter((p) => p.id !== pack.id) },
    });
  };
  const bring = async () => {
    if (fx.packs.length >= MAX.packs) return toastError(t("liveStudio.fx.packs.limit", { count: MAX.packs }));
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "application/octet-stream"], copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const file = picked.assets[0];
      const got = (file.size ?? 0) > 20_000 ? "size" : importPack(await FileSystem.readAsStringAsync(file.uri), newId());
      if (typeof got === "string") return toastError(t(`liveStudio.fx.packs.problems.${got}`));
      onChange({ fx: { ...fx, packs: [...fx.packs, got] } });
      setTab("mine");
    } catch {
      toastError(t("liveStudio.fx.packs.problems.format"));
    }
  };

  // ── Shared looks ──────────────────────────────────────────────────────────
  const { data: shared } = useQuery<MySharedPack[]>({ queryKey: mySharedKey, queryFn: myShared, enabled: !!wallet, staleTime: 60_000, retry: (n, err) => !isMissing(err) && n < 2 });
  const followed = fx.packs.flatMap((p) => (p.from ? [p.from.id] : []));
  const { data: newest } = useQuery({ queryKey: ["overlay-pack-versions", ...followed], queryFn: () => packVersions(followed), enabled: followed.length > 0, staleTime: 5 * 60_000, retry: false });
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: mySharedKey });
    void queryClient.invalidateQueries({ queryKey: galleryKey });
  };
  const refused = (err: unknown) => {
    toastError(t(`liveStudio.fx.gallery.refused.${REFUSED[errorCode(err)] ?? "other"}`));
    settle();
  };
  const share = useMutation({
    mutationFn: sharePack,
    onSuccess: () => {
      settle();
      toastSuccess(t("liveStudio.fx.gallery.shared"));
    },
    onError: refused,
  });
  const unshare = useMutation({ mutationFn: stopSharing, onSuccess: settle, onError: refused });
  /** A shared look put among the creator's own, bringing its typeface. Takes the place of `over` when it is an update. */
  const take = (got: SharedPack, over?: CreatorPack) => {
    if (!over && fx.packs.length >= MAX.packs) return toastError(t("liveStudio.fx.packs.limit", { count: MAX.packs }));
    const room = got.font ? withFont(fx, widgets, got.font) : fx;
    if (!room) return toastError(t("liveStudio.fx.font.limit", { count: MAX.fonts }));
    const pack = { ...got.pack, id: over?.id ?? newId() };
    onChange({ fx: { ...room, packs: over ? room.packs.map((p) => (p.id === over.id ? pack : p)) : [...room.packs, pack] } });
    toastSuccess(t(over ? "liveStudio.fx.gallery.updated" : "liveStudio.fx.gallery.taken", { name: pack.name }));
  };
  const refresh = useMutation({
    mutationFn: async (pack: CreatorPack) => ({ pack, got: await takePack(pack.from!.id) }),
    onSuccess: ({ pack, got }) => take(got, pack),
    onError: () => toastError(t("liveStudio.fx.gallery.failed")),
  });
  const sharing = (p: CreatorPack) => {
    if (p.from) {
      const fresh = (newest?.get(p.from.id) ?? 0) > p.from.v;
      return fresh ? <TextButton disabled={refresh.isPending} label={`${t("liveStudio.fx.gallery.update")}: ${p.name}`} onPress={() => refresh.mutate(p)}>{t("liveStudio.fx.gallery.update")}</TextButton> : null;
    }
    if (!shared) return null;
    const mine = shared.find((x) => x.sourceId === p.id);
    if (mine?.status === "held" || mine?.status === "removed") return <Text className="text-theme-neutrals-400 text-sm py-3">{t(`liveStudio.fx.gallery.is.${mine.status}`)}</Text>;
    const up = mine?.status === "published";
    return (
      <>
        {!up || !sameLook(mine.pack, p) ? (
          <TextButton disabled={share.isPending} label={`${t(up ? "liveStudio.fx.gallery.reshare" : "liveStudio.fx.gallery.share")}: ${p.name}`} onPress={() => share.mutate(p)}>
            {t(up ? "liveStudio.fx.gallery.reshare" : "liveStudio.fx.gallery.share")}
          </TextButton>
        ) : null}
        {up ? <TextButton disabled={unshare.isPending} label={`${t("liveStudio.fx.gallery.stop")}: ${p.name}`} onPress={() => unshare.mutate(mine.id)}>{t("liveStudio.fx.gallery.stop")}</TextButton> : null}
      </>
    );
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
          <PackPreview pack={pack} own={own} fonts={fx.fonts} />
        </View>
      ) : null}
      <Text className="text-white text-sm font-medium px-1 pt-1.5 pb-0.5" numberOfLines={1}>{title}</Text>
    </TouchableOpacity>
  );
  const shown = all ? PACK_IDS : PACK_IDS.filter((id, i) => i < 4 || id === worn);

  const hint = <Text className="text-theme-neutrals-400 text-sm">{target ? t("liveStudio.fx.packs.forOne", { widget: t(`liveStudio.kinds.${target.kind}`) }) : t("liveStudio.fx.packs.forAll")}</Text>;

  return (
    <View className="gap-3">
      <PageTabs<Tab> size="sm" style={{ paddingHorizontal: 0, paddingVertical: 0 }} value={tab} onChange={setTab} tabs={TABS.map((id) => ({ id, label: t(`liveStudio.fx.packs.tabs.${id}`) }))} />
      {tab === "riftn" ? (
        <>
          {hint}
          <View className="flex-row flex-wrap justify-between" style={{ rowGap: 8 }}>
            {shown.map((id) => card(id, PACK_NAMES[id], id))}
          </View>
          {shown.length < PACK_IDS.length || all ? <TextButton expanded={all} onPress={() => setAll((v) => !v)}>{t(all ? "liveStudio.fx.packs.fewer" : "liveStudio.fx.packs.all")}</TextButton> : null}
        </>
      ) : null}
      {tab === "mine" ? (
        <>
          {fx.packs.length > 0 ? hint : <Text className="text-theme-neutrals-400 text-sm">{t("liveStudio.fx.packs.noneYet")}</Text>}
          {fx.packs.map((p) => (
            <View key={p.id} className="flex-row items-center gap-3">
              {card(`my:${p.id}`, p.name, p.base, p)}
              <View className="flex-1">
                {sharing(p)}
                <TextButton label={`${t("liveStudio.fx.packs.sendFile")}: ${p.name}`} onPress={() => void Share.share({ title: p.name, message: exportPack(p) }).catch(() => undefined)}>{t("liveStudio.fx.packs.sendFile")}</TextButton>
                <TextButton label={`${t("common.delete")}: ${p.name}`} onPress={() => remove(p)}>{t("common.delete")}</TextButton>
              </View>
            </View>
          ))}
          <TextButton onPress={() => void bring()}>{t("liveStudio.fx.packs.import")}</TextButton>
        </>
      ) : null}
      {tab === "community" ? <PackGallery fx={fx} moderator={isContentModerator(wallet)} Preview={PackPreview} onAdd={(got) => take(got)} /> : null}
      {tab !== "community" ? (
        <>
          {worn ? <TextButton onPress={() => wear(null)}>{t("liveStudio.fx.packs.none")}</TextButton> : null}
          {changed ? <KitButton variant="quiet" fit label={t("liveStudio.fx.packs.keep", { name: changed.name })} onPress={() => keep(changed)} /> : null}
          {base && fx.packs.length < MAX.packs ? (
            <View className="flex-row items-center gap-2">
              <TextInput className={`${FIELD} flex-1 min-w-0`} style={{ height: 44 }} value={name} maxLength={40} accessibilityLabel={t("liveStudio.fx.packs.name")} placeholder={t("liveStudio.fx.packs.name")} placeholderTextColor="#71717a" onChangeText={setName} />
              <KitButton variant="quiet" disabled={!canSave} label={t("liveStudio.fx.packs.save")} onPress={save} />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
