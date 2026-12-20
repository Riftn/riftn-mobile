/**
 * "Listening on Riftn" under a profile's bio, while its owner plays a song,
 * music video or radio station on Riftn. Same as web's
 * components/app/profile/ListeningCard: cover, title, artist, live progress
 * bar and "Listen along" for visitors. Your own profile reads this phone
 * straight away and says when the card is hidden from others.
 */
import React, { useContext, useEffect, useMemo, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { NavigationContext } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../context/ThemeContext";
import { useKitColors } from "../page/PageKit";
import { KeepDark } from "../../libs/jsx/tone";
import { buildImageUrl, getAudioUrl } from "../../libs/misc";
import { getShowListening, useLocalListening, useNowPlaying, type ListenKind } from "../../libs/now-playing";
import { useAudioPostPlaybackFor } from "../../libs/audio-post-playback";
import { useRadioPlayer } from "../../libs/radio-player";
import { ScreenNames } from "../../navigation/ScreenNames";
import { closeProfileSheetForLink } from "../../libs/deeplink.events";

export interface ListeningView {
  kind: ListenKind;
  id: string;
  title: string;
  artist: string;
  cover?: string;
  /** Seconds at `at` (ms). */
  position: number;
  at: number;
  duration: number;
  paused: boolean;
  /** Song only: the file, for Listen along. */
  audioUrl?: string;
}

function coverFor(kind: ListenKind, id: string, artwork?: string | null): string | undefined {
  if (!artwork) return undefined;
  if (kind === "radio") return /^https:\/\//i.test(artwork) ? artwork : undefined;
  return buildImageUrl(id, artwork, 96) || undefined;
}

const fmt = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

function useInk() {
  const { isLight } = useAppTheme();
  const kit = useKitColors();
  const onDark = useContext(KeepDark as React.Context<boolean>);
  return isLight && !onDark
    ? { ink: "hsla(240,8%,4%,1)", ink2: "hsla(240,8%,4%,0.72)", field: "hsla(0,0%,0%,0.05)", hairline: "hsla(0,0%,0%,0.08)", square: "hsla(0,0%,0%,0.06)", bar: "hsla(0,0%,0%,0.12)", accent: "hsla(240,8%,7%,1)" }
    : { ink: "#fff", ink2: "hsla(240, 5%, 72%, 1)", field: "hsla(240, 5%, 96%, 0.08)", hairline: "hsla(0, 0%, 100%, 0.10)", square: "hsla(240, 5%, 96%, 0.10)", bar: "hsla(0, 0%, 100%, 0.14)", accent: kit.activeBg };
}

export default function ListeningCard({ address, isOwn, customs }: { address?: string | null; isOwn: boolean; customs?: Record<string, unknown> | null }) {
  const remote = useNowPlaying(address, !isOwn);
  const local = useLocalListening();
  const view = useMemo<ListeningView | null>(() => {
    if (isOwn) {
      if (!local) return null;
      return {
        kind: local.kind,
        id: local.id,
        title: local.title || "",
        artist: local.artist || "",
        cover: coverFor(local.kind, local.id, local.artwork),
        position: local.position,
        at: local.at,
        duration: local.duration,
        paused: local.paused,
      };
    }
    const c = remote.data;
    if (!c) return null;
    return {
      kind: c.kind,
      id: c.id,
      title: c.title,
      artist: c.artist,
      cover: coverFor(c.kind, c.id, c.artwork),
      position: c.position,
      at: remote.dataUpdatedAt || Date.now(),
      duration: c.duration,
      paused: c.paused,
      audioUrl: c.audioUrl ? getAudioUrl(c.audioUrl) : undefined,
    };
  }, [isOwn, local, remote.data, remote.dataUpdatedAt]);
  if (!view || !view.title) return null;
  return <ListeningCardView view={view} isOwn={isOwn} hiddenFromOthers={isOwn && !getShowListening(customs ?? null)} />;
}

export function ListeningCardView({ view, isOwn, hiddenFromOthers = false }: { view: ListeningView; isOwn: boolean; hiddenFromOthers?: boolean }) {
  const { t } = useTranslation();
  const c = useInk();
  const navigation = useContext(NavigationContext) as { navigate?: (name: string, params?: object) => void } | undefined;
  const [now, setNow] = useState(() => Date.now());
  const [coverFailed, setCoverFailed] = useState(false);
  const corner = useAudioPostPlaybackFor(view.id);
  const radio = useRadioPlayer();

  useEffect(() => {
    if (view.paused) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [view.paused, view.id]);
  useEffect(() => setCoverFailed(false), [view.cover]);

  const isRadio = view.kind === "radio";
  const elapsed = view.paused ? view.position : view.position + Math.max(0, now - view.at) / 1000;
  const position = view.duration > 0 ? Math.min(elapsed, view.duration) : elapsed;
  const ratio = view.duration > 0 ? Math.max(0, Math.min(1, position / view.duration)) : 0;
  const alreadyHere = view.kind === "song"
    ? corner.tokenId === view.id && corner.isPlaying
    : isRadio ? radio.station?.stationuuid === view.id && radio.isPlaying : false;

  const openPost = () => {
    if (isRadio || !navigation?.navigate) return;
    closeProfileSheetForLink();
    navigation.navigate(ScreenNames.PostInfo, { tokenId: view.id });
  };

  const listenAlong = async () => {
    if (alreadyHere) return;
    try {
      if (view.kind === "video") {
        openPost();
      } else if (isRadio) {
        const { getStationsByUuid } = await import("../../libs/radio-browser");
        const { playRadioStation } = await import("../../libs/radio-player");
        const [station] = await getStationsByUuid([view.id]);
        if (station) playRadioStation(station);
      } else {
        if (!view.audioUrl) { openPost(); return; }
        const playback = await import("../../libs/audio-post-playback");
        playback.playAudioQueue([{ tokenId: view.id, audioUrl: view.audioUrl, title: view.title, artist: view.artist, artworkUrl: view.cover }]);
        // Join where they are: the engine applies it once the file has a length.
        const at = view.paused ? view.position : view.position + Math.max(0, Date.now() - view.at) / 1000;
        if (view.duration > 0 && at > 2) playback.seekAudioPost(Math.min(0.98, at / view.duration));
      }
    } catch {
      if (!isRadio) openPost();
    }
  };

  const status = view.paused
    ? t("listening.paused", { defaultValue: "Paused" })
    : t("listening.label", { defaultValue: "Listening on Riftn" });

  return (
    <View testID="listening-card" style={{ marginTop: 10, maxWidth: 420, alignSelf: "stretch", borderRadius: 12, borderWidth: 1, borderColor: c.hairline, backgroundColor: c.field, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 16 }}>
        {!view.paused ? <Ionicons name="stats-chart" size={11} color={c.accent} /> : null}
        <Text style={{ color: c.ink2, fontSize: 12, fontWeight: "600" }}>{status}</Text>
        {isRadio && !view.paused ? (
          <View style={{ marginLeft: "auto", paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: c.square }}>
            <Text style={{ color: c.ink, fontSize: 11, fontWeight: "600" }}>{t("listening.live", { defaultValue: "Live radio" })}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable
          onPress={openPost}
          disabled={isRadio}
          accessibilityRole={isRadio ? undefined : "button"}
          accessibilityLabel={isRadio ? view.title : t("listening.open", { defaultValue: "Open {{title}}", title: view.title })}
          style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? 0.85 : 1 })}
        >
          <View style={{ width: 48, height: 48, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: c.square }}>
            {view.cover && !coverFailed
              ? <Image source={{ uri: view.cover }} style={{ width: 48, height: 48 }} onError={() => setCoverFailed(true)} />
              : <Ionicons name={isRadio ? "radio-outline" : "musical-notes"} size={20} color={c.ink} />}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: c.ink, fontSize: 14, fontWeight: "600" }}>{view.title}</Text>
            {view.artist ? <Text numberOfLines={1} style={{ color: c.ink2, fontSize: 13 }}>{view.artist}</Text> : null}
          </View>
        </Pressable>
        {!isOwn ? (
          <Pressable
            testID="listen-along"
            onPress={listenAlong}
            disabled={alreadyHere}
            accessibilityRole="button"
            style={({ pressed }) => ({ opacity: alreadyHere ? 0.45 : pressed ? 0.85 : 1 })}
          >
            <View style={{ height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.hairline, backgroundColor: c.square, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: c.ink, fontSize: 13, fontWeight: "600" }}>
                {alreadyHere ? t("listening.alongNow", { defaultValue: "Listening along" }) : t("listening.along", { defaultValue: "Listen along" })}
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      {!isRadio && view.duration > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: c.ink2, fontSize: 11, fontVariant: ["tabular-nums"] }}>{fmt(position)}</Text>
          <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: c.bar, overflow: "hidden" }}>
            <View style={{ width: `${ratio * 100}%`, height: 3, borderRadius: 2, backgroundColor: c.ink }} />
          </View>
          <Text style={{ color: c.ink2, fontSize: 11, fontVariant: ["tabular-nums"] }}>{fmt(view.duration)}</Text>
        </View>
      ) : null}
      {hiddenFromOthers ? (
        <Text style={{ color: c.ink2, fontSize: 12, lineHeight: 17 }}>
          {t("listening.hiddenOwn", { defaultValue: "Only you can see this." })}{" "}
          <Text
            style={{ color: c.ink, fontWeight: "600", textDecorationLine: "underline" }}
            onPress={() => navigation?.navigate?.(ScreenNames.PrivacySettings)}
          >
            {t("listening.turnOn", { defaultValue: "Show it on my profile" })}
          </Text>
        </Text>
      ) : null}
    </View>
  );
}
