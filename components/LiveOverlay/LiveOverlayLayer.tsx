/**
 * A creator's overlay, drawn over their stream in the viewer's own player. The
 * twin of dehubweb src/components/app/live/overlay/LiveOverlayLayer.tsx.
 *
 * Every Riftn viewer draws the creator's widgets locally from the stream's room
 * events, whatever the stream comes from. When the creator has moved the
 * overlay into their video through OBS (`renderIn: 'video'`) this draws none of
 * them, or every alert would land twice.
 *
 * The creator's chat box is never drawn here: this player always has the live
 * chat itself on or beside the picture, and a second copy shows behind it.
 *
 * The room itself is joined by LiveStreamPlayer (and re-joined on every core
 * reconnect); this only listens.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Animated, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "../../context/AuthContext";
import { useWebSocket } from "../../context/WebSocketContext";
import { streamOverlayKey } from "../../hooks/useStreamOverlay";
import { LivestreamEvents } from "../../services/enums/livestream.enum";
import { containedPicture, drawOrder, isPortraitPicture, placeWidget, rectFor } from "../../libs/live-overlay/layout";
import { isAlertKind, isKnownKind, newWidget, type OverlayKind } from "../../libs/live-overlay/registry";
import type { OverlayWidget, PublicOverlay } from "../../libs/live-overlay/types";
import { OverlayWidgetView } from "./OverlayWidgets";
import { createRuleBus, RuleAudio, RuleBusContext } from "./ruleBus";
import { PollContext, PollWidget, useStreamPoll } from "./poll";
import { OverlayCreatorContext, SubathonContext, useStreamSubathon } from "./subathon";
import { parseRuleFired } from "../../libs/live-overlay/rules";
import { createOverlayEventBus, OverlayEventContext, type OverlayChatLine, type RoomUser } from "./overlayEvents";
import { HypeContext } from "./hypeTrain";
import { useFxLayer } from "./fx/useFxLayer";
import { useStreamHype } from "../LiveViewer/HypeTrainBar";
import { FxHits } from "./fx/FxHits";
import { isTipTtsEnabled } from "../../libs/tipTts";
import { bindRoomEvents, payloadStreamId } from "../../libs/live-overlay/roomEvents";

interface Props {
  streamId: string;
  overlay: PublicOverlay;
  /** The picture's own size, as the player reports it. Zero until the first frame. */
  videoSize: { width: number; height: number };
  cover?: boolean;
  initialViewers: number;
  /** The creator's address, for widgets that read the creator's own data (points). */
  creator?: string | null;
  /** The room's chat, for the scene that shows it. */
  chat?: readonly OverlayChatLine[];
  /** 0 to 1: sounds follow the player, so nothing is heard over a muted stream. */
  sound?: () => number;
  /** The viewer's own switch for effects and entrances over the picture. */
  effects?: boolean;
  /** Someone tapped in a ranking. */
  onPerson?: (user: RoomUser) => void;
}

// One shared object, so a widget with no settings keeps the same prop between renders.
const EMPTY_SETTINGS: Record<string, unknown> = {};

/** Where a widget sits in the picture, as the style of its wrapper and the size handed to it. */
function placed(left: number, top: number, width: number, height: number): { frameStyle: ViewStyle; box: { width: number; height: number } } {
  return {
    frameStyle: { position: "absolute", left, top, width, height, overflow: "hidden" },
    box: { width, height },
  };
}

