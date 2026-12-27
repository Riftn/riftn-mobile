import React, { useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import {
  BOX_PAD_X, BOX_PAD_Y, BOX_RADIUS, LINE_HEIGHT, boxInk, clampTextSize, videoTextFont,
  type VideoTextItem,
} from "../../libs/video-text";

type Props = {
  texts?: VideoTextItem[];
  /** The frame's size on screen; sizes and positions are fractions of it. */
  width: number;
  height: number;
  editing?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onChange?: (id: string, patch: Partial<VideoTextItem>) => void;
  placeholder?: string;
};

function spread(e: GestureResponderEvent) {
  const t = e.nativeEvent.touches;
  return t.length >= 2 ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) : 0;
}

function TextMark({ t, width, height, editing, on, onSelect, onChange, placeholder }: {
  t: VideoTextItem; width: number; height: number; editing: boolean; on: boolean;
  onSelect?: (id: string | null) => void; onChange?: (id: string, patch: Partial<VideoTextItem>) => void; placeholder?: string;
}) {
  const latest = useRef(t);
  latest.current = t;
  const start = useRef({ x: t.x, y: t.y, size: t.size, dist: 0 });
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const c = latest.current;
      start.current = { x: c.x, y: c.y, size: c.size, dist: spread(e) };
      onSelect?.(c.id);
    },
    onPanResponderMove: (e, g) => {
      const s = start.current;
      const d = spread(e);
      // A second finger joining mid-drag starts the pinch from there.
      if (d > 0 && s.dist === 0) { s.dist = d; s.size = latest.current.size; }
      const patch: Partial<VideoTextItem> = {
        x: Math.min(1, Math.max(0, s.x + g.dx / Math.max(1, width))),
        y: Math.min(1, Math.max(0, s.y + g.dy / Math.max(1, height))),
      };
      if (d > 0 && s.dist > 0) patch.size = clampTextSize(s.size * (d / s.dist));
      onChange?.(latest.current.id, patch);
    },
  })).current;
  const f = videoTextFont(t.style);
  const px = t.size * width;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  return (
    <View
      {...(editing ? pan.panHandlers : null)}
      pointerEvents={editing ? "auto" : "none"}
      style={[
        styles.mark,
        { left: t.x * width - (box?.w ?? 0) / 2, top: t.y * height - (box?.h ?? 0) / 2, opacity: box ? 1 : 0 },
        t.box ? { backgroundColor: t.color, paddingHorizontal: px * BOX_PAD_X, paddingVertical: px * BOX_PAD_Y, borderRadius: px * BOX_RADIUS } : null,
        on ? styles.on : null,
      ]}
      onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (!box || Math.abs(box.w - w) > 0.5 || Math.abs(box.h - h) > 0.5) setBox({ w, h }); }}
    >
      <Text
        allowFontScaling={false}
        style={{
          color: t.box ? boxInk(t.color) : t.color,
          fontSize: px,
          lineHeight: px * LINE_HEIGHT,
          fontFamily: f.family,
          fontWeight: f.weight,
          fontStyle: f.italic ? "italic" : "normal",
          textAlign: "center",
          textShadowColor: t.box ? undefined : "rgba(0,0,0,0.45)",
          textShadowRadius: t.box ? 0 : px * 0.12,
          textShadowOffset: { width: 0, height: t.box ? 0 : px * 0.03 },
          opacity: t.text ? 1 : 0.5,
        }}
      >
        {t.text || (on ? placeholder : "")}
      </Text>
    </View>
  );
}

/**
 * The words over a post video. Read-only by default; with `editing`, drag a
 * text to move it, pinch to size it, tap one to pick it.
 */
export default function VideoTextLayer({ texts, width, height, editing = false, selectedId, onSelect, onChange, placeholder }: Props) {
  if ((!texts?.length && !editing) || width <= 0 || height <= 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents={editing ? "box-none" : "none"}>
      {editing && <Pressable style={StyleSheet.absoluteFill} onPress={() => onSelect?.(null)} accessibilityRole="none" />}
      {texts?.map((t) => (
        <TextMark key={t.id} t={t} width={width} height={height} editing={editing} on={editing && selectedId === t.id}
          onSelect={onSelect} onChange={onChange} placeholder={placeholder} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  // Centred on its point once its size is known.
  mark: { position: "absolute" },
  on: { borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.85)" },
});
