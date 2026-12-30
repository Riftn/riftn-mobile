/**
 * Immersive looks
 * ===============
 * How each kind of post without a video looks on Immersive's Home, the same as
 * web's PostLook: a song's cover with its wave, the people on a stage, an
 * event's poster with its date, a link's whole picture, an article's cover.
 * They all run edge to edge like every photo and video there.
 *
 * @module components/Home/ImmersiveLooks
 */
import React, { createContext, memo, useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import BlurSafeImage from "../common/BlurSafeImage";
import Icon from "../ui/Icon";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { getAvatarUrl } from "../../libs/misc";
import { formatCompactNumber } from "../../libs/numbers.util";
import { appLocale } from "../../libs/date.util";
import { supabase } from "../../services/supabase";
import { apiClient } from "../../libs";

/** The author's picture, for the glow behind a card that has none of its own. */
export type ImmersiveLook = {
  avatar?: string;
  /** The post has words of its own. */
  words: boolean;
  /** Edge to edge, as in the feed; the opened post keeps its column. */
  edge: boolean;
};

/** Set by a feed card in Immersive: the cards inside it take their full-width looks. */
export const ImmersiveLookContext = createContext<ImmersiveLook | null>(null);
export const useImmersiveLook = () => useContext(ImmersiveLookContext);

/** The side inset the post's text has and these cards step out of. */
const OUT = 14;
const FADE = ["transparent", "rgba(0,0,0,0.5)", "rgba(0,0,0,0.9)"] as const;

/** Fewer words, bigger letters. Longer text stays as it was. */
export type BigWords = "xl" | "l" | "m";
export const bigWordsFor = (length: number): BigWords | undefined =>
  !length ? undefined : length <= 40 ? "xl" : length <= 110 ? "l" : length <= 220 ? "m" : undefined;

export const LookFade = () => <LinearGradient pointerEvents="none" colors={FADE} style={styles.fade} />;

/** A picture, blurred and dimmed, behind whatever stands in front of it. */
export const LookGlow = memo(function LookGlow({ uri }: { uri?: string | null }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#17171b", overflow: "hidden" }]}>
      {!!uri && uri !== "default-avatar" && <BlurSafeImage source={{ uri }} style={styles.glow} contentFit="cover" blurRadius={34} />}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)" }]} />
    </View>
  );
});

/** The edge to edge frame. Always dark: its words sit on a picture. */
function Look({ ratio, onPress, label, style, children }: { ratio: number; onPress?: () => void; label?: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const edge = useImmersiveLook()?.edge !== false;
  return (
    <KeepDarkScope>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.look, !edge && styles.inColumn, { aspectRatio: ratio }, style]}>
        <View pointerEvents="none" className="dark-surface" style={[StyleSheet.absoluteFill, { backgroundColor: "#1b1b1e" }]} />
        {children}
      </Pressable>
    </KeepDarkScope>
  );
}

const JoinKey = ({ label }: { label: string }) => (
  <View style={styles.go}><Text style={styles.goText} numberOfLines={1}>{label}</Text></View>
);

interface StageRow {
  id: string; title: string; status: string; scheduled_at?: string | null; cover_image_url?: string | null;
  host_wallet_address?: string | null; host_username?: string | null; host_avatar?: string | null;
  speaker_count?: number | null; listener_count?: number | null;
}
interface Person { wallet_address?: string | null; username?: string | null; avatar?: string | null; role?: string }

/** Who is talking on a stage right now, the host first (web useStageSpeakers). */
function useStageSpeakers(spaceId?: string) {
  return useQuery({
    queryKey: ["stage-look-speakers", spaceId],
    enabled: !!spaceId,
    queryFn: async () => {
      const { data } = await supabase.from("space_participants")
        .select("wallet_address, username, avatar, role")
        .eq("space_id", spaceId!).in("role", ["host", "co_host", "speaker"]).is("left_at", null).limit(9);
      return ((data ?? []) as Person[]).sort((a, b) => Number(b.role === "host") - Number(a.role === "host"));
    },
    refetchInterval: 15_000,
    retry: false,
  });
}

