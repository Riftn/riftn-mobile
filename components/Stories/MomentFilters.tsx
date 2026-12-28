/**
 * Filters people made, in the Moment creator's Effects sheet. Same flow as
 * web's MomentFilters:
 *
 *   - a row of filters (yours first, then the most used) with "Make a filter",
 *   - the picked filter's maker and use count, with Share and Report (or
 *     Delete when it's yours),
 *   - the maker: name, six colour sliders, a wash, dark edges and an optional
 *     frame picture. Saved filters are public and get their own link.
 */
import React, { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import Slider from "@react-native-community/slider";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import Icon from "../ui/Icon";
import { formatCount } from "../../libs/format-count";
import { toastError, toastSuccess } from "../../libs/toast";
import {
  createFilter,
  deleteFilter,
  filterLink,
  hasOverlay,
  LOOK_RANGES,
  myFilters,
  listFilters,
  NEUTRAL_LOOK,
  reportFilter,
  TINT_COLORS,
  type MadeFilter,
  type MadeFilterLook,
} from "../../services/made-filters.service";

const FRAME_MAX_BYTES = 8 * 1024 * 1024;

const REPORT_REASONS = [
  ["spam_misleading", "Spam"],
  ["infringes_rights", "Uses someone else’s brand or art"],
  ["sexual_content", "Nudity or sexual content"],
  ["hateful_content", "Hate"],
  ["violent_content", "Violence"],
  ["other", "Something else"],
] as const;

const SLIDERS: { key: keyof MadeFilterLook; tKey: string; label: string }[] = [
  { key: "brightness", tKey: "madeFilters.light", label: "Light" },
  { key: "contrast", tKey: "madeFilters.contrast", label: "Contrast" },
  { key: "saturation", tKey: "madeFilters.colour", label: "Colour" },
  { key: "sepia", tKey: "madeFilters.warm", label: "Warm" },
  { key: "grayscale", tKey: "madeFilters.mono", label: "Black and white" },
  { key: "hueRotate", tKey: "madeFilters.hue", label: "Hue" },
];

/** What the maker is editing. The frame is a local picture until it's saved. */
export interface MakerDraft {
  name: string;
  look: MadeFilterLook;
  tint: { color: string; amount: number } | null;
  vignette: number;
  frameUrl: string | null;
  frameMime: string | null;
}

export const emptyDraft = (): MakerDraft => ({ name: "", look: { ...NEUTRAL_LOOK }, tint: null, vignette: 0, frameUrl: null, frameMime: null });

export function byName(filter: MadeFilter, someone: string): string {
  return filter.author.username ? `@${filter.author.username}` : filter.author.displayName || someone;
}

export async function shareFilter(filter: MadeFilter) {
  try {
    await Share.share({ message: `${filter.name}\n${filterLink(filter.id)}`, url: filterLink(filter.id) });
  } catch {
    /* closed */
  }
}

/** The row of filters to pick from. `videoOnly` hides filters that only change colour (a video keeps its colours). */
export function FilterRow({ value, onPick, onMake, videoOnly }: {
  value: MadeFilter | null;
  onPick: (filter: MadeFilter | null) => void;
  onMake: () => void;
  videoOnly: boolean;
}) {
  const { t } = useTranslation();
  const mine = useQuery({ queryKey: ["made-filters", "mine"], queryFn: myFilters, staleTime: 60_000, retry: false });
  const popular = useQuery({ queryKey: ["made-filters", "popular"], queryFn: () => listFilters("popular", true), staleTime: 60_000, retry: false });
  const seen = new Set<string>();
  const all = [...(mine.data?.items ?? []), ...(popular.data?.items ?? [])].filter((f) => {
    if (seen.has(f.id) || (videoOnly && !hasOverlay(f))) return false;
    seen.add(f.id);
    return true;
  });
  if (value && !seen.has(value.id)) all.unshift(value);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      <TouchableOpacity onPress={onMake} style={[styles.chip, styles.glass]} accessibilityRole="button">
        <Icon name="Plus" size={16} color="#fff" />
        <Text style={styles.chipText}>{t("madeFilters.make", { defaultValue: "Make a filter" })}</Text>
      </TouchableOpacity>
      {value ? (
        <TouchableOpacity onPress={() => onPick(null)} style={[styles.chip, styles.glass]} accessibilityRole="button">
          <Icon name="X" size={16} color="#fff" />
          <Text style={styles.chipText}>{t("madeFilters.remove", { defaultValue: "Take the filter off" })}</Text>
        </TouchableOpacity>
      ) : null}
      {all.map((filter) => (
        <TouchableOpacity key={filter.id} onPress={() => onPick(filter)} style={[styles.chip, styles.glass]} accessibilityRole="radio" accessibilityState={{ checked: value?.id === filter.id }}>
          {value?.id === filter.id ? <Icon name="Check" size={16} color="#fff" /> : <Icon name="Wand" size={14} color="#fff" />}
          <Text style={styles.chipText} numberOfLines={1}>{filter.name}</Text>
        </TouchableOpacity>
      ))}
      {mine.isLoading || popular.isLoading ? <ActivityIndicator color="#fff" /> : null}
    </ScrollView>
  );
}

