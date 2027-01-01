/**
 * The dressed part of a creator's overlay on a phone: widgets wearing a pack,
 * the scene behind them, and the effects, entrances and titles in front. The
 * twin of dehubweb src/components/app/live/overlay/fx/FxLayer.tsx, on the same
 * engine (libs/live-overlay/fx).
 *
 * Every canvas costs a phone more than it does a browser, so neighbours share
 * one: an overlay dressed throughout is a single canvas, and another is added
 * only where a plain widget sits in between.
 *
 * Loaded only when an overlay needs it and the build has Skia (useFxLayer).
 */
import React, { useEffect, useRef, useState } from "react";
import type { Animated } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useLiveAudience } from "../../../hooks/useLiveAudience";
import { getPointsBoard, getStreamPoll, getStreamerProgress } from "../../../services/live.service";
import type { HypeTrain } from "../../../services/live-hype.service";
import { drawOrder, type PictureRect } from "../../../libs/live-overlay/layout";
import type { LivePoll } from "../../../libs/live-overlay/polls";
import { isKnownKind, newWidget } from "../../../libs/live-overlay/registry";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import type { RoomUser } from "../../../libs/live-overlay/fx/feed";
import { FX_KIND } from "../../../libs/live-overlay/fx/kinds";
import type { Pen } from "../../../libs/live-overlay/fx/pen";
import { KING_ID, POLL_ID, Stage, bleedOf, type StageOverlay } from "../../../libs/live-overlay/fx/stage";
import { useOverlayEvent, type OverlayChatLine } from "../overlayEvents";
import { useRuleFired } from "../ruleBus";
import type { SubathonState } from "../subathon";
import { FrameClock, PictureStore, loadOverlayFonts, phoneHost, playOverlaySound } from "./host";
import { Surface } from "./Surface";

/** What the stage has taken over, so the surface leaves those widgets to it. */
export interface FxState {
  stage: Stage;
  draws: (w: OverlayWidget) => boolean;
  hides: (w: { kind: string }) => boolean;
  wantsTrain: boolean;
  sig: string;
}

export interface FxSamples {
  supporters: ReadonlyArray<RoomUser & { total: number }>;
  points: ReadonlyArray<RoomUser & { points: number }>;
  level: { level: number; progressToNext: number; currentStreakWeeks: number };
}

export interface FxLayerProps {
  overlay: StageOverlay;
  /** Where the picture is, in the layer's own points. */
  picture: PictureRect;
  place: (w: OverlayWidget) => PictureRect;
  /** Which widgets this surface is the one to draw. */
  shows: (w: OverlayWidget) => boolean;
  /** Whether scenes, effects, entrances and titles are this surface's to draw. */
  full: boolean;
  streamId: string;
  creator: string;
  poll: LivePoll | null;
  myVote?: number | null;
  subathon: SubathonState | null;
  hype: HypeTrain | null;
  viewers: number;
  chat?: readonly OverlayChatLine[];
  /** 0 to 1. Left out, the surface makes no sound. */
  sound?: () => number;
  /** The viewer's own switch for effects over the picture. */
  effects?: boolean;
  replay?: boolean;
  samples?: FxSamples;
  /** Moved along with a shake effect. */
  shakes?: Animated.ValueXY;
  onState: (state: FxState | null) => void;
}

const NO_CHAT: readonly OverlayChatLine[] = [];

