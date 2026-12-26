/**
 * The streamer's side of a private live: how many are waiting, and one list to
 * let people in, turn them down, or take someone out again.
 */
import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useKitColors } from "../page/PageKit";
import { DarkRoomProvider } from "../../context/ThemeContext";
import { privateLiveRequestsKey, useMyAddress, usePrivateLiveRequests } from "../../hooks/usePrivateLive";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { personName } from "../../libs/person-name";
import { toastError } from "../../libs/toast";
import { acceptAllPrivateLive, answerPrivateLive, type PrivateLiveAnswer, type PrivateLivePerson, type PrivateLiveRequests } from "../../services/private-live.service";

type Tab = "waiting" | "watching";

const REACH = { top: 4, bottom: 4, left: 2, right: 2 } as const;

export function PrivateLiveList({ streamId, data, failed, onRetry }: { streamId: string; data?: PrivateLiveRequests; failed?: boolean; onRetry: () => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const queryClient = useQueryClient();
  const me = useMyAddress();
  const [tab, setTab] = useState<Tab>("waiting");
  // Who has an answer on its way. A ref as well: two taps land before a render.
  const pending = useRef(new Set<string>());
  const [, redraw] = useState(0);

  const run = async (id: string, call: () => Promise<PrivateLiveRequests>) => {
    if (pending.current.has(id)) return;
    pending.current.add(id);
    redraw((n) => n + 1);
    const key = privateLiveRequestsKey(streamId, me);
    try {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, await call());
    } catch (error) {
      toastError((error as Error)?.message || t("privateLive.failed", { defaultValue: "That did not work. Try again." }));
      void queryClient.invalidateQueries({ queryKey: key });
    } finally {
      pending.current.delete(id);
      redraw((n) => n + 1);
    }
  };
  const answer = (kind: PrivateLiveAnswer, person: PrivateLivePerson) => { void run(person.address, () => answerPrivateLive(streamId, kind, person.address)); };

  const row = (person: PrivateLivePerson, group: Tab | "declined") => {
    const name = personName(person);
    const busy = pending.current.has(person.address);
    const word = (label: string, spoken: string, kind: PrivateLiveAnswer) => (
      <Pressable accessibilityRole="button" accessibilityLabel={spoken} hitSlop={REACH} disabled={busy} onPress={() => answer(kind, person)}>
        <View className="bg-theme-neutrals-700" style={[styles.key, styles.word]}><Text className="text-[13px] font-semibold text-white">{label}</Text></View>
      </Pressable>
    );
    return (
      <View key={person.address} className="border-b border-theme-neutrals-800" style={[styles.row, busy && styles.busy]}>
        <Avatar uri={getAvatarUrl(person.avatarImageUrl) || undefined} size={36} name={name} />
        <View style={styles.who}>
          <Text numberOfLines={1} className="text-sm font-semibold text-white">{name}</Text>
          {person.note ? <Text numberOfLines={2} className="text-[13px] text-theme-neutrals-300">{person.note}</Text> : null}
        </View>
        {group === "watching"
          ? word(t("privateLive.remove", { defaultValue: "Remove" }), t("privateLive.removeName", { defaultValue: "Remove {{name}}", name }), "remove")
          : group === "declined"
            ? word(t("privateLive.letInNow", { defaultValue: "Let in" }), t("privateLive.acceptName", { defaultValue: "Let {{name}} in", name }), "accept")
            : (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel={t("privateLive.declineName", { defaultValue: "Decline {{name}}", name })}
                  hitSlop={REACH} disabled={busy} onPress={() => answer("decline", person)}>
                  <View className="bg-theme-neutrals-700" style={styles.key}><Icon name="X" size={16} color="#fff" /></View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={t("privateLive.acceptName", { defaultValue: "Let {{name}} in", name })}
                  hitSlop={REACH} disabled={busy} onPress={() => answer("accept", person)}>
                  <View style={[styles.key, { backgroundColor: c.activeBg }]}><Icon name="Check" size={16} color={c.activeInk} /></View>
                </Pressable>
              </>
            )}
      </View>
    );
  };

  const waiting = data?.waitingCount ?? 0;
  const people = data?.[tab] ?? [];
  const declined = tab === "waiting" ? data?.declined ?? [] : [];

  return (
    <>
      <View className="flex-row items-center border-b border-theme-neutrals-800" style={styles.head}>
        {(["waiting", "watching"] as const).map((id) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)} style={styles.tab}>
            <Text className={tab === id ? "text-sm font-semibold text-white" : "text-sm font-semibold text-theme-neutrals-400"}>
              {id === "waiting" ? t("privateLive.tabWaiting", { defaultValue: "Waiting" }) : t("privateLive.tabWatching", { defaultValue: "Watching" })}
              {"  "}{formatCount(id === "waiting" ? waiting : data?.watchingCount ?? 0)}
            </Text>
            {tab === id && <View className="bg-white" style={styles.line} />}
          </Pressable>
        ))}
        <View style={styles.gap} />
        {tab === "waiting" && waiting > 1 && (
          <Pressable accessibilityRole="button" disabled={pending.current.has("all")} style={styles.tab}
            onPress={() => { void run("all", () => acceptAllPrivateLive(streamId)); }}>
            <Text className="text-[13px] font-semibold text-white">{t("privateLive.acceptAll", { defaultValue: "Accept all" })}</Text>
          </Pressable>
        )}
      </View>
      {!data ? (
        failed ? (
          <Pressable accessibilityRole="button" onPress={onRetry} className="py-5">
            <Text className="text-sm text-theme-neutrals-300">
              {t("privateLive.listFailed", { defaultValue: "Could not load the list." })} <Text className="font-semibold text-white">{t("common.retry", "Retry")}</Text>
            </Text>
          </Pressable>
        ) : <PageContentSkeleton section round count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
      ) : people.length ? people.map((person) => row(person, tab)) : (
        <Text className="py-5 text-[13px] leading-5 text-theme-neutrals-300">
          {tab === "waiting"
            ? t("privateLive.nobodyWaiting", { defaultValue: "Nobody is waiting." })
            : t("privateLive.nobodyWatching", { defaultValue: "Nobody is in yet. Let someone in from Waiting." })}
        </Text>
      )}
      {declined.length > 0 && (
        <>
          <Text className="pt-4 text-xs font-semibold text-theme-neutrals-300">{t("privateLive.turnedDown", { defaultValue: "Not let in" })}</Text>
          {declined.map((person) => row(person, "declined"))}
        </>
      )}
    </>
  );
}

