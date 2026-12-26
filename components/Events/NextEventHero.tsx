/**
 * The next event, big, at the top of Events: its picture, a countdown that
 * ticks, who is going, and Going / Interested right there. Same as web's
 * NextEventHero.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import PersonAvatar from "../common/PersonAvatar";
import Icon from "../ui/Icon";
import TranslateButton from "../ui/TranslateButton";
import { KitButton, PageSection } from "../page/PageKit";
import { useTranslation as useAutoTranslate } from "../../hooks/useTranslation";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { storageImageSource } from "../../libs/cdnImage";
import { formatEventRange } from "../../libs/date.util";
import { placeName, timeLeft } from "../../libs/event-timeline";
import { formatCount } from "../../libs/format-count";
import { storedAvatarSources } from "../../libs/misc";
import { avatarRadius } from "../../libs/avatar-shape";
import { skeletonFill } from "../../libs/skeleton-fill";
import { useAppTheme } from "../../context/ThemeContext";
import { personHandle, someone } from "../../libs/person-name";
import { getEventRsvps, type CommunityEvent, type RsvpStatus } from "../../services/events.service";
import { getAccountSummaries, type AccountSummary } from "../../services/user.service";
import GeneratedEventCover from "./GeneratedEventCover";
import { RsvpButtons } from "./RsvpButtons";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";

const FACES = 5;

function useEventFaces(eventId: string) {
  return useQuery({
    // Under the guest list's key, so an RSVP refreshes both.
    queryKey: ["event-rsvps", eventId, "faces"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const rows = (await getEventRsvps(eventId)).filter((row) => ["going", "approved", "interested"].includes(row.status));
      const first = rows
        .sort((a, b) => Number(b.status !== "interested") - Number(a.status !== "interested"))
        // A few spare, for accounts that turn out to be banned.
        .slice(0, FACES * 2)
        .map((row) => row.wallet_address.toLowerCase());
      const accounts = await getAccountSummaries(first).catch(() => [] as AccountSummary[]);
      const byAddress = new Map(accounts.map((account) => [account.address.toLowerCase(), account] as const));
      return first
        .filter((address) => !byAddress.get(address)?.isBanned)
        .slice(0, FACES)
        .map((address) => ({ address, username: byAddress.get(address)?.username ?? null, avatar: byAddress.get(address)?.avatarImageUrl ?? null }));
    },
  });
}

export default function NextEventHero({ event, rsvp, onRsvp, onOpen, onStarted }: {
  event: CommunityEvent;
  rsvp?: RsvpStatus;
  onRsvp: (event: CommunityEvent, status: "going" | "interested") => void;
  onOpen: (event: CommunityEvent) => void;
  /** The countdown reached zero. */
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const { data: faces = [], isPending: facesPending } = useEventFaces(event.id);
  // Their circles stand there from the start, so the numbers beside them don't slide along when they land.
  const seats = facesPending ? Math.min(FACES, (event.going_count || 0) + (event.interested_count || 0)) : 0;
  const fill = skeletonFill(useAppTheme());
  const titleTexts = useMemo(() => ({ title: event.title || "" }), [event.title]);
  const translation = useAutoTranslate(titleTexts, undefined, true, true, event.id, { showSuccessToast: false });
  const title = (translation.isTranslated && translation.translatedTexts.title) || event.title;

  const starts = Date.parse(event.starts_at);
  const [started, setStarted] = useState(() => starts <= Date.now());
  // Paid events are joined from their own sheet, where the fee is explained.
  const paid = (event.gate_fee ?? 0) > 0;
  const mine = rsvp === "approved" ? "going" : rsvp;

  return (
    <PageSection flush>
      <KeepDarkScope>
        <Pressable onPress={() => onOpen(event)}
          onLongPress={() => holdPage({ title, image: event.cover_image_url, url: ShareLinks.event(event.event_number), open: () => onOpen(event) })}
          accessibilityRole="button" accessibilityLabel={title}>
          <View style={styles.picture}>
            {event.cover_image_url
              ? <Image source={storageImageSource(event.cover_image_url, width)} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
              : <GeneratedEventCover event={event} variant="art" style={StyleSheet.absoluteFill} />}
            <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.3)", "rgba(0,0,0,0.86)"]} locations={[0.2, 0.55, 1]} style={StyleSheet.absoluteFill} />
            <View style={styles.words}>
              <Text style={styles.when}>
                {started ? t("events.onNow") : t("events.nextUp")} · {formatEventRange(new Date(starts), null)}
              </Text>
              <Text numberOfLines={2} style={styles.title}>{title}</Text>
              {event.location ? (
                <View style={styles.place}>
                  <Icon name="MapPin" size={13} color="#FFFFFF" />
                  <Text numberOfLines={1} style={[styles.when, { flexShrink: 1, fontWeight: "400" }]}>{placeName(event.location)}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      </KeepDarkScope>
      <View style={styles.body}>
        {translation.shouldShow && translation.isTranslated ? (
          <TranslateButton
            inline
            isTranslated
            isLoading={translation.isLoading}
            detectedLanguage={translation.sourceLang}
            textLang={translation.textLang}
            onTranslate={translation.handleTranslate}
            onShowOriginal={translation.handleShowOriginal}
          />
        ) : null}
        {started ? null : <Countdown until={starts} onDone={() => { setStarted(true); onStarted(); }} />}
        <View style={styles.people}>
          {faces.length ? (
            <View style={{ flexDirection: "row" }}>
              {faces.map((face, i) => (
                <View key={face.address} style={{ marginLeft: i ? -4 : 0, zIndex: faces.length - i }}>
                  <PersonAvatar person={face} {...storedAvatarSources(face.avatar, face.address, 28)} size={28} name={personHandle(face, someone()).replace("@", "")} />
                </View>
              ))}
            </View>
          ) : seats ? (
            <View style={{ flexDirection: "row" }}>
              {Array.from({ length: seats }, (_, i) => <View key={i} style={{ width: 28, height: 28, borderRadius: avatarRadius(28), marginLeft: i ? -4 : 0, backgroundColor: fill }} />)}
            </View>
          ) : null}
          <Text className="text-theme-neutrals-400" style={[styles.small, { flexShrink: 1 }]}>
            {[
              event.going_count > 0 && t("events.goingCount", { count: event.going_count }).replace(String(event.going_count), formatCount(event.going_count)),
              event.interested_count > 0 && t("events.interestedCount", { count: event.interested_count }).replace(String(event.interested_count), formatCount(event.interested_count)),
            ].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {paid ? (
          <KitButton label={t("events.details")} onPress={() => onOpen(event)} />
        ) : (
          <RsvpButtons mine={mine === "going" || mine === "interested" ? mine : null}
            labels={{ going: t("events.going"), interested: t("events.interested") }}
            onAnswer={(choice) => onRsvp(event, choice)} />
        )}
      </View>
    </PageSection>
  );
}

/** Its own component, so the tick redraws four numbers and nothing else. */
function Countdown({ until, onDone }: { until: number; onDone: () => void }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) { clearInterval(id); done.current(); }
    }, 1000);
    return () => clearInterval(id);
  }, [until]);
  const left = timeLeft(until, now);
  const all: [number, string][] = [
    [left.days, t("events.days")], [left.hours, t("events.hours")], [left.minutes, t("events.minutes")], [left.seconds, t("events.seconds")],
  ];
  // Seconds only mean something on the day itself.
  const parts = left.days > 0 ? all.slice(0, 3) : all.slice(1);
  return (
    <View accessibilityRole="timer" style={styles.answers}>
      {parts.map(([value, label]) => (
        <View key={label} style={styles.part}>
          <Text className="text-theme-neutrals-100" style={styles.number}>{value}</Text>
          <Text className="text-theme-neutrals-400" style={styles.small}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { height: 224, overflow: "hidden", backgroundColor: "#18181B" },
  words: { position: "absolute", left: 16, right: 16, bottom: 16 },
  when: { color: "#FFFFFF", fontSize: 12, lineHeight: 16, fontWeight: "600" },
  title: { color: "#FFFFFF", fontSize: 20, lineHeight: 25, fontWeight: "700", marginTop: 4 },
  place: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  body: { padding: 16, gap: 12 },
  people: { minHeight: 28, flexDirection: "row", alignItems: "center", gap: 12 },
  answers: { flexDirection: "row", flexWrap: "wrap", columnGap: 16 },
  part: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  number: { fontSize: 22, lineHeight: 27, fontWeight: "700", fontVariant: ["tabular-nums"] },
  small: { fontSize: 12, lineHeight: 16 },
});
