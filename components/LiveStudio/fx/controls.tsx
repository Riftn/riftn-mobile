/** The few controls the overlay sections share. */
import React, { useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { KitButton } from "../../page/PageKit";
import { SettingsOptionModal } from "../../Settings/SettingsPrimitives";
import Icon from "../../ui/Icon";
import { toastError } from "../../../libs";
import { RULE_SOUNDS } from "../../../libs/live-overlay/rules";
import { isCreatorMedia, isMovingMedia } from "../../../libs/live-overlay/fx/config";
import { OverlayUploadError, pickOverlayPicture, pickOverlaySound, type Uploaded } from "../../../libs/live-overlay/fx-upload";
import { FIELD, Label } from "../WidgetSettingsForm";

export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const shown = options.find(([v]) => v === value)?.[1] ?? "";
  return (
    <View>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}`}
        className="flex-row items-center justify-between gap-3"
        style={{ minHeight: 44 }}
      >
        <Text className="text-white text-sm font-medium">{label}</Text>
        <View className="flex-row items-center gap-1.5 flex-shrink">
          <Text className="text-theme-neutrals-400 text-sm flex-shrink" numberOfLines={1}>{shown}</Text>
          <Icon name="ChevronRight" size={16} color="#a1a1aa" />
        </View>
      </TouchableOpacity>
      <SettingsOptionModal visible={open} onClose={() => setOpen(false)} title={label} value={value} options={options.map(([v, name]) => ({ value: v, label: name }))} onSelect={(v) => onChange(v as T)} />
    </View>
  );
}

/** A slider with its value beside its name, so nothing moves as it changes. */
export function Range({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <View>
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="text-white text-sm font-medium flex-1" numberOfLines={1}>{label}</Text>
        <Text className="text-theme-neutrals-400 text-xs" style={{ fontVariant: ["tabular-nums"] }}>{show(value)}</Text>
      </View>
      <Slider
        accessibilityLabel={label}
        accessibilityValue={{ text: show(value) }}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={value}
        onValueChange={onChange}
        minimumTrackTintColor="#ffffff"
        maximumTrackTintColor="hsla(0,0%,60%,0.35)"
        thumbTintColor="#ffffff"
        style={{ height: 44, marginHorizontal: -4 }}
      />
    </View>
  );
}

/** One choice in a set, always the same size whether it is picked or not. */
export function Choice({ label, note, picked, onPress, width = "48.5%" }: { label: string; note?: string; picked: boolean; onPress: () => void; width?: `${number}%` }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      className={`justify-center rounded-xl border px-3 py-1.5 ${picked ? "border-white bg-theme-neutrals-700/60" : "border-theme-neutrals-700"}`}
      style={{ width, minHeight: 44 }}
    >
      <Text className="text-white text-sm font-medium" numberOfLines={1}>{label}</Text>
      {note ? <Text className="text-theme-neutrals-400 text-xs font-semibold" numberOfLines={1}>{note}</Text> : null}
    </TouchableOpacity>
  );
}

export function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={label} className="items-center justify-center" style={{ width: 44, height: 44 }}>
      <Icon name="Trash2" size={16} color="#a1a1aa" />
    </TouchableOpacity>
  );
}

export function TextButton({ children, onPress, disabled, label, expanded }: { children: string; onPress: () => void; disabled?: boolean; label?: string; expanded?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, expanded }} className={`self-start justify-center pr-3 ${disabled ? "opacity-45" : ""}`} style={{ minHeight: 44 }}>
      <Text className="text-white text-sm font-medium">{children}</Text>
    </TouchableOpacity>
  );
}

/** A text box with its name over it. */
export function TextField({ label, value, max, placeholder, onChange }: { label: string; value: string; max: number; placeholder?: string; onChange: (v: string) => void }) {
  return (
    <View>
      <Label>{label}</Label>
      <TextInput className={FIELD} style={{ height: 44 }} accessibilityLabel={label} value={value} maxLength={max} placeholder={placeholder} placeholderTextColor="#71717a" onChangeText={onChange} />
    </View>
  );
}

/** A short list, one to a line. What is typed stays as typed; only finished lines are kept. */
export function Lines({ label, value, max, length, onChange }: { label: string; value: readonly string[]; max: number; length: number; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <View>
      <Label>{label}</Label>
      <TextInput
        multiline
        accessibilityLabel={label}
        className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-white text-sm"
        style={{ minHeight: 88, textAlignVertical: "top" }}
        value={draft ?? value.join("\n")}
        onChangeText={(text) => {
          setDraft(text);
          onChange(text.split("\n").map((l) => Array.from(l.trim()).slice(0, length).join("")).filter(Boolean).slice(0, max));
        }}
        onBlur={() => setDraft(null)}
      />
    </View>
  );
}

function useUpload(pick: () => Promise<Uploaded | null>, onDone: (file: Uploaded) => void) {
  const { t } = useTranslation();
  return useMutation({
    mutationFn: pick,
    onSuccess: (file) => {
      if (file) onDone(file);
    },
    onError: (err) => toastError(t(`liveStudio.fx.upload.${err instanceof OverlayUploadError ? err.problem : "failed"}`)),
  });
}

export function PictureField({ value, sheet, label, onChange }: { value?: string; sheet?: string; label: string; onChange: (image: string | undefined, sheet: string | undefined) => void }) {
  const { t } = useTranslation();
  const upload = useUpload(pickOverlayPicture, (file) => onChange(file.url, file.sheet));
  return (
    <View className="gap-2">
      <Text className="text-white text-sm font-medium">{label}</Text>
      <KitButton
        variant="quiet"
        fit
        disabled={upload.isPending}
        label={t(upload.isPending ? "liveStudio.fx.upload.busy" : value ? "liveStudio.fx.upload.swap" : "liveStudio.fx.upload.picture")}
        onPress={() => upload.mutate()}
      />
      {value && !sheet && isMovingMedia(value) ? <Text className="text-theme-neutrals-400 text-sm">{t("liveStudio.fx.look.clipNote")}</Text> : null}
      {value ? <TextButton onPress={() => onChange(undefined, undefined)}>{t("liveStudio.fx.upload.remove")}</TextButton> : null}
    </View>
  );
}

export function SoundField({ value, onChange }: { value?: string; onChange: (sound: string | undefined) => void }) {
  const { t } = useTranslation();
  const upload = useUpload(pickOverlaySound, (file) => onChange(file.url));
  const own = !!value && isCreatorMedia(value);
  return (
    <View className="gap-2">
      <Pick
        label={t("liveStudio.rules.sound")}
        value={own ? "own" : value ?? ""}
        options={[["", t("liveStudio.fx.look.noSound")] as const, ...(own ? [["own", t("liveStudio.fx.upload.ownSound")] as const] : []), ...RULE_SOUNDS.map((s) => [s as string, t(`liveStudio.rules.sounds.${s}`)] as const)]}
        onChange={(v) => {
          if (v !== "own") onChange(v || undefined);
        }}
      />
      <KitButton variant="quiet" fit disabled={upload.isPending} label={t(upload.isPending ? "liveStudio.fx.upload.busy" : "liveStudio.fx.upload.sound")} onPress={() => upload.mutate()} />
    </View>
  );
}

export const newId = () => Math.random().toString(36).slice(2, 10);
export const percent = (v: number) => `${Math.round(v * 100)}%`;
