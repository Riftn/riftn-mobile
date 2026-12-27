/**
 * Everything on Riftn that has a time, in one list: lives and Stages on now,
 * then planned Stages and events by day, then the events that just finished.
 * Same as web's EventTimeline.
 */
import { useSceneText } from "../../theme/sceneText";
import { SceneLine } from "../page/tileGlass";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../ui/Icon";
import { PageSection, useKitColors } from "../page/PageKit";
import { useAuthActions } from "../../context/AuthContext";
import type { AudioSpace } from "../../hooks/useStages";
import { useStageReminder } from "../../hooks/useStageReminder";
import { useTranslation as useAutoTranslate } from "../../hooks/useTranslation";
import { storageImageSource } from "../../libs/cdnImage";
import { appLocale, formatClockTime } from "../../libs/date.util";
import { emitStageDeepLink } from "../../libs/deeplink.events";
import { dayName, type TimelineGroup, type TimelineItem } from "../../libs/event-timeline";
import { formatCount } from "../../libs/format-count";
import type { LiveSlide } from "../../libs/live-shorts";
import { personHandle, someone } from "../../libs/person-name";
import { ScreenNames } from "../../navigation/ScreenNames";
import type { CommunityEvent } from "../../services/events.service";
import GeneratedEventCover from "./GeneratedEventCover";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";
import { ConfirmTick } from "../ui/ConfirmTick";
import { haptic } from "../../libs/haptics";
import { RowWall } from "../common/RowWall";

export type TimelineLive = LiveSlide & { open: boolean };
type Item = TimelineItem<CommunityEvent, AudioSpace, TimelineLive>;

