/** For hosts, on the event: a reminder in their own words, now or later. Same as web's SendReminder. */
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { ButtonLoader } from "../DeHubLoader";
import { appLocale } from "../../libs/date.util";
import { toastError, toastSuccess } from "../../libs/toast";
import { eventRemindersKey, useEventReminders } from "../../hooks/useEventReminders";
import { MAX_REMINDER_TEXT, cancelReminder, sendReminder, type EventReminders, type ReminderAudience } from "../../libs/event-reminders";
import { ReminderAudiencePick, ReminderChip } from "./EventReminderFields";

const whenText = (date: Date) => date.toLocaleString(appLocale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function SendReminder({ eventId, wallet, hasCommunity, going, maybe }: {
  eventId: string; wallet: string; hasCommunity: boolean;
  /** People who would hear it, the host not counted. */
  going: number; maybe: number;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useEventReminders(eventId, true);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [at, setAt] = useState<Date | null>(null);
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [who, setWho] = useState<ReminderAudience>("going");
  const [busy, setBusy] = useState(false);
  if (!data?.notes) return null;

  const count = who === "members" ? null : who === "maybe" ? going + maybe : going;
  const ready = !busy && data.left > 0 && (at ? at.getTime() > Date.now() : count !== 0);
  const keep = (next: EventReminders) => queryClient.setQueryData(eventRemindersKey(eventId), next);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (error) { toastError(error); } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    const next = await sendReminder(eventId, wallet, { text: text.trim(), who, ...(at ? { at: at.toISOString() } : {}) });
    keep(next);
    setText("");
    setAt(null);
    setPicker(null);
    setOpen(false);
    toastSuccess(at ? t("events.reminderOn") : t("events.sentToCount", { count: next.sent ?? 0, defaultValue: "Sent to {{count}} people" }));
  });
  const onPicked = (picked?: Date) => {
    // Android shows one dialog at a time: the day, then the time.
    if (Platform.OS === "android") setPicker(picked && picker === "date" ? "time" : null);
    if (!picked || !at) return;
    const next = new Date(at);
    if (picker === "date") next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    setAt(next);
  };

  return (
    <View style={{ gap: 12 }}>
      {data.notes.map((note) => (
        <View key={note.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.when}>{whenText(new Date(note.at))}</Text>
            {!!note.text && <Text style={styles.faint} numberOfLines={1}>{note.text}</Text>}
          </View>
          <Pressable hitSlop={10} disabled={busy} accessibilityRole="button" accessibilityLabel={t("events.cancel")}
            onPress={() => run(async () => { keep(await cancelReminder(eventId, note.id)); })}>
            <Icon name="X" size={16} color="#A1A1AA" />
          </Pressable>
        </View>
      ))}
      {!open ? (
        <KitButton variant="quiet" label={t("events.sendReminder", { defaultValue: "Send a reminder" })} disabled={data.left < 1} onPress={() => setOpen(true)} />
      ) : (
        <View style={{ gap: 14 }}>
          <View>
            <Text style={styles.label}>{t("events.sendReminder", { defaultValue: "Send a reminder" })}</Text>
            <TextInput value={text} onChangeText={setText} maxLength={MAX_REMINDER_TEXT} autoFocus placeholder={t("events.typeMessage")} placeholderTextColor="#71717A" style={styles.input} />
          </View>
          <View>
            <Text style={styles.label}>{t("staking.when", { defaultValue: "When" })}</Text>
            <View style={styles.wrap}>
              <ReminderChip on={!at} label={t("events.now")} onPress={() => { setAt(null); setPicker(null); }} />
              <ReminderChip on={!!at} label={at ? whenText(at) : t("notifications.remindPick", { defaultValue: "Pick a time" })}
                onPress={() => { if (!at) setAt(new Date(Date.now() + 3600_000)); setPicker("date"); }} />
            </View>
            {!!picker && !!at && (
              <DateTimePicker value={at} mode={Platform.OS === "ios" ? "datetime" as never : picker} display={Platform.OS === "ios" ? "spinner" : "default"}
                minimumDate={new Date()} onChange={(_e, picked) => { if (Platform.OS === "ios") { if (picked) setAt(picked); } else onPicked(picked); }} />
            )}
          </View>
          <ReminderAudiencePick who={who} onChange={setWho} hasCommunity={hasCommunity} />
          <View style={styles.row}>
            <KitButton variant="quiet" label={t("events.cancel")} disabled={busy} onPress={() => setOpen(false)} style={{ flex: 1 }} />
            <KitButton label={count && !at ? t("events.sendToCount", { count, defaultValue: "Send to {{count}} people" }) : t("dm.send", { defaultValue: "Send" })}
              icon={busy ? <ButtonLoader /> : undefined} disabled={!ready} onPress={send} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: "#A1A1AA", fontSize: 12, marginBottom: 6 },
  when: { color: "#fff", fontSize: 14 },
  faint: { color: "#A1A1AA", fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: { color: "#fff", fontSize: 15, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)" },
});
