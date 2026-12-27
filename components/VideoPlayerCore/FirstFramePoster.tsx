import React, { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet } from "react-native";
import type { VideoPlayer } from "expo-video";
import LiveLoadingPoster from "../LiveViewer/LiveLoadingPoster";

const FADE_MS = 160;
/** Playing this far with a picture means the first frame is long drawn. */
const PLAYED_SECONDS = 0.5;

/**
 * The picture a replay was opened from, over its player until the first frame
 * is drawn. The player on its own is black while it loads, so a replay opened
 * on its cover, went black, then showed the video.
 */
export default function FirstFramePoster({ uri, shown, player, fit, onShown }: {
  uri: string;
  fit: "cover" | "contain";
  shown: boolean;
  player: VideoPlayer;
  onShown?: () => void;
}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const [played, setPlayed] = useState(false);
  const [gone, setGone] = useState(false);
  const up = shown && !played;

  // Some players never report their first frame: never cover a moving picture.
  useEffect(() => {
    if (!up) return;
    let from: number | null = null;
    const timer = setInterval(() => {
      try {
        if (!player.videoTrack) return;
        const at = player.currentTime;
        if (from === null) from = at;
        else if (player.playing && at - from >= PLAYED_SECONDS) setPlayed(true);
      } catch {
        // The player can be released while the page closes.
      }
    }, 250);
    return () => clearInterval(timer);
  }, [up, player]);

  useEffect(() => {
    if (up) return;
    onShown?.();
    const fade = Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true });
    fade.start(({ finished }) => { if (finished) setGone(true); });
    return () => fade.stop();
  }, [up, opacity, onShown]);

  if (gone) return null;
  return (
    <Animated.View testID="first-frame-poster" pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      <LiveLoadingPoster uri={uri} still fit={fit} onShown={onShown} />
    </Animated.View>
  );
}
