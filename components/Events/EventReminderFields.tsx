/** "Remind people before it starts" (Requests 6b2403cc), same as web's EventReminderFields. */
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { KitButton } from "../page/PageKit";
import {
  MAX_REMINDERS, MAX_REMINDER_MINUTES, REMINDER_CHOICES, beforeLabel, inTime, toggleMinutes, type ReminderAudience,
} from "../../libs/event-reminders";

export function ReminderChip({ on, label, disabled, onPress, grow }: { on: boolean; label: string; disabled?: boolean; onPress: () => void; grow?: boolean }) {
  // hsla: the light themes' tone pass flips hex, and would paint the picked chip's words in its own colour.
  const { isLight } = useAppTheme();
  const fill = isLight ? "hsla(240,6%,7%,1)" : "hsla(0,0%,100%,1)";
  const ink = isLight ? "hsla(0,0%,100%,1)" : "hsla(240,10%,4%,1)";
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[grow && { flex: 1 }, disabled && { opacity: 0.4 }]}>
      <View className={on ? undefined : "bg-white/5"} style={[styles.chip, on ? { backgroundColor: fill, borderColor: fill } : { borderColor: "rgba(255,255,255,0.1)" }]}>
        <Text className={on ? undefined : "text-white"} style={[styles.chipText, on && { color: ink }]} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function ReminderAudiencePick({ who, onChange, hasCommunity }: { who: ReminderAudience; onChange: (who: ReminderAudience) => void; hasCommunity: boolean }) {
  const { t } = useTranslation();
  return (
    <View>
      <Text style={styles.label}>{t("events.remindWho", { defaultValue: "Who gets it" })}</Text>
      <View style={styles.wrap}>
        <ReminderChip on={who === "going"} label={t("events.going")} onPress={() => onChange("going")} />
        <ReminderChip on={who === "maybe"} label={t("events.goingAndMaybe", { defaultValue: "Going and interested" })} onPress={() => onChange("maybe")} />
        {hasCommunity && <ReminderChip on={who === "members"} label={t("events.allMembers", { defaultValue: "All members" })} onPress={() => onChange("members")} />}
      </View>
    </View>
  );
}

export function EventReminderFields({ minutes, onMinutes, who, onWho, startsAt, hasCommunity }: {
  minutes: number[];
  onMinutes: (minutes: number[]) => void;
  who: ReminderAudience;
  onWho: (who: ReminderAudience) => void;
  startsAt: Date;
  hasCommunity: boolean;
}) {
  const { t } = useTranslation();
  const [other, setOther] = useState(false);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState(60);
  const wanted = Number(amount) * unit;
  const ready = Number.isInteger(wanted) && wanted >= 1 && wanted <= MAX_REMINDER_MINUTES && !minutes.includes(wanted) && inTime(startsAt, wanted);
  const shown = [...new Set<number>([...REMINDER_CHOICES, ...minutes])].sort((a, b) => b - a);
  const full = minutes.length >= MAX_REMINDERS;
  const add = () => {
    if (!ready) return;
    onMinutes(toggleMinutes(minutes, wanted));
    setAmount("");
    setOther(false);
  };

  return (
    <View style={{ gap: 14 }}>
      <View>
        <Text style={styles.label}>{t("events.remindBefore", { defaultValue: "Remind people before it starts" })}</Text>
        <View style={styles.wrap}>
          {shown.map((m) => {
            const on = minutes.includes(m);
            const possible = inTime(startsAt, m);
            return <ReminderChip key={m} on={on && possible} disabled={!possible || (full && !on)} label={beforeLabel(m, t)} onPress={() => onMinutes(toggleMinutes(minutes, m))} />;
          })}
          <ReminderChip on={other} disabled={full && !other} label={t("stores.podOther", { defaultValue: "Other" })} onPress={() => setOther((open) => !open)} />
        </View>
        {other && (
          <View style={{ gap: 8, marginTop: 8 }}>
            <View style={styles.row}>
              <TextInput value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" onSubmitEditing={add}
                accessibilityLabel={t("events.remindBefore", { defaultValue: "Remind people before it starts" })} style={styles.amount} />
              <ReminderChip grow on={unit === 1} label={t("events.minutes")} onPress={() => setUnit(1)} />
              <ReminderChip grow on={unit === 60} label={t("events.hours")} onPress={() => setUnit(60)} />
              <ReminderChip grow on={unit === 1440} label={t("events.days")} onPress={() => setUnit(1440)} />
            </View>
            <KitButton variant="quiet" label={t("readLanguages.add", { defaultValue: "Add" })} disabled={!ready} onPress={add} />
          </View>
        )}
      </View>
      {minutes.length > 0 && <ReminderAudiencePick who={who} onChange={onWho} hasCommunity={hasCommunity} />}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: "#A1A1AA", fontSize: 12, marginBottom: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  chip: { minHeight: 38, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  chipText: { fontSize: 13, fontWeight: "600" },
  amount: { width: 64, minHeight: 38, color: "#fff", fontSize: 15, textAlign: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)", padding: 0 },
});
