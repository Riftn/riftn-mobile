/**
 * The outside of a private live: ask to join, wait with everyone else, or read
 * that it was a no. It stands where the player would and mounts none of it.
 *
 * Behind it is only ever the cover the streamer picked. A blurred frame of the
 * live would still show what is on it.
 */
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { useAuthActions } from "../../context/AuthContext";
import { myPrivateLiveKey, useMyAddress, useMyPrivateLive } from "../../hooks/usePrivateLive";
import useKeyboard from "../../hooks/useKeyboard";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { toastError } from "../../libs/toast";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getLiveStream } from "../../services/live.service";
import { askToJoinLive, isPrivateLiveShut, leaveWaitingRoom, PRIVATE_LIVE_NOTE_MAX, type MyPrivateLive, type PrivateLiveView } from "../../services/private-live.service";

/** Two rows of four: enough to see it is a room of people. */
const FACES = 8;

interface Props {
  streamId: string;
  view: PrivateLiveView;
  host: { username?: string; displayName?: string; address?: string; avatarImageUrl?: string } | null;
  title?: string;
  cover?: string | null;
  /** The live is over; what is left behind the door is its replay. */
  ended?: boolean;
  /** The streamer said yes: load the live again, now with its video. */
  onOpened: () => void;
}

export default function PrivateLiveDoor({ streamId, view, host, title, cover, ended, onOpened }: Props) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { isVisible: typing } = useKeyboard();
  const { requireAuth } = useAuthActions();
  const me = useMyAddress();
  const { data: mine } = useMyPrivateLive(streamId);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const status = mine?.status ?? view.status;
  const askNote = mine?.askNote ?? !!view.askNote;
  const opened = status === "accepted" || status === "host";
  const waiting = status === "waiting";
  const refused = status === "declined" || status === "removed";
  const over = !!ended && !refused && !opened;
  const name = personName(host ?? {});

  // Open it only once the live itself reads as open, or the player would
  // mount on a row served just before the yes and be sent straight back here.
  useEffect(() => {
    if (!opened) return;
    let gone = false;
    const read = () => getLiveStream(streamId, { history: false })
      .then((res: any) => { if (!gone && !isPrivateLiveShut((res?.result ?? res)?.privateLive)) onOpened(); })
      .catch(() => undefined);
    void read();
    const timer = setInterval(read, 3_000);
    return () => { gone = true; clearInterval(timer); };
  }, [opened, streamId, onOpened]);

  const act = async (run: () => Promise<MyPrivateLive>) => {
    if (busy) return;
    setBusy(true);
    try {
      // A read already on its way would put the old answer back.
      await queryClient.cancelQueries({ queryKey: myPrivateLiveKey(streamId, me) });
      queryClient.setQueryData(myPrivateLiveKey(streamId, me), await run());
    } catch (error) {
      toastError((error as Error)?.message || t("privateLive.failed", { defaultValue: "That did not work. Try again." }));
    } finally {
      setBusy(false);
    }
  };
  const ask = () => { requireAuth(() => { void act(() => askToJoinLive(streamId, askNote ? note : undefined)); }); };
  const close = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home }, { pop: true });
  };
  const otherLives = () => navigation.popTo(ScreenNames.Root, { screen: ScreenNames.Home, params: { feedTab: "live" } });

  const heading = waiting && !over
    ? t("privateLive.inRoom", { defaultValue: "You're in the waiting room" })
    : refused
      ? t("privateLive.notThisTime", { defaultValue: "Not this time" })
      : opened
        ? t("privateLive.letIn", { defaultValue: "{{name}} let you in", name })
        : t("privateLive.title", { defaultValue: "{{name}}'s private live", name });
  const line = opened
    ? t("privateLive.opening", { defaultValue: "Opening the live" })
    : status === "removed"
      ? t("privateLive.removed", { defaultValue: "{{name}} took you out of this live.", name })
      : status === "declined"
        ? t("privateLive.declined", { defaultValue: "{{name}} didn't accept your request.", name })
        : over
          ? t("privateLive.over", { defaultValue: "This live has ended. Only people who were let in can watch it again." })
          : waiting
            ? t("privateLive.waitingLine", { defaultValue: "Waiting now: {{formatted}}. The live opens here as soon as {{name}} lets you in.", formatted: formatCount(Math.max(1, mine?.waiting ?? 1)), name })
            : askNote
              ? t("privateLive.askLineNote", { defaultValue: "Tell {{name}} who you are, then wait to be let in.", name })
              : t("privateLive.askLine", { defaultValue: "Only people {{name}} lets in can watch.", name });

  const isMe = (address?: string) => !!me && address?.toLowerCase() === me;
  const faces = [...(mine?.faces ?? [])].sort((a, b) => Number(isMe(b.address)) - Number(isMe(a.address))).slice(0, FACES);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.room}>
      {cover ? <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" blurRadius={40} transition={0} /> : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim]} />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Avatar uri={getAvatarUrl(host?.avatarImageUrl) || undefined} size={36} name={name} />
        <View style={styles.topText}>
          <Text numberOfLines={1} style={styles.topName}>{name}</Text>
          <Text numberOfLines={1} style={styles.topTitle}>
            {title || (ended ? t("privateLive.ended", { defaultValue: "Ended" }) : t("privateLive.liveNow", { defaultValue: "Live now" }))}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={close} style={styles.close}>
          <Icon name="X" size={22} color="#fff" />
        </Pressable>
      </View>

      <View style={styles.middle} accessibilityLiveRegion="polite">
        {typing ? null : waiting && !over && faces.length > 1 ? (
          <View style={styles.faces}>
            {faces.map((person) => (
              <View key={person.address} style={[styles.face, isMe(person.address) && styles.mine]}>
                <Avatar uri={getAvatarUrl(person.avatarImageUrl) || undefined} size={48} name={personName(person)} />
              </View>
            ))}
          </View>
        ) : (
          <View>
            <Avatar uri={getAvatarUrl(host?.avatarImageUrl) || undefined} size={84} name={name} />
            {!opened && (
              <View style={styles.badge}>
                <Icon name={waiting ? "Clock" : refused ? "X" : "Lock"} size={16} color="#111114" />
              </View>
            )}
          </View>
        )}
        <Text style={styles.heading}>{heading}</Text>
        <Text style={styles.line}>{line}</Text>
      </View>

      <View style={[styles.foot, { paddingBottom: typing ? 12 : Math.max(16, insets.bottom + 8) }]}>
        {refused || over ? (
          <KitButton variant="quiet" label={t("privateLive.otherLives", { defaultValue: "See other lives" })} onPress={otherLives} />
        ) : waiting ? (
          <KitButton variant="quiet" disabled={busy} label={t("privateLive.leave", { defaultValue: "Leave the waiting room" })}
            onPress={() => { void act(() => leaveWaitingRoom(streamId)); }} />
        ) : opened ? null : (
          <>
            {askNote && (
              <TextInput
                value={note}
                onChangeText={setNote}
                maxLength={PRIVATE_LIVE_NOTE_MAX}
                returnKeyType="send"
                onSubmitEditing={ask}
                placeholder={t("privateLive.notePlaceholder", { defaultValue: "Add a short note" })}
                placeholderTextColor="rgba(255,255,255,0.66)"
                accessibilityLabel={t("privateLive.notePlaceholder", { defaultValue: "Add a short note" })}
                style={styles.note}
              />
            )}
            <KitButton disabled={busy} label={t("privateLive.ask", { defaultValue: "Ask to join" })} onPress={ask} />
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: "#1C1C20", overflow: "hidden" },
  // Past the edges, so the blur has no pale rim.
  cover: { position: "absolute", top: -40, right: -40, bottom: -40, left: -40 },
  dim: { backgroundColor: "rgba(18,18,20,0.66)" },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 6 },
  topText: { flex: 1, minWidth: 0 },
  topName: { color: "#fff", fontSize: 14, fontWeight: "600" },
  topTitle: { color: "rgba(255,255,255,0.78)", fontSize: 12, marginTop: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  badge: {
    position: "absolute", right: -8, bottom: -8, width: 30, height: 30, borderRadius: 10,
    backgroundColor: "#fff", alignItems: "center", justifyContent: "center",
  },
  faces: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, maxWidth: 316 },
  face: { padding: 2, borderRadius: 16, borderWidth: 2, borderColor: "transparent" },
  mine: { borderColor: "#fff" },
  heading: { color: "#fff", fontSize: 19, fontWeight: "700", lineHeight: 25, textAlign: "center", marginTop: 22 },
  line: { color: "rgba(255,255,255,0.84)", fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 6, maxWidth: 300 },
  foot: { gap: 10, paddingHorizontal: 16 },
  note: {
    height: 44, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 0, fontSize: 15, color: "#fff",
    backgroundColor: "rgba(12,12,14,0.72)", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)",
  },
});