export default function FxLayer(props: FxLayerProps) {
  const { overlay, picture, place, shows, full, streamId, creator, poll, myVote = null, subathon, hype, viewers, chat = NO_CHAT, effects = true, samples, shakes, onState, replay } = props;
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const soundRef = useRef(props.sound);
  soundRef.current = props.sound;
  const [clock] = useState(() => new FrameClock());
  const [stage, setStage] = useState<Stage | null>(null);
  const [, redraw] = useState("");
  const onStateRef = useRef(onState);
  onStateRef.current = onState;

  useEffect(() => {
    const pictures = new PictureStore();
    const next = new Stage(
      phoneHost({
        t: (key, o) => String(tRef.current(key, o as never)),
        pictures,
        play: (name, volume) => playOverlaySound(name, volume * (soundRef.current?.() ?? 0)),
      }),
      { replay },
    );
    setStage(next);
    return () => {
      next.dispose();
      pictures.close();
      onStateRef.current(null);
    };
  }, [replay]);

  // Fed in the order things depend on one another: the overlay says what is wanted.
  useEffect(() => {
    if (!stage) return;
    stage.setOverlay(overlay);
    loadOverlayFonts(stage.fonts, stage.ownFonts);
  }, [stage, overlay]);
  useEffect(() => stage?.setPoll(poll, myVote), [stage, poll, myVote]);
  // Someone who comes in while a prediction waits for its answer has never heard of its poll.
  const missing = (!replay && !samples && stage?.missingPoll) || null;
  useEffect(() => {
    if (!stage || !missing || !streamId) return;
    getStreamPoll(streamId, true).then((p) => stage.recall(p)).catch(() => undefined);
  }, [stage, missing, streamId]);
  useEffect(() => stage?.setSubathon(subathon), [stage, subathon]);
  useEffect(() => stage?.setHype(hype), [stage, hype]);
  useEffect(() => stage?.setViewerCount(viewers), [stage, viewers]);
  useEffect(() => {
    if (stage) stage.effectsOn = effects;
  }, [stage, effects]);
  // The engine drops a line it has already been given.
  useEffect(() => {
    if (stage) chat.slice(-12).forEach((c) => stage.publish({ type: "chat", id: c.id, text: c.text, user: c.user }));
  }, [stage, chat]);
  useOverlayEvent((event) => stage?.publish(event));
  useRuleFired((fired) => stage?.fireRule(fired));

  const wants = stage?.wants;
  const { data: audience } = useLiveAudience(streamId, { enabled: !!streamId && !!wants?.supporters && !samples });
  const { data: points } = useQuery({
    queryKey: ["points-board", creator, 10],
    queryFn: () => getPointsBoard(creator, 10),
    enabled: !!creator && !!wants?.points && !samples,
    staleTime: 60_000,
    // A crown that can be taken has to be followed more closely than a table.
    refetchInterval: stage?.config.game?.id === "king" ? 30_000 : 5 * 60_000,
  });
  const { data: progress } = useQuery({
    queryKey: ["streamer-progress", creator],
    queryFn: () => getStreamerProgress(creator),
    enabled: !!creator && !samples && overlay.widgets.some((w) => w.enabled && w.kind === "streamer_level"),
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });
  const supporters = samples?.supporters ?? audience?.topTippers;
  const board = samples?.points ?? points;
  const level: any = samples?.level ?? progress;
  useEffect(() => {
    if (stage && supporters) stage.setTopSupporters(supporters as ReadonlyArray<RoomUser & { total: number }>);
  }, [stage, supporters]);
  useEffect(() => {
    if (stage && board) stage.setPointsBoard(board as ReadonlyArray<RoomUser & { points: number }>);
  }, [stage, board]);
  useEffect(() => {
    if (stage) stage.setStreamerLevel(level ? { level: Number(level.level) || 0, progressToNext: Number(level.progressToNext) || 0, currentStreakWeeks: Number(level.currentStreakWeeks) || 0 } : null);
  }, [stage, level]);

  // Some of what is drawn follows the clock (a poll ending, an effect starting),
  // so the canvases needed are worked out again a few times a second.
  useEffect(() => {
    if (!stage) return;
    let last = "";
    let looked = -1e9;
    let moved = false;
    const look = (now: number) => {
      if (shakes) {
        const s = full ? stage.shake(now) : { dx: 0, dy: 0 };
        if (s.dx || s.dy || moved) shakes.setValue({ x: s.dx * picture.width, y: s.dy * picture.height });
        moved = !!(s.dx || s.dy);
      }
      if (now - looked < 120) return;
      looked = now;
      const sig = [stage.activeScene ?? "", stage.livePoll?.id ?? "", stage.needsKing, stage.config.game?.id ?? "", stage.missingPoll ?? "", full && stage.frontBusy(now), full && stage.backBusy(now), overlay.widgets.map((w) => (stage.draws(w) ? 1 : 0)).join("")].join("|");
      if (sig === last) return;
      last = sig;
      redraw(sig);
      onStateRef.current({ stage, draws: (x) => stage.draws(x), hides: (x) => stage.hidden(x), wantsTrain: stage.wants.train, sig });
    };
    look(performance.now());
    return clock.add(look);
  }, [stage, clock, overlay, full, shakes, picture.width, picture.height]);

  if (!stage || !(picture.width > 0)) return null;
  const now = performance.now();
  const { width, height } = picture;

  const paint = (w: OverlayWidget) => {
    const at = place(w);
    const box = { x: at.left - picture.left, y: at.top - picture.top, w: at.width, h: at.height };
    const bleed = w.kind === "frame" ? 0 : bleedOf(box.w, box.h);
    return (pen: Pen, ms: number) => {
      pen.save();
      pen.beginPath();
      pen.rect(box.x - bleed, box.y - bleed, box.w + bleed * 2, box.h + bleed * 2);
      pen.clip();
      stage.paintWidget(w, pen, box, ms);
      pen.restore();
    };
  };

  // Everything back to front, cut into canvases wherever a plain widget comes between.
  const ordered = drawOrder(overlay.widgets);
  const runs: Array<{ z: number; paints: Array<(pen: Pen, ms: number) => void> }> = [];
  let open = false;
  const add = (z: number, job: (pen: Pen, ms: number) => void) => {
    if (!open) runs.push({ z, paints: [] });
    open = true;
    runs[runs.length - 1].paints.push(job);
  };
  if (full && stage.backBusy(now)) add(0, (pen, ms) => stage.paintBack(pen, width, height, ms));
  ordered.forEach((w, i) => {
    if (!w.enabled || w.kind === FX_KIND || !isKnownKind(w.kind) || !shows(w) || stage.hidden(w)) return;
    if (stage.draws(w)) add(i + 1, paint(w));
    else open = false;
  });
  // A game is started to be seen, wherever the creator did or did not leave room for it.
  if (stage.livePoll && stage.config.game && !ordered.some((w) => w.enabled && w.kind === "poll")) {
    const w = { ...newWidget("poll", []), id: POLL_ID };
    if (stage.draws(w) && shows(w) && !stage.hidden(w)) add(ordered.length + 1, paint(w));
  }
  if (full && stage.needsKing) add(ordered.length + 1, paint({ ...newWidget("points_board", []), id: KING_ID }));
  if (full && stage.frontBusy(now)) add(ordered.length + 2, (pen, ms) => stage.paintFront(pen, width, height, ms));

  return (
    <>
      {runs.map((run, i) => (
        <Surface
          key={i}
          clock={clock}
          left={picture.left}
          top={picture.top}
          width={width}
          height={height}
          zIndex={run.z}
          draw={(pen, ms) => run.paints.forEach((job) => job(pen, ms))}
        />
      ))}
    </>
  );
}