/** The pill on the streamer's own live, and the list behind it. */
export default function PrivateLiveRequestsButton({ streamId }: { streamId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data, isError, refetch } = usePrivateLiveRequests(streamId, true, open);
  const waiting = data?.waitingCount ?? 0;
  return (
    <>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setOpen(true)}
        accessibilityLabel={t("privateLive.openList", { defaultValue: "Private live. Waiting: {{formatted}}", formatted: formatCount(waiting) })}>
        <View className="dark-surface" style={styles.pill}>
          <Icon name="Lock" size={14} color="#fff" />
          <Text style={styles.pillWord}>{t("privateLive.pill", { defaultValue: "Private" })}</Text>
          {waiting > 0 && <View style={styles.badge}><Text style={styles.badgeWord}>{formatCount(waiting)}</Text></View>}
        </View>
      </Pressable>
      {/* Dark in every theme, like the live behind it. */}
      <DarkRoomProvider>
        <KeepDarkScope>
          <GlassModal visible={open} onClose={() => setOpen(false)} presentation="bottom" scrollable dragFromContent maxHeight="72%">
            <View className="px-4 pb-4">
              <PrivateLiveList streamId={streamId} data={data} failed={isError} onRetry={() => { void refetch(); }} />
            </View>
          </GlassModal>
        </KeepDarkScope>
      </DarkRoomProvider>
    </>
  );
}

const styles = StyleSheet.create({
  head: { gap: 20 },
  tab: { minHeight: 44, justifyContent: "center" },
  line: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, borderRadius: 2 },
  gap: { flex: 1 },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  busy: { opacity: 0.45 },
  who: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
  key: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  word: { width: "auto", paddingHorizontal: 12 },
  pill: {
    height: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)",
  },
  pillWord: { color: "#fff", fontSize: 12, fontWeight: "600" },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, marginRight: -4, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  badgeWord: { color: "#111114", fontSize: 11, fontWeight: "700" },
});
