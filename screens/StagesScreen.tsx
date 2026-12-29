import { stageRoomLabel, stageTopicLabel } from '../i18n/stage-room-copy';
/**
 * StagesScreen — the Stages hub
 * =============================
 * Discovery for live audio rooms, as a screen. The live room and the create
 * form stay modals (StagesModalsHost is mounted app-wide), so a stage keeps
 * running while you browse — the same split dehubweb has between /stages and
 * its persistent AudioSpacesModal.
 *
 * This replaces `StagesBrowseModal`, and the two things it replaces it for are
 * the two things that were wrong with it:
 *
 * 1. **Stages had no artwork.** Live and upcoming covers were cropped fills
 *    behind the card text under a black gradient, and ended stages showed no
 *    cover at all — so the recorded list, the part people actually browse, was
 *    an anonymous stack of one-line rows. Every card now leads with the whole
 *    16:9 graphic (StageCoverArt), including recorded ones.
 * 2. **The recordings could not be scrolled.** They sat at the bottom of one
 *    520pt-tall ScrollView inside a bottom sheet, under Live and Upcoming, so
 *    the archive was reachable only through a window a couple of rows high.
 *    Each tab is now its own FlatList filling the screen, with pull to refresh.
 *
 * Tabs mirror web: Live / Upcoming / Recorded, plus Hosting for people who
 * actually run rooms (see useMyStages — a fourth tab that is always empty costs
 * everyone else width on a strip that has to fit on a phone).
 *
 * @module screens/StagesScreen
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { ScreenNames } from "../navigation/ScreenNames";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageTabs, useFlatPage, usePickedChip, useSideGap } from "../components/page/PageKit";
import Icon, { type IconName } from "../components/ui/Icon";
import type { ThemeIconKey } from "../theme/icons";
import {
  LiveStageCard,
  RecordedStageCard,
  ScheduledStageCard,
} from "../components/Stages/StageCards";
import { SquareDoor } from "../components/Stages/SquareDoor";
import { StageTranscriptSheet } from "../components/Stages/StageTranscriptSheet";
import { useAuth } from "../context/AuthContext";
import { useStages } from "../context/StageContext";
import { myStagesKeys, useMyStages } from "../hooks/useMyStages";
import { sameWallet, useStagesFailed, useStagesLoading, type AudioSpace } from "../hooks/useStages";
import { getStagePlaybackState, stopStageRecording } from "../libs/stage-playback";
import { theme } from "../theme";
import { matchesStageSearch, STAGE_TOPICS, type StageTopic } from "../libs/stage-topics";
import { COLOURFUL } from "../theme/colors";
import { useAppTheme } from "../context/ThemeContext";
import { SceneGlass, useOnScene } from "../components/page/tileGlass";
import { MINIMAL_INSET } from "../theme/minimal";
import { wallRows } from "../components/common/RowWall";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import LoadErrorState from "../components/ui/LoadErrorState";

type StagesTab = "live" | "upcoming" | "recorded" | "hosting";

type TabDef = { key: StagesTab; icon: IconName; labelKey: string };

const TABS: TabDef[] = [
  { key: "live", icon: "Radio", labelKey: "stages.tabLive" },
  { key: "upcoming", icon: "CalendarDays", labelKey: "stages.tabUpcoming" },
  { key: "recorded", icon: "Clock", labelKey: "stages.tabRecorded" },
];

/**
 * Only rendered for people who actually run rooms — see useMyStages. A listener
 * has nothing to put in it, and a fourth tab that is always empty costs
 * everyone else width on a strip that has to fit on a phone.
 */
const HOSTING_TAB: TabDef = { key: "hosting", icon: "Mic", labelKey: "stages.tabHosting" };

/** How many recordings the Live tab offers when there is nothing live. */
const LIVE_TAB_PAST_PREVIEW = 6;
/** Up to this many live rooms the list has no search and no topics above it. */
const FEW_ROOMS = 5;

