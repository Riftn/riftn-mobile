import React, { Suspense, lazy, useCallback, useEffect, useId, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useIsFocused } from "@react-navigation/native";
import type { TFunction } from "i18next";
import type { ActivityPlay, ActivityShow } from "./activity-play";
import { colors, timeLeft } from "./activity";
import { useTopTv } from "./useShelfTv";
import { CardMelt, CardWords } from "./CardWords";
import { REACTIONS_HEIGHT } from "./CardFoot";
import { storedAvatarSources } from "../../libs/misc";
import { supabase } from "../../services/supabase";
import { getLiveChatMessages } from "../../services/livechat.service";
import { getEventRsvps } from "../../services/events.service";
import { useStageReminderFaces } from "../../hooks/useStageReminder";
import GeneratedEventCover from "../Events/GeneratedEventCover";
import { NftArt } from "../NftMarket/NftTile";
import { formatCount } from "../../libs/format-count";

const LiveFeedPreview = lazy(() => import("../common/LiveFeedPreview"));

/** Their stored picture, else the one their wallet has now. */
const faceOf = (address: string, avatar?: string | null, size = 64) => storedAvatarSources(avatar, address, size).uri;

// hsla, not hex: System Light flips neutral hex colours.
const WHITE = "hsla(0,0%,100%,1)";
const BLACK = "hsla(0,0%,0%,1)";

const viewsLine = (views: number | null | undefined, t: TFunction) =>
  views ? t("stories.spot.views", { n: formatCount(views), defaultValue: "{{n}} views" }) : null;

/**
 * One page of activity inside the Stories viewer: the thing itself fills the
 * card (the broadcast, the people on stage, the art, the poster, the time
 * left) and melts into its own dark colour under the words. Same as web.
 */
export function ActivityPage({ play, cover, face, own, paused, muted, onReady }: {
  play: ActivityPlay;
  own?: boolean;
  cover: string | null;
  face: string | null;
  paused: boolean;
  muted: boolean;
  onReady: () => void;
}) {
  // The card stands on the viewer's own backdrop (their face, blurred) until its
  // picture is there; a live without one, until its video is. Black in between
  // read as a broken page.
  const [arrived, setArrived] = useState(false);
  const ready = useCallback(() => { setArrived(true); onReady(); }, [onReady]);
  const bare = !arrived || (!!play.live && !cover);
  return (
    <View style={[StyleSheet.absoluteFill, styles.root, bare && styles.clear]}>
      {play.live ? (
        <LiveSlide play={play} own={own} cover={cover} paused={paused} muted={muted} onReady={ready} />
      ) : play.show ? (
        <ShowSlide show={play.show} play={play} cover={cover} face={face} paused={paused} muted={muted} onReady={ready} />
      ) : (
        <CoverSlide play={play} cover={cover} face={face} onReady={ready} />
      )}
    </View>
  );
}

/** The broadcast itself, with the newest chat lines over its words. */
function LiveSlide({ play, own, cover, paused, muted, onReady }: { play: ActivityPlay; own?: boolean; cover: string | null; paused: boolean; muted: boolean; onReady: () => void }) {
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
  // Newest first from the server; the last two read downwards.
  const lines = (chat.data ?? []).filter(m => m.messageType === "text" && m.content?.trim()).slice(0, 2).reverse();
  return (
    <>
      <Suspense fallback={cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}>
        <LiveFeedPreview inStory sound={!muted} url={live.urls[0]} thumbnail={cover ?? undefined} active paused={paused} streamId={live.streamId} isOwner={own} />
      </Suspense>
      <CardMelt src={cover} kind={play.kind} />
      <CardWords kind={play.kind} title={play.title} line={play.detail}>
        {lines.length ? (
          <View style={styles.chat}>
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
      </CardWords>
    </>
  );
}

/** A picture with a title, or the face on the activity colour when there is none. */
function CoverSlide({ play, cover, face, onReady }: { play: ActivityPlay; cover: string | null; face: string | null; onReady: () => void }) {
  const [broken, setBroken] = useState(false);
  const picture = broken ? null : cover;
  useEffect(() => {
    if (!picture) return onReady();
    const id = setTimeout(onReady, 4000);
    return () => clearTimeout(id);
  }, [picture, onReady]);
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors[play.kind][1], opacity: 0.4 }]} />
      {picture ? (
        <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onReady} onError={() => setBroken(true)} />
      ) : face ? <View style={styles.faceArea}><Image source={{ uri: face }} style={styles.face} contentFit="cover" /></View> : null}
      <CardMelt src={picture} kind={play.kind} />
      <CardWords kind={play.kind} title={play.title} line={play.detail} />
    </>
  );
}

