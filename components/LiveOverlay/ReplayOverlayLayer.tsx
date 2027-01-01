/**
 * A creator's overlay over the REPLAY of a stream. The twin of dehubweb
 * src/components/app/live/overlay/ReplayOverlayLayer.tsx.
 *
 * The stream's own activity log (paid gifts, joins, reactions) is played into
 * the same widgets at the moment each happened, against the replay's clock.
 * Seeking jumps without replaying what was skipped. Overlays drawn into the
 * creator's video are already in its recording, all but the full gift, which
 * only players play: that one is added here.
 *
 * A gift is not one of those widgets. It goes to the player (`onGift`), which
 * plays it in full over the picture as it did on the live, instead of inside
 * the alert's box.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Animated, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../libs";
import { containedPicture, drawOrder, isPortraitPicture, placeWidget, rectFor } from "../../libs/live-overlay/layout";
import { addedToReplay, drawnInItsBox } from "../../libs/live-overlay/built-in";
import { isKnownKind, type OverlayKind } from "../../libs/live-overlay/registry";
import type { OverlayWidget, PublicOverlay } from "../../libs/live-overlay/types";
import type { GiftMeta } from "../../hooks/useTipAnimations";
import { OverlayWidgetView } from "./OverlayWidgets";
import { useFxLayer } from "./fx/useFxLayer";
import { createOverlayEventBus, OverlayChatContext, OverlayEventContext, roomUser, type LiveRoomEvent, type OverlayChatLine } from "./overlayEvents";

/** Widgets the log can drive. Live-only ones stay off a replay. */
const REPLAYABLE = new Set(["tip_alert", "join_alert", "goal_bar", "top_supporters", "text", "frame", "reaction_counter", "event_feed", "ticker"]);
/** What a pack can also draw from the log. Without one these stay off a replay, as they always have. */
const DRESSED_REPLAYABLE = new Set([...REPLAYABLE, "media", "tip_jar"]);
const PAGE = 200;
const MAX_PAGES = 5;
const SEEK_MS = 4000;
const TICK_MS = 250;
// Shared constants, so a re-render of this layer hands the widgets the same props.
const NO_CHAT: OverlayChatLine[] = [];
const EMPTY_SETTINGS: Record<string, unknown> = {};

interface Timed {
  at: number;
  events: LiveRoomEvent[];
}

interface Props {
  streamId: string;
  overlay: PublicOverlay;
  videoSize: { width: number; height: number };
  /** Where the replay is, in ms, as the player last reported it. */
  positionRef: MutableRefObject<number>;
  /** A paid gift reached its moment: the player plays it over the picture. */
  onGift?: (gift: GiftMeta & { amount: number }) => void;
  /** 0 to 1, as the player is heard. */
  sound?: () => number;
  /** The viewer's own switch for effects over the picture. */
  effects?: boolean;
}

