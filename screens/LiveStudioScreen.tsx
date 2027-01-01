/**
 * Live Studio on a phone: where a creator builds the overlay every viewer sees
 * over their streams. The twin of dehubweb's /live-studio — the same widgets,
 * settings, test alerts and OBS link — laid out as one scrolling column.
 *
 * Edits are a local draft until Save. Test alerts go through the stream API
 * into the creator's private control room and play on the preview here; they
 * never reach a stream's viewers.
 */
import StatusNote from "../components/ui/StatusNote";
import StatusWord from "../components/ui/StatusWord";
import LoadErrorState from "../components/ui/LoadErrorState";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Easing, ScrollView, Text, TouchableOpacity, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import CustomSwitch from "../components/ui/CustomSwitch";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRoute, type RouteProp } from "@react-navigation/native";
import type { AppStackParamList } from "../navigation/types";
import type { ScreenNames } from "../navigation/ScreenNames";
import { useUser } from "../context/AuthContext";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import Icon from "../components/ui/Icon";
import { DeHubLoader } from "../components/DeHubLoader";
import { SettingsOptionModal } from "../components/Settings/SettingsPrimitives";
import { StudioStage } from "../components/LiveStudio/StudioStage";
import { WidgetSettingsForm } from "../components/LiveStudio/WidgetSettingsForm";
import { OverlayEventContext, createOverlayEventBus } from "../components/LiveOverlay/overlayEvents";
import { createRuleBus, RuleAudio, RuleBusContext } from "../components/LiveOverlay/ruleBus";
import { RulesEditor, myRulesKey } from "../components/LiveStudio/RulesEditor";
import { PollEditor } from "../components/LiveStudio/PollEditor";
import { RecapSection } from "../components/LiveStudio/RecapSection";
import { RunningStream } from "../components/LiveStudio/RunningStream";
import { QuickControls } from "../components/LiveStudio/QuickControls";
import { DestinationsSection } from "../components/LiveStudio/DestinationsSection";
import { SubathonEditor } from "../components/LiveStudio/SubathonEditor";
import { PointsSection } from "../components/LiveStudio/PointsSection";
import { RewardsSection } from "../components/LiveStudio/RewardsSection";
import { PetSection } from "../components/LiveStudio/PetSection";
import { OverlayCreatorContext, SubathonContext } from "../components/LiveOverlay/subathon";
import { PollContext } from "../components/LiveOverlay/poll";
import { samplePoll, type LivePoll } from "../libs/live-overlay/polls";
import { ModerationEditor } from "../components/LiveStudio/ModerationEditor";
import { StreamBotEditor } from "../components/LiveStudio/StreamBotEditor";
import { useOverlayControlRoom } from "../hooks/useOverlayControlRoom";
import { copyToClipboard, toastError, toastSuccess } from "../libs";
import { OVERLAY_LINK_BASE } from "../config/links";
import { MAX_WIDGETS, OVERLAY_KINDS, isKnownKind, newWidget, type OverlayKind } from "../libs/live-overlay/registry";
import type { OverlayRect, OverlayWidget } from "../libs/live-overlay/types";
import { drawOrder } from "../libs/live-overlay/layout";
import { History, inSafeZone, reorder } from "../libs/live-overlay/fx/canvas";
import { FX_KIND, MAX, checkSave, emptyFx, packFx, survived, unpackFx, withFont, withLive, type LayoutPreset, type SceneId, type StudioFx } from "../libs/live-overlay/fx/config";
import { inTurns } from "../libs/live-overlay/fx/turns";
import type { Stage } from "../libs/live-overlay/fx/stage";
import type { FxSamples } from "../components/LiveOverlay/fx/FxLayer";
import { HypeContext } from "../components/LiveOverlay/hypeTrain";
import { HAS_SKIA } from "../libs/skia";
import type { HypeTrain } from "../services/live-hype.service";
import { PackSection } from "../components/LiveStudio/fx/PackSection";
import { LookEditor } from "../components/LiveStudio/fx/LookEditor";
import { ShowSection } from "../components/LiveStudio/fx/ShowSection";
import { GameSection } from "../components/LiveStudio/fx/GameSection";
import { PresetSection } from "../components/LiveStudio/fx/PresetSection";
import { TextButton } from "../components/LiveStudio/fx/controls";
import { playSample } from "../components/LiveStudio/fx/play-sample";
import { pollLoaded } from "../libs/poll-loaded";
import {
  getMyOverlay,
  getMyPoll,
  getMyRules,
  getMySubathon,
  type MySubathon,
  rotateOverlayToken,
  saveMyOverlay,
  sendOverlayTest,
  type CreatorOverlay,
  type MyRules,
  type OverlayTestKind,
} from "../services/live.service";