/** A stage: the people on it. */
export function StageLook({ stage, when, onPress }: { stage: StageRow; when?: string; onPress: () => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const live = stage.status === "live";
  const { data: talking = [] } = useStageSpeakers(live ? stage.id : undefined);
  const host: Person = { wallet_address: stage.host_wallet_address, username: stage.host_username, avatar: stage.host_avatar };
  const people = talking.length ? talking.slice(0, 4) : [host];
  const face = Math.min(width, 520) * (people.length === 1 ? 0.3 : 0.2);
  const here = Math.max(1, (stage.speaker_count || 1) + (stage.listener_count || 0));
  return (
    <Look ratio={5 / 4} onPress={onPress} label={stage.title}>
      <LookGlow uri={stage.cover_image_url || getAvatarUrl(host.avatar)} />
      <View pointerEvents="none" style={styles.people}>
        {people.map((person, i) => (
          <View key={person.wallet_address || i} style={i === 0 && live ? { borderRadius: face * 0.2 + 5, borderWidth: 2, borderColor: "#fff", padding: 3 } : undefined}>
            <Avatar uri={person.avatar ? getAvatarUrl(person.avatar, face) : undefined} size={face} name={person.username || undefined} />
          </View>
        ))}
      </View>
      {live && <View pointerEvents="none" style={styles.live}><Text style={styles.liveText}>{t("feed.live")}</Text></View>}
      <View pointerEvents="none" style={styles.foot}>
        <View style={styles.main}>
          <Text style={styles.title} numberOfLines={2}>{stage.title}</Text>
          {!live && !!when && <Text style={styles.sub} numberOfLines={1}>{when}</Text>}
        </View>
        {live && <View style={styles.count}><Icon name="Mic" size={15} color="#fff" /><Text style={[styles.sub, { marginTop: 0 }]}>{formatCompactNumber(here)}</Text></View>}
        {live && <JoinKey label={t("stages.join")} />}
      </View>
    </Look>
  );
}

/** An event: its poster and its day. */
export function EventLook({ event, cover, onPress }: { event: { title: string; starts_at?: string | null; location?: string | null }; cover: React.ReactNode; onPress: () => void }) {
  const start = event.starts_at ? new Date(event.starts_at) : null;
  const valid = !!start && !Number.isNaN(start.getTime());
  const place = /^https?:/i.test(event.location ?? "") ? "" : event.location;
  const sub = [valid ? start.toLocaleTimeString(appLocale(), { hour: "numeric", minute: "2-digit" }) : "", place].filter(Boolean).join(" · ");
  return (
    <Look ratio={1} onPress={onPress} label={event.title}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>{cover}</View>
      <LookFade />
      {valid && (
        <View pointerEvents="none" style={styles.date}>
          <Text style={styles.month}>{start.toLocaleDateString(appLocale(), { month: "short" })}</Text>
          <Text style={styles.day}>{start.getDate()}</Text>
        </View>
      )}
      <View pointerEvents="none" style={styles.foot}>
        <View style={styles.main}>
          <Text style={styles.title} numberOfLines={2}>{event.title}</Text>
          {!!sub && <Text style={styles.sub} numberOfLines={1}>{sub}</Text>}
        </View>
      </View>
    </Look>
  );
}

/** A link's whole picture and its site. The page's name is only added where the post has no words of its own. */
export function LinkLook({ image, site, title, onPress, onError }: { image: string; site: string; title?: string; onPress: () => void; onError: () => void }) {
  return (
    <Look ratio={1.91} onPress={onPress} label={title || site}>
      <Image pointerEvents="none" source={{ uri: image }} recyclingKey={image} style={StyleSheet.absoluteFill} contentFit="cover" onError={onError} />
      <LookFade />
      <View pointerEvents="none" style={styles.foot}>
        <View style={styles.main}>
          {!!title && <Text style={styles.title} numberOfLines={2}>{title}</Text>}
          <View style={styles.count}><Icon name="Link2" size={14} color="#fff" /><Text style={[styles.sub, { marginTop: 0 }]} numberOfLines={1}>{site}</Text></View>
        </View>
      </View>
    </Look>
  );
}

/** An article: its cover, its name in the article's own letters and how long it takes. */
export function ArticleLook({ cover, title, minutes, font }: { cover?: string; title?: string; minutes: number; font?: string }) {
  const { t } = useTranslation();
  return (
    <KeepDarkScope>
      <View className="dark-surface" style={[styles.look, { aspectRatio: 1, backgroundColor: "#1b1b1e" }]}>
        {!!cover && <Image source={{ uri: cover }} recyclingKey={cover} style={StyleSheet.absoluteFill} contentFit="cover" />}
        {!!cover && <LookFade />}
        <View style={styles.foot}>
          <View style={styles.main}>
            {!!title && <Text style={[styles.article, { fontFamily: font }]} numberOfLines={4}>{title}</Text>}
            <Text style={styles.sub}>{t("profile.articleMinRead", { count: minutes })}</Text>
          </View>
        </View>
      </View>
    </KeepDarkScope>
  );
}

const CHAT_KINDS = "LIKE,REACTION,JOINED,LEFT,TIP";
interface ChatRow { _id?: string; status?: string; address?: string; meta?: any; account?: any }
const said = (row: ChatRow) => String(row.meta?.content ?? row.meta?.message ?? "").trim();

/** The last lines of a live's chat, floating over its picture. */
export const LiveChatLines = memo(function LiveChatLines({ streamId, on, bottom, lines }: { streamId?: string; on: boolean; bottom: number; lines: number }) {
  const valid = !!streamId && /^[a-f\d]{24}$/i.test(streamId);
  // The card draws first; the chat follows once it has stayed in view.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!on) return setSettled(false);
    const timer = setTimeout(() => setSettled(true), 600);
    return () => clearTimeout(timer);
  }, [on]);
  const { data = [] } = useQuery({
    queryKey: ["live-chat-lines", streamId],
    enabled: valid && on && settled,
    queryFn: async () => {
      const res: any = await apiClient.get<any>(`/live/${streamId}/activities?limit=20&skip=0&order=desc&exclude=${CHAT_KINDS}`, { isAuthRequired: false });
      const rows: ChatRow[] = Array.isArray(res) ? res : res?.result ?? res?.data ?? [];
      return rows.filter((row) => (row.status === "MESSAGE" || row.status === "COMMENT") && said(row)).slice(0, 3).reverse();
    },
    refetchInterval: 8_000,
    retry: false,
  });
  if (!data.length) return null;
  return (
    <View pointerEvents="none" accessible={false} style={[styles.chat, { bottom }]}>
      {data.slice(-lines).map((row, i) => {
        const name = row.account?.displayName || row.account?.username || row.meta?.displayName || row.meta?.username || "";
        const avatar = row.account?.avatarImageUrl || row.meta?.avatarImageUrl;
        return (
          <View key={row._id ?? i} style={styles.chatLine}>
            <Avatar uri={avatar ? getAvatarUrl(avatar) : undefined} size={22} name={name} />
            <Text style={styles.chatText} numberOfLines={2}>{!!name && <Text style={styles.chatName}>{name}  </Text>}{said(row)}</Text>
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  inColumn: { marginHorizontal: 0, borderRadius: 12 },
  look: { marginHorizontal: -OUT, marginTop: 12, overflow: "hidden", maxHeight: 640 },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, top: "35%" },
  glow: { position: "absolute", left: "-18%", top: "-18%", width: "136%", height: "136%" },
  foot: { position: "absolute", left: 16, right: 16, bottom: 16, flexDirection: "row", alignItems: "flex-end", gap: 12 },
  main: { flex: 1, minWidth: 0 },
  title: { color: "#fff", fontSize: 24, lineHeight: 29, fontWeight: "700", letterSpacing: -0.2 },
  sub: { color: "rgba(255,255,255,0.8)", fontSize: 14, lineHeight: 19, fontWeight: "500", marginTop: 4 },
  article: { color: "#fff", fontSize: 30, lineHeight: 35, fontWeight: "700" },
  count: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 20 },
  people: { position: "absolute", left: 16, right: 16, top: 16, bottom: 64, flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignContent: "center", justifyContent: "center", gap: 16 },
  live: { position: "absolute", left: 12, top: 12, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: "#d11f36" },
  liveText: { color: "#fff", fontSize: 12, lineHeight: 15, fontWeight: "700" },
  go: { borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9, backgroundColor: "hsla(0,0%,100%,1)" },
  goText: { color: "hsla(240,8%,5%,1)", fontSize: 14, lineHeight: 18, fontWeight: "700" },
  date: { position: "absolute", left: 16, top: 16, minWidth: 58, alignItems: "center", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "hsla(0,0%,100%,1)" },
  month: { color: "hsla(240,8%,5%,1)", fontSize: 13, lineHeight: 16, fontWeight: "700" },
  day: { color: "hsla(240,8%,5%,1)", fontSize: 27, lineHeight: 31, fontWeight: "700" },
  chat: { position: "absolute", left: 12, right: "22%", gap: 6, zIndex: 5 },
  chatLine: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  chatText: { flex: 1, paddingTop: 2, color: "#fff", fontSize: 13, lineHeight: 17, textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  chatName: { fontWeight: "600", color: "rgba(255,255,255,0.8)" },
});
