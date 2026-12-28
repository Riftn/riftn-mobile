/**
 * EventsScreen
 * ============
 * Native port of the web EventsPage (/app/events). Lists community events from
 * Supabase with Upcoming / Past / Mine filters and going/interested RSVP.
 * Upcoming leads with the next event and its countdown, then one list of lives,
 * Stages and events by day (libs/event-timeline.ts).
 */
import React, { useCallback, useEffect, useMemo, useState, useRef } from "react";
import LoadErrorState from "../components/ui/LoadErrorState";
import { usePurchaseOfferVisible } from "../config/storefront";
import { View, Text, StyleSheet, Pressable, FlatList, useWindowDimensions } from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useTranslation as useAutoTranslate } from "../hooks/useTranslation";
import TranslateButton from "../components/ui/TranslateButton";
import { formatEventRange } from "../libs/date.util";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { useAppTheme } from "../context/ThemeContext";
import { KitButton, PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import { theme } from "../theme";
import { toastError } from "../libs";
import { formatCount } from "../libs/format-count";
import { showRsvp } from "../libs/rsvp-cache";
import { DhbCoin } from "../components/common/DhbCoin";
import GeneratedEventCover from "../components/Events/GeneratedEventCover";
import { EventPlanner } from "../components/Events/EventPlanner";
import NextEventHero from "../components/Events/NextEventHero";
import { RsvpButtons } from "../components/Events/RsvpButtons";
import EventTimeline from "../components/Events/EventTimeline";
import EventDetailSheet from "../components/Events/EventDetailSheet";
import EventFormSheet from "../components/Events/EventFormSheet";
import { useStages } from "../context/StageContext";
import { liveStreamRows, liveStreamsQuery } from "../hooks/useLiveStreams";
import { buildTimeline, featuredEvent } from "../libs/event-timeline";
import { isOpenStream, toLiveSlide } from "../libs/live-shorts";
import { isStreamLive } from "../libs/live-status";
import {
  getEventByNumber,
  getEvents,
  getMyRsvps,
  toggleRsvp,
  type CommunityEvent,
  type RsvpStatus,
  type EventsFilter,
} from "../services/events.service";
import { wallRows } from "../components/common/RowWall";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { pollLoaded } from "../libs/poll-loaded";

const FILTERS: { key: EventsFilter; labelKey: string }[] = [
  { key: "upcoming", labelKey: "stages.tabUpcoming" },
  { key: "past", labelKey: "stages.past" },
  { key: "my", labelKey: "events.mine" },
];

/** How often the counts and the list catch up by themselves. */
const REFRESH_MS = 30_000;
const NO_EVENTS: CommunityEvent[] = [];

interface EventCardProps {
  event: CommunityEvent;
  rsvp?: RsvpStatus;
  onRsvp: (event: CommunityEvent, status: "going" | "interested") => void;
  onOpen: (event: CommunityEvent) => void;
}

export const EventCard: React.FC<EventCardProps> = ({ event, rsvp, onRsvp, onOpen }) => {
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const going = rsvp === "going" || rsvp === "approved";
  const interested = rsvp === "interested";
  // The title reads in the reader's language, the same way a post's does.
  const titleTexts = useMemo(() => ({ title: event.title || "" }), [event.title]);
  const translation = useAutoTranslate(titleTexts, undefined, !event.is_private, !event.is_private, event.id, { showSuccessToast: false });
  const shownTitle = (translation.isTranslated && translation.translatedTexts.title) || event.title;
  const counts = [
    event.going_count > 0 && t("events.goingCount", { count: event.going_count }).replace(String(event.going_count), formatCount(event.going_count)),
    event.interested_count > 0 && t("events.interestedCount", { count: event.interested_count }).replace(String(event.interested_count), formatCount(event.interested_count)),
  ].filter(Boolean).join(" · ");
  return (
    <PageSection flush>
      <Pressable onPress={() => onOpen(event)} accessibilityRole="button" accessibilityLabel={event.title}>
        {event.cover_image_url ? (
          <Image source={storageImageSource(event.cover_image_url, windowWidth)} style={styles.cover} contentFit="cover" transition={150} />
        ) : (
          <GeneratedEventCover event={event} style={styles.cover} />
        )}

        <View style={styles.cardBody}>
          <View style={styles.cardText}>
            <Text style={styles.dateText}>{formatEventRange(new Date(event.starts_at), event.ends_at)}</Text>
            <View style={styles.titleRow}>
              {event.is_private && <Icon name="Lock" size={13} color="#A1A1AA" />}
              <Text style={[styles.eventTitle, { flex: 1 }]} numberOfLines={2}>{shownTitle}</Text>
            </View>
            {translation.shouldShow && translation.isTranslated && (
              <TranslateButton
                inline
                isTranslated
                isLoading={translation.isLoading}
                detectedLanguage={translation.sourceLang}
                textLang={translation.textLang}
                onTranslate={translation.handleTranslate}
                onShowOriginal={translation.handleShowOriginal}
              />
            )}

            {!!event.location && (
              <View style={styles.locationRow}>
                <Icon name="MapPin" size={13} color="#808089" />
                <Text style={styles.locationText} numberOfLines={1}>{event.location}</Text>
              </View>
            )}

            <View style={styles.metaRow}>
              {counts !== '' && <Text style={styles.metaText}>{counts}</Text>}
              {(event.gate_fee ?? 0) > 0 && showPurchaseOffer && (
                <>
                  {counts !== '' && <Text style={styles.metaDot}>·</Text>}
                  <Text style={styles.gateFee}>{event.gate_fee} <DhbCoin size={12} /></Text>
                </>
              )}
            </View>
          </View>
        </View>
      </Pressable>

      <View style={styles.actionsWrap}>
        <RsvpButtons mine={going ? "going" : interested ? "interested" : null}
          labels={{ going: t("events.going"), interested: t("events.interested") }}
          onAnswer={(choice) => onRsvp(event, choice)} />
      </View>
    </PageSection>
  );
};

export default function EventsScreen() {
  const scroller = useAppTheme().theme === "scroller";
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const user = useUser() as { walletAddress?: string; address?: string } | null;
  const { isSignedIn } = useAuthState();
  const wallet = user?.walletAddress || user?.address || null;
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<EventsFilter>("upcoming");
  const [openEvent, setOpenEvent] = useState<CommunityEvent | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const { requireAuth } = useAuthActions();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const linkedNumber = Number(route.params?.eventNumber);

  // dehub.io/app/events/:n lands here: open that event over the list.
  useEffect(() => {
    if (!Number.isFinite(linkedNumber) || linkedNumber <= 0) return;
    let cancelled = false;
    getEventByNumber(linkedNumber)
      .then((e) => {
        if (!cancelled && e) setOpenEvent(e);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [linkedNumber]);

  const onUpcoming = filter === "upcoming";
  const { data: events = NO_EVENTS, isLoading, isLoadingError, refetch, isRefetching } = useQuery({
    queryKey: ["events", filter, wallet],
    queryFn: () => getEvents(filter, wallet),
    refetchInterval: pollLoaded(onUpcoming ? REFRESH_MS : false),
  });
  const { data: past = NO_EVENTS } = useQuery({
    queryKey: ["events", "past", wallet],
    queryFn: () => getEvents("past", wallet),
    enabled: onUpcoming,
  });
  const { data: liveRows } = useQuery({ ...liveStreamsQuery, enabled: onUpcoming, refetchInterval: 2 * REFRESH_MS });
  const { liveSpaces, scheduledSpaces } = useStages();
  // Events move from "coming" to "on" to "over" while the screen is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!onUpcoming) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(id);
  }, [onUpcoming]);
  const next = useMemo(() => (onUpcoming ? featuredEvent(events, now) : null), [onUpcoming, events, now]);
  const groups = useMemo(() => {
    if (!onUpcoming) return [];
    const streams = liveStreamRows(liveRows).filter((row) => row?._id && isStreamLive(row)).map((row) => ({ ...toLiveSlide(row), open: isOpenStream(row) }));
    return buildTimeline({
      events,
      // An event whose time came while this screen was open is in the old list
      // until the next refresh, so finished ones are taken from both.
      past: [...past, ...events.filter((e) => !past.some((p) => p.id === e.id))],
      liveStages: liveSpaces, plannedStages: scheduledSpaces, streams, featuredId: next?.id, now,
    });
  }, [onUpcoming, events, past, liveRows, liveSpaces, scheduledSpaces, next, now]);

  const { data: myRsvps = {} } = useQuery({
    queryKey: ["my-rsvps", wallet],
    queryFn: () => getMyRsvps(wallet as string),
    enabled: !!wallet && isSignedIn,
  });

  const pendingRsvps = useRef(new Set<string>());
  const rsvpMutation = useMutation({
    onMutate: ({ eventId, status }) => showRsvp(queryClient, { eventId, status, wallet: wallet as string }),
    mutationFn: ({ eventId, status }: { eventId: string; status: "going" | "interested" | "remove" }) =>
      toggleRsvp(eventId, status, wallet as string),
    onSettled: (_data, _error, { eventId }) => {
      pendingRsvps.current.delete(eventId);
      queryClient.invalidateQueries({ queryKey: ["my-rsvps", wallet] });
      queryClient.invalidateQueries({ queryKey: ["event-rsvps", eventId] });
      queryClient.invalidateQueries({ queryKey: ["events"], refetchType: "none" });
    },
    onError: (_error, _variables, putBack) => {
      putBack?.();
      toastError(t("events.rsvpFailed"));
    },
  });

  const handleRsvp = useCallback(
    (event: CommunityEvent, status: "going" | "interested") => {
      if (!isSignedIn || !wallet) {
        requireAuth(() => rsvpRef.current(event, status));
        return;
      }
      const current = myRsvps[event.id];
      // Private and gated events are decided in the detail sheet.
      if (event.is_private || (event.gate_fee ?? 0) > 0) {
        setOpenEvent(event);
        return;
      }
      // Tapping the active status again clears it, mirroring the web toggle.
      const next = current === status ? "remove" : status;
      if (pendingRsvps.current.has(event.id)) return;
      pendingRsvps.current.add(event.id);
      rsvpMutation.mutate({ eventId: event.id, status: next });
    },
    [isSignedIn, wallet, myRsvps, rsvpMutation, requireAuth],
  );
  // Runs again as the account that just signed in, not the visitor who tapped.
  const rsvpRef = useRef(handleRsvp);
  rsvpRef.current = handleRsvp;

  const keyExtractor = useCallback((e: CommunityEvent) => e.id, []);
  const renderItem = useCallback(
    ({ item }: { item: CommunityEvent }) => (
      <EventCard event={item} rsvp={myRsvps[item.id]} onRsvp={handleRsvp} onOpen={setOpenEvent} />
    ),
    [myRsvps, handleRsvp],
  );

  const emptyLabel = filter === "my" ? t("events.noneCreated") : t("events.noPast");
  const create = () => requireAuth(() => setCreateOpen(true));
  const host = (
    <PageSection title={next ? t("events.hostTitle") : t("events.noUpcoming")}>
      <Text className="text-theme-neutrals-400" style={styles.hostBody}>{t("events.hostBody")}</Text>
      <KitButton variant={next ? "quiet" : "primary"} label={t("events.createEvent")} onPress={create} />
    </PageSection>
  );

  return (
    <View className="bg-theme-neutrals-900" style={styles.root}>
      <ScreenHeader icon="events" title={t("nav.events")}
        rightContent={
          <Pressable
            onPress={create}
            accessibilityRole="button"
            accessibilityLabel={t("events.createEvent")}
            className="items-center justify-center"
            style={{ width: 36, height: 36, borderRadius: 10 }}
          >
            <Icon name="Plus" size={18} color="#FFFFFF" />
          </Pressable>
        }
        tabs={
          <PageTabs
            value={filter}
            onChange={setFilter}
            tabs={FILTERS.map((f) => ({ id: f.key, label: t(f.labelKey) }))}
            style={{ paddingBottom: 10 }}
          />
        }
      />

      {isLoading ? (
        <PageContentSkeleton count={6} />
      ) : isLoadingError ? (
        <LoadErrorState art="events" onRetry={refetch} />
      ) : (
        <FlatList
          data={onUpcoming ? NO_EVENTS : events}
          ListHeaderComponent={onUpcoming ? (
            <>
              {next ? (
                <NextEventHero key={next.id} event={next} rsvp={myRsvps[next.id]} onRsvp={handleRsvp} onOpen={setOpenEvent} onStarted={() => setNow(Date.now())} />
              ) : host}
              {events.length > 0 ? <View style={{ marginTop: 10 }}><EventPlanner key={isSignedIn ? wallet ?? "member" : "guest"} events={events} /></View> : null}
              <EventTimeline groups={groups} now={now} onOpenEvent={setOpenEvent} />
              {next ? host : null}
            </>
          ) : null}
          keyExtractor={keyExtractor}
          renderItem={wallRows(renderItem, "events")}
          contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET, paddingTop: scroller ? 12 : 4 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={theme.colors.accent} />
          }
          ListEmptyComponent={onUpcoming ? null : <PageEmpty icon="events" title={emptyLabel} />}
        />
      )}
      <DeHubRefreshMark refreshing={isRefetching} />
      <EventDetailSheet event={openEvent} visible={!!openEvent} onClose={() => {
        setOpenEvent(null);
        if (route.params?.fromProfile === true && openEvent?.event_number === linkedNumber && navigation.canGoBack()) {
          navigation.goBack();
        }
      }} />
      {createOpen && (
        <EventFormSheet visible={createOpen} onClose={() => setCreateOpen(false)} onCreated={setOpenEvent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hostBody: { fontSize: 13, lineHeight: 18, marginBottom: 12 },
  cover: { width: "100%", height: 150, backgroundColor: "#18181B" },
  cardBody: { padding: 16 },
  cardText: { flex: 1, minWidth: 0, gap: 6 },
  dateText: { color: theme.colors.accent, fontSize: 12, fontWeight: "600" },
  eventTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", lineHeight: 20 },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  locationText: { color: "#A1A1AA", fontSize: 12, flex: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  metaText: { color: "#A1A1AA", fontSize: 12 },
  metaDot: { color: "#52525B", fontSize: 12 },
  gateFee: { color: theme.colors.accent, fontSize: 12, fontWeight: "600" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionsWrap: { paddingHorizontal: 16, paddingBottom: 16 },
});