function ShowSlide({ show, play, cover, face, paused, muted, onReady }: {
  show: ActivityShow; play: ActivityPlay; cover: string | null; face: string | null; paused: boolean; muted: boolean; onReady: () => void;
}) {
  switch (show.type) {
    case "stage": return <StageSlide spaceId={show.spaceId} play={play} face={face} onReady={onReady} />;
    case "lobby": return <LobbySlide show={show} play={play} onReady={onReady} />;
    case "countdown": return <CountdownSlide at={show.at} spaceId={show.spaceId} play={play} cover={cover} onReady={onReady} />;
    case "replay": return <ReplaySlide url={show.url} views={show.views} play={play} cover={cover} paused={paused} muted={muted} onReady={onReady} />;
    case "mint": return <MintSlide postId={show.postId} chain={show.chain} play={play} cover={cover} onReady={onReady} />;
    case "event": return <EventSlide eventId={show.eventId} at={show.at} place={show.place} going={show.going} play={play} cover={cover} onReady={onReady} />;
    case "tv": return <TvSlide url={show.url} play={play} cover={cover} paused={paused} muted={muted} onReady={onReady} />;
    case "post": return <PostSlide text={show.text} video={show.video} views={show.views} play={play} cover={cover} face={face} paused={paused} onReady={onReady} />;
  }
}

/** People per row, the host first and biggest. */
const STAGE_ROWS = [[1], [1], [1, 1], [1, 2], [2, 2], [2, 3], [2, 2, 2]];

