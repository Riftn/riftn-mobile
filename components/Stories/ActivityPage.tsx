import React, { Suspense, lazy, useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ActivityPlay, ActivityShow } from "./activity-play";
import { colors } from "./activity";
import { avatarOf } from "./story-utils";
import { supabase } from "../../services/supabase";
import { getLiveChatMessages } from "../../services/livechat.service";
import { getEventRsvps } from "../../services/events.service";
import { useStageReminderFaces } from "../../hooks/useStageReminder";
import GeneratedEventCover from "../Events/GeneratedEventCover";
import { NftArt } from "../NftMarket/NftTile";
import { formatCount } from "../../libs/format-count";

const JackpotSlide = lazy(() => import("../Jackpot/JackpotSlide"));
const LiveFeedPreview = lazy(() => import("../common/LiveFeedPreview"));

const faceOf = (address: string, avatar?: string | null) =>
  avatarOf({ address, avatarImageUrl: avatar ?? null, username: null, displayName: null }, 64);

/**
 * One page of activity inside the Stories viewer (concept 12-21): a live plays
 * with its chat floating in, a stage shows who is talking, a lobby who is in,
 * something coming up counts down, a replay plays, a mint shows the art, an
 * event its cover and who is going, a post its card.
 */
/** The first few pages of a visit say that the picture opens; after that it is known. */
let hinted = 0;
const HINTS = 3;

export function ActivityPage({ play, cover, face, own, paused, muted, onReady }: {
  play: ActivityPlay;
  own?: boolean;
  cover: string | null;
  face: string | null;
  paused: boolean;
  muted: boolean;
  onReady: () => void;
}) {
  const { t } = useTranslation();
  const tint = colors[play.kind];
  const hint = play.kind === "stream" || play.kind === "stage" || play.kind === "lobby"
    ? t("stories.do.tapJoin", { defaultValue: "Tap to join" })
    : play.kind === "replay" ? t("stories.do.tapWatch", { defaultValue: "Tap to keep watching" })
    : t("stories.do.tapOpen", { defaultValue: "Tap to open" });
  const show = play.show;
  const [hinting] = useState(() => hinted < HINTS);
  return (
    <View style={[StyleSheet.absoluteFill, styles.root]}>
      {play.live ? (
        <LiveSlide play={play} own={own} cover={cover} paused={paused} muted={muted} onReady={onReady} />
      ) : show ? (
        <ShowSlide show={show} play={play} cover={cover} face={face} paused={paused} muted={muted} tint={tint} onReady={onReady} />
      ) : (
        <CoverSlide play={play} cover={cover} face={face} tint={tint[0]} onReady={onReady} />
      )}
      {hinting ? <TapHint text={hint} low={show?.type === "stage"} /> : null}
    </View>
  );
}

/** Fades in over the picture and out again; nothing stays on it. */
function TapHint({ text, low }: { text: string; low: boolean }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    hinted += 1;
    const show = Animated.sequence([
      Animated.delay(500),
      Animated.timing(opacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.delay(1800),
      Animated.timing(opacity, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]);
    show.start();
    return () => show.stop();
  }, [opacity]);
  return (
    <Animated.View style={[styles.hint, low && { top: "68%" }, { opacity }]} pointerEvents="none">
      <View style={styles.hintBox}><Text style={styles.hintText} numberOfLines={1}>{text}</Text></View>
    </Animated.View>
  );
}