export default function EventTimeline({ groups, now, onOpenEvent }: {
  groups: TimelineGroup<Item>[];
  now: number;
  onOpenEvent: (event: CommunityEvent) => void;
}) {
  const onScene = useSceneText();
  const { t } = useTranslation();
  const c = useKitColors();
  const navigation = useNavigation<any>();
  const words = { yesterday: t("events.yesterday"), today: t("events.today"), tomorrow: t("events.tomorrow") };
  const clock = (at: number) => formatClockTime(new Date(at));

  const row = (item: Item, first: boolean) => {
    if (item.kind === "stream") {
      const live = item.stream;
      const by = t("events.streamBy", { name: personHandle(live, live.displayName || someone()) });
      return (
        <Row key={item.key} first={first} title={live.title?.trim() || by} detail={live.title?.trim() ? by : ""}
          // Locked and mature lives are listed, but their picture stays on their own page.
          lead={<Picture uri={live.open ? live.thumbnail : null} icon="Radio" />} end={<End label={t("events.watch")} />}
          image={live.open ? live.thumbnail : null} url={live.tokenId != null ? ShareLinks.post(live.tokenId) : undefined}
          onPress={() => navigation.navigate(ScreenNames.LiveViewer, {
            streamId: live.streamId, isLive: true,
            ...(live.tokenId != null ? { tokenId: live.tokenId } : {}),
            ...(live.open && live.thumbnail ? { poster: live.thumbnail } : {}),
          })} />
      );
    }
    if (item.kind === "stage") {
      const by = t("events.stageBy", { name: personHandle({ username: item.stage.host_username }, someone()) });
      return (
        <Row key={item.key} first={first} title={item.stage.title} detail={item.live ? by : `${clock(item.at)} · ${by}`}
          lead={<Picture uri={item.stage.cover_image_url} icon="Mic" />}
          end={item.live ? <End label={t("events.listen")} /> : <Remind stageId={item.stage.id} />}
          image={item.stage.cover_image_url} url={ShareLinks.stage(item.stage)}
          onPress={() => emitStageDeepLink({ id: item.stage.id })} />
      );
    }
    return (
      <RowWall key={item.key} item={item.event} scope="event-timeline">
        <EventRow first={first} event={item.event} past={item.past} time={clock(item.at)} onPress={() => onOpenEvent(item.event)} />
      </RowWall>
    );
  };

  return (
    <View style={{ paddingTop: 4 }}>
      {groups.map((group, i) => {
        const on = group.day === "now";
        return (
          <View key={`${group.day}-${i}`} style={styles.group}>
            {i < groups.length - 1 ? <View style={[styles.line, { backgroundColor: c.hairline }]} /> : null}
            <View style={styles.head}>
              <View className={on ? "bg-theme-neutrals-100" : undefined} style={[styles.dot, { borderColor: "#A1A1AA" }, on && { borderWidth: 0 }]} />
              <SceneLine>
                <Text className="text-theme-neutrals-100" style={[styles.day, onScene]}>
                  {on ? t("events.now") : dayName(group.day as number, now, words, appLocale())}
                </Text>
              </SceneLine>
            </View>
            <View style={{ paddingLeft: 14 }}>
              <PageSection>{group.items.map((item, at) => row(item, at === 0))}</PageSection>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function EventRow({ event, past, time, first, onPress }: { event: CommunityEvent; past: boolean; time: string; first: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const titleTexts = useMemo(() => ({ title: event.title || "" }), [event.title]);
  const translation = useAutoTranslate(titleTexts, undefined, !event.is_private, !event.is_private, event.id, { showSuccessToast: false });
  const people = event.going_count > 0
    ? past ? t("events.wentCount", { n: formatCount(event.going_count) }) : t("events.goingCount", { count: event.going_count })
    : null;
  return (
    <Row first={first} locked={event.is_private} onPress={onPress} image={event.cover_image_url} url={ShareLinks.event(event.event_number)}
      title={(translation.isTranslated && translation.translatedTexts.title) || event.title}
      detail={[time, event.creator_username ? t("events.eventBy", { name: personHandle({ username: event.creator_username }, someone()) }) : null, people].filter(Boolean).join(" · ")}
      lead={event.cover_image_url
        ? <Picture uri={event.cover_image_url} icon="Calendar" />
        : <View style={styles.picture}><GeneratedEventCover event={event} variant="art" style={StyleSheet.absoluteFill} /></View>}
      end={<Icon name="ChevronRight" size={16} color="#A1A1AA" />} />
  );
}

function Row({ lead, title, detail, end, first, locked, onPress, image, url }: {
  lead: React.ReactNode; title: string; detail: string; end: React.ReactNode; first: boolean; locked?: boolean; onPress: () => void;
  image?: string | null; url?: string;
}) {
  const c = useKitColors();
  return (
    <Pressable onPress={onPress} onLongPress={url ? () => holdPage({ title, sub: detail, image, url, open: onPress }) : undefined}
      accessibilityRole="button" accessibilityLabel={[title, detail].filter(Boolean).join(", ")} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={[styles.row, !first && { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
        {lead}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.titleRow}>
            {locked ? <Icon name="Lock" size={13} color="#A1A1AA" /> : null}
            <Text numberOfLines={2} className="text-theme-neutrals-100" style={styles.title}>{title}</Text>
          </View>
          {detail ? <Text numberOfLines={1} className="text-theme-neutrals-400" style={styles.detail}>{detail}</Text> : null}
        </View>
        {end}
      </View>
    </Pressable>
  );
}

function Picture({ uri, icon }: { uri?: string | null; icon: IconName }) {
  const c = useKitColors();
  return (
    <View style={[styles.picture, !uri && { borderWidth: 1, borderColor: c.hairline }]}>
      {uri ? <Image source={storageImageSource(uri, 80)} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : <Icon name={icon} size={20} color="#A1A1AA" />}
    </View>
  );
}

function End({ label, on, cheer }: { label: string; on?: boolean; /** Ticks a yes; bump it on the reader's own tap. */ cheer?: number }) {
  const c = useKitColors();
  return (
    <View style={[styles.end, on ? { backgroundColor: c.activeBg, borderColor: c.activeBg } : { borderColor: c.hairline }]}>
      {on && cheer !== undefined ? <ConfirmTick cheer={cheer} color={c.activeInk} size={14} /> : null}
      <Text className={on ? undefined : "text-theme-neutrals-100"} style={[styles.endLabel, on && { color: c.activeInk }]}>{label}</Text>
    </View>
  );
}

function Remind({ stageId }: { stageId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { hasReminder, toggleReminder } = useStageReminder(stageId);
  const [cheer, setCheer] = useState(0);
  return (
    <Pressable onPress={() => { haptic.tap(); if (!hasReminder) setCheer((taps) => taps + 1); requireAuth(toggleReminder); }} hitSlop={8} accessibilityRole="button"
      accessibilityState={{ selected: hasReminder }} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <End on={hasReminder} cheer={cheer} label={hasReminder ? t("events.reminderOn") : t("events.remindMe")} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { paddingLeft: 8, paddingTop: 6 },
  line: { position: "absolute", left: 15, top: 28, bottom: -6, width: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8, paddingLeft: 3 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  day: { fontSize: 14, lineHeight: 18, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { flexShrink: 1, fontSize: 14, lineHeight: 19, fontWeight: "600" },
  detail: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  picture: { width: 72, height: 52, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  end: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  endLabel: { fontSize: 13, fontWeight: "600" },
});
