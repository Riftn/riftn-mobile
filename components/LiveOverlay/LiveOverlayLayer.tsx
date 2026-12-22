/**
 * A creator's overlay, drawn over their stream in the viewer's own player. The
 * twin of dehubweb src/components/app/live/overlay/LiveOverlayLayer.tsx.
 *
 * Every Riftn viewer draws the creator's widgets locally from the stream's room
 * events, whatever the stream comes from. When the creator has moved the
 * overlay into their video through OBS (`renderIn: 'video'`) this draws
 * only the chat box, which is never burned in, or every alert would land twice.
 *
 * The room itself is joined by LiveStreamPlayer (and re-joined on every core
 * reconnect); this only listens.
 */
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "../../context/AuthContext";
import { useWebSocket } from "../../context/WebSocketContext";
import { streamOverlayKey } from "../../hooks/useStreamOverlay";
import { LivestreamEvents } from "../../services/enums/livestream.enum";
import { containedPicture, drawOrder, isPortraitPicture, placeWidget, rectFor } from "../../libs/live-overlay/layout";
import { isAlertKind, isKnownKind, newWidget, type OverlayKind } from "../../libs/live-overlay/registry";
import type { PublicOverlay } from "../../libs/live-overlay/types";
import { OverlayWidgetView } from "./OverlayWidgets";
import { createRuleBus, RuleAudio, RuleBusContext } from "./ruleBus";
import { PollContext, PollWidget, useStreamPoll } from "./poll";
import { OverlayCreatorContext, SubathonContext, useStreamSubathon } from "./subathon";
import { parseRuleFired } from "../../libs/live-overlay/rules";
import type { LiveChatMessageData } from "../../services/livechat.service";
import { createOverlayEventBus, OverlayChatContext, OverlayEventContext, roomUser, type OverlayChatLine } from "./overlayEvents";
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
  /** The stream chat the player already holds, for a chat box widget. */
  chatMessages?: LiveChatMessageData[];
  showChatOverlay?: boolean;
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

/** Text messages only, newest last, as the chat box shows them. */
function chatLines(messages: LiveChatMessageData[] | undefined): OverlayChatLine[] {
  if (!messages?.length) return [];
  const lines: OverlayChatLine[] = [];
  for (const m of messages.slice(-24)) {
    const text = typeof m?.content === "string" ? m.content.trim() : "";
    if (!text || m.isDeleted || (m.messageType && m.messageType !== "text")) continue;
    lines.push({
      id: String(m._id),
      text,
      user: roomUser({
        address: m.sender?.address || m.senderAddress,
        username: m.sender?.username,
        displayName: m.sender?.displayName,
        avatarImageUrl: m.sender?.avatarUrl,
      }),
    });
  }
  return lines.slice(-12);
}

export default function LiveOverlayLayer({ streamId, overlay, videoSize, cover = false, initialViewers, chatMessages, creator, showChatOverlay = true }: Props) {
  const { on } = useWebSocket();
  const queryClient = useQueryClient();
  const bus = useMemo(() => createOverlayEventBus(), []);
  const rules = useMemo(() => createRuleBus(), []);
  const [frame, setFrame] = useState({ width: 0, height: 0 });

  const visible = useMemo(
    () =>
      drawOrder(
        overlay.widgets.filter(
          (w) => w.enabled && w.kind !== "poll" && isKnownKind(w.kind) &&
            // The chat box is never burned into the video, so it is always ours to draw.
            (w.kind === "chat_box" ? showChatOverlay : overlay.renderIn === "app") &&
            // The player plays the full gift; only a banner alert stands in for it.
            (w.kind !== "tip_alert" || w.settings?.style === "banner") &&
            !(overlay.controls?.alertsPaused && isAlertKind(w.kind)),
        ),
      ),
    [overlay, showChatOverlay],
  );

  // A poll is the one thing viewers touch, so it is drawn whatever renderIn
  // says: over an OBS stream it lands on the burned-in copy and covers it with
  // buttons. Where the creator placed it, or the default spot.
  const viewer = useUser();
  const polls = useStreamPoll(streamId, true, viewer?.walletAddress || viewer?.address);
  const subathon = useStreamSubathon(streamId, overlay.subathon);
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

  const hasChatBox = visible.some((w) => w.kind === "chat_box");
  const chat = useMemo(() => (hasChatBox ? chatLines(chatMessages) : []), [hasChatBox, chatMessages]);

  const picture = containedPicture(frame.width, frame.height, videoSize.width, videoSize.height, cover);
  const portrait = isPortraitPicture(videoSize.width, videoSize.height);
  const { left: picLeft, top: picTop, width: picWidth, height: picHeight } = picture;

  // This layer re-renders on every chat message and viewer count the player
  // gets. Keeping each widget's box and settings the same objects between those
  // renders lets the memoised widgets sit them out.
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

  const { poll, myVote, vote, voting, problem } = polls;
  const pollState = useMemo(
    () => ({ poll, myVote, vote, voting, problem, interactive: true }),
    [poll, myVote, vote, voting, problem],
  );

  return (
    <OverlayEventContext.Provider value={bus}>
    <SubathonContext.Provider value={subathon}>
    <OverlayCreatorContext.Provider value={creator ?? ""}>
      <OverlayChatContext.Provider value={chat}>
        <RuleBusContext.Provider value={rules}>
          {overlay.renderIn === "app" ? <RuleAudio playLive /> : null}
          <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
            {picture.width > 0 &&
              placedWidgets.map(({ widget, frameStyle, box }) => (
                <View key={widget.id} style={frameStyle}>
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
          </View>
          {picture.width > 0 && polls.poll ? (
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              <View style={placedPoll.frameStyle}>
                <PollContext.Provider value={pollState}>
                  <PollWidget settings={pollWidget.settings || EMPTY_SETTINGS} box={placedPoll.box} />
                </PollContext.Provider>
              </View>
            </View>
          ) : null}
        </RuleBusContext.Provider>
      </OverlayChatContext.Provider>
    </OverlayCreatorContext.Provider>
    </SubathonContext.Provider>
    </OverlayEventContext.Provider>
  );
}