function LiveSlide({ play, own, cover, paused, muted, onReady }: { play: ActivityPlay; own?: boolean; cover: string | null; paused: boolean; muted: boolean; onReady: () => void }) {
  const { t } = useTranslation();
  useEffect(() => { onReady(); }, [onReady]);
  const live = play.live!;
  // The room is named after the post. Any other id reads the public chat.
  const chat = useQuery({
    queryKey: ["story-live-chat", live.streamId],
    enabled: !!live.tokenId,
    queryFn: async () => (await getLiveChatMessages({ roomId: `stream:${live.tokenId}`, limit: 8 })).messages,
    refetchInterval: 4000,
    staleTime: 3000,
    retry: false,
  });
  // Newest first from the server; the last three read downwards.
  const lines = (chat.data ?? []).filter(m => m.messageType === "text" && m.content?.trim()).slice(0, 3).reverse();
  return (
    <>
      <Suspense fallback={cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}>
        <LiveFeedPreview sound={!muted} url={live.urls[0]} thumbnail={cover ?? undefined} active paused={paused} streamId={live.streamId} isOwner={own} />
      </Suspense>
      <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0.72)"]} style={styles.liveShade} />
      <View style={styles.liveBadges} pointerEvents="none">
        <Text style={[styles.badge, styles.livePill]}>{t("stories.play.live", { defaultValue: "LIVE" })}</Text>
        {play.crowd ? <Text style={[styles.badge, styles.crowd]}>{play.crowd}</Text> : null}
      </View>
      {lines.length ? (
        <View style={styles.chat} pointerEvents="none">
          {lines.map(m => {
            const pic = faceOf(m.senderAddress, m.sender?.avatarUrl);
            return (
              <View key={m._id} style={styles.chatLine}>
                <View style={styles.chatFace}>{pic ? <Image source={{ uri: pic }} style={StyleSheet.absoluteFill} /> : null}</View>
                <Text style={styles.chatName} numberOfLines={1}>{m.sender?.displayName || m.sender?.username || ""}</Text>
                <Text style={styles.chatText} numberOfLines={1}>{m.content}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </>
  );
}

function CoverSlide({ play, cover, face, tint, onReady }: { play: ActivityPlay; cover: string | null; face: string | null; tint: string; onReady: () => void }) {
  const [broken, setBroken] = useState(false);
  const picture = broken ? null : cover;
  useEffect(() => {
    if (!picture) return onReady();
    const id = setTimeout(onReady, 4000);
    return () => clearTimeout(id);
  }, [picture, onReady]);
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.16 }]} />
      {picture ? <Image source={{ uri: picture }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} contentFit="cover" blurRadius={28} /> : null}
      <View style={styles.body}>
        {picture ? (
          <Image source={{ uri: picture }} style={styles.cover} contentFit="contain" onLoad={onReady} onError={() => setBroken(true)} />
        ) : (
          <View style={[styles.face, { borderColor: tint }]}>
            {face ? <Image source={{ uri: face }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </View>
        )}
        <Words play={play} />
      </View>
    </>
  );
}

function Words({ play, detail }: { play: ActivityPlay; detail?: string | null }) {
  const line = detail ?? play.detail;
  return (
    <>
      {play.title ? <Text style={styles.title} numberOfLines={3}>{play.title}</Text> : null}
      {line ? <Text style={styles.detail} numberOfLines={1}>{line}</Text> : null}
    </>
  );
}

function ShowSlide({ show, play, cover, face, paused, muted, tint, onReady }: {
  show: ActivityShow; play: ActivityPlay; cover: string | null; face: string | null; paused: boolean; muted: boolean; tint: string[]; onReady: () => void;
}) {
  switch (show.type) {
    case "stage": return <StageSlide spaceId={show.spaceId} play={play} tint={tint} onReady={onReady} />;
    case "lobby": return <LobbySlide show={show} play={play} onReady={onReady} />;
    case "countdown": return <CountdownSlide at={show.at} spaceId={show.spaceId} play={play} tint={tint} onReady={onReady} />;
    case "replay": return <ReplaySlide url={show.url} cover={cover} paused={paused} muted={muted} onReady={onReady} />;
    case "mint": return <MintSlide postId={show.postId} price={show.price} play={play} cover={cover} tint={tint} onReady={onReady} />;
    case "event": return <EventSlide eventId={show.eventId} place={show.place} going={show.going} play={play} cover={cover} onReady={onReady} />;
    case "jackpot": return <Suspense fallback={null}><JackpotSlide onReady={onReady} /></Suspense>;
    case "post": return <PostSlide text={show.text} video={show.video} play={play} cover={cover} face={face} paused={paused} tint={tint} onReady={onReady} />;
  }
}

function StageSlide({ spaceId, play, tint, onReady }: { spaceId: string; play: ActivityPlay; tint: string[]; onReady: () => void }) {
  const { t } = useTranslation();
  useEffect(() => { onReady(); }, [onReady]);
  const speakers = useQuery({
    queryKey: ["story-stage-speakers", spaceId],
    queryFn: async () => {
      const { data } = await supabase.from("space_participants")
        .select("wallet_address, username, avatar, role")
        .eq("space_id", spaceId).in("role", ["host", "co_host", "speaker"]).is("left_at", null).limit(9);
      return ((data ?? []) as { wallet_address: string; username: string | null; avatar: string | null; role: string }[])
        .sort((a, b) => Number(b.role === "host") - Number(a.role === "host"));
    },
    refetchInterval: 10_000,
    retry: false,
  });
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: tint[1] + "55" }]}>
      {play.title ? <Text style={styles.title} numberOfLines={3}>{play.title}</Text> : null}
      <View style={styles.grid}>
        {(speakers.data ?? []).slice(0, 6).map(p => {
          const pic = faceOf(p.wallet_address, p.avatar);
          return (
            <View key={p.wallet_address} style={styles.speaker}>
              <View style={[styles.speakerFace, p.role === "host" && { borderColor: tint[0], borderWidth: 3 }]}>
                {pic ? <Image source={{ uri: pic }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              </View>
              <Text style={styles.speakerName} numberOfLines={1}>{p.username || p.wallet_address.slice(0, 6)}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.detail}>{t("stories.play.liveNow", { defaultValue: "Live now" })}{play.detail ? ` · ${play.detail}` : ""}</Text>
    </View>
  );
}

function LobbySlide({ show, play, onReady }: { show: Extract<ActivityShow, { type: "lobby" }>; play: ActivityPlay; onReady: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Image source={{ uri: show.cover }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onReady} onError={onReady} />
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <View style={styles.lobby}>
        <Text style={styles.lobbyGame}>{show.game}</Text>
        {play.title ? <Text style={styles.detail} numberOfLines={1}>{play.title}</Text> : null}
        <Text style={styles.detail}>{show.enter ? `${t("hq.hereNow", "In HQ now")} ${formatCount(show.players)}` : t("stories.play.lobbyPlayers", { players: show.players, max: show.max, defaultValue: "{{players}} of {{max}} players · starts when full" })}</Text>
      </View>
    </>
  );
}

function CountdownSlide({ at, spaceId, play, tint, onReady }: { at: string; spaceId?: string; play: ActivityPlay; tint: string[]; onReady: () => void }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { onReady(); const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [onReady]);
  const { total } = useStageReminderFaces(spaceId);
  const ms = Math.max(0, Date.parse(at) - now);
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), s = Math.floor(ms / 1000) % 60;
  const big = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m % 60}m` : `${m % 60}m ${String(s).padStart(2, "0")}s`;
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: tint[1] + "40" }]}>
      <Text style={styles.small}>{t("stories.play.startsIn", { defaultValue: "Starts in" })}</Text>
      <Text style={styles.clock}>{big}</Text>
      {play.title ? <Text style={styles.subtitle} numberOfLines={2}>{play.title}</Text> : null}
      {spaceId && total > 0 ? <Text style={styles.small}>{t("stories.play.reminded", { n: formatCount(total), defaultValue: "{{n}} reminded" })}</Text> : null}
    </View>
  );
}

function ReplaySlide({ url, cover, paused, muted, onReady }: { url: string; cover: string | null; paused: boolean; muted: boolean; onReady: () => void }) {
  useEffect(() => { onReady(); }, [onReady]);
  return (
    <Suspense fallback={cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}>
      <LiveFeedPreview replay sound={!muted} url={url} thumbnail={cover ?? undefined} active paused={paused} />
    </Suspense>
  );
}

function MintSlide({ postId, price, play, cover, tint, onReady }: { postId: string; price?: string | null; play: ActivityPlay; cover: string | null; tint: string[]; onReady: () => void }) {
  useEffect(() => { const id = setTimeout(onReady, 2500); return () => clearTimeout(id); }, [onReady]);
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: tint[1] + "30" }]}>
      <View style={styles.mintArt}>
        <NftArt uri={cover} postTokenId={postId} style={StyleSheet.absoluteFill} width={640} />
      </View>
      <Words play={play} detail={price ? [price, play.detail].filter(Boolean).join(" · ") : undefined} />
    </View>
  );
}

function EventSlide({ eventId, place, going, play, cover, onReady }: { eventId: string; place?: string | null; going?: number; play: ActivityPlay; cover: string | null; onReady: () => void }) {
  const { t } = useTranslation();
  const rsvps = useQuery({ queryKey: ["event-rsvps", eventId], queryFn: () => getEventRsvps(eventId), retry: false });
  const goingList = (rsvps.data ?? []).filter(r => r.status === "going" || r.status === "approved");
  const count = Math.max(going ?? 0, goingList.length);
  useEffect(() => { if (!cover) onReady(); }, [cover, onReady]);
  return (
    <>
      {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onReady} onError={onReady} />
        : <GeneratedEventCover event={{ id: eventId, title: play.title }} variant="art" style={StyleSheet.absoluteFill} />}
      <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.45)", "rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0.88)"]} locations={[0, 0.22, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.event}>
        {play.title ? <Text style={styles.eventTitle} numberOfLines={2}>{play.title}</Text> : null}
        <Text style={styles.detailLeft} numberOfLines={1}>{[play.detail, place].filter(Boolean).join(" · ")}</Text>
        {count > 0 ? (
          <View style={styles.going}>
            {goingList.slice(0, 4).map((r, i) => {
              const pic = faceOf(r.wallet_address);
              return <View key={r.id} style={[styles.goingFace, i > 0 && { marginLeft: -6 }]}>{pic ? <Image source={{ uri: pic }} style={StyleSheet.absoluteFill} /> : null}</View>;
            })}
            <Text style={styles.detailLeft}>{t("stories.play.going", { n: formatCount(count), defaultValue: "{{n}} going" })}</Text>
          </View>
        ) : null}
      </View>
    </>
  );
}

function PostSlide({ text, video, play, cover, face, paused, tint, onReady }: {
  text?: string | null; video?: string | null; play: ActivityPlay; cover: string | null; face: string | null; paused: boolean; tint: string[]; onReady: () => void;
}) {
  useEffect(() => { const id = setTimeout(onReady, 2500); return () => clearTimeout(id); }, [onReady]);
  const [broken, setBroken] = useState(false);
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: tint[1] + "30" }]}>
      <View style={styles.postCard}>
        {video ? (
          <View style={styles.postMedia}>
            <Suspense fallback={null}>
              <LiveFeedPreview replay sound={false} url={video} thumbnail={cover ?? undefined} active paused={paused} />
            </Suspense>
          </View>
        ) : cover && !broken ? (
          <Image source={{ uri: cover }} style={styles.postMedia} contentFit="cover" onLoad={onReady} onError={() => setBroken(true)} />
        ) : face ? (
          <View style={styles.postFace}><Image source={{ uri: face }} style={styles.postFaceImg} /></View>
        ) : null}
        {play.title || text ? (
          <View style={styles.postWords}>
            {play.title ? <Text style={styles.postTitle} numberOfLines={2}>{play.title}</Text> : null}
            {text && text !== play.title ? <Text style={styles.postText} numberOfLines={4}>{text}</Text> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: "#000", overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 24, paddingTop: 72, paddingBottom: 120 },
  body: { position: "absolute", top: 110, bottom: 110, left: 12, right: 12, alignItems: "center", justifyContent: "center", gap: 12 },
  cover: { width: "100%", flexShrink: 1, aspectRatio: 1, maxHeight: "70%", borderRadius: 12 },
  face: { width: 112, height: 112, borderRadius: 56, borderWidth: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.12)" },
  title: { color: "#fff", fontSize: 20, fontWeight: "700", textAlign: "center", lineHeight: 26, paddingHorizontal: 12 },
  subtitle: { color: "#fff", fontSize: 16, fontWeight: "600", textAlign: "center" },
  detail: { color: "rgba(255,255,255,0.78)", fontSize: 14, textAlign: "center" },
  detailLeft: { color: "rgba(255,255,255,0.8)", fontSize: 13 },
  small: { color: "rgba(255,255,255,0.7)", fontSize: 13 },
  hint: { position: "absolute", left: 0, right: 0, top: "48%", alignItems: "center" },
  hintBox: { backgroundColor: "rgba(0,0,0,0.62)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  hintText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  liveBadges: { position: "absolute", top: 64, left: 12, flexDirection: "row", gap: 6 },
  badge: { height: 22, lineHeight: 22, paddingHorizontal: 8, borderRadius: 6, overflow: "hidden", color: "#fff", fontSize: 11, fontWeight: "700" },
  livePill: { backgroundColor: "#e5343d" },
  crowd: { backgroundColor: "rgba(0,0,0,0.45)" },
  liveShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 300 },
  chat: { position: "absolute", left: 12, right: 72, bottom: 92, gap: 6 },
  chatLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  chatFace: { width: 18, height: 18, borderRadius: 9, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.2)" },
  chatName: { color: "#fff", fontSize: 13, fontWeight: "700", maxWidth: "40%" },
  chatText: { color: "#fff", fontSize: 13, flexShrink: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", width: 276, gap: 16 },
  speaker: { width: 76, alignItems: "center", gap: 6 },
  speakerFace: { width: 64, height: 64, borderRadius: 32, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.12)" },
  speakerName: { color: "rgba(255,255,255,0.8)", fontSize: 12, maxWidth: 76 },
  shade: { backgroundColor: "rgba(0,0,0,0.35)" },
  lobby: { position: "absolute", left: 0, right: 0, top: "28%", alignItems: "center", gap: 6, paddingHorizontal: 24 },
  lobbyGame: { color: "#fff", fontSize: 28, fontWeight: "700" },
  clock: { color: "#fff", fontSize: 56, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  mintArt: { width: "78%", maxWidth: 320, aspectRatio: 3 / 4, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  event: { position: "absolute", left: 12, right: 12, bottom: 80, gap: 4 },
  eventTitle: { color: "#fff", fontSize: 24, fontWeight: "700", lineHeight: 29 },
  going: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  goingFace: { width: 22, height: 22, borderRadius: 11, overflow: "hidden", borderWidth: 2, borderColor: "#000", backgroundColor: "rgba(255,255,255,0.2)" },
  postCard: { width: "100%", borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  postMedia: { width: "100%", aspectRatio: 4 / 5, maxHeight: 420 },
  postFace: { padding: 12 },
  postFaceImg: { width: 36, height: 36, borderRadius: 18 },
  postWords: { padding: 12, gap: 4 },
  postTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  postText: { color: "rgba(255,255,255,0.78)", fontSize: 13, lineHeight: 18 },
});
