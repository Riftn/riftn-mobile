/**
 * Live Studio's canvas on a phone: the creator's widgets over a stand-in
 * picture, moved by dragging, resized from the corners of the one selected,
 * and pulled into line with the frame and with one another. The twin of the
 * web's StudioStage.
 *
 * Every widget is the real one, plain or dressed, so what is placed is what
 * viewers get: the canvas only adds the handles.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import { drawOrder } from "../../libs/live-overlay/layout";
import { isKnownKind, type OverlayKind } from "../../libs/live-overlay/registry";
import type { LivePoll } from "../../libs/live-overlay/polls";
import type { OverlayRect, OverlayStats, OverlayWidget } from "../../libs/live-overlay/types";
import { packFx, type StudioFx } from "../../libs/live-overlay/fx/config";
import { MIN_SIDE, resizeFrom, safeZones, snapMove, type Corner, type Guide } from "../../libs/live-overlay/fx/canvas";
import type { HypeTrain } from "../../services/live-hype.service";
import { OverlayWidgetView } from "../LiveOverlay/OverlayWidgets";
import type { SubathonState } from "../LiveOverlay/subathon";
import { useFxLayer } from "../LiveOverlay/fx/useFxLayer";
import type { FxSamples, FxState } from "../LiveOverlay/fx/FxLayer";

interface Props {
  widgets: OverlayWidget[];
  fx: StudioFx;
  portrait: boolean;
  selectedId: string | null;
  stats: OverlayStats;
  poll: LivePoll;
  subathon: SubathonState;
  hype: HypeTrain;
  samples: FxSamples;
  creator: string;
  safe: boolean;
  onSelect: (id: string | null) => void;
  onMove: (id: string, rect: OverlayRect) => void;
  onProtect: (rect: OverlayRect) => void;
  /** The engine behind the preview, for playing something on it. */
  onStage?: (stage: FxState["stage"] | null) => void;
}

export function clampRect(rect: OverlayRect): OverlayRect {
  const w = Math.min(1, Math.max(MIN_SIDE, rect.w));
  const h = Math.min(1, Math.max(MIN_SIDE, rect.h));
  return { w, h, x: Math.min(1 - w, Math.max(0, rect.x)), y: Math.min(1 - h, Math.max(0, rect.y)) };
}

const NO_SETTINGS: Record<string, unknown> = {};
const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];
const PROTECT = "#protect";
/** How close, in points, an edge has to come to a line before it is pulled onto it. */
const REACH = 6;
/** A corner a thumb can hit, however small the widget is. */
const GRIP = 44;
const NONE: OverlayWidget[] = [];
const fullVolume = () => 1;
const always = () => true;

type Size = { width: number; height: number };
interface Actions {
  select: (id: string) => void;
  drag: (id: string, start: OverlayRect, corner: Corner | null, dx: number, dy: number) => void;
  end: () => void;
}

function Grip({ id, corner, rect, stage, actions }: { id: string; corner: Corner; rect: OverlayRect; stage: Size; actions: Actions }) {
  const start = useRef(rect);
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(1)
    .onBegin(() => {
      start.current = rect;
    })
    .onUpdate((e) => actions.drag(id, start.current, corner, e.translationX / stage.width, e.translationY / stage.height))
    .onFinalize(actions.end);
  const x = (corner[1] === "w" ? rect.x : rect.x + rect.w) * stage.width;
  const y = (corner[0] === "n" ? rect.y : rect.y + rect.h) * stage.height;
  return (
    <GestureDetector gesture={pan}>
      <View style={{ position: "absolute", left: x - GRIP / 2, top: y - GRIP / 2, width: GRIP, height: GRIP, alignItems: "center", justifyContent: "center" }}>
        <View style={styles.dot} />
      </View>
    </GestureDetector>
  );
}