/** Who made the picked filter, how many used it, and Share / Report / Delete. */
export function FilterActions({ filter, onRemoved }: { filter: MadeFilter; onRemoved: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const by = byName(filter, t("madeFilters.someone", { defaultValue: "someone" }));

  const remove = async () => {
    setBusy(true);
    try {
      await deleteFilter(filter.id);
      void queryClient.invalidateQueries({ queryKey: ["made-filters"] });
      toastSuccess(t("madeFilters.deleted", { defaultValue: "Filter deleted" }));
      onRemoved();
    } catch {
      toastError(t("madeFilters.deleteFailed", { defaultValue: "Couldn't delete it. Try again." }));
    } finally {
      setBusy(false);
    }
  };
  const askRemove = () => Alert.alert(t("madeFilters.deleteAsk", { defaultValue: "Delete this filter?" }), undefined, [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("common.delete"), style: "destructive", onPress: () => void remove() },
  ]);
  const report = (reason: string) => {
    setReporting(false);
    reportFilter(filter.id, reason)
      .then(() => toastSuccess(t("stories.reported", { defaultValue: "Thanks. We will take a look." })))
      .catch(() => toastError(t("stories.reportFailed", { defaultValue: "Couldn't send the report. Try again." })));
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.note} numberOfLines={1}>
        {t("madeFilters.byAndUses", { by, count: formatCount(filter.uses), defaultValue: "By {{by}} · Used by {{count}}" })}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <TouchableOpacity onPress={() => void shareFilter(filter)} style={[styles.chip, styles.glass]} accessibilityRole="button">
          <Icon name="Share2" size={16} color="#fff" />
          <Text style={styles.chipText}>{t("madeFilters.share", { defaultValue: "Share" })}</Text>
        </TouchableOpacity>
        {filter.mine ? (
          <TouchableOpacity onPress={askRemove} disabled={busy} style={[styles.chip, styles.glass]} accessibilityRole="button">
            <Icon name="Trash2" size={16} color="#fca5a5" />
            <Text style={[styles.chipText, { color: "#fca5a5" }]}>{t("madeFilters.delete", { defaultValue: "Delete filter" })}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={() => setReporting((r) => !r)} style={[styles.chip, styles.glass]} accessibilityRole="button">
            <Icon name="Flag" size={16} color="#fff" />
            <Text style={styles.chipText}>{t("madeFilters.report", { defaultValue: "Report" })}</Text>
          </TouchableOpacity>
        )}
      </View>
      {reporting ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.chipText}>{t("madeFilters.whyReport", { defaultValue: "What's wrong with this filter?" })}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {REPORT_REASONS.map(([key, label]) => (
              <TouchableOpacity key={key} onPress={() => report(key)} style={[styles.chip, styles.glass]} accessibilityRole="button">
                <Text style={styles.chipText}>{t(`madeFilters.reasons.${key}`, { defaultValue: label })}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Making a filter. The Moment behind shows the draft as it changes. */
export function FilterMaker({ draft, onChange, onSaved, onCancel }: {
  draft: MakerDraft;
  onChange: (next: MakerDraft) => void;
  onSaved: (filter: MadeFilter) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<MakerDraft>) => onChange({ ...draft, ...patch });

  const pickFrame = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsEditing: false });
      const asset = res.canceled ? null : res.assets?.[0];
      if (!asset) return;
      if (asset.fileSize && asset.fileSize > FRAME_MAX_BYTES) {
        toastError(t("madeFilters.frameTooBig", { defaultValue: "Use a frame picture under 8 MB." }));
        return;
      }
      set({ frameUrl: asset.uri, frameMime: asset.mimeType || "image/png" });
    } catch {
      toastError(t("madeFilters.frameNotPicture", { defaultValue: "Pick a picture for the frame." }));
    }
  };

  const save = async () => {
    const name = draft.name.trim();
    if (!name) {
      toastError(t("madeFilters.nameFirst", { defaultValue: "Give your filter a name first." }));
      return;
    }
    setSaving(true);
    try {
      const { filter } = await createFilter(
        { name, look: draft.look, tint: draft.tint, vignette: draft.vignette, face: "none" },
        draft.frameUrl ? { uri: draft.frameUrl, mimeType: draft.frameMime || "image/png" } : null,
      );
      void queryClient.invalidateQueries({ queryKey: ["made-filters"] });
      toastSuccess(t("madeFilters.saved", { defaultValue: "Filter saved. Anyone can find it, use it and share it." }));
      onSaved(filter);
    } catch {
      toastError(t("madeFilters.saveFailed", { defaultValue: "Couldn't save the filter. Try again." }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
      <TextInput
        value={draft.name}
        onChangeText={(name) => set({ name: name.slice(0, 40) })}
        placeholder={t("madeFilters.namePlaceholder", { defaultValue: "Name it (for example: Summer gala)" })}
        placeholderTextColor="rgba(255,255,255,0.5)"
        accessibilityLabel={t("madeFilters.name", { defaultValue: "Filter name" })}
        style={styles.input}
        maxLength={40}
      />
      {SLIDERS.map(({ key, tKey, label }) => (
        <View key={key} style={styles.sliderRow}>
          <Text style={styles.sliderLabel}>{t(tKey, { defaultValue: label })}</Text>
          <Slider style={{ flex: 1, height: 36 }} accessibilityLabel={t(tKey, { defaultValue: label })}
            minimumValue={LOOK_RANGES[key][0]} maximumValue={LOOK_RANGES[key][1]} step={1} value={draft.look[key]}
            minimumTrackTintColor="#ffffff" maximumTrackTintColor="#888888" thumbTintColor="#ffffff"
            onValueChange={(v) => set({ look: { ...draft.look, [key]: Math.round(v) } })} />
        </View>
      ))}
      <Text style={styles.note}>{t("madeFilters.wash", { defaultValue: "Colour wash" })}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <TouchableOpacity onPress={() => set({ tint: null })} accessibilityRole="radio" accessibilityState={{ checked: !draft.tint }}
          accessibilityLabel={t("madeFilters.noWash", { defaultValue: "No wash" })} style={[styles.swatch, !draft.tint && styles.swatchOn, { alignItems: "center", justifyContent: "center" }]}>
          <Icon name="X" size={14} color="#fff" />
        </TouchableOpacity>
        {TINT_COLORS.map((color) => (
          <TouchableOpacity key={color} onPress={() => set({ tint: { color, amount: draft.tint?.amount ?? 25 } })} accessibilityRole="radio"
            accessibilityState={{ checked: draft.tint?.color === color }} accessibilityLabel={color}
            style={[styles.swatch, { backgroundColor: color }, draft.tint?.color === color && styles.swatchOn]} />
        ))}
      </View>
      {draft.tint ? (
        <View style={styles.sliderRow}>
          <Text style={styles.sliderLabel}>{t("madeFilters.washStrength", { defaultValue: "Wash strength" })}</Text>
          <Slider style={{ flex: 1, height: 36 }} minimumValue={5} maximumValue={60} step={1} value={draft.tint.amount}
            minimumTrackTintColor="#ffffff" maximumTrackTintColor="#888888" thumbTintColor="#ffffff"
            onValueChange={(v) => draft.tint && set({ tint: { ...draft.tint, amount: Math.round(v) } })} />
        </View>
      ) : null}
      <View style={styles.sliderRow}>
        <Text style={styles.sliderLabel}>{t("madeFilters.vignette", { defaultValue: "Dark edges" })}</Text>
        <Slider style={{ flex: 1, height: 36 }} minimumValue={0} maximumValue={100} step={1} value={draft.vignette}
          minimumTrackTintColor="#ffffff" maximumTrackTintColor="#888888" thumbTintColor="#ffffff"
          onValueChange={(v) => set({ vignette: Math.round(v) })} />
      </View>
      <Text style={styles.note}>{t("madeFilters.frame", { defaultValue: "Frame (a picture laid over the whole Story)" })}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <TouchableOpacity onPress={() => void pickFrame()} style={[styles.chip, styles.glass]} accessibilityRole="button">
          <Icon name="Image" size={16} color="#fff" />
          <Text style={styles.chipText}>{draft.frameUrl ? t("madeFilters.changeFrame", { defaultValue: "Change frame" }) : t("madeFilters.addFrame", { defaultValue: "Add a frame" })}</Text>
        </TouchableOpacity>
        {draft.frameUrl ? (
          <TouchableOpacity onPress={() => set({ frameUrl: null, frameMime: null })} style={[styles.chip, styles.glass]} accessibilityRole="button">
            <Text style={styles.chipText}>{t("madeFilters.removeFrame", { defaultValue: "Remove frame" })}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.hint}>{t("madeFilters.frameHint", { defaultValue: "A tall PNG with a see-through middle works best." })}</Text>
      <Text style={styles.hint}>{t("madeFilters.publicNote", { defaultValue: "Saved filters are public. Anyone can use and share them, and anyone can report one." })}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TouchableOpacity onPress={onCancel} style={[styles.chip, styles.glass]} accessibilityRole="button">
          <Text style={styles.chipText}>{t("common.cancel", { defaultValue: "Cancel" })}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => void save()} disabled={saving} style={[styles.chip, styles.saveBtn, saving && { opacity: 0.6 }]} accessibilityRole="button">
          {saving ? <ActivityIndicator color="#000" /> : <Text style={[styles.chipText, { color: "#000" }]}>{t("madeFilters.save", { defaultValue: "Save filter" })}</Text>}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 40,
    maxWidth: 220,
    paddingHorizontal: 14,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  glass: { backgroundColor: "rgba(20,20,24,0.5)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)" },
  saveBtn: { backgroundColor: "#fff" },
  chipText: { color: "#fff", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  note: { color: "rgba(255,255,255,0.75)", fontSize: 13 },
  hint: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  input: { minHeight: 44, borderRadius: 12, paddingHorizontal: 16, color: "#fff", backgroundColor: "rgba(255,255,255,0.1)", fontSize: 16 },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sliderLabel: { color: "#fff", fontSize: 13, width: 110 },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: "rgba(255,255,255,0.4)" },
  swatchOn: { borderColor: "#fff", transform: [{ scale: 1.15 }] },
});
