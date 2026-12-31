/**
 * "Send to each": a message, voice note, video or Riftn post to everyone on a
 * Friends list (or the people picked on it), each in their own private chat,
 * now or later. Same as web ListBroadcastSheet. The server says who gets it
 * and holds the limits, and goes on sending when this is closed.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Image, Pressable, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Avatar from "../common/Avatar";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useWhenLabel } from "../DM/ScheduledMessages";
import { KitButton, ScenePane, useKitColors } from "../page/PageKit";
import TipVoiceNote from "../Tip/TipVoiceNote";
import GlassModal from "../ui/GlassModal";
import Icon, { type IconName } from "../ui/Icon";
import StatusNote from "../ui/StatusNote";
import ScheduleSheet from "../Upload/ScheduleSheet";
import { ButtonLoader } from "../DeHubLoader";
import { useDmVoiceLimit } from "../../hooks/useVoiceReplyLimit";
import { toastError, toastSuccess } from "../../libs";
import { parseDehubLink, SHARE_ORIGIN } from "../../libs/dehub-links";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { getMyPosts, type FollowListItem } from "../../services/user.service";
import { FIELD_TEXT } from "../../theme/inputs";
import {
  BroadcastRefused,
  broadcastText,
  LIST_MAX_DAYS,
  LIST_MESSAGE_MAX,
  LIST_PER_SEND,
  listBroadcasts,
  planBroadcast,
  sendBroadcast,
  stopBroadcast,
  uniqueRecipients,
  type BroadcastKind,
  type BroadcastMedia,
  type BroadcastSkip,
} from "../../libs/list-broadcast";

const MUTED = "#A1A1AA";
const SENT_KEY = ["list-broadcasts"];
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const FIELD = { backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 12, paddingHorizontal: 12, color: "#fff" } as const;
/** Why someone is left out. Switching these messages off reads as "not taking messages": that is theirs to say. */
const SKIP_LINES: { reasons: BroadcastSkip[]; key: string }[] = [
  { reasons: ["stranger"], key: "network.broadcast.outStranger" },
  { reasons: ["closed", "opted_out"], key: "network.broadcast.outClosed" },
  { reasons: ["paid"], key: "network.broadcast.outPaid" },
  { reasons: ["blocked"], key: "network.broadcast.outBlocked" },
  { reasons: ["encrypted"], key: "network.broadcast.outEncrypted" },
];

interface Props {
  visible: boolean;
  recipients: string[];
  /** Rows already on screen, for the faces beside "To". */
  people: FollowListItem[];
  me?: string | null;
  onClose: () => void;
}