/** What is under the finger: the widget's place, with nothing drawn in it. */
const Handle = React.memo(function Handle({ id, label, rect, stage, selected, dashed, actions }: { id: string; label: string; rect: OverlayRect; stage: Size; selected: boolean; dashed?: boolean; actions: Actions }) {
  const start = useRef(rect);
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(2)
    .onBegin(() => {
      start.current = rect;
      actions.select(id);
    })
    .onUpdate((e) => actions.drag(id, start.current, null, e.translationX / stage.width, e.translationY / stage.height))
    .onFinalize(actions.end);
  const tap = Gesture.Tap().runOnJS(true).onEnd(() => actions.select(id));
  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        style={{
          position: "absolute",
          left: rect.x * stage.width,
          top: rect.y * stage.height,
          width: rect.w * stage.width,
          height: rect.h * stage.height,
          borderWidth: selected || dashed ? 2 : 1,
          borderStyle: dashed ? "dashed" : "solid",
          borderColor: selected || dashed ? "hsla(0,0%,100%,1)" : "hsla(0,0%,100%,0.25)",
        }}
      />
    </GestureDetector>
  );
});

// Memoised: a drag re-renders the canvas on every frame, and only the widget
// under the finger has anything new to draw.
const PlainWidget = React.memo(function PlainWidget({ widget, rect, stage, stats, zIndex }: { widget: OverlayWidget; rect: OverlayRect; stage: Size; stats: OverlayStats; zIndex: number }) {
  const boxWidth = rect.w * stage.width;
  const boxHeight = rect.h * stage.height;
  // The same object while only the position changes, so moving a widget does
  // not rebuild what is drawn inside it.
  const box = useMemo(() => ({ width: boxWidth, height: boxHeight }), [boxWidth, boxHeight]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: rect.x * stage.width, top: rect.y * stage.height, ...box, overflow: "hidden", opacity: widget.enabled ? 1 : 0.35, zIndex }}>
      <OverlayWidgetView kind={widget.kind as OverlayKind} settings={widget.settings || NO_SETTINGS} streamId="" stats={stats} initialViewers={0} box={box} />
    </View>
  );
});

