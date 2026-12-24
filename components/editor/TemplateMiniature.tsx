/**
 * Template miniature.
 * ===================
 * A small drawing of a template's first frame, built from the same ops the
 * template applies: canvas colour, shapes, stock photo slots and text blocks.
 * Text is drawn as bars at its real position and size, so each tile shows the
 * layout rather than a line of words. Video starters also get a strip of their
 * pages, sized by how long each one runs. Mirrors the web editor's tiles.
 */
import React, { useId, useMemo } from "react";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect, Text as SvgText } from "react-native-svg";
import type { AgentOp } from "../../libs/editor/agent";
import { aspectToDims, type AspectPreset } from "../../libs/editor/types";

type Layer = { op: AgentOp; start?: number; duration?: number };

const num = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const str = (value: unknown, fallback: string) => (typeof value === "string" && value ? value : fallback);

function layersFrom(ops: AgentOp[]) {
  let background = "#000000";
  const layers: Layer[] = [];
  for (const op of ops) {
    if (op.op === "set_canvas") background = str(op.background, background);
    else if (op.op === "add_text" || op.op === "add_shape" || op.op === "add_stock") layers.push({ op });
    else if (op.op === "timing" && typeof op.id === "string" && op.id.startsWith("new:")) {
      const layer = layers[Number(op.id.slice(4))];
      if (layer) { layer.start = num(op.start, 0); layer.duration = num(op.duration, 0); }
    }
  }
  const texts = layers.filter(l => l.op.op === "add_text" && l.start !== undefined);
  const starts = [...new Set(texts.map(l => l.start as number))].sort((a, b) => a - b);
  const end = Math.max(0, ...layers.map(l => (l.start ?? 0) + (l.duration ?? 0)));
  const pages = starts.length > 1 ? starts.map((s, i) => (starts[i + 1] ?? end) - s) : [];
  return { background, layers: layers.filter(l => !l.start), pages };
}

function TextBars({ op, W, H }: { op: AgentOp; W: number; H: number }) {
  const text = str(op.text, "");
  const size = num(op.fontSize, 60);
  const color = str(op.color, "#ffffff");
  const x = num(op.x, 0.5) * W;
  const y = num(op.y, 0.5) * H;
  const align = str(op.align, "centre");
  if (text.trim().length <= 3) {
    const glyph = Math.max(size, H * 0.035);
    return <SvgText x={x} y={y + glyph * 0.35} fill={color} fontSize={glyph} fontWeight={String(num(op.fontWeight, 700)) as "700"}
      textAnchor={align === "left" ? "start" : align === "right" ? "end" : "middle"}>{text}</SvgText>;
  }
  const maxWidth = num(op.maxWidth, 0.84) * W;
  const natural = text.length * size * (op.uppercase ? 0.62 : 0.5);
  const lines = Math.max(1, Math.min(3, Math.ceil(natural / maxWidth)));
  const step = size * num(op.lineHeight, 1.2);
  const bar = Math.max(size * 0.6, H * 0.018);
  const top = y - ((lines - 1) * step) / 2;
  return (
    <G fill={color} opacity={0.92}>
      {Array.from({ length: lines }, (_, i) => {
        const w = lines === 1
          ? Math.min(maxWidth, Math.max(size, natural))
          : i < lines - 1 ? maxWidth : Math.min(maxWidth, Math.max(maxWidth * 0.3, natural - maxWidth * (lines - 1)));
        const left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
        return <Rect key={i} x={left} y={top + i * step - bar / 2} width={w} height={bar} rx={bar / 2} />;
      })}
    </G>
  );
}

function ShapeLayer({ op, W, H }: { op: AgentOp; W: number; H: number }) {
  const cx = num(op.x, 0.5) * W;
  const cy = num(op.y, 0.5) * H;
  const w = num(op.w, 0.3) * W;
  const h = num(op.h, 0.3) * H;
  const fill = str(op.fill, str(op.strokeColor, "#ffffff"));
  const opacity = num(op.opacity, 1);
  if (op.shape === "ellipse" || op.shape === "circle") return <Ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} fill={fill} opacity={opacity} />;
  if (op.shape === "line") {
    const thick = Math.max(h, num(op.strokeWidth, 6));
    return <Rect x={cx - w / 2} y={cy - thick / 2} width={w} height={thick} fill={fill} opacity={opacity} />;
  }
  return <Rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={num(op.radius, 0)} fill={fill} opacity={opacity} />;
}

function PhotoSlot({ op, W, H }: { op: AgentOp; W: number; H: number }) {
  const cover = op.fit === "cover" || op.x === undefined;
  const scale = num(op.scale, 0.8);
  const w = cover ? W : W * scale;
  const h = cover ? H : Math.min(H * 0.9, W * scale);
  const x = cover ? 0 : num(op.x, 0.5) * W - w / 2;
  const y = cover ? 0 : num(op.y, 0.5) * H - h / 2;
  const m = Math.min(w, h);
  const gx = x + w / 2;
  const gy = y + h / 2;
  return (
    <G>
      <Rect x={x} y={y} width={w} height={h} fill="#ffffff" opacity={0.14} />
      <G fill="#ffffff" opacity={0.28}>
        <Circle cx={gx + m * 0.16} cy={gy - m * 0.14} r={m * 0.06} />
        <Path d={`M${gx - m * 0.3} ${gy + m * 0.2} L${gx - m * 0.08} ${gy - m * 0.06} L${gx + m * 0.06} ${gy + m * 0.08} L${gx + m * 0.14} ${gy} L${gx + m * 0.3} ${gy + m * 0.2} Z`} />
      </G>
    </G>
  );
}

export default function TemplateMiniature({ ops, aspect }: { ops: AgentOp[]; aspect: string }) {
  const clip = `tpl-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { width: W, height: H } = aspectToDims(aspect as AspectPreset);
  const { background, layers, pages } = useMemo(() => layersFrom(ops), [ops]);
  const total = pages.reduce((sum, seconds) => sum + seconds, 0);
  const strip = H * 0.014;
  const gap = W * 0.012;
  const span = W * 0.84 - gap * Math.max(0, pages.length - 1);
  const corner = Math.min(W, H) * 0.05;
  let at = W * 0.08;
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
      <Defs>
        <ClipPath id={clip}><Rect x={0} y={0} width={W} height={H} rx={corner} /></ClipPath>
      </Defs>
      <G clipPath={`url(#${clip})`}>
        <Rect x={0} y={0} width={W} height={H} fill={background} />
        {layers.map((layer, i) =>
          layer.op.op === "add_text" ? <TextBars key={i} op={layer.op} W={W} H={H} />
            : layer.op.op === "add_shape" ? <ShapeLayer key={i} op={layer.op} W={W} H={H} />
              : <PhotoSlot key={i} op={layer.op} W={W} H={H} />,
        )}
        {total > 0 && pages.map((seconds, i) => {
          const w = (seconds / total) * span;
          const x = at;
          at += w + gap;
          return <Rect key={`p${i}`} x={x} y={H * 0.9} width={w} height={strip} rx={strip / 2} fill="#ffffff" opacity={i === 0 ? 0.85 : 0.3} />;
        })}
      </G>
      <Rect x={0} y={0} width={W} height={H} rx={corner} fill="none" stroke="#ffffff" strokeOpacity={0.12} strokeWidth={Math.min(W, H) * 0.008} />
    </Svg>
  );
}
