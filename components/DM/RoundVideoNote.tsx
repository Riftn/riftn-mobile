import React, { memo, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEvent } from "expo";
import Svg, { Circle } from "react-native-svg";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import { KeepDarkScope } from "../../libs/jsx/tone";

const SMALL = 188;
const BIG = 248;
const fmt = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

/**
 * A round video note in a chat. It loops silently; a tap plays it from the
 * start with sound, a little bigger, with a ring that fills as it plays. Tap
 * again to pause. At the end it goes back to the quiet loop.
 */
export const RoundVideoNote: React.FC<{ uri: string; onLongPress?: () => void }> = memo(({ uri, onLongPress }) => {
  const { t } = useTranslation();
  const player = useVideoPlayer(uri, (p) => {
    shareAudioWhenSilent(p);
    p.muted = true;
    p.loop = true;
    p.timeUpdateEventInterval = 0.2;
    p.play();
  });
  const [active, setActive] = useState(false);
  const [progress, setProgress] = useState(0);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const size = useRef(new Animated.Value(SMALL)).current;

  useEffect(() => {
    Animated.timing(size, {
      toValue: active ? BIG : SMALL,
      duration: active ? 280 : 200,
      easing: active ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [active, size]);

  useEffect(() => {
    const time = player.addListener("timeUpdate", (e) => {
      const d = player.duration || 0;
      if (d > 0) setProgress(Math.min(1, e.currentTime / d));
    });
    const end = player.addListener("playToEnd", () => {
      setActive(false);
      setProgress(0);
      try { player.muted = true; player.loop = true; player.currentTime = 0; player.play(); } catch {}
    });
    return () => { time.remove(); end.remove(); };
  }, [player]);

  const onPress = () => {
    try {
      if (!active) {
        setActive(true);
        player.loop = false;
        player.muted = false;
        player.currentTime = 0;
        player.play();
        return;
      }
      if (player.playing) player.pause();
      else player.play();
    } catch {}
  };

  const R = 48;
  const C = 2 * Math.PI * R;
  const duration = player.duration || 0;
  const left = active ? duration * (1 - progress) : duration;

  return (
    <KeepDarkScope>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={t("dm.videoNotePlay", { defaultValue: "Play video note" })}
      >
        <Animated.View style={{ width: size, height: size }}>
          <View style={styles.circle}>
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
            {status === "error" ? (
              <View style={styles.failed}>
                <Text style={styles.failedText}>{t("dm.videoNoteFailed", { defaultValue: "This video note can't play" })}</Text>
              </View>
            ) : null}
          </View>
          {active ? (
            <View style={styles.ring} pointerEvents="none">
            <Svg viewBox="0 0 100 100" width="100%" height="100%">
              <Circle cx={50} cy={50} r={R} fill="none" stroke="rgba(255,255,255,0.95)" strokeWidth={2} strokeLinecap="round"
                strokeDasharray={`${C}`} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 50 50)" />
            </Svg>
            </View>
          ) : null}
          {duration > 0 ? (
            <View style={styles.time} pointerEvents="none">
              <Text style={styles.timeText}>{fmt(left)}</Text>
              {!active ? <Icon name="VolumeX" size={11} color="#FFFFFF" /> : null}
            </View>
          ) : null}
        </Animated.View>
      </Pressable>
    </KeepDarkScope>
  );
});

const styles = StyleSheet.create({
  circle: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  ring: {
    position: "absolute",
    top: -5,
    left: -5,
    right: -5,
    bottom: -5,
  },
  time: {
    position: "absolute",
    bottom: 8,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  timeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  failed: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  failedText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    textAlign: "center",
  },
});

export default RoundVideoNote;