export function StudioStage({ widgets, fx: config, portrait, selectedId, stats, poll, subathon, hype, samples, creator, safe, onSelect, onMove, onProtect, onStage }: Props) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [guides, setGuides] = useState<Guide[]>([]);
  const [shake] = useState(() => new Animated.ValueXY());
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setStage((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  };

  const all = useMemo(() => packFx(widgets, config), [widgets, config]);
  const overlay = useMemo(() => ({ widgets: all, stats, controls: null }), [all, stats]);
  const fx = useFxLayer(all);
  const engine = fx.state?.stage ?? null;
  const tell = useRef(onStage);
  tell.current = onStage;
  useEffect(() => tell.current?.(engine), [engine]);
  const picture = useMemo(() => ({ left: 0, top: 0, width: stage.width, height: stage.height, portrait }), [stage, portrait]);
  const rectOf = useCallback((w: OverlayWidget) => (portrait ? w.portrait : w.landscape), [portrait]);
  const place = useCallback(
    (w: OverlayWidget) => {
      const r = rectOf(w);
      return { left: r.x * stage.width, top: r.y * stage.height, width: r.w * stage.width, height: r.h * stage.height, portrait };
    },
    [rectOf, stage, portrait],
  );

  // The screen hands in new functions on every render; the handles get stable
  // ones that call the latest, so the ones not being dragged can sit still.
  const now = useRef({ widgets, stage, rectOf, onSelect, onMove, onProtect });
  now.current = { widgets, stage, rectOf, onSelect, onMove, onProtect };
  const actions = useMemo<Actions>(
    () => ({
      select: (id) => {
        if (id !== PROTECT) now.current.onSelect(id);
      },
      drag: (id, start, corner, dx, dy) => {
        const c = now.current;
        if (!c.stage.width || !c.stage.height) return;
        const others = (c.widgets ?? NONE).filter((w) => w.id !== id && w.enabled).map(c.rectOf);
        const rx = REACH / c.stage.width;
        const ry = REACH / c.stage.height;
        const next = corner ? resizeFrom(start, corner, dx, dy, others, rx, ry) : snapMove({ ...start, x: start.x + dx, y: start.y + dy }, others, rx, ry);
        setGuides(next.guides);
        const rect = clampRect(next.rect);
        if (id === PROTECT) c.onProtect(rect);
        else c.onMove(id, rect);
      },
      end: () => setGuides((g) => (g.length ? [] : g)),
    }),
    [],
  );

  const drawable = drawOrder(widgets.filter((w) => isKnownKind(w.kind)));
  const selected = drawable.find((w) => w.id === selectedId);
  const protect = portrait ? config.protect.portrait : config.protect.landscape;
  const ready = stage.height > 0;

  return (
    // Room around the picture, so a corner at its edge can still be held.
    <View style={{ width: portrait ? "62%" : "100%", alignSelf: "center" }}>
      <Pressable onPress={() => onSelect(null)} onLayout={onLayout} accessibilityLabel={t("liveStudio.stageLabel")} style={{ width: "100%", aspectRatio: portrait ? 9 / 16 : 16 / 9 }}>
        <View style={styles.frame}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}>
            <Text style={styles.label}>{t("liveStudio.stageLabel")}</Text>
          </View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: shake.getTranslateTransform() }]}>
            {fx.Layer && ready ? (
              <fx.Layer
                overlay={overlay}
                picture={picture}
                place={place}
                shows={always}
                full
                streamId=""
                creator={creator}
                poll={poll}
                subathon={subathon}
                hype={hype}
                viewers={0}
                sound={fullVolume}
                samples={samples}
                shakes={shake}
                onState={fx.onState}
              />
            ) : null}
            {ready ? drawable.map((w, i) => (fx.takes(w) ? null : <PlainWidget key={w.id} widget={w} rect={rectOf(w)} stage={stage} stats={stats} zIndex={1 + i} />)) : null}
          </Animated.View>
          {safe && ready
            ? safeZones(portrait).map((z) => (
                <View
                  key={z.id}
                  pointerEvents="none"
                  style={[styles.zone, { left: z.rect.x * stage.width, top: z.rect.y * stage.height, width: z.rect.w * stage.width, height: z.rect.h * stage.height }]}
                />
              ))
            : null}
        </View>
        {ready ? (
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {guides.map((g) => (
              <View
                key={`${g.axis}${g.at}`}
                pointerEvents="none"
                style={[styles.guide, g.axis === "x" ? { top: 0, bottom: 0, width: 1, left: Math.min(stage.width - 1, g.at * stage.width) } : { left: 0, right: 0, height: 1, top: Math.min(stage.height - 1, g.at * stage.height) }]}
              />
            ))}
            {config.protect.on ? <Handle id={PROTECT} label={t("liveStudio.fx.effects.protect")} rect={protect} stage={stage} selected={false} dashed actions={actions} /> : null}
            {drawable.map((w) => (
              <Handle key={w.id} id={w.id} label={t(`liveStudio.kinds.${w.kind}`)} rect={rectOf(w)} stage={stage} selected={w.id === selectedId} actions={actions} />
            ))}
            {selected ? CORNERS.map((c) => <Grip key={c} id={selected.id} corner={c} rect={rectOf(selected)} stage={stage} actions={actions} />) : config.protect.on ? CORNERS.map((c) => <Grip key={c} id={PROTECT} corner={c} rect={protect} stage={stage} actions={actions} />) : null}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { ...StyleSheet.absoluteFillObject, borderRadius: 12, overflow: "hidden", backgroundColor: "hsla(240,6%,10%,1)" },
  middle: { alignItems: "center", justifyContent: "center" },
  label: { color: "hsla(0,0%,100%,0.25)", fontSize: 13, fontWeight: "500" },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: "hsla(0,0%,100%,1)", borderWidth: 2, borderColor: "hsla(0,0%,0%,0.7)" },
  zone: { position: "absolute", backgroundColor: "hsla(0,85%,62%,0.18)", borderWidth: 1, borderStyle: "dashed", borderColor: "hsla(0,85%,72%,0.8)" },
  guide: { position: "absolute", backgroundColor: "hsla(190,95%,60%,1)", zIndex: 20 },
});
