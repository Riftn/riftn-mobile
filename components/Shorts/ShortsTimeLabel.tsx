import React, { memo, useEffect, useState } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { formatTime } from "../VideoPlayerCore/StoryboardPreview";

/**
 * Remaining time beside Play, or elapsed and total for audio slides. It follows the
 * timeline's own value, so a drag shows where it will land, and only renders
 * when the whole second changes, not on every clock tick.
 */
function ShortsTimeLabel({ progress, getDuration, remaining = false }: {
  progress: Animated.Value;
  remaining?: boolean;
  /** Seconds, or 0 while the player has not said yet. */
  getDuration: () => number;
}) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    let last: string | undefined;
    const show = (ratio: number) => {
      // The clip's player can be released under the label during a swipe or
      // a quick back; a failed read just leaves the label empty.
      let total = 0;
      try { total = getDuration(); } catch { total = 0; }
      const elapsed = Math.max(0, Math.min(1, ratio)) * total;
      const next = !Number.isFinite(total) || total <= 0 || !Number.isFinite(elapsed) ? ""
        : remaining ? `−${formatTime(Math.ceil(total - elapsed))}`
        : `${formatTime(elapsed)} / ${formatTime(total)}`;
      if (next !== last) {
        last = next;
        setLabel(next);
      }
    };
    const id = progress.addListener(({ value }) => show(value));
    show((progress as any).__getValue?.() ?? 0);
    return () => progress.removeListener(id);
  }, [progress, getDuration, remaining]);
  if (!label) return null;
  return (
    <Text style={[styles.time, remaining ? styles.remaining : styles.audio]} numberOfLines={1} adjustsFontSizeToFit>
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  remaining: { fontSize: 14, color: "#fff" },
  audio: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  time: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
});

export default memo(ShortsTimeLabel);