/** Who is on stage: their faces fill the card. */
function StageSlide({ spaceId, play, face, onReady }: { spaceId: string; play: ActivityPlay; face: string | null; onReady: () => void }) {
  const insets = useSafeAreaInsets();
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
  const people = (speakers.data ?? []).slice(0, 6).map(p => ({ id: p.wallet_address, name: p.username, face: faceOf(p.wallet_address, p.avatar, 480), host: p.role === "host" }));
  // Before the room answers it is the host's own.
  const shown = people.length ? people : [{ id: "host", name: null, face, host: false }];
  const rows = STAGE_ROWS[shown.length];
  const [light, deep] = colors[play.kind];
  return (
    <>
      <View style={styles.stage}>
        {rows.map((size, row) => {
          const from = rows.slice(0, row).reduce((sum, n) => sum + n, 0);
          return (
            <View key={row} style={styles.stageRow}>
              {shown.slice(from, from + size).map(p => (
                <View key={p.id} style={styles.speaker}>
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: deep, opacity: 0.4 }]} />
                  {p.face ? <Image source={{ uri: p.face }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  {p.host && shown.length > 1 ? <View style={[StyleSheet.absoluteFill, { borderWidth: 3, borderColor: light }]} /> : null}
                  {/* The bottom row melts away, so its names sit at the top of the faces. */}
                  {shown.length > 1 && p.name ? (
                    <Text style={[styles.speakerName, row === rows.length - 1 ? { top: 9 } : { bottom: 8 }, row === 0 && rows.length === 1 && { top: insets.top + 70 }]} numberOfLines={1}>{p.name}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          );
        })}
      </View>
      <CardMelt kind={play.kind} fade="stage" />
      <CardWords kind={play.kind} title={play.title} line={play.detail} />
    </>
  );
}

function LobbySlide({ show, play, onReady }: { show: Extract<ActivityShow, { type: "lobby" }>; play: ActivityPlay; onReady: () => void }) {
  const { t } = useTranslation();
  const inside = Number.isFinite(show.max)
    ? t("stories.do.inside", { n: formatCount(show.players), max: show.max, defaultValue: "{{n}} of {{max}} inside" })
    : t("liveViewer.hereCount", { formatted: formatCount(show.players), defaultValue: "{{formatted}} here" });
  return (
    <>
      <Image source={{ uri: show.cover }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onReady} onError={onReady} />
      <CardMelt src={show.cover} kind={play.kind} />
      <CardWords kind={play.kind} title={show.game} line={[play.title, inside].filter(Boolean).join(", ")}
        faces={play.kind === "square" ? show.faces?.slice(0, 3) : undefined} />
    </>
  );
}

/** Something coming up: the time left fills the card, with who asked to be reminded. */
function CountdownSlide({ at, spaceId, play, cover, onReady }: { at: string; spaceId?: string; play: ActivityPlay; cover: string | null; onReady: () => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const glow = "glow" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { onReady(); const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [onReady]);
  const { faces, total } = useStageReminderFaces(spaceId);
  const reminded = spaceId && total > 0 ? t("stories.play.reminded", { n: formatCount(total), defaultValue: "{{n}} reminded" }) : null;
  const deep = colors[play.kind][1];
  const size = Math.min(206, width * 0.5);
  return (
    <>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={glow} cx="50" cy="40" rx="90" ry="62" fx="50" fy="40" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={deep} stopOpacity="1" />
            <Stop offset="1" stopColor={deep} stopOpacity="0.3" />
          </RadialGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#${glow})`} />
      </Svg>
      {cover ? <Blur src={cover} /> : null}
      <View style={styles.countdown} accessibilityRole="timer">
        <Text style={[styles.clock, { fontSize: size, lineHeight: size * 1.15, letterSpacing: size * -0.06 }]} numberOfLines={1} adjustsFontSizeToFit>{timeLeft(at, now)}</Text>
      </View>
      <CardWords kind={play.kind} title={play.title} line={reminded ?? play.detail}
        faces={reminded ? faces.slice(0, 3).map(p => faceOf(p.address, p.avatarUrl)) : undefined} />
    </>
  );
}

/** A preview of the replay; Watch opens the whole of it. */
function ReplaySlide({ url, views, play, cover, paused, muted, onReady }: { url: string; views?: number | null; play: ActivityPlay; cover: string | null; paused: boolean; muted: boolean; onReady: () => void }) {
  const { t } = useTranslation();
  useEffect(() => { onReady(); }, [onReady]);
  return (
    <>
      <Suspense fallback={cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}>
        <LiveFeedPreview inStory replay sound={!muted} url={url} thumbnail={cover ?? undefined} active paused={paused} />
      </Suspense>
      <CardMelt src={cover} kind={play.kind} />
      <CardWords lift={play.heart ? REACTIONS_HEIGHT : 0} kind={play.kind} title={play.title} line={viewsLine(views, t) ?? play.detail} />
    </>
  );
}

/** The art's own colours behind it. */
function Blur({ src }: { src: string }) {
  return (
    <>
      <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={34} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.3)" }]} />
    </>
  );
}

/** The channel itself plays, its whole wide picture over its own colours. */
function TvSlide({ url, play, cover, paused, muted, onReady }: { url: string; play: ActivityPlay; cover: string | null; paused: boolean; muted: boolean; onReady: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  useEffect(() => { onReady(); }, [onReady]);
  // Let go of the channel while its page is open over this card, so it never
  // plays twice, and Back opens it live again with its sound.
  const focused = useIsFocused();
  // The channel shows its own number in the picture, so this one keeps up with it.
  const tv = useTopTv(true);
  const watching = tv?.streamUrl === url && tv.watching;
  const line = watching ? t("stories.spot.watching", { n: formatCount(watching), defaultValue: "{{n}} watching" }) : play.detail;
  return (
    <>
      {cover ? <Blur src={cover} /> : null}
      <View style={[styles.whole, { top: insets.top + 66, bottom: "30%", justifyContent: "center" }]}>
        <View style={styles.tv}>
          <Suspense fallback={cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}>
            <LiveFeedPreview inStory sound={!muted} url={url} thumbnail={cover ?? undefined} active={focused} paused={paused} />
          </Suspense>
        </View>
      </View>
      <CardMelt src={cover} kind={play.kind} fade="whole" />
      <CardWords kind={play.kind} title={play.title} line={line} />
    </>
  );
}

type Loaded = (event: { source: { width: number; height: number } }) => void;

/** Art and posters are never cropped: whole, with soft edges over their own blur. */
function WholePicture({ place, onReady, children }: { place: "middle" | "top"; onReady: () => void; children: (onLoad: Loaded) => React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(0);
  const width = Math.min(box.width, box.height * (ratio || 1));
  return (
    <View style={[styles.whole, { top: insets.top + 66, bottom: place === "top" ? "24%" : "30%", justifyContent: place === "top" ? "flex-start" : "center" }]}
      onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; setBox({ width: w, height: h }); }}>
      {width > 0 ? (
        <MaskedView style={{ width, height: width / (ratio || 1), opacity: ratio ? 1 : 0 }}
          maskElement={<LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,1)", "rgba(0,0,0,1)", "rgba(0,0,0,0)"]} locations={[0, 0.05, 0.95, 1]} style={StyleSheet.absoluteFill} />}>
          {children(({ source }) => { setRatio(source.width && source.height ? source.width / source.height : 1); onReady(); })}
        </MaskedView>
      ) : null}
    </View>
  );
}

function MintSlide({ postId, chain, play, cover, onReady }: { postId: string; chain?: string | null; play: ActivityPlay; cover: string | null; onReady: () => void }) {
  useEffect(() => { const id = setTimeout(onReady, 2500); return () => clearTimeout(id); }, [onReady]);
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors[play.kind][1], opacity: 0.3 }]} />
      {cover ? <Blur src={cover} /> : null}
      <WholePicture place="middle" onReady={onReady}>
        {onLoad => <NftArt uri={cover} postTokenId={postId} style={StyleSheet.absoluteFill} width={640} onLoad={onLoad} />}
      </WholePicture>
      <CardMelt src={cover} kind={play.kind} fade="whole" />
      <CardWords kind={play.kind} title={play.title} size="medium" line={chain ?? play.detail} />
    </>
  );
}