type Row =
  | { key: string; kind: "live"; space: AudioSpace; isCurrent: boolean; canEnd: boolean }
  | { key: string; kind: "scheduled"; space: AudioSpace; isMine: boolean }
  | { key: string; kind: "recorded"; space: AudioSpace; isMine: boolean }
  | { key: string; kind: "header"; label: string; actionLabel?: string; onAction?: () => void }
  | {
      key: string;
      kind: "empty";
      icon: ThemeIconKey;
      title: string;
      ctaLabel?: string;
      onCta?: () => void;
    };

export default function StagesScreen() {
  const scheduledId = (useRoute().params as { scheduledId?: string } | undefined)?.scheduledId;
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const glass = useOnScene();
  const appTheme = useAppTheme() as ReturnType<typeof useAppTheme> & { accent?: unknown };
  const { isMinimal } = appTheme;
  const colourful = appTheme.themeChoice === COLOURFUL;
  const flatPage = useFlatPage();
  // Ink on the active tab chip / primary button, matching the page kit: white
  // on the bright canvas accents, near-black on white (System) and the rest.
  const activeInk =
    !flatPage && !!appTheme.accent && ["hazy", "swarms", "lavalamp", "island"].includes(appTheme.theme)
      ? "#FFFFFF"
      : "#0B0B0C";
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const {
    liveSpaces,
    pastSpaces,
    scheduledSpaces,
    currentSpace,
    joinSpace,
    guestListenSpace,
    openModal,
    refreshSpaces,
    endSpace,
    endStageById,
    startScheduledSpace,
    cancelScheduledSpace,
    deleteEndedSpace,
  } = useStages();

  const { user } = useAuth();
  const userAddress = user?.walletAddress || user?.address || "";

  const stagesLoading = useStagesLoading();
  const stagesFailed = useStagesFailed();
  const { stages: myStages, isLoading: isLoadingMine, failed: mineFailed, refetch: refetchMine, hasAny: isAStageHost } = useMyStages();

  const [roomFilter, setRoomFilter] = useState<StageTopic | null>(null);
  const [roomSearch, setRoomSearch] = useState("");
  const picked = usePickedChip();
  const sideGap = useSideGap();
  const [activeTab, setActiveTab] = useState<StagesTab>("live");
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [transcriptSpace, setTranscriptSpace] = useState<AudioSpace | null>(null);

  const tabs = useMemo(() => (isAStageHost ? [...TABS, HOSTING_TAB] : TABS), [isAStageHost]);

  // Land on a tab that has something in it. Live wins when a room is running;
  // with nothing live, an announced stage is the next best thing to show —
  // "Live" showing its empty state while Upcoming holds a stage reads as the
  // whole feature being empty. Defers to the visitor the moment they pick a tab
  // themselves, including an empty one, which is a legitimate choice.
  const tabChosen = useRef(false);
  useEffect(() => {
    if (scheduledId) {
      tabChosen.current = true;
      setActiveTab("upcoming");
    }
  }, [scheduledId]);
  const chooseTab = useCallback((tab: StagesTab) => {
    tabChosen.current = true;
    setActiveTab(tab);
  }, []);
  useEffect(() => {
    if (tabChosen.current) return;
    if (liveSpaces.length > 0) setActiveTab("live");
    else if (scheduledSpaces.length > 0) setActiveTab("upcoming");
  }, [liveSpaces.length, scheduledSpaces.length]);

  // Signing out (or losing the last stage) takes the Hosting tab away with it;
  // standing on it at that moment would leave the screen blank.
  useEffect(() => {
    if (activeTab === "hosting" && !isAStageHost) setActiveTab("live");
  }, [activeTab, isAStageHost]);

  useFocusEffect(
    useCallback(() => {
      void refreshSpaces();
      // Leaving stops a recording that has not been popped out: its only
      // control goes with the screen, and audio nobody can reach is worse than
      // audio that stopped. Popping out is how you say you want to carry it.
      // Web's /stages does exactly this on a route change.
      return () => {
        const live = getStagePlaybackState();
        if (live.spaceId && !live.popout) stopStageRecording();
      };
    }, [refreshSpaces]),
  );

  const failed = useCallback(() => {
    Alert.alert(t("common.somethingWentWrong"), t("common.tryAgain"));
  }, [t]);

  const refreshMine = useCallback(() => {
    // The Hosting tab is its own query, so the context's refresh does not reach
    // it — without this a started stage sits there still labelled Scheduled.
    void queryClient.invalidateQueries({ queryKey: myStagesKeys.all });
  }, [queryClient]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshSpaces();
      refreshMine();
    } finally {
      setRefreshing(false);
    }
  }, [refreshMine, refreshSpaces]);

  const handleOpenLive = useCallback(
    (space: AudioSpace) => {
      // Being the host is not the same as being connected. Opening the live
      // view for a room this device has not joined showed an empty stage with
      // no audio and no way forward — a host coming back after a restart, or
      // one whose launch failed, goes through the same rejoin as anyone else.
      if (currentSpace?.id === space.id) {
        openModal("live");
        return;
      }
      setBusyId(space.id);
      void (async () => {
        try {
          // A signed-in wallet can hold a seat; anyone else still gets to
          // listen, exactly like a stage invite link. joinSpace refuses when
          // signed out and for a room that is no longer live, and it refuses
          // silently — so a card that cannot be opened is a stale list rather
          // than an error worth interrupting anyone with.
          if ((await joinSpace(space.id)) || (await guestListenSpace(space.id))) {
            openModal("live");
          } else {
            await refreshSpaces();
          }
        } finally {
          setBusyId(null);
        }
      })();
    },
    [currentSpace?.id, guestListenSpace, joinSpace, openModal, refreshSpaces],
  );

  const handleEndLive = useCallback(
    (space: AudioSpace) => {
      const done = (ok: boolean) => {
        if (!ok) failed();
        refreshMine();
      };
      // endSpace only fires for the room this device is standing in; from the
      // list — which is where a stranded stage is looked at — it did nothing.
      if (currentSpace?.id === space.id) void endSpace().then(() => done(true));
      else void endStageById(space.id).then(done);
    },
    [currentSpace?.id, endSpace, endStageById, failed, refreshMine],
  );

  const handleStartScheduled = useCallback(
    (space: AudioSpace) => {
      setBusyId(space.id);
      void startScheduledSpace(space.id)
        .then((ok) => {
          // Every failure path returned false with nothing said, so a stage
          // that would not start read as a dead button rather than a problem
          // worth retrying.
          if (ok) openModal("live");
          else failed();
        })
        .finally(() => {
          setBusyId(null);
          refreshMine();
        });
    },
    [failed, openModal, refreshMine, startScheduledSpace],
  );

  const handleCancelScheduled = useCallback(
    (space: AudioSpace) => {
      void cancelScheduledSpace(space.id)
        .then((ok) => {
          if (!ok) failed();
        })
        .finally(refreshMine);
    },
    [cancelScheduledSpace, failed, refreshMine],
  );

  const handleDeleteRecorded = useCallback(
    (space: AudioSpace) => {
      if (getStagePlaybackState().spaceId === space.id) stopStageRecording();
      void deleteEndedSpace(space)
        .then((ok) => {
          if (!ok) failed();
        })
        .finally(refreshMine);
    },
    [deleteEndedSpace, failed, refreshMine],
  );

  /**
   * A host looking at their own live room from outside it.
   *
   * That is either a room they wandered away from, or — the case this exists
   * for — one whose launch failed after the row went live, which can never be
   * joined and could otherwise never be ended either.
   */
  const canEndFromOutside = useCallback(
    (space: AudioSpace) =>
      sameWallet(space.host_wallet_address, userAddress) && currentSpace?.id !== space.id,
    [currentSpace?.id, userAddress],
  );

  const liveRow = useCallback(
    (space: AudioSpace, isCurrent: boolean): Row => ({
      key: `live-${space.id}`,
      kind: "live",
      space,
      isCurrent,
      canEnd: canEndFromOutside(space),
    }),
    [canEndFromOutside],
  );

  const recordedRow = useCallback(
    (space: AudioSpace): Row => ({
      key: `recorded-${space.id}`,
      kind: "recorded",
      space,
      isMine: sameWallet(space.host_wallet_address, userAddress),
    }),
    [userAddress],
  );

  const scheduledRow = useCallback(
    (space: AudioSpace): Row => ({
      key: `scheduled-${space.id}`,
      kind: "scheduled",
      space,
      isMine: sameWallet(space.host_wallet_address, userAddress),
    }),
    [userAddress],
  );

  const rows = useMemo<Row[]>(() => {
    if (activeTab === "upcoming") {
      if (scheduledSpaces.length === 0) {
        return [
          {
            key: "empty-upcoming",
            kind: "empty",
            icon: "events",
            title: t("stages.nothingScheduled"),
            ctaLabel: t("stages.scheduleAStage"),
            onCta: () => openModal("create"),
          },
        ];
      }
      return [...scheduledSpaces].sort((a, b) => Number(b.id === scheduledId) - Number(a.id === scheduledId)).map(scheduledRow);
    }

    if (activeTab === "recorded") {
      if (pastSpaces.length === 0) {
        return [
          {
            key: "empty-recorded",
            kind: "empty",
            icon: "stages",
            title: t("stages.noRecordedStages"),
          },
        ];
      }
      return pastSpaces.map(recordedRow);
    }

    if (activeTab === "hosting") {
      const mine = {
        live: myStages.filter((s) => s.status === "live"),
        scheduled: myStages.filter((s) => s.status === "scheduled"),
        ended: myStages.filter((s) => s.status === "ended"),
      };
      const out: Row[] = [];
      if (mine.live.length) {
        out.push({ key: "h-live", kind: "header", label: t("stages.liveNow") });
        out.push(...mine.live.map((s) => liveRow(s, currentSpace?.id === s.id)));
      }
      if (mine.scheduled.length) {
        out.push({ key: "h-scheduled", kind: "header", label: t("stages.scheduled") });
        out.push(...mine.scheduled.map(scheduledRow));
      }
      if (mine.ended.length) {
        out.push({ key: "h-past", kind: "header", label: t("stages.past") });
        out.push(...mine.ended.map(recordedRow));
      }
      if (out.length === 0 && !isLoadingMine) {
        out.push({
          key: "empty-hosting",
          kind: "empty",
          icon: "stages",
          title: t("stages.hostingEmptyTitle"),
        });
      }
      return out;
    }

    // Live. A room this device is still connected to but which no longer shows
    // up in the list gets a card of its own, so there is always a way back in.
    const resume =
      currentSpace && !liveSpaces.some((s) => s.id === currentSpace.id) ? currentSpace : null;
    const out: Row[] = [];
    if (resume) out.push(liveRow(resume, true));
    const visible = liveSpaces.filter((space) =>
      (!roomFilter || space.topic === roomFilter) &&
      matchesStageSearch(space, roomSearch, i18n.language)
    );
    out.push(...visible.map((s) => liveRow(s, currentSpace?.id === s.id)));
    const hasVisibleRoom = out.length > 0;
    if (hasVisibleRoom && (!colourful || roomFilter || roomSearch.trim())) return out;
    if (!hasVisibleRoom && liveSpaces.length > 0) {
      return [{
        key: "empty-filtered",
        kind: "empty",
        icon: "stages",
        title: stageRoomLabel(t, 'noMatchingRooms'),
      }];
    }
    if (!hasVisibleRoom) {
      out.push({
        key: "empty-live",
        kind: "empty",
        icon: "stages",
        title: t("stages.noLiveStages"),
        ctaLabel: t("stages.startAStageButton"),
        onCta: () => openModal("create"),
      });
    }
    if (pastSpaces.length > 0) {
      out.push({
        key: "h-recent",
        kind: "header",
        label: t("stages.pastStages"),
        actionLabel: t("stages.seeAll"),
        onAction: () => chooseTab("recorded"),
      });
      out.push(...pastSpaces.slice(0, LIVE_TAB_PAST_PREVIEW).map(recordedRow));
    }
    return out;
  }, [
    activeTab,
    chooseTab,
    colourful,
    currentSpace,
    i18n.language,
    isLoadingMine,
    liveRow,
    liveSpaces,
    myStages,
    openModal,
    pastSpaces,
    recordedRow,
    roomFilter,
    roomSearch,
    scheduledRow,
    scheduledId,
    scheduledSpaces,
    t,
  ]);

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      switch (item.kind) {
        case "live":
          return (
            <LiveStageCard
              space={item.space}
              isCurrent={item.isCurrent}
              isMine={sameWallet(item.space.host_wallet_address, userAddress)}
              isBusy={busyId === item.space.id}
              onOpen={() => handleOpenLive(item.space)}
              onEnd={item.canEnd ? () => handleEndLive(item.space) : undefined}
            />
          );
        case "scheduled":
          return (
            <ScheduledStageCard
              space={item.space}
              isMine={item.isMine}
              isBusy={busyId === item.space.id}
              onStart={() => handleStartScheduled(item.space)}
              onCancel={() => handleCancelScheduled(item.space)}
            />
          );
        case "recorded":
          return (
            <RecordedStageCard
              space={item.space}
              isMine={item.isMine}
              onOpenTranscript={() => setTranscriptSpace(item.space)}
              onDelete={() => handleDeleteRecorded(item.space)}
            />
          );
        case "header": {
          const recent = colourful && item.key === "h-recent";
          return (
            <View style={[styles.sectionHeader, isMinimal && styles.minimalSectionHeader, glass && styles.sectionHeaderOnGlass]}>
              <SceneGlass />
              {recent && <Icon name="History" size={17} color="#A78BFA" />}
              <Text style={[styles.sectionTitle, recent && styles.recentTitle]}>{item.label}</Text>
              {!!item.actionLabel && (
                <TouchableOpacity
                  onPress={item.onAction}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={recent && styles.recentAction}
                >
                  <Text style={[styles.sectionAction, recent && styles.recentActionLabel]}>{item.actionLabel}</Text>
                  {recent && <Icon name="ChevronRight" size={14} color="#A1A1AA" />}
                </TouchableOpacity>
              )}
            </View>
          );
        }
        case "empty":
          return (
            <PageEmpty
              icon={item.icon}
              title={item.title}
              action={
                item.ctaLabel ? (
                  <KitButton
                    label={item.ctaLabel}
                    onPress={item.onCta}
                    icon={<Icon name="Plus" size={15} color={activeInk} />}
                  />
                ) : undefined
              }
            />
          );
        default:
          return null;
      }
    },
    [
      activeInk,
      busyId,
      colourful,
      handleCancelScheduled,
      handleDeleteRecorded,
      handleEndLive,
      handleOpenLive,
      handleStartScheduled,
      isMinimal,
      userAddress,
    ],
  );

  const subtitle =
    liveSpaces.length > 0
      ? t("stages.liveCount", { count: liveSpaces.length })
      : scheduledSpaces.length > 0
        ? t("stages.upcomingCount", { count: scheduledSpaces.length })
        : undefined;

  // A spinner only while there is genuinely nothing to show yet. Keyed off the
  // lists rather than off `rows`, which always holds an empty-state card — the
  // first load would otherwise flash "No live stages right now" before the
  // stages arrived.
  const nothingLoadedYet =
    liveSpaces.length === 0 && scheduledSpaces.length === 0 && pastSpaces.length === 0;
  const showFirstLoad =
    activeTab === "hosting"
      ? isLoadingMine && myStages.length === 0
      : stagesLoading && nothingLoadedYet;
  const firstLoadFailed =
    activeTab === "hosting" ? mineFailed : stagesFailed && nothingLoadedYet && !currentSpace;

  // A handful of rooms is read in one look: no tools for it.
  const showTools = !!roomSearch || !!roomFilter || FEW_ROOMS < liveSpaces.length;

  return (
    <View className="bg-theme-neutrals-900" style={styles.root}>
      <ScreenHeader
        // The nav label for this exact destination, already translated in every
        // locale — a second "Stages" key would be the same word twice.
        icon="stages"
        title={t("nav.stages")}
        subtitle={subtitle}
        rightContent={
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity
              onPress={() => navigation.navigate(ScreenNames.Debates as never)}
              style={styles.createBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("debates.title")}
            >
              <Icon name="MessagesSquare" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => openModal("create")}
              style={styles.createBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("stages.startAStage")}
            >
              <Icon name="Plus" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        }
        tabs={
          /* Scrolls horizontally (PageTabs does): four chips with translated
          labels do not fit across a phone in every language. */
          <PageTabs
            value={activeTab}
            onChange={chooseTab}
            tabs={tabs.map((tab) => ({
              id: tab.key,
              label: t(tab.labelKey),
              icon: (ink: string) => <Icon name={tab.icon} size={16} color={ink} />,
            }))}
            style={{ paddingBottom: 10 }}
          />
        }
      />

      {showFirstLoad ? (
        <>
          {/* It stands above the rooms: arriving with them, it pushed them down. */}
          {activeTab === "live" ? <View style={{ paddingTop: 4 }}><SquareDoor /></View> : null}
          <PageContentSkeleton count={activeTab === "live" ? 4 : 6} />
        </>
      ) : firstLoadFailed ? (
        <LoadErrorState art="stages" onRetry={activeTab === "hosting" ? refetchMine : refreshSpaces} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={wallRows(renderItem, "stages")}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={activeTab === "live" ? (
            <>
              <SquareDoor />
              {showTools && (
                <View style={[styles.filters, { marginHorizontal: sideGap }]}>
                  <TextInput value={roomSearch} onChangeText={setRoomSearch} placeholder={stageRoomLabel(t, 'searchRooms')}
                    placeholderTextColor="#A1A1AA" accessibilityLabel={stageRoomLabel(t, 'searchRooms')} style={styles.filterInput} />
                  <View style={styles.topicFilters}>
                    {([null, ...STAGE_TOPICS] as const).map((topic) => (
                      <TouchableOpacity key={topic ?? "all"} onPress={() => setRoomFilter(topic)}
                        accessibilityRole="button" accessibilityState={{ selected: roomFilter === topic }}
                        style={[styles.topicFilter, roomFilter === topic && [styles.selectedTopic, picked?.box]]}>
                        <Text style={[styles.topicLabel, roomFilter === topic && [styles.selectedLabel, picked?.word]]}>{topic ? stageTopicLabel(t, topic) : stageRoomLabel(t, 'topicAll')}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </>
          ) : undefined}
          // No side inset: the page kit frames each stage (a card with its own
          // margin on the canvas themes, a full-width row on System/minimal).
          contentContainerStyle={{
            paddingTop: 4,
            paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET,
          }}
          showsVerticalScrollIndicator={false}
          // Cards carry a cover image and a player each, so a long archive is
          // worth windowing rather than mounting whole. Clipping is explicitly
          // off: RN turns it ON for FlatList on Android when the prop is
          // omitted, and a clipped row here is a card whose cover and player
          // are detached from a list you are actively dragging.
          initialNumToRender={4}
          windowSize={7}
          removeClippedSubviews={false}
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.accent}
            />
          }
        />
      )}

      <StageTranscriptSheet
        space={transcriptSpace}
        visible={!!transcriptSpace}
        onClose={() => setTranscriptSpace(null)}
      />
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  filters: { gap: 8, marginBottom: 8 },
  filterInput: { borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 12, color: "#fff", padding: 10 },
  topicFilters: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  topicFilter: { borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  selectedTopic: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  selectedLabel: { color: "#000000" },
  topicLabel: { color: "#fff", fontSize: 12, fontWeight: "600" },
  createBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginTop: 8,
    marginBottom: 8,
  },
  sectionTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  sectionHeaderOnGlass: { marginHorizontal: 8, marginTop: 0, paddingHorizontal: 12, height: 44 },
  minimalSectionHeader: {
    paddingHorizontal: MINIMAL_INSET,
    marginTop: 0,
    marginBottom: 0,
    paddingTop: 16,
    paddingBottom: 8,
  },
  recentTitle: {
    flex: 1,
    marginHorizontal: 8,
  },
  recentAction: {
    maxWidth: "45%",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  recentActionLabel: {
    flexShrink: 1,
  },
  sectionAction: {
    color: "#A1A1AA",
    fontSize: 13,
    fontWeight: "600",
  },
});
