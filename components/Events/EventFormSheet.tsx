/**
 * Create or edit an event: port of dehubweb's CreateEventDrawer and
 * EditEventDrawer in one sheet. Cover photo (add, change or remove), name, start and optional end,
 * place and details. A new event can also be private (guests ask to attend)
 * or charge an entry fee in DHB; like web, those two are fixed once created.
 */
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import React, { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { DhbCoin } from "../common/DhbCoin";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { useUser } from "../../context/AuthContext";
import { useSurfaceDraft } from "../../hooks/useSurfaceDraft";
import { useDraftState } from "../../hooks/useDraftState";
import { nextWeek, roomLabels } from "../../libs/community-extras";
import { eventPreset, restoreEvent, savePreset, type EventPreset } from "../../libs/event-presets";
import { contentTypeForExtension, fileExtension, uploadLocalFileToBucket } from "../../libs/storage-upload";
import { runWithPermissions } from "../../libs/permissions.util";
import { prepareImageForUpload } from "../../libs/assets.util";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { storageImageSource } from "../../libs/cdnImage";
import { appLocale } from "../../libs/date.util";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { toastError, toastSuccess } from "../../libs/toast";
import { createEvent, updateEvent, type CommunityEvent } from "../../services/events.service";
import { KitButton } from "../page/PageKit";
import { ButtonLoader } from "../DeHubLoader";
import { EventReminderFields } from "./EventReminderFields";
import { eventRemindersKey, useEventReminders } from "../../hooks/useEventReminders";
import { DEFAULT_REMINDERS, inTime, saveReminders, type ReminderAudience } from "../../libs/event-reminders";

const MAX_COVER_BYTES = 8 * 1024 * 1024;

const COVER_UPLOAD_FAILED = "event-cover-upload-failed";

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Editing this event; leave out to create one. */
  event?: CommunityEvent | null;
  communityId?: string;
  onCreated?: (event: CommunityEvent) => void;
}

function defaultStart() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(19, 0, 0, 0);
  return d;
}

const whenLabels = (d: Date, lang: string | undefined) => ({
  date: d.toLocaleDateString(lang, { weekday: "short", month: "short", day: "numeric" }),
  time: d.toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" }),
});

type Picker = { which: "start" | "end"; mode: "date" | "time" } | null;