async function loadTimeline(streamId: string): Promise<{ startedAt: number; moments: Timed[] }> {
  const rows: any[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res: any = await apiClient.get<any>(
      `/live/${encodeURIComponent(streamId)}/activities?limit=${PAGE}&skip=${page * PAGE}&order=asc`,
      { isAuthRequired: false },
    );
    const body = res?.result ?? res?.data ?? res;
    const batch: any[] = Array.isArray(body) ? body : [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  const start = rows.find((r) => r?.status === "START") ?? rows[0];
  const t0 = start?.createdAt ? new Date(start.createdAt).getTime() : NaN;
  if (!Number.isFinite(t0)) return { startedAt: 0, moments: [] };

  const out: Timed[] = [];
  for (const r of rows) {
    const at = new Date(r?.createdAt).getTime() - t0;
    if (!Number.isFinite(at) || at < 0) continue;
    const a = r?.account ?? {};
    const m = r?.meta ?? {};
    const user = roomUser({
      address: r?.address || m.address,
      username: a.username || m.username,
      displayName: a.displayName || m.displayName,
      avatarImageUrl: a.avatarImageUrl || m.avatarImageUrl,
    });
    if (r.status === "TIP" && m.paymentStatus === "confirmed") {
      const paid = Number(m.paidAmount ?? m.amount) || 0;
      if (paid <= 0) continue;
      const transactionHash = String(m.transactionHash || r._id || "").toLowerCase();
      out.push({
        at,
        events: [
          { type: "tip", amount: paid, selectedTier: m.selectedTier || undefined, user, message: m.message || undefined, transactionHash },
          { type: "tipConfirmed", paidAmount: paid, address: String(user.address || ""), transactionHash, user },
        ],
      });
    } else if (r.status === "JOINED" && user.address) {
      out.push({ at, events: [{ type: "join", user }] });
    } else if (r.status === "REACTION" && typeof m.reactionType === "string") {
      out.push({ at, events: [{ type: "reaction", reactionType: m.reactionType, user }] });
    }
  }
  return { startedAt: t0, moments: out };
}

/** A replayed tip, as the player's gift queue takes it. */
export function giftOf(event: Extract<LiveRoomEvent, { type: "tip" }>): GiftMeta & { amount: number } {
  return {
    amount: event.amount,
    selectedTier: event.selectedTier,
    message: event.message,
    username: event.user?.username,
    displayName: event.user?.displayName,
    avatarImageUrl: event.user?.avatarImageUrl,
    address: event.user?.address,
  };
}

export default function ReplayOverlayLayer({ streamId, overlay, videoSize, positionRef, onGift, sound, effects = true }: Props) {
  const bus = useMemo(() => createOverlayEventBus(), []);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [shake] = useState(() => new Animated.ValueXY());
  const fx = useFxLayer(overlay.widgets);
  const { data: log } = useQuery({
    queryKey: ["replay-timeline", streamId],
    queryFn: () => loadTimeline(streamId),
    staleTime: 10 * 60_000,
  });

  const timeline = log?.moments;
  const startedAt = log?.startedAt ?? 0;

  const visible = useMemo(
    () => drawOrder(overlay.widgets.filter((w) => w.enabled && isKnownKind(w.kind) && REPLAYABLE.has(w.kind) && drawnInItsBox(w) && addedToReplay(overlay, w, startedAt) && !fx.takes(w))),
    [overlay, startedAt, fx],
  );
  // A ref: the clock below is bound once per timeline.
  const onGiftRef = useRef(onGift);
  const addsGift = useMemo(
    () => overlay.renderIn === "app" || overlay.widgets.some((w) => w.enabled && addedToReplay(overlay, w, startedAt)),
    [overlay, startedAt],
  );
  onGiftRef.current = addsGift ? onGift : undefined;
  // A replay starts from nothing: the goal bar and reaction counter count up as it plays.
  const stats = useMemo(() => ({ ...overlay.stats, totalTips: 0, reactions: 0, startedAt: null }), [overlay.stats]);

  useEffect(() => {
    if (!timeline?.length) return;
    const indexAfter = (t: number) => {
      const i = timeline.findIndex((x) => x.at > t);
      return i === -1 ? timeline.length : i;
    };
    let last = positionRef.current;
    let next = indexAfter(last);
    const id = setInterval(() => {
      const t = positionRef.current;
      if (t < last || t - last > SEEK_MS) {
        last = t;
        next = indexAfter(t);
        return;
      }
      while (next !== timeline.length && timeline[next].at <= t) {
        timeline[next].events.forEach((event) => {
          bus.publish(event);
          if (event.type === "tip") onGiftRef.current?.(giftOf(event));
        });
        next += 1;
      }
      last = t;
    }, TICK_MS);
    return () => clearInterval(id);
  }, [timeline, bus, positionRef]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setFrame((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  };
  const picture = containedPicture(frame.width, frame.height, videoSize.width, videoSize.height);
  const portrait = isPortraitPicture(videoSize.width, videoSize.height);
  const { left: picLeft, top: picTop, width: picWidth, height: picHeight } = picture;

  const replayed = useMemo(() => ({ widgets: overlay.widgets, stats, controls: null }), [overlay.widgets, stats]);
  const order = useMemo(() => drawOrder(overlay.widgets), [overlay.widgets]);
  const inApp = overlay.renderIn === "app";
  const shows = useCallback((w: OverlayWidget) => inApp && DRESSED_REPLAYABLE.has(w.kind), [inApp]);
  const place = useCallback(
    (w: OverlayWidget) => placeWidget(rectFor(w, portrait), { left: picLeft, top: picTop, width: picWidth, height: picHeight }),
    [portrait, picLeft, picTop, picWidth, picHeight],
  );

  // The player re-renders this layer often. The same box object per widget
  // between those renders lets the memoised widgets sit them out.
  const placedWidgets = useMemo(() => {
    const pic = { left: picLeft, top: picTop, width: picWidth, height: picHeight };
    return visible.map((widget) => {
      const at = placeWidget(rectFor(widget, portrait), pic);
      const frameStyle: ViewStyle = { position: "absolute", left: at.left, top: at.top, width: at.width, height: at.height, overflow: "hidden" };
      return { widget, frameStyle, box: { width: at.width, height: at.height } };
    });
  }, [visible, portrait, picLeft, picTop, picWidth, picHeight]);

  return (
    <OverlayEventContext.Provider value={bus}>
      <OverlayChatContext.Provider value={NO_CHAT}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: shake.getTranslateTransform() }]}>
          {fx.Layer ? (
            <fx.Layer
              replay
              overlay={replayed}
              picture={picture}
              place={place}
              shows={shows}
              full={inApp}
              streamId={streamId}
              creator=""
              poll={null}
              subathon={null}
              hype={null}
              viewers={0}
              sound={sound}
              effects={effects}
              shakes={shake}
              onState={fx.onState}
            />
          ) : null}
          {picture.width > 0 &&
            placedWidgets.map(({ widget, frameStyle, box }) => (
              <View key={widget.id} style={fx.Layer ? [frameStyle, { zIndex: 1 + order.indexOf(widget) }] : frameStyle}>
                <OverlayWidgetView
                  kind={widget.kind as OverlayKind}
                  settings={widget.settings || EMPTY_SETTINGS}
                  streamId={streamId}
                  stats={stats}
                  initialViewers={0}
                  box={box}
                />
              </View>
            ))}
          </Animated.View>
        </View>
      </OverlayChatContext.Provider>
    </OverlayEventContext.Provider>
  );
}