export default function LiveOverlayLayer({ streamId, overlay, videoSize, cover = false, initialViewers, creator, chat, sound, effects = true, onPerson }: Props) {
  const { on } = useWebSocket();
  const queryClient = useQueryClient();
  const bus = useMemo(() => createOverlayEventBus(), []);
  const rules = useMemo(() => createRuleBus(), []);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [shake] = useState(() => new Animated.ValueXY());
  const inApp = overlay.renderIn === "app";
  const fx = useFxLayer(overlay.widgets);

  const visible = useMemo(
    () =>
      drawOrder(
        overlay.widgets.filter(
          (w) => w.enabled && w.kind !== "poll" && isKnownKind(w.kind) &&
            w.kind !== "chat_box" && overlay.renderIn === "app" &&
            // The player plays the full gift; only a banner alert stands in for it.
            (w.kind !== "tip_alert" || w.settings?.style === "banner") &&
            !(overlay.controls?.alertsPaused && isAlertKind(w.kind)) &&
            !fx.takes(w),
        ),
      ),
    [overlay, fx],
  );

  // A poll is the one thing viewers touch, so it is drawn whatever renderIn
  // says: over an OBS stream it lands on the burned-in copy and covers it with
  // buttons. Where the creator placed it, or the default spot.
  const viewer = useUser();
  const polls = useStreamPoll(streamId, true, viewer?.walletAddress || viewer?.address);
  const subathon = useStreamSubathon(streamId, overlay.subathon);
  // Only fetched when the creator placed the widget: the player's own bar covers everyone else.
  const hype = useStreamHype(inApp && (fx.state?.wantsTrain || overlay.widgets.some((w) => w.enabled && w.kind === "hype_train")) ? streamId : null, on);
  const pollWidget = useMemo(
    () => overlay.widgets.find((w) => w.enabled && w.kind === "poll") ?? newWidget("poll", []),
    [overlay],
  );

  useEffect(() => {
    const mine = (payload: any) => payloadStreamId(payload) === streamId;
    const offs = bindRoomEvents(on, streamId, bus.publish);
    const bind = (event: string, handler: (payload: any) => void) => {
      const off = on(event, handler);
      if (typeof off === "function") offs.push(off);
    };

    // A fired stream rule. Played here only while the overlay is drawn in the
    // app; when OBS burns it into the video, the OBS page plays it.
    bind("stream.rule.fired", (payload) => {
      if (!mine(payload)) return;
      const fired = parseRuleFired(payload);
      if (fired) rules.publish(fired);
    });
    bind(LivestreamEvents.OverlayUpdated, (payload) => {
      if (mine(payload)) void queryClient.invalidateQueries({ queryKey: streamOverlayKey(streamId) });
    });

    return () => offs.forEach((off) => off());
  }, [on, streamId, bus, rules, queryClient]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setFrame((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  };

  const picture = containedPicture(frame.width, frame.height, videoSize.width, videoSize.height, cover);
  const portrait = isPortraitPicture(videoSize.width, videoSize.height);
  const { left: picLeft, top: picTop, width: picWidth, height: picHeight } = picture;

  // This layer re-renders on every viewer count the player gets. Keeping each
  // widget's box and settings the same objects between those renders lets the
  // memoised widgets sit them out.
  const placedWidgets = useMemo(() => {
    const pic = { left: picLeft, top: picTop, width: picWidth, height: picHeight };
    return visible.map((widget) => {
      const box = placeWidget(rectFor(widget, portrait), pic);
      return { widget, ...placed(box.left, box.top, box.width, box.height) };
    });
  }, [visible, portrait, picLeft, picTop, picWidth, picHeight]);

  const placedPoll = useMemo(() => {
    const box = placeWidget(rectFor(pollWidget, portrait), { left: picLeft, top: picTop, width: picWidth, height: picHeight });
    return placed(box.left, box.top, box.width, box.height);
  }, [pollWidget, portrait, picLeft, picTop, picWidth, picHeight]);

  const stage = fx.state?.stage;
  const answers = polls.poll?.options.length;
  const place = useCallback(
    (w: OverlayWidget) => {
      const at = placeWidget(rectFor(w, portrait), { left: picLeft, top: picTop, width: picWidth, height: picHeight });
      if (!stage || !answers || w.kind !== "poll") return at;
      const b = stage.touchable(w, { x: at.left, y: at.top, w: at.width, h: at.height }, { x: picLeft, y: picTop, w: picWidth, h: picHeight });
      return { ...at, top: b.y, height: b.h };
    },
    [portrait, picLeft, picTop, picWidth, picHeight, stage, answers],
  );
  const order = useMemo(() => drawOrder(overlay.widgets), [overlay.widgets]);
  // The same rule as above, for the widgets the engine draws. The poll is always the player's.
  const shows = useCallback(
    (w: OverlayWidget) => w.kind === "poll" || (inApp && w.kind !== "chat_box" && (w.kind !== "tip_alert" || w.settings?.style === "banner")),
    [inApp],
  );
  const loudness = useCallback(() => (inApp && isTipTtsEnabled() ? sound?.() ?? 0 : 0), [inApp, sound]);
  const pollTaken = fx.takes(pollWidget);

  const { poll, myVote, vote, voting, problem } = polls;
  const pollState = useMemo(
    () => ({ poll, myVote, vote, voting, problem, interactive: true }),
    [poll, myVote, vote, voting, problem],
  );

  return (
    <OverlayEventContext.Provider value={bus}>
    <SubathonContext.Provider value={subathon}>
    <HypeContext.Provider value={hype}>
    <OverlayCreatorContext.Provider value={creator ?? ""}>
      <RuleBusContext.Provider value={rules}>
        {overlay.renderIn === "app" ? <RuleAudio playLive /> : null}
        <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: shake.getTranslateTransform() }]}>
          {fx.Layer ? (
            <fx.Layer
              overlay={overlay}
              picture={picture}
              place={place}
              shows={shows}
              full={inApp}
              streamId={streamId}
              creator={creator ?? ""}
              poll={poll}
              myVote={myVote}
              subathon={subathon}
              hype={hype}
              viewers={initialViewers}
              chat={chat}
              sound={loudness}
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
                  stats={overlay.stats}
                  initialViewers={initialViewers}
                  box={box}
                />
              </View>
            ))}
          </Animated.View>
        </View>
        {picture.width > 0 && fx.state ? (
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <FxHits state={fx.state} widgets={overlay.widgets} place={place} inApp={inApp} polls={polls} onPerson={onPerson} />
          </View>
        ) : null}
        {picture.width > 0 && polls.poll && !pollTaken ? (
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View style={placedPoll.frameStyle}>
              <PollContext.Provider value={pollState}>
                <PollWidget settings={pollWidget.settings || EMPTY_SETTINGS} box={placedPoll.box} />
              </PollContext.Provider>
            </View>
          </View>
        ) : null}
      </RuleBusContext.Provider>
    </OverlayCreatorContext.Provider>
    </HypeContext.Provider>
    </SubathonContext.Provider>
    </OverlayEventContext.Provider>
  );
}
