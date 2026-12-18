import React, { memo, useEffect, useState } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { formatTime } from "../VideoPlayerCore/StoryboardPreview";

/**
 * "0:12 / 0:45" over the right end of a short's timeline. It follows the
 * timeline's own value, so a drag shows where it will land, and only renders
 * when the whole second changes, not on every clock tick.
 */
function ShortsTimeLabel({ progress, getDuration }: {
  progress: Animated.Value;
  /** Seconds, or 0 while the player has not said yet. */
  getDuration: () => number;
}) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    let last = "";
    const show = (ratio: number) => {
      // The clip's player can be released under the label during a swipe or
      // a quick back; a failed read just leaves the label empty.
      let total = 0;
      try { total = getDuration(); } catch { total = 0; }
      const next = total > 0 ? `${formatTime(Math.max(0, Math.min(1, ratio)) * total)} / ${formatTime(total)}` : "";
      if (next !== last) {
        last = next;
        setLabel(next);
      }
    };
    const id = progress.addListener(({ value }) => show(value));
    show((progress as any).__getValue?.() ?? 0);
    return () => progress.removeListener(id);
  }, [progress, getDuration]);
  if (!label) return null;
  return (
    <Text style={styles.time} numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  time: {
    position: "absolute",
    right: 0,
    top: 0,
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