/** Same size and look as the voice button beside them. */
function Chip({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.06)", opacity: disabled ? 0.45 : 1 }}
    >
      <Icon name={icon} size={14} color="#F9FBFF" />
      <Text style={{ color: "#F9FBFF", fontSize: 13, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function ListBroadcastSheet({ visible, recipients, people: rows, me, onClose }: Props) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const queryClient = useQueryClient();
  const whenLabel = useWhenLabel();
  const [text, setText] = useState("");
  const [sharing, setSharing] = useState(false);
  const [link, setLink] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [media, setMedia] = useState<BroadcastMedia | null>(null);
  const [recording, setRecording] = useState(false);
  const [sendAt, setSendAt] = useState<Date | null>(null);
  const [picking, setPicking] = useState(false);
  const [showOut, setShowOut] = useState(false);
  const [percent, setPercent] = useState(0);
  const voiceSeconds = Math.floor(useDmVoiceLimit(visible, me) / 1000);

  const people = useMemo(() => uniqueRecipients(recipients, me), [recipients, me]);
  const faces = useMemo(() => rows.filter((r) => people.includes(r.user.address.toLowerCase())).slice(0, 5), [rows, people]);
  const parsed = useMemo(() => (link.trim() ? parseDehubLink(link.trim()) : null), [link]);
  const kind: BroadcastKind = media?.kind ?? (sharing ? "share" : "message");
  const message = broadcastText(kind, kind === "voice" ? "" : text, parsed ? link.trim() : undefined);
  const tooMany = people.length > LIST_PER_SEND;

  const plan = useQuery({
    queryKey: ["list-broadcast-plan", kind, sendAt?.getTime() ?? 0, people],
    queryFn: () => planBroadcast({ kind, recipients: people, sendAt }),
    enabled: visible && people.length > 0 && !tooMany,
    placeholderData: (before) => before,
    staleTime: 60_000,
    gcTime: 0,
    retry: false,
  });
  const reach = plan.data?.allowed.length;
  const out = (plan.data?.skipped ?? []).filter((s) => s.reason !== "self" && s.reason !== "invalid");

  const mine = useQuery({
    queryKey: ["list-share-my-posts"],
    queryFn: () => getMyPosts({ page: 0, unit: 12 }),
    enabled: visible && sharing && !parsed,
    staleTime: 60_000,
  });
  const posts = (mine.data?.result ?? []).filter((p: any) => p?.tokenId);

  const send = useMutation({
    mutationFn: () => sendBroadcast({ kind, text: message, recipients: people, sendAt }, plan.data!, media, setPercent),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: SENT_KEY }); },
    onError: () => setPercent(0),
  });
  const resetSend = send.reset;

  useEffect(() => {
    if (!visible) return;
    setText(""); setSharing(false); setLink(""); setLinkTitle(""); setMedia(null); setRecording(false);
    setSendAt(null); setPicking(false); setShowOut(false); setPercent(0);
    resetSend();
  }, [visible, resetSend]);

  const explain = (error: unknown, failed: string) => {
    if (!(error instanceof BroadcastRefused)) return t(failed);
    const key = ({
      duplicate: "network.broadcast.refusedDuplicate",
      daily_limit: "network.broadcast.refusedDaily",
      recipient_limit: "network.broadcast.refusedPeople",
    } as Record<string, string>)[error.code];
    return key ? t(key) : error.message;
  };
  const problem = tooMany ? t("network.broadcast.tooMany", { count: LIST_PER_SEND })
    : send.error ? explain(send.error, "creators.failedSubmit")
      : plan.error ? explain(plan.error, "network.broadcast.failed") : null;

  const written = media ? true : sharing ? !!parsed : !!message;
  const ready = written && !recording && !!reach && !tooMany && !plan.isError && !plan.isPlaceholderData;

  const pickVideo = async () => {
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], quality: 1 });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      if (asset.fileSize && asset.fileSize > VIDEO_MAX_BYTES) { toastError(t("network.broadcast.videoTooBig")); return; }
      setMedia({
        kind: "video",
        uri: asset.uri,
        name: asset.fileName || "video.mp4",
        mimeType: asset.mimeType || "video/mp4",
      });
    } catch (e) {
      toastError(e, t("network.broadcast.failed"));
    }
  };

  const remove = (onPress: () => void) => (
    <Pressable onPress={onPress} disabled={send.isPending} accessibilityRole="button" accessibilityLabel={t("common.remove")} hitSlop={12}>
      <Icon name="X" size={18} color="#fff" />
    </Pressable>
  );
  const attached = (icon: IconName, label: string, onRemove: () => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 }}>
      <Icon name={icon} size={18} color="#fff" />
      <Text style={{ flex: 1, color: "#fff", fontSize: 14 }} numberOfLines={2}>{label}</Text>
      {remove(onRemove)}
    </View>
  );
  const sent = send.data;

  return (
    <>
      <GlassModal visible={visible && !picking} onClose={() => { if (!send.isPending) onClose(); }} presentation="bottom" maxHeight="88%" scrollable>
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
          <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700", paddingTop: 8 }} numberOfLines={1}>{t("network.sendToEach")}</Text>

          {sent ? (
            <>
              <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", gap: 8, paddingVertical: 12 }}>
                <Icon name="Check" size={18} color="#fff" />
                <Text style={{ flex: 1, color: "#fff", fontSize: 14, lineHeight: 20 }}>
                  {sendAt
                    ? t("network.broadcast.booked", { count: sent.allowed.length, when: whenLabel(sent.sendAt) })
                    : t("network.broadcast.onItsWay", { count: sent.allowed.length })}
                </Text>
              </View>
              <KitButton label={t("common.done")} onPress={onClose} />
            </>
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 }}>
                <Text style={{ color: MUTED, fontSize: 14 }}>{t("dm.newDrawer.to")}</Text>
                {faces.length > 0 ? (
                  <View style={{ flexDirection: "row" }}>
                    {faces.map(({ user }, i) => (
                      <View key={user.address} style={{ marginLeft: i ? -8 : 0 }}>
                        <Avatar uri={getAvatarUrl(user.avatarImageUrl)} size={28} name={user.displayName || user.username || ""} />
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={{ flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" }} numberOfLines={1}>
                  {t("network.peopleCount", { count: reach ?? people.length, n: formatCount(reach ?? people.length) })}
                </Text>
                {out.length > 0 ? (
                  <Pressable onPress={() => setShowOut((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showOut }} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Text style={{ color: MUTED, fontSize: 13 }}>{t("network.broadcast.leftOut", { count: out.length })}</Text>
                    <Icon name={showOut ? "ChevronDown" : "ChevronRight"} size={14} color={MUTED} />
                  </Pressable>
                ) : null}
              </View>
              {showOut && out.length > 0 ? (
                <View style={{ gap: 6 }}>
                  {SKIP_LINES.map((line) => {
                    const n = out.filter((s) => line.reasons.includes(s.reason)).length;
                    return n ? (
                      <View key={line.key} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                        <Text style={{ color: MUTED, fontSize: 13 }}>{t(line.key)}</Text>
                        <Text style={{ color: "#fff", fontSize: 13 }}>{formatCount(n)}</Text>
                      </View>
                    ) : null;
                  })}
                </View>
              ) : null}

              {media?.kind === "video" ? attached("Video", media.name, () => setMedia(null)) : null}
              {sharing ? (
                parsed ? attached("Link", linkTitle || link.trim(), () => { setLink(""); setLinkTitle(""); }) : (
                  <>
                    <TextInput
                      value={link}
                      onChangeText={setLink}
                      placeholder={t("network.broadcast.pasteLink")}
                      placeholderTextColor={MUTED}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[FIELD_TEXT, FIELD, { height: 44 }]}
                    />
                    {mine.isLoading ? (
                      <PageContentSkeleton section shape="grid" count={3} columns={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
                    ) : posts.length > 0 ? (
                      <>
                        <Text style={{ color: MUTED, fontSize: 12, fontWeight: "500" }}>{t("network.broadcast.yourPosts")}</Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                          {posts.map((post: any) => {
                            const name = post.title || post.name || `#${post.tokenId}`;
                            return (
                              <Pressable
                                key={String(post.tokenId)}
                                onPress={() => { setLink(`${SHARE_ORIGIN}/app/post/${post.tokenId}`); setLinkTitle(name); }}
                                accessibilityRole="button"
                                accessibilityLabel={name}
                                style={{ width: "31%", gap: 4 }}
                              >
                                {post.imageUrl ? (
                                  <Image source={{ uri: post.imageUrl }} style={{ width: "100%", aspectRatio: 1, borderRadius: 10 }} />
                                ) : (
                                  <View style={{ width: "100%", aspectRatio: 1, borderRadius: 10, backgroundColor: kit.chipBg, padding: 6, justifyContent: "center" }}>
                                    <Text style={{ color: "#fff", fontSize: 11, textAlign: "center" }} numberOfLines={4}>{name}</Text>
                                  </View>
                                )}
                                <Text style={{ color: MUTED, fontSize: 11 }} numberOfLines={1}>{name}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </>
                    ) : null}
                  </>
                )
              ) : null}

              {/* A voice note goes on its own, like in a chat. */}
              {kind !== "voice" ? (
                <TextInput
                  value={text}
                  onChangeText={setText}
                  editable={!send.isPending}
                  multiline
                  maxLength={LIST_MESSAGE_MAX}
                  placeholder={kind === "message" ? t("network.broadcast.writeMessage") : t("network.broadcast.addNote")}
                  placeholderTextColor={MUTED}
                  style={[FIELD_TEXT, FIELD, { minHeight: kind === "message" ? 96 : 56, paddingVertical: 10, textAlignVertical: "top" }]}
                />
              ) : null}

              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 }}>
                {!sharing && media?.kind !== "video" ? (
                  <View style={recording || media ? { width: "100%" } : undefined}>
                    <TipVoiceNote
                      clip={media ? { uri: media.uri, mimeType: media.mimeType, seconds: media.seconds ?? 1 } : null}
                      onClip={(clip) => setMedia(clip && { kind: "voice", uri: clip.uri, mimeType: clip.mimeType, seconds: clip.seconds, name: clip.uri.split("/").pop() || "voice.m4a" })}
                      maxSeconds={voiceSeconds}
                      disabled={send.isPending}
                      label={t("chatMedia.voice")}
                      clipLabel={t("dm.trayVoice")}
                      onRecording={setRecording}
                    />
                  </View>
                ) : null}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                  {!media && !sharing && !recording ? (
                    <>
                      <Chip icon="Video" label={t("dm.video")} onPress={() => void pickVideo()} />
                      <Chip icon="Link" label={t("stories.post")} onPress={() => setSharing(true)} />
                    </>
                  ) : null}
                  {sharing ? <Chip icon="X" label={t("stories.post")} onPress={() => { setSharing(false); setLink(""); setLinkTitle(""); }} /> : null}
                  {!recording ? <Chip icon="Clock" label={sendAt ? whenLabel(sendAt) : t("events.now")} disabled={send.isPending} onPress={() => setPicking(true)} /> : null}
                </View>
              </View>

              {problem ? <StatusNote alert>{problem}</StatusNote>
                : <Text style={{ color: MUTED, fontSize: 12, lineHeight: 17 }}>{t("network.broadcast.privateNote")}</Text>}
              <KitButton
                label={send.isPending && media && percent > 0 && percent < 100
                  ? `${percent}%`
                  : t(sendAt ? "network.broadcast.scheduleTo" : "network.broadcast.sendTo", { count: reach ?? people.length })}
                onPress={() => send.mutate()}
                disabled={!ready || send.isPending}
                icon={send.isPending ? <ButtonLoader /> : undefined}
              />
            </>
          )}
        </View>
      </GlassModal>
      <ScheduleSheet
        visible={visible && picking}
        kind="message"
        scheduledDate={sendAt}
        onClose={() => setPicking(false)}
        onSchedule={(date) => {
          if (date && date.getTime() > Date.now() + LIST_MAX_DAYS * 86_400_000) { toastError(t("network.broadcast.tooFar", { count: LIST_MAX_DAYS })); return; }
          setSendAt(date);
        }}
      />
    </>
  );
}

/** Over the lists: messages still waiting for their time, each with a way to stop it. */
export function WaitingBroadcasts({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const whenLabel = useWhenLabel();
  const { flat } = useKitColors();
  const sent = useQuery({ queryKey: SENT_KEY, queryFn: listBroadcasts, enabled: active, staleTime: 30_000, retry: false });
  const stop = useMutation({
    mutationFn: stopBroadcast,
    onSuccess: () => toastSuccess(t("network.broadcast.stopped")),
    onError: (error) => toastError(error, t("network.broadcast.failed")),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SENT_KEY }),
  });
  const waiting = (sent.data ?? []).filter((b) => b.waiting > 0);
  if (!waiting.length) return null;
  return (
    <ScenePane edge openStyle={{ paddingVertical: 12 }}>
      <View style={{ paddingHorizontal: flat ? 16 : 12 }}>
        <Text style={{ color: MUTED, fontSize: 13, fontWeight: "500" }}>{t("network.broadcast.waiting")}</Text>
        {waiting.map((b) => (
          <View key={b._id} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 }}>
            <Icon name="Clock" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }} numberOfLines={1}>{b.text || t(b.kind === "voice" ? "dm.trayVoice" : "dm.video")}</Text>
              <Text style={{ color: MUTED, fontSize: 13 }} numberOfLines={1}>
                {`${whenLabel(b.sendAt)} · ${t("network.peopleCount", { count: b.waiting, n: formatCount(b.waiting) })}`}
              </Text>
            </View>
            <KitButton
              variant="quiet"
              label={t("stages.stop")}
              onPress={() => stop.mutate(b._id)}
              disabled={stop.isPending}
              icon={stop.isPending && stop.variables === b._id ? <ButtonLoader /> : undefined}
            />
          </View>
        ))}
      </View>
    </ScenePane>
  );
}