function EventSlide({ eventId, at, place, going, play, cover, onReady }: { eventId: string; at?: string; place?: string | null; going?: number; play: ActivityPlay; cover: string | null; onReady: () => void }) {
  const { t, i18n } = useTranslation();
  const rsvps = useQuery({ queryKey: ["event-rsvps", eventId], queryFn: () => getEventRsvps(eventId), retry: false });
  const goingList = (rsvps.data ?? []).filter(r => r.status === "going" || r.status === "approved");
  // The guest list moves the moment you answer; the event's own number stands in until it is here,
  // or when there are more guests than one page of it holds.
  const people = rsvps.data && rsvps.data.length < 1000 ? goingList.length : Math.max(going ?? 0, goingList.length);
  useEffect(() => { if (!cover) onReady(); }, [cover, onReady]);
  const date = at && Number.isFinite(Date.parse(at))
    ? new Date(at).toLocaleString(i18n?.language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : play.detail;
  const comes = people > 0 ? t("stories.play.going", { n: formatCount(people), defaultValue: "{{n}} going" }) : null;
  return (
    <>
      {cover ? (
        <>
          <Blur src={cover} />
          <WholePicture place="top" onReady={onReady}>
            {onLoad => <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="contain" onLoad={onLoad} onError={onReady} />}
          </WholePicture>
        </>
      ) : <GeneratedEventCover event={{ id: eventId, title: play.title }} variant="art" style={StyleSheet.absoluteFill} />}
      <CardMelt src={cover} kind={play.kind} fade={cover ? "whole" : "picture"} />
      <CardWords kind={play.kind} title={play.title} size="medium" line={[date, place, comes].filter(Boolean).join(", ")}
        faces={goingList.slice(0, 3).map(r => faceOf(r.wallet_address))} />
    </>
  );
}

/** The post: its picture or video, or its words over the sender's mark. */
function PostSlide({ text, video, views, play, cover, face, paused, onReady }: {
  text?: string | null; video?: string | null; views?: number | null; play: ActivityPlay; cover: string | null; face: string | null; paused: boolean; onReady: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  useEffect(() => { const id = setTimeout(onReady, 2500); return () => clearTimeout(id); }, [onReady]);
  const [broken, setBroken] = useState(false);
  const picture = broken ? null : cover;
  const pictured = !!video || !!picture;
  // Their mark brings its black page with it: the page first was an empty one.
  const [marked, setMarked] = useState(!face);
  return (
    <>
      {video ? (
        <Suspense fallback={null}>
          <LiveFeedPreview inStory replay sound={false} url={video} thumbnail={cover ?? undefined} active paused={paused} />
        </Suspense>
      ) : picture ? (
        <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onReady} onError={() => setBroken(true)} />
      ) : (
        <View collapsable={false} style={[StyleSheet.absoluteFill, { opacity: marked ? 1 : 0 }]}>
          <LinearGradient colors={[BLACK, BLACK, "hsla(240,10%,10%,1)"]} locations={[0, 0.66, 1]} style={StyleSheet.absoluteFill} />
          {face ? <Image source={{ uri: face }} style={[styles.mark, { top: insets.top + 66 }]} contentFit="contain"
            onLoad={() => { setMarked(true); onReady(); }} onError={() => setMarked(true)} /> : null}
        </View>
      )}
      {pictured ? <CardMelt src={cover} kind={play.kind} /> : null}
      <CardWords lift={play.heart ? REACTIONS_HEIGHT : 0} kind={play.kind} title={play.title || text} size={play.title && pictured ? undefined : "text"} line={viewsLine(views, t) ?? play.detail} />
    </>
  );
}

const styles = StyleSheet.create({
  tv: { width: "100%", aspectRatio: 16 / 9, overflow: "hidden", backgroundColor: BLACK },
  root: { backgroundColor: BLACK, overflow: "hidden" },
  clear: { backgroundColor: "transparent" },
  faceArea: { ...StyleSheet.absoluteFillObject, bottom: "36%", alignItems: "center", justifyContent: "center" },
  face: { width: 128, height: 128, borderRadius: 26, backgroundColor: "rgba(255,255,255,0.12)" },
  chat: { gap: 7, width: "100%", marginBottom: 8 },
  chatLine: { flexDirection: "row", alignItems: "center", gap: 7 },
  chatFace: { width: 20, height: 20, borderRadius: 4, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.2)" },
  chatName: { color: WHITE, fontSize: 13.5, fontWeight: "700", maxWidth: "40%" },
  chatText: { color: WHITE, fontSize: 13.5, flexShrink: 1 },
  stage: { position: "absolute", left: 0, right: 0, top: 0, bottom: "32%", gap: 3 },
  stageRow: { flex: 1, flexDirection: "row", gap: 3 },
  speaker: { flex: 1, overflow: "hidden", backgroundColor: BLACK },
  speakerName: { position: "absolute", left: 10, right: 8, color: WHITE, fontSize: 12.5, fontWeight: "700", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  countdown: { position: "absolute", left: 12, right: 12, top: 40, bottom: "30%", alignItems: "center", justifyContent: "center" },
  clock: { color: WHITE, fontWeight: "800", textAlign: "center", fontVariant: ["tabular-nums"] },
  whole: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  mark: { position: "absolute", left: 0, width: "100%", height: "44%", transform: [{ scale: 1.5 }] },
});