const MY_OVERLAY_KEY = ["my-overlay"] as const;
const TESTS: OverlayTestKind[] = ["tip", "follow", "subscribe", "share", "join"];
const PREVIEW_STATS = { totalTips: 0, followers: 0 };

/** More than one overlay holds. The message says what to take out. */
class NoRoom extends Error {}

// One column in five groups; the tabs in the header jump to a group and follow
// the scroll. The same groups as the web Live Studio.
const GROUPS = ["stream", "overlay", "viewers", "chat", "replays"] as const;
type GroupId = (typeof GROUPS)[number];

// No heading of its own: the tabs in the header already say which group this is.
function Group({ id, onY, children }: { id: GroupId; onY: (id: GroupId, y: number) => void; children: React.ReactNode }) {
  return <View onLayout={(e) => onY(id, e.nativeEvent.layout.y)}>{children}</View>;
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <PageSection title={title} action={right}>
      <View className="gap-3">{children}</View>
    </PageSection>
  );
}

export default function LiveStudioScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The broadcaster sends a creator here with `recap` when they end a stream.
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.LiveStudio>>();
  const justEnded = route.params?.recap ?? null;
  const user = useUser();
  const myAddress = (user as any)?.address || (user as any)?.walletAddress || null;
  const queryClient = useQueryClient();
  const { data, isLoading, refetch } = useQuery<CreatorOverlay>({
    queryKey: MY_OVERLAY_KEY,
    queryFn: getMyOverlay,
    staleTime: 15_000,
    // Keeps "OBS connected" honest while the screen is open.
    refetchInterval: pollLoaded(30_000),
  });

  const [widgets, setWidgets] = useState<OverlayWidget[]>([]);
  const [fx, setFx] = useState<StudioFx>(emptyFx);
  // Extras this app cannot read: saved by a newer Riftn, or not whole. They are saved back exactly as they came.
  const [held, setHeld] = useState<{ why: "newer" | "damaged"; carriers: OverlayWidget[] } | null>(null);
  const [renderIn, setRenderIn] = useState<"app" | "video">("app");
  const [dirty, setDirty] = useState(false);
  // How many changes there have been, so a save knows whether more came after it.
  const changes = useRef(0);
  const asOf = changes.current;
  const touched = () => {
    changes.current += 1;
    setDirty(true);
  };
  const [turn] = useState(inTurns);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [portrait, setPortrait] = useState(true);
  const [adding, setAdding] = useState(false);
  const loadedVersion = useRef<number | null>(null);
  const [history] = useState(() => new History<{ widgets: OverlayWidget[]; fx: StudioFx }>());
  const [safe, setSafe] = useState(false);
  const [trying, setTrying] = useState<{ id: SceneId; since: number } | null>(null);
  const stage = useRef<Stage | null>(null);

  const groups = justEnded ? GROUPS.filter((id) => id !== "replays") : GROUPS;
  const scrollRef = useRef<ScrollView>(null);
  const groupY = useRef<Partial<Record<GroupId, number>>>({});
  const [group, setGroup] = useState<GroupId>("stream");
  // While a tapped tab's scroll runs, the tab holds instead of walking through
  // every group on the way.
  const holdUntil = useRef(0);
  const onGroupY = useCallback((id: GroupId, y: number) => {
    groupY.current[id] = y;
  }, []);
  const jumpTo = (id: GroupId) => {
    setGroup(id);
    const y = groupY.current[id];
    if (y == null) return;
    holdUntil.current = Date.now() + 700;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Date.now() < holdUntil.current) return;
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    let current: GroupId = groups[0];
    for (const id of groups) {
      const y = groupY.current[id];
      if (y != null && y <= contentOffset.y + 48) current = id;
    }
    // At the very bottom the last group may be too short to reach the top.
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 4) current = groups[groups.length - 1];
    setGroup((prev) => (prev === current ? prev : current));
  };

  // Take the saved overlay as the draft — once, and again whenever a newer
  // version arrives while there is nothing unsaved to lose.
  useEffect(() => {
    if (!data) return;
    if (loadedVersion.current === data.version) return;
    if (dirty && loadedVersion.current !== null) return;
    loadedVersion.current = data.version;
    const read = unpackFx(data.widgets);
    setWidgets(data.widgets.filter((w) => w.kind !== FX_KIND));
    setFx(read.fx);
    setHeld(read.state === "newer" || read.state === "damaged" ? { why: read.state, carriers: data.widgets.filter((w) => w.kind === FX_KIND) } : null);
    setRenderIn(data.renderIn);
  }, [data, dirty]);

  // Every change goes through here, so every change can be undone. One drag, or
  // one slider being pulled, is one step. Read from a ref: a section may change
  // the widgets and the extras in the same tap.
  const draft = useRef({ widgets, fx });
  draft.current = { widgets, fx };
  const change = (next: Partial<{ widgets: OverlayWidget[]; fx: StudioFx }>, tag = "") => {
    history.note(draft.current, tag);
    draft.current = { ...draft.current, ...next };
    setWidgets(draft.current.widgets);
    setFx(draft.current.fx);
    touched();
  };
  const edit = (next: OverlayWidget[], tag?: string) => change({ widgets: next }, tag);
  const step = (way: "undo" | "redo") => {
    const to = history[way](draft.current);
    if (!to) return;
    draft.current = to;
    setWidgets(to.widgets);
    setFx(to.fx);
    touched();
  };
  const update = (id: string, patch: Partial<OverlayWidget>, tag?: string) =>
    edit(draft.current.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)), tag);
  const move = (id: string, rect: OverlayRect) => update(id, portrait ? { portrait: rect } : { landscape: rect }, `move:${id}`);
  /** What a save sends: the widgets, with the extras riding along. */
  const sending = (list: OverlayWidget[], extras = fx) => (held ? [...list, ...held.carriers] : packFx(list, extras));
  /** Why this cannot be saved, and what to take out. Null when it can. */
  const problem = (list: OverlayWidget[], extras: StudioFx): string | null => {
    const full = checkSave(list, extras);
    if (!full) return null;
    if (full.why === "widget") return t("liveStudio.fx.full.widget", { widget: isKnownKind(full.kind) ? t(`liveStudio.kinds.${full.kind}`) : full.kind });
    const what = t(`liveStudio.fx.full.parts.${full.heavy}`);
    if (full.why === "widgets") return t("liveStudio.fx.full.widgets", { count: full.over, what });
    return t("liveStudio.fx.full.total", { percent: Math.max(1, Math.ceil(full.share * 100)), what });
  };
  const selected = widgets.find((w) => w.id === selectedId) ?? null;

  const add = (kind: OverlayKind) => {
    setAdding(false);
    if (sending([...widgets, newWidget(kind, widgets)]).length > MAX_WIDGETS) {
      toastError(t("liveStudio.limit"));
      return;
    }
    const widget = newWidget(kind, widgets);
    edit([...widgets, widget]);
    setSelectedId(widget.id);
  };

  const remove = (id: string) => {
    edit(widgets.filter((w) => w.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const save = useMutation({
    mutationFn: () => turn(async () => {
      const now = unpackFx(queryClient.getQueryData<CreatorOverlay>(MY_OVERLAY_KEY)?.widgets);
      const sent = sending(widgets, now.state === "ok" ? withLive(fx, now.fx) : fx);
      // The server takes all of it or none, so what will not fit is never sent.
      const full = problem(sent, fx);
      if (full) throw new NoRoom(full);
      const saved = await saveMyOverlay({ renderIn, widgets: sent });
      loadedVersion.current = saved.version;
      queryClient.setQueryData(MY_OVERLAY_KEY, saved);
      return { kept: survived(sent, saved.widgets), asOf };
    }),
    onSuccess: ({ kept, asOf }) => {
      // Changed while it was on its way, or not all kept: there is still something to save.
      if (kept && asOf === changes.current) setDirty(false);
      if (kept) toastSuccess(t("liveStudio.saved"));
      else toastError(t("liveStudio.fx.notKept"));
    },
    onError: (err: any) => toastError(err instanceof NoRoom ? err.message : t("liveStudio.saveFailed")),
  });

  // Switching a scene, firing an effect or starting a game happens now, on top
  // of the overlay the stream has. The draft is not sent with it.
  const onAir = useMutation({
    mutationFn: (alter: (fx: StudioFx) => StudioFx) => turn(async () => {
      const base = await getMyOverlay();
      const read = unpackFx(base.widgets);
      if (read.state === "newer" || read.state === "damaged") throw new Error(read.state);
      const next = alter(read.fx);
      const sent = packFx(base.widgets, next);
      const full = problem(sent, next);
      if (full) throw new NoRoom(full);
      const saved = await saveMyOverlay({ renderIn: base.renderIn, widgets: sent });
      if (!survived(sent, saved.widgets)) throw new Error("not kept");
      loadedVersion.current = saved.version;
      queryClient.setQueryData(MY_OVERLAY_KEY, saved);
      return next;
    }),
    onSuccess: (next) => {
      // With nothing unsaved the draft is simply what was saved.
      setFx((mine) => (dirty ? withLive(mine, next) : next));
    },
    onError: (err: any) => {
      const why = err?.message;
      toastError(err instanceof NoRoom ? err.message : t(why === "not kept" ? "liveStudio.fx.notKept" : why === "newer" || why === "damaged" ? `liveStudio.fx.${why}` : "liveStudio.saveFailed"));
    },
  });
  const liveNow = useMemo(() => unpackFx(data?.widgets).fx, [data]);
  const goLive = (alter: (fx: StudioFx) => StudioFx) => onAir.mutateAsync(alter).then(() => true, () => false);
  const { data: myRules } = useQuery<MyRules>({ queryKey: myRulesKey, queryFn: getMyRules, staleTime: 15_000 });

  // The preview shows a scene only while the creator is trying it: one that is
  // on air would otherwise sit over the layout being arranged.
  const previewFx = useMemo<StudioFx>(
    () => ({ ...fx, scenes: { ...fx.scenes, active: trying?.id ?? null, since: trying?.since ?? 0 } }),
    [fx, trying],
  );
  const samples = useMemo<FxSamples>(() => {
    const people = ["a", "b", "c"].map((k, i) => ({ address: `sample-${i}`, displayName: t(`liveStudio.fx.sample.${k}`) }));
    return {
      supporters: people.map((p, i) => ({ ...p, total: [48_000, 21_500, 9_000][i] })),
      points: people.map((p, i) => ({ ...p, points: [1_240, 860, 410][i] })),
      level: { level: 7, progressToNext: 0.62, currentStreakWeeks: 3 },
    };
  }, [t]);
  const applyLayout = (p: LayoutPreset) => {
    change({ widgets: p.widgets.map((w) => ({ ...w })) });
    setSelectedId(null);
  };
  // A train two-thirds into level 2, so the widget has something to show while it is placed.
  const previewHype = useMemo<HypeTrain>(
    () => ({
      streamId: "preview", active: true, points: 2300, level: 2, completed: 1, into: 1300, need: 2000,
      startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 4 * 60_000).toISOString(),
      contributors: 6, top: [], ended: false, levelUp: false,
    }),
    [],
  );

  const showSave = dirty || save.isPending;
  const saveShift = useRef(new Animated.Value(120)).current;
  useEffect(() => {
    Animated.timing(saveShift, {
      toValue: showSave ? 0 : 120,
      duration: showSave ? 280 : 200,
      easing: showSave ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [showSave, saveShift]);

  const rotate = useMutation({
    mutationFn: rotateOverlayToken,
    onSuccess: (next) => {
      queryClient.setQueryData<CreatorOverlay>(MY_OVERLAY_KEY, (prev) => (prev ? { ...prev, token: next.token, obsConnected: false } : next));
      toastSuccess(t("liveStudio.obs.rotated"));
    },
    onError: () => toastError(t("liveStudio.obs.rotateFailed")),
  });

  const test = useMutation({
    mutationFn: (kind: OverlayTestKind) =>
      sendOverlayTest(kind, kind === "tip" ? { amount: 250_000, message: t("liveStudio.testMessage") } : {}),
    onError: () => toastError(t("liveStudio.testFailed")),
  });

  // The creator's live poll. The preview shows it, or a stand-in so the poll
  // widget can be placed offline.
  const [poll, setPoll] = useState<LivePoll | null>(null);
  const pollRef = useRef<LivePoll | null>(null);
  pollRef.current = poll;
  useEffect(() => {
    let cancelled = false;
    getMyPoll()
      .then((p) => {
        if (!cancelled) setPoll(p);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  // The creator's subathon, kept current by the control room. The preview runs
  // a stand-in countdown so the timer can be placed offline.
  const [subathon, setSubathon] = useState<MySubathon | null>(null);
  useEffect(() => {
    let cancelled = false;
    getMySubathon()
      .then((s) => {
        if (!cancelled) setSubathon(s);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const previewSubathon = useMemo(
    () =>
      subathon?.running && subathon.endsAt
        ? { running: true, endsAt: subathon.endsAt, lastAdd: null }
        : { running: true, endsAt: new Date(Date.now() + 3_600_000).toISOString(), lastAdd: null },
    [subathon],
  );

  const previewPoll = useMemo(
    () =>
      poll ??
      samplePoll(t("liveStudio.polls.questionPlaceholder"), [
        t("liveStudio.polls.sample.a"),
        t("liveStudio.polls.sample.b"),
        t("liveStudio.polls.sample.c"),
      ]),
    [poll, t],
  );

  const bus = useMemo(() => createOverlayEventBus(), []);
  const ruleBus = useMemo(() => createRuleBus(), []);
  useOverlayControlRoom(
    data?.token,
    (events) => events.forEach((event) => bus.publish(event)),
    (fired) => ruleBus.publish(fired),
    // The socket also carries any stream the app is watching: only our poll counts.
    (incoming) => {
      if (pollRef.current?.id === incoming.id) setPoll(incoming);
      else
        getMyPoll()
          .then(setPoll)
          .catch(() => undefined);
    },
    (update) => setSubathon((prev) => (prev ? { ...prev, running: update.running, endsAt: update.endsAt } : prev)),
  );

  if (isLoading) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader title={t("liveStudio.title")} canGoBack />
        <PageContentSkeleton shape="controls" count={8} />
      </View>
    );
  }
  // A check that fails behind loaded widgets keeps them.
  if (!data) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader title={t("liveStudio.title")} canGoBack />
        <LoadErrorState art="live" onRetry={refetch} />
      </View>
    );
  }

  // The one in front comes first, as it does on the picture.
  const layers = drawOrder(widgets).slice().reverse();
  const covered = !!selected?.enabled && inSafeZone(portrait ? selected.portrait : selected.landscape, portrait);
  // Packs, scenes and games are drawn by the graphics engine; a phone without it has nothing to show for them.
  const canDress = HAS_SKIA && !held;
  const link = `${OVERLAY_LINK_BASE}${data.token}`;
  const groupTabs = groups.map((id) => ({ id, label: t(id === "replays" ? "liveStudio.groups.replaysTab" : `liveStudio.groups.${id}`) }));

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader
        title={t("liveStudio.title")}
        canGoBack
        tabs={<PageTabs<GroupId> tabs={groupTabs} value={group} onChange={jumpTo} />}
      />
      <ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 96 }}
        keyboardShouldPersistTaps="handled"
      >

        {justEnded ? (
          <Section title={t("liveRecap.justEnded")}>
            <RecapSection address={myAddress} streamId={justEnded} />
          </Section>
        ) : null}

        <Group id="stream" onY={onGroupY}>
          <RunningStream address={myAddress} />
          <Section title={t("liveStudio.controls.title")}>
            <QuickControls overlay={data} queryKey={MY_OVERLAY_KEY} />
          </Section>

          <Section title={t("liveStudio.destinations.title")}>
            <DestinationsSection enabled={!!myAddress} />
          </Section>

          <Section
            title={t("liveStudio.obs.title")}
            right={data.obsConnected ? (
              <View className="flex-row items-center">
                <View className="w-1.5 h-1.5 rounded-full mr-1.5 bg-emerald-400" />
                <StatusWord>{t("liveStudio.obs.connected")}</StatusWord>
              </View>
            ) : undefined}
          >
            <Text className="text-white text-sm font-medium">{t("liveStudio.obs.showIn")}</Text>
            {(["app", "video"] as const).map((option) => (
              <TouchableOpacity
                key={option}
                onPress={() => {
                  setRenderIn(option);
                  touched();
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: renderIn === option }}
                className={`rounded-xl border px-3 py-2.5 ${renderIn === option ? "border-white bg-theme-neutrals-700/60" : "border-theme-neutrals-700"}`}
              >
                <Text className="text-white text-sm font-medium">
                  {option === "app" ? t("liveStudio.obs.inApp") : t("liveStudio.obs.inVideo")}
                </Text>
              </TouchableOpacity>
            ))}
            {renderIn === "app" && data.obsConnected ? (
              <View className="gap-2">
                <StatusNote>{t("liveStudio.obs.warnDoubles")}</StatusNote>
                <TouchableOpacity
                  onPress={() => {
                    setRenderIn("video");
                    touched();
                  }}
                  className="self-start ml-6 px-3 py-1.5 rounded-lg border border-white/15"
                >
                  <Text className="text-white text-xs font-semibold">{t("liveStudio.obs.switchToVideo")}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {renderIn === "video" && !data.obsConnected ? (
              <StatusNote>{t("liveStudio.obs.warnNoObs")}</StatusNote>
            ) : null}

            <Text className="text-white text-sm font-medium">{t("liveStudio.obs.link")}</Text>
            <TouchableOpacity
              onPress={() => {
                copyToClipboard(link);
                toastSuccess(t("liveStudio.obs.copied"));
              }}
              className="flex-row items-center rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-900 px-3 h-10"
            >
              <Text className="flex-1 text-white text-xs" numberOfLines={1} style={{ fontFamily: "monospace" }}>
                {link}
              </Text>
              <Icon name="Copy" size={14} color="#fff" />
            </TouchableOpacity>
            <Text className="text-theme-neutrals-400 text-xs">{t("liveStudio.obs.step1")}</Text>
            <Text className="text-theme-neutrals-400 text-xs">{t("liveStudio.obs.step2")}</Text>
            <Text className="text-theme-neutrals-400 text-xs">{t("liveStudio.obs.step3")}</Text>
            <TouchableOpacity
              disabled={rotate.isPending}
              onPress={() =>
                Alert.alert(t("liveStudio.obs.rotate"), t("liveStudio.obs.rotateConfirm"), [
                  { text: t("common.cancel"), style: "cancel" },
                  { text: t("liveStudio.obs.rotate"), style: "destructive", onPress: () => rotate.mutate() },
                ])
              }
              className={`self-start flex-row items-center px-4 py-2.5 rounded-[10px] bg-theme-neutrals-700/60 ${rotate.isPending ? "opacity-40" : ""}`}
            >
              <Icon name="RefreshCw" size={13} color="#fff" />
              <Text className="text-white text-sm font-semibold ml-1.5">{t("liveStudio.obs.rotate")}</Text>
            </TouchableOpacity>
          </Section>
        </Group>

        <Group id="overlay" onY={onGroupY}>
          <Section
            title={t("liveStudio.preview")}
          >
            <PageTabs
              size="sm"
              style={{ paddingHorizontal: 0, paddingVertical: 0 }}
              value={portrait ? "portrait" : "landscape"}
              onChange={(id) => setPortrait(id === "portrait")}
              tabs={[
                { id: "portrait", label: t("liveStudio.portrait") },
                { id: "landscape", label: t("liveStudio.landscape") },
              ]}
            />
            <OverlayEventContext.Provider value={bus}>
              <RuleBusContext.Provider value={ruleBus}>
                <RuleAudio playLive={false} />
                <PollContext.Provider value={{ poll: previewPoll, myVote: null, interactive: false }}>
                <SubathonContext.Provider value={previewSubathon}>
                <HypeContext.Provider value={previewHype}>
                <OverlayCreatorContext.Provider value={myAddress ?? ""}>
                  <StudioStage
                    widgets={widgets}
                    fx={previewFx}
                    poll={previewPoll}
                    subathon={previewSubathon}
                    hype={previewHype}
                    samples={samples}
                    creator={myAddress ?? ""}
                    safe={safe}
                    onProtect={(rect) => change({ fx: { ...draft.current.fx, protect: { ...draft.current.fx.protect, [portrait ? "portrait" : "landscape"]: rect } } }, "protect")}
                    onStage={(s) => {
                      stage.current = s;
                    }}
                    portrait={portrait}
                    selectedId={selectedId}
                    stats={PREVIEW_STATS}
                    onSelect={setSelectedId}
                    onMove={move}
                  />
                </OverlayCreatorContext.Provider>
                </HypeContext.Provider>
                </SubathonContext.Provider>
                </PollContext.Provider>
              </RuleBusContext.Provider>
            </OverlayEventContext.Provider>
            <View className="flex-row items-center gap-1">
              {(["undo", "redo"] as const).map((way) => {
                const off = way === "undo" ? !history.canUndo : !history.canRedo;
                return (
                  <TouchableOpacity key={way} disabled={off} onPress={() => step(way)} accessibilityRole="button" accessibilityLabel={t(`liveStudio.fx.${way}`)} className={`items-center justify-center ${off ? "opacity-45" : ""}`} style={{ width: 44, height: 44 }}>
                    <Icon name={way === "undo" ? "Undo2" : "Redo2"} size={18} color="#fff" />
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity onPress={() => setSafe((v) => !v)} accessibilityRole="button" accessibilityState={{ selected: safe }} className={`justify-center rounded-[10px] px-3 ${safe ? "bg-theme-neutrals-700/60" : ""}`} style={{ minHeight: 44 }}>
                <Text className="text-white text-sm font-medium">{t("liveStudio.fx.safeAreas")}</Text>
              </TouchableOpacity>
            </View>
            {covered ? <Text className="text-theme-neutrals-400 text-sm">{t("liveStudio.fx.covered")}</Text> : null}
            {held ? <Text className="text-theme-neutrals-400 text-sm">{t(`liveStudio.fx.${held.why}`)}</Text> : null}
            {held?.why === "damaged" ? (
              <TextButton
                onPress={() => {
                  setHeld(null);
                  touched();
                }}
              >
                {t("liveStudio.fx.startAgain")}
              </TextButton>
            ) : null}
          </Section>

          <Section
            title={t("liveStudio.widgets")}
            right={
              <TouchableOpacity onPress={() => setAdding(true)} className="flex-row items-center px-3 py-1.5 rounded-[10px] bg-theme-neutrals-700/60">
                <Icon name="Plus" size={13} color="#fff" />
                <Text className="text-white text-xs font-semibold ml-1">{t("liveStudio.addWidget")}</Text>
              </TouchableOpacity>
            }
          >
            {widgets.length === 0 ? (
              <Text className="text-theme-neutrals-500 text-sm">{t("liveStudio.empty")}</Text>
            ) : (
              layers.map((w, i) => (
                <View key={w.id} className={`flex-row items-center gap-2 rounded-lg px-2 ${w.id === selectedId ? "bg-theme-neutrals-700/60" : ""}`}>
                  <TouchableOpacity className="flex-1 justify-center" style={{ minHeight: 44 }} accessibilityRole="button" accessibilityState={{ selected: w.id === selectedId }} onPress={() => setSelectedId(w.id)}>
                    <Text className="text-white text-sm" numberOfLines={1}>
                      {isKnownKind(w.kind) ? t(`liveStudio.kinds.${w.kind}`) : w.kind}
                    </Text>
                  </TouchableOpacity>
                  {w.id === selectedId && layers.length > 1
                    ? ([1, -1] as const).map((by) => {
                        const off = by === 1 ? i === 0 : i === layers.length - 1;
                        return (
                          <TouchableOpacity key={by} disabled={off} onPress={() => edit(reorder(widgets, w.id, by))} accessibilityRole="button" accessibilityLabel={t(by === 1 ? "liveStudio.fx.forward" : "liveStudio.fx.back")} className={`items-center justify-center ${off ? "opacity-45" : ""}`} style={{ width: 44, height: 44 }}>
                            <Icon name={by === 1 ? "ChevronUp" : "ChevronDown"} size={18} color="#fff" />
                          </TouchableOpacity>
                        );
                      })
                    : null}
                  <CustomSwitch value={w.enabled} onValueChange={(v) => update(w.id, { enabled: v })} accessibilityLabel={t("liveStudio.visible")} />
                  <TouchableOpacity onPress={() => remove(w.id)} accessibilityLabel={t("liveStudio.remove")} accessibilityRole="button" className="items-center justify-center" style={{ width: 44, height: 44 }}>
                    <Icon name="Trash2" size={16} color="#a1a1aa" />
                  </TouchableOpacity>
                </View>
              ))
            )}
            {selected ? (
              <View className="border-t border-theme-neutrals-700 pt-3 gap-3">
                <Text className="text-white text-sm font-semibold">{t(`liveStudio.kinds.${selected.kind}`)}</Text>
                <WidgetSettingsForm
                  widget={selected}
                  portrait={portrait}
                  onSettings={(settings) => update(selected.id, { settings }, `set:${selected.id}`)}
                  onRect={(rect) => move(selected.id, rect)}
                />
                {canDress ? (
                  <LookEditor
                    key={selected.id}
                    widget={selected}
                    packs={fx.packs}
                    fonts={fx.fonts}
                    onFont={(font, settings) => {
                      const next = withFont(draft.current.fx, draft.current.widgets, font);
                      if (!next) return toastError(t("liveStudio.fx.font.limit", { count: MAX.fonts }));
                      change({ fx: next, widgets: draft.current.widgets.map((w) => (w.id === selected.id ? { ...w, settings } : w)) });
                    }}
                    onChange={(settings) => update(selected.id, { settings }, `look:${selected.id}`)}
                    onPlay={() => playSample(selected, { bus, ruleBus, stage: stage.current, t })}
                  />
                ) : null}
              </View>
            ) : null}
          </Section>

          {canDress ? (
            <>
              <Section title={t("liveStudio.fx.packs.title")}>
                <PackSection widgets={widgets} fx={fx} selected={selected} wallet={myAddress} onChange={(next) => change(next)} />
              </Section>
              <Section title={t("liveStudio.fx.show.title")}>
                <ShowSection
                  fx={fx}
                  widgets={widgets}
                  rules={myRules?.rules ?? []}
                  onFx={(next) => change({ fx: next }, "fx")}
                  onTryEffect={(effect) => stage.current?.effect(effect, `try-${Date.now()}`)}
                  onTrySequence={(s) => stage.current?.playSequence(s)}
                  onTryArrival={() => stage.current?.arrive(samples.supporters.slice(), "vip")}
                  onTryScene={(id) => setTrying(id && { id, since: Date.now() })}
                  tryingScene={trying?.id ?? null}
                  onLive={(alter) => void goLive(alter)}
                  liveScene={liveNow.scenes.active}
                  busy={onAir.isPending}
                />
              </Section>
              <Section title={t("liveStudio.fx.presets.title")}>
                <PresetSection fx={fx} widgets={widgets} problem={(next) => problem(packFx(widgets, next), next)} onFx={(next) => change({ fx: next })} onUse={applyLayout} />
              </Section>
            </>
          ) : null}

          <Section title={t("liveStudio.test")}>
            <Text className="text-theme-neutrals-500 text-xs">{t("liveStudio.testHint")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {TESTS.map((kind) => (
                <TouchableOpacity
                  key={kind}
                  disabled={test.isPending}
                  onPress={() => test.mutate(kind)}
                  className={`px-3 py-2 rounded-[10px] border border-theme-neutrals-700 ${test.isPending ? "opacity-40" : ""}`}
                >
                  <Text className="text-white text-xs font-medium">{t(`liveStudio.tests.${kind}`)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Section>

          <Section title={t("liveStudio.rules.title")}>
            <RulesEditor hasAlertWidget={widgets.some((w) => w.kind === "rule_alert" && w.enabled)} />
          </Section>
        </Group>

        <Group id="viewers" onY={onGroupY}>
          <Section title={t("liveStudio.polls.title")}>
            <PollEditor poll={poll} onPoll={setPoll} />
          </Section>

          {canDress ? (
            <Section title={t("liveStudio.fx.games.title")}>
              <GameSection poll={poll} onPoll={setPoll} game={liveNow.game} onLive={goLive} />
            </Section>
          ) : null}

          <Section title={t("liveStudio.subathon.title")}>
            <SubathonEditor subathon={subathon} onChange={setSubathon} />
          </Section>

          <Section title={t("livePoints.studio.title")}>
            <RewardsSection />
          </Section>

          <Section title={t("liveStudio.points.title")}>
            <PointsSection address={myAddress} />
          </Section>

          <Section title={t("streamPet.studio.title")}>
            <PetSection />
          </Section>
        </Group>

        <Group id="chat" onY={onGroupY}>
          <Section title={t("liveStudio.bot.title")}>
            <StreamBotEditor />
          </Section>

          <Section title={t("liveStudio.moderation.title")}>
            <ModerationEditor />
          </Section>
        </Group>

        {/* Right after a stream its recap sits at the top, so this group has nothing left to show. */}
        {!justEnded ? (
          <Group id="replays" onY={onGroupY}>
            <Section title={t("liveRecap.lastStream")}>
              <RecapSection address={myAddress} />
            </Section>
          </Group>
        ) : null}
      </ScrollView>

      {/* Only overlay edits need saving (the rest saves on its own), so the
          bar slides up when there is something to save. */}
      <Animated.View
        pointerEvents={showSave ? "box-none" : "none"}
        style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 12, transform: [{ translateY: saveShift }] }}
        className="flex-row justify-end"
      >
        <View className="flex-row items-center gap-3 rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-900 px-3 py-2">
          <Text className="text-theme-neutrals-400 text-xs">{t("liveStudio.unsaved")}</Text>
          <TouchableOpacity
            disabled={!dirty || save.isPending}
            onPress={() => save.mutate()}
            className={`px-4 py-2 rounded-[10px] bg-white ${!dirty || save.isPending ? "opacity-50" : ""}`}
          >
            <Text className="text-[#09090B] text-sm font-medium">{save.isPending ? t("liveStudio.saving") : t("liveStudio.save")}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>

      <SettingsOptionModal
        visible={adding}
        onClose={() => setAdding(false)}
        title={t("liveStudio.addWidget")}
        value=""
        options={OVERLAY_KINDS.filter((kind) => kind !== "media" || canDress).map((kind) => ({
          value: kind,
          label: t(`liveStudio.kinds.${kind}`),
        }))}
        onSelect={(value) => add(value as OverlayKind)}
      />
    </View>
  );
}
