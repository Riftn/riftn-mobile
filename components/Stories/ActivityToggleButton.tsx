import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import type { ActivityToggle } from "./activity-play";
import { useStageReminder } from "../../hooks/useStageReminder";
import { getMyRsvps, toggleRsvp } from "../../services/events.service";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { toastError } from "../../libs/toast";

/** The main button when it is a switch: Remind me / Reminder set, I'm going / You're going. */
export function ActivityToggleButton({ toggle }: { toggle: ActivityToggle }) {
  if (toggle.type === "stageReminder") return <StageReminder spaceId={toggle.spaceId} />;
  if (toggle.type === "rsvp") return <Rsvp eventId={toggle.eventId} />;
  return null;
}

function Shell({ on, busy, icon, label, onPress }: { on: boolean; busy?: boolean; icon?: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [styles.cta, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!busy }} accessibilityLabel={label}>
      <View style={styles.inner}>
        {icon ? <Icon name={icon as never} size={18} color="hsla(240,8%,7%,1)" /> : null}
        <Text style={styles.text} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

function StageReminder({ spaceId }: { spaceId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { hasReminder, toggleReminder, isToggling } = useStageReminder(spaceId);
  return (
    <Shell on={hasReminder} busy={isToggling} icon={hasReminder ? "BellRing" : "Bell"}
      label={hasReminder ? t("stories.play.reminderSet", { defaultValue: "Reminder set" }) : t("stories.play.remindMe", { defaultValue: "Remind me" })}
      onPress={() => requireAuth(toggleReminder)} />
  );
}

function Rsvp({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address || "").toLowerCase();
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: ["my-rsvps", wallet], queryFn: () => getMyRsvps(wallet), enabled: !!wallet, staleTime: 60_000 });
  const [busy, setBusy] = useState(false);
  const status = mine.data?.[eventId];
  const going = status === "going" || status === "approved";
  const press = () => requireAuth(async () => {
    if (!wallet) return;
    setBusy(true);
    try {
      await toggleRsvp(eventId, going ? "remove" : "going", wallet);
      await queryClient.invalidateQueries({ queryKey: ["my-rsvps", wallet] });
      void queryClient.invalidateQueries({ queryKey: ["event-rsvps", eventId] });
    } catch {
      toastError(t("events.rsvpFailed", { defaultValue: "Could not update your RSVP" }));
    } finally {
      setBusy(false);
    }
  });
  return (
    <Shell on={going} busy={busy} icon={going ? "Check" : undefined}
      label={going ? t("stories.play.youreGoing", { defaultValue: "You're going" }) : t("stories.play.imGoing", { defaultValue: "I'm going" })}
      onPress={press} />
  );
}

const styles = StyleSheet.create({
  cta: { flex: 1, height: 44, borderRadius: 10 },
  inner: { flex: 1, borderRadius: 10, backgroundColor: "hsla(0,0%,100%,1)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  text: { color: "hsla(240,8%,7%,1)", fontSize: 14, fontWeight: "700" },
});
