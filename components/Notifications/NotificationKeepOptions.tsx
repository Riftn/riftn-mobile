import React, { useState } from "react";
import { Platform, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import PrimaryButton from "../ui/PrimaryButton";
import { useAppTheme } from "../../context/ThemeContext";
import {
  isInForLater,
  type KeepTarget,
  type KeptNotification,
  type NotificationKeepActions,
} from "../../hooks/useNotificationKeeps";
import { formatClockTime } from "../../libs/date.util";
import { reminderChoices, reminderWhen, type ReminderChoice } from "../../libs/reminder-times";
import { toastInfo, toastSuccess } from "../../libs/toast";

const CHOICE_LABEL: Record<ReminderChoice["key"], [string, string]> = {
  hour: ["notifications.remindHour", "In 1 hour"],
  evening: ["notifications.remindEvening", "This evening"],
  tomorrow: ["notifications.remindTomorrow", "Tomorrow"],
  week: ["notifications.remindWeek", "Next week"],
};

/** The top of a row's ⋯ sheet. `onRemind` swaps the sheet to the times. */
export function KeepOptions({ target, actions, onRemind, onClose }: {
  target: KeepTarget;
  actions: NotificationKeepActions;
  onRemind: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { keep, row } = target;
  const keepForLater = async () => {
    onClose();
    if (!(await actions.save(target, { kept: true }))) return;
    toastInfo(t("notifications.keptToast", "Kept at the top, in For later"), {
      actionLabel: t("common.undo", "Undo"),
      onActionPress: () => void (keep ? actions.save(target, { kept: false }) : actions.finish(row._id)),
    });
  };
  return (
    <>
      {keep && isInForLater(keep) && (
        <PrimaryButton neutral icon="Check" title={t("notifications.keepDone", "Done")}
          onPress={() => { onClose(); void actions.finish(keep.id); }} />
      )}
      {!keep?.kept && (
        <PrimaryButton neutral icon="Bookmark" title={t("notifications.keepForLater", "Keep for later")}
          onPress={() => void keepForLater()} />
      )}
      <PrimaryButton neutral icon="Clock" onPress={onRemind}
        title={keep?.remindAt ? t("notifications.changeReminder", "Change reminder") : t("notifications.remindMe", "Remind me")} />
      {!!keep?.remindAt && (
        <PrimaryButton neutral icon="X" title={t("notifications.cancelReminder", "Cancel reminder")}
          onPress={() => { onClose(); void actions.save(target, { remindAt: null }); }} />
      )}
    </>
  );
}

/** The times to pick from, or any other date and time. */
export function ReminderTimes({ target, actions, onWheel, onClose }: {
  target: KeepTarget;
  actions: NotificationKeepActions;
  /** The iOS wheels are showing: a pull on them turns them and must not move the sheet. */
  onWheel: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useAppTheme();
  const [choices] = useState(() => reminderChoices());
  // iOS has one wheel for both; Android asks for the day, then the time.
  const [picking, setPicking] = useState<"date" | "time" | "datetime" | null>(null);
  const [custom, setCustom] = useState(() => reminderChoices().find(({ key }) => key === "tomorrow")!.at);

  const remind = async (when: Date) => {
    onClose();
    if (await actions.save(target, { remindAt: when })) {
      toastSuccess(t("notifications.reminderSet", { when: reminderWhen(when), defaultValue: "Reminder set: {{when}}" }));
    }
  };
  const customReady = custom.getTime() > Date.now();

  return (
    <>
      {choices.map(({ key, at }) => (
        <PrimaryButton key={key} neutral onPress={() => void remind(at)}
          title={`${t(CHOICE_LABEL[key][0], CHOICE_LABEL[key][1])} · ${key === "week" ? reminderWhen(at) : formatClockTime(at)}`} />
      ))}
      {picking !== "datetime" && (
        <PrimaryButton neutral icon="Calendar" title={t("notifications.remindPick", "Pick a time")}
          onPress={() => {
            if (Platform.OS !== "ios") { setPicking("date"); return; }
            onWheel();
            setPicking("datetime");
          }} />
      )}
      {!!picking && (
        <DateTimePicker
          key={picking}
          value={custom}
          mode={picking}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          themeVariant={theme === "system-light" ? "light" : "dark"}
          minimumDate={picking === "time" ? undefined : new Date()}
          onChange={(event, value) => {
            if (Platform.OS === "ios") {
              if (value) setCustom(value);
              return;
            }
            if (event.type !== "set" || !value) { setPicking(null); return; }
            if (picking === "date") {
              const day = new Date(custom);
              day.setFullYear(value.getFullYear(), value.getMonth(), value.getDate());
              setCustom(day);
              setPicking("time");
              return;
            }
            const when = new Date(custom);
            when.setHours(value.getHours(), value.getMinutes(), 0, 0);
            setCustom(when);
            setPicking(null);
            // A time earlier today has gone by: the choice stays open to fix.
            if (when.getTime() > Date.now()) void remind(when);
          }}
        />
      )}
      {picking === "datetime" && (
        <PrimaryButton disabled={!customReady} onPress={() => void remind(custom)}
          title={`${t("notifications.remindSet", "Set")} · ${reminderWhen(custom)}`} />
      )}
    </>
  );
}

/** The line under a row that has a reminder: when it comes back, or that it has. */
export function ReminderNote({ keep }: { keep?: KeptNotification }) {
  const { t } = useTranslation();
  if (!keep?.remindAt && !keep?.remindedAt) return null;
  return (
    <View testID="notification-reminder-note" style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
      <Icon name="Clock" size={14} color="#A1A1AA" />
      <Text className="text-theme-neutrals-400" style={{ flexShrink: 1, fontSize: 13 }}>
        {keep.remindAt
          ? t("notifications.reminderAt", { when: reminderWhen(new Date(keep.remindAt)), defaultValue: "Reminder: {{when}}" })
          : t("notifications.reminded", "You asked to be reminded")}
      </Text>
    </View>
  );
}