export default function EventFormSheet({ visible, onClose, event, communityId, onCreated }: Props) {
  const { t, i18n } = useTranslation();
  const labels = roomLabels(i18n.language);
  const [presets, setPresets] = useDraftState<EventPreset[]>("event-presets:" + (communityId ?? "global"), []);
  const rootStyle = useThemeRootStyle();
  const queryClient = useQueryClient();
  const user = useUser() as any;
  const wallet: string | null = user?.walletAddress || user?.address || null;
  const editing = !!event;
  const scope = event?.id ?? communityId ?? "global";

  const [title, setTitle] = useSurfaceDraft("components/Events/EventFormSheet.tsx:title", event?.title ?? "", scope);
  const [description, setDescription] = useSurfaceDraft("components/Events/EventFormSheet.tsx:description", event?.description ?? "", scope);
  const [location, setLocation] = useSurfaceDraft("components/Events/EventFormSheet.tsx:location", event?.location ?? "", scope);
  const [start, setStart] = useState<Date>(() => (event ? new Date(event.starts_at) : defaultStart()));
  const [end, setEnd] = useState<Date | null>(() => (event?.ends_at ? new Date(event.ends_at) : null));
  const [picker, setPicker] = useState<Picker>(null);
  // A new pick waiting to upload; coverRemoved drops the saved picture on edit.
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [coverRemoved, setCoverRemoved] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [hasFee, setHasFee] = useState(false);
  const [fee, setFee] = useSurfaceDraft("components/Events/EventFormSheet.tsx:fee", "", scope);
  const [error, setError] = useState("");
  const savedReminders = useEventReminders(event?.id, visible && editing);
  // null = as saved, or the usual ones for a new event.
  const [remind, setRemind] = useState<{ minutes: number[]; who: ReminderAudience } | null>(null);
  const reminding = remind ?? (editing ? savedReminders.data ?? null : { minutes: DEFAULT_REMINDERS, who: "going" as ReminderAudience });
  const [uploading, setUploading] = useState(false);

  const lang = appLocale();
  // Date formatting with options is slow on Hermes; without this every typed
  // letter in the name or details formatted both rows again.
  const startLabel = useMemo(() => whenLabels(start, lang), [start, lang]);
  const endLabel = useMemo(() => (end ? whenLabels(end, lang) : null), [end, lang]);

  const pickCover = () =>
    runWithPermissions(["photos"], async () => {
      const mediaTypes: any = (ImagePicker as any).MediaType ? [(ImagePicker as any).MediaType.image] : ImagePicker.MediaTypeOptions.Images;
      const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes, allowsEditing: true, aspect: [16, 9], quality: 0.85 });
      const asset = !pick.canceled ? pick.assets?.[0] : null;
      if (!asset?.uri) return;
      // Phone photos are 4000px+; shrink to 2048 on the long side first.
      const ready = await prepareImageForUpload(asset);
      if (typeof ready.fileSize === "number" && ready.fileSize > MAX_COVER_BYTES) {
        setError(t("stages.coverTooLarge"));
        return;
      }
      setCoverUri(ready.uri);
      setCoverRemoved(false);
      setError("");
    });

  const removeCover = () => {
    setCoverUri(null);
    setCoverRemoved(true);
  };

  const uploadCover = async (uri: string) => {
    setUploading(true);
    try {
      const ext = fileExtension({ uri }, "jpg");
      const url = await uploadLocalFileToBucket({
        bucket: "community-media",
        path: `events/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`,
        uri,
        contentType: contentTypeForExtension(ext, "image/jpeg"),
      });
      if (!url) throw new Error("cover");
      return url;
    } catch {
      throw new Error(COVER_UPLOAD_FAILED);
    } finally {
      setUploading(false);
    }
  };

  const shownCover = coverUri ?? (coverRemoved ? null : event?.cover_image_url ?? null);

  const save = useMutation({
    mutationFn: async () => {
      if (!wallet) throw new Error("Not signed in");
      if (editing && event) {
        // undefined leaves the saved picture alone.
        let cover: string | null | undefined;
        if (coverUri) cover = await uploadCover(coverUri);
        else if (coverRemoved) cover = null;
        return updateEvent(
          event.id,
          {
            title: title.trim(),
            description: description.trim() || null,
            location: location.trim() || null,
            starts_at: start.toISOString(),
            ends_at: end ? end.toISOString() : null,
            ...(cover !== undefined ? { cover_image_url: cover } : {}),
          },
          wallet,
        );
      }
      // A failed upload stops here with the picture still in the form, so it
      // can be swapped or removed instead of the event saving without it.
      const cover_image_url = coverUri ? await uploadCover(coverUri) : undefined;
      const feeAmount = hasFee ? Number(fee) || 0 : 0;
      return createEvent(
        {
          title: title.trim(),
          description: description.trim() || undefined,
          location: location.trim() || undefined,
          starts_at: start.toISOString(),
          ends_at: end ? end.toISOString() : undefined,
          cover_image_url,
          community_id: communityId,
          creator_username: user?.username ?? undefined,
          creator_avatar: user?.avatarImageUrl ?? undefined,
          gate_fee: feeAmount > 0 ? feeAmount : undefined,
          is_private: isPrivate || undefined,
        },
        wallet,
      );
    },
    onSuccess: (saved) => {
      const wanted = editing ? remind : reminding;
      const minutes = wanted?.minutes.filter((m) => inTime(start, m)) ?? [];
      if (wanted && wallet && saved?.id && (editing || minutes.length)) {
        saveReminders(saved.id, wallet, minutes, wanted.who)
          .then((next) => queryClient.setQueryData(eventRemindersKey(saved.id), next))
          .catch(() => toastError(t("events.remindersNotSaved", { defaultValue: "The reminders were not saved. Set them again under Edit." })));
      }
      setRemind(null);
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["community-events"] });
      toastSuccess(
        editing
          ? t("copy.1603d5423679", { defaultValue: "Event updated" })
          : t("copy.0de0253da6f1", { defaultValue: "Event created" }),
      );
      setTitle.complete(title, "");
      setDescription.complete(description, "");
      setLocation.complete(location, "");
      setFee.complete(fee, "");
      setCoverUri(null);
      setCoverRemoved(false);
      onClose();
      if (!editing) onCreated?.(saved);
    },
    onError: (err) => {
      if ((err as Error)?.message === COVER_UPLOAD_FAILED) {
        setError(t("events.coverUploadFailed"));
        toastError(t("events.coverUploadFailed"));
        return;
      }
      toastError(
        editing
          ? t("copy.ab77f2abb3ae", { defaultValue: "Couldn't update event" })
          : t("copy.d980d2b4ac8b", { defaultValue: "Couldn't create event" }),
      );
    },
  });

  const submit = () => {
    if (!title.trim()) return;
    // No reminder can go out for an event that already started.
    if (!editing && start.getTime() <= Date.now()) {
      setError(t("whenSheet.tooSoon", { defaultValue: "Pick a time in the future." }));
      return;
    }
    setError("");
    save.mutate();
  };

  const busy = save.isPending || uploading;
  const preset = !editing && !isPrivate && !hasFee ? eventPreset(title, description, location, start, end) : null;
  const canLoad = !title && !location && !description && !busy;
  const loadPreset = (item: EventPreset) => {
    if (!canLoad || editing) return;
    const when = restoreEvent(item, start);
    setTitle(item.title);
    setDescription(item.description);
    setLocation(item.location);
    setStart(when.start);
    setEnd(when.end);
  };
  const valid = title.trim().length > 0 && (!hasFee || Number(fee) > 0);

  const pickerValue = picker?.which === "end" ? end ?? new Date(start.getTime() + 2 * 3600_000) : start;
  const onPicked = (d?: Date) => {
    if (Platform.OS === "android") setPicker(null);
    if (!d || !picker) return;
    const base = new Date(pickerValue);
    if (picker.mode === "date") base.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    else base.setHours(d.getHours(), d.getMinutes(), 0, 0);
    if (picker.which === "start") {
      // Moving the start carries the end along, so the length stays the same.
      if (end) setEnd(new Date(end.getTime() + (base.getTime() - start.getTime())));
      setStart(base);
    } else {
      // An end before the start makes no sense; keep it at least an hour after.
      setEnd(base.getTime() > start.getTime() ? base : new Date(start.getTime() + 3600_000));
    }
  };

  const label = (text: string) => <Text style={styles.label}>{text}</Text>;
  const whenRow = (which: "start" | "end", value: { date: string; time: string } | null) => (
    <View style={styles.row}>
      <Pressable accessibilityRole="combobox" style={styles.pickerBtn} onPress={() => setPicker({ which, mode: "date" })}>
        <Icon name="Calendar" size={15} color="#fff" />
        <Text style={[styles.pickerText, !value && styles.placeholder]}>{value ? value.date : t("events.pickDate")}</Text>
      </Pressable>
      <Pressable accessibilityRole="combobox" style={styles.pickerBtn} onPress={() => setPicker({ which, mode: "time" })}>
        <Icon name="Clock" size={15} color="#fff" />
        <Text style={[styles.pickerText, !value && styles.placeholder]}>{value ? value.time : "--:--"}</Text>
      </Pressable>
      {which === "end" && !!value && (
        <Pressable hitSlop={8} onPress={() => setEnd(null)} accessibilityLabel={t("events.cancel")}>
          <Icon name="X" size={15} color="#A1A1AA" />
        </Pressable>
      )}
    </View>
  );

  return (
    <GlassModal visible={visible} onClose={() => !busy && onClose()} presentation="bottom" maxHeight="92%"
      // Turning the iOS wheels must not pull the sheet down with them.
      dragFromContent={Platform.OS !== "ios" || !picker}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SheetScrollView style={rootStyle} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{editing ? t("events.editEvent") : t("events.createEvent")}</Text>

          <View>
            {label(t("events.coverImage"))}
            <View>
              <Pressable
                style={styles.cover}
                onPress={pickCover}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={shownCover ? t("events.changeCover") : t("events.addCoverPhoto")}
              >
                {shownCover ? (
                  <Image
                    source={coverUri ? { uri: coverUri } : storageImageSource(shownCover, 600)}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : (
                  <>
                    <Icon name="ImagePlus" size={22} color="#A1A1AA" />
                    <Text style={styles.faint}>{t("events.addCoverPhoto")}</Text>
                  </>
                )}
              </Pressable>
              {!!shownCover && (
                <KeepDarkScope>
                  <Pressable
                    style={styles.coverRemove}
                    onPress={removeCover}
                    disabled={busy}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={t("events.removeCover")}
                  >
                    <Icon name="X" size={16} color="#FFFFFF" />
                  </Pressable>
                </KeepDarkScope>
              )}
            </View>
          </View>

          {!editing && (
            <View style={{ gap: 8 }}>
              {presets.length > 0 && label(labels.local)}
              {presets.map(item => (
                <View key={item.title} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={labels.use + " " + item.title}
                    disabled={!canLoad} style={{ flex: 1, paddingVertical: 8, opacity: canLoad ? 1 : 0.5 }}
                    onPress={() => loadPreset(item)}>
                    <Text numberOfLines={1} style={styles.label}>{item.title}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setPresets(rows => rows.filter(row => row.title !== item.title))}>
                    <Text style={{ color: "#FCA5A5", padding: 8 }}>{labels.remove}</Text>
                  </Pressable>
                </View>
              ))}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {preset && (presets.length < 8 || presets.some(p => p.title === preset.title)) && (
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => setPresets(rows => savePreset(rows, preset))}>
                    <Text style={styles.presetButton}>{labels.save}</Text>
                  </Pressable>
                )}
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => {
                  setStart(nextWeek(start));
                  if (end) setEnd(nextWeek(end));
                }}>
                  <Text style={styles.presetButton}>{labels.week}</Text>
                </Pressable>
              </View>
            </View>
          )}
          <View>
            {label(t("events.eventName"))}
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={t("events.eventNamePlaceholder")}
              placeholderTextColor="#71717A"
              style={styles.input}
              maxLength={120}
            />
          </View>

          <View>
            {label(`${t("events.startDate")} · ${t("events.startTime")}`)}
            {whenRow("start", startLabel)}
          </View>
          <View>
            {label(`${t("events.endDate")} · ${t("events.endTime")} (${t("events.optional")})`)}
            {whenRow("end", endLabel)}
          </View>

          {!!picker && (
            <DateTimePicker
              value={pickerValue}
              mode={picker.mode}
              display={Platform.OS === "ios" ? "spinner" : "default"}
              minimumDate={picker.mode === "date" && !editing ? new Date() : undefined}
              onChange={(_e, d) => onPicked(d)}
            />
          )}
          {Platform.OS === "ios" && !!picker && (
            <KitButton label={t("common.done")} onPress={() => setPicker(null)} style={{ alignSelf: "flex-end" }} />
          )}

          <View>
            {label(t("events.location"))}
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder={t("events.locationPlaceholder")}
              placeholderTextColor="#71717A"
              style={styles.input}
              autoCapitalize="none"
            />
          </View>

          <View>
            {label(t("events.description"))}
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder={t("events.descriptionPlaceholder")}
              placeholderTextColor="#71717A"
              style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
              multiline
              maxLength={2000}
            />
          </View>

          {!!reminding?.minutes && (
            <EventReminderFields minutes={reminding.minutes} who={reminding.who} startsAt={start} hasCommunity={!!(event?.community_id ?? communityId)}
              onMinutes={(minutes) => setRemind({ who: reminding.who, minutes })} onWho={(who) => setRemind({ minutes: reminding.minutes, who })} />
          )}

          {!editing && (
            <>
              <SwitchLine style={styles.toggleRow}>
                <Icon name={isPrivate ? "Lock" : "Globe"} size={16} color="#A1A1AA" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleTitle}>{t("events.privateEvent")}</Text>
                  <Text style={styles.faint}>{t("events.privateEventHint")}</Text>
                </View>
                <CustomSwitch value={isPrivate} onValueChange={setIsPrivate} accessibilityLabel={t("events.privateEvent")} />
              </SwitchLine>
              {DIGITAL_PURCHASES_ENABLED && (
                <SwitchLine style={styles.toggleRow}>
                  <DhbCoin size={16} />
                  <Text style={[styles.toggleTitle, { flex: 1 }]}>{t("events.chargeEntryFee")}</Text>
                  <CustomSwitch value={hasFee} onValueChange={setHasFee} accessibilityLabel={t("events.chargeEntryFee")} />
                </SwitchLine>
              )}
              {hasFee && (
                <View>
                  {label(t("events.amount"))}
                  <TextInput
                    value={fee}
                    onChangeText={(v) => setFee(sanitizeAmountInput(v))}
                    placeholder="100"
                    placeholderTextColor="#71717A"
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                </View>
              )}
            </>
          )}

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.row}>
            <KitButton variant="quiet" label={t("events.cancel")} onPress={onClose} disabled={busy} style={[{ flex: 1 }]} />
            <KitButton
              label={uploading ? t("stages.uploadingCover") : editing ? t("events.saveChanges") : t("events.createEvent")}
              icon={busy ? <ButtonLoader /> : undefined}
              onPress={submit}
              disabled={!valid || busy}
              style={[{ flex: 1 }]}
            />
          </View>
        </SheetScrollView>
      </KeyboardAvoidingView>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  presetButton: { color: "#F4F4F5", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.09)", fontWeight: "600" },
  body: { padding: 18, gap: 14, paddingBottom: 30 },
  title: { color: "#fff", fontSize: 18, fontWeight: "700" },
  label: { color: "#A1A1AA", fontSize: 12, marginBottom: 6 },
  faint: { color: "#71717A", fontSize: 12 },
  cover: { height: 130, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center", gap: 6, overflow: "hidden" },
  coverRemove: { position: "absolute", top: 8, right: 8, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" },
  input: { color: "#fff", fontSize: 15, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  pickerBtn: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)" },
  pickerText: { color: "#fff", fontSize: 14 },
  placeholder: { color: "#71717A" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  toggleTitle: { color: "#fff", fontSize: 14, fontWeight: "600" },
  error: { color: "#F87171", fontSize: 13 },
});
