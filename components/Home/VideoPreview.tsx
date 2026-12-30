import React, { useRef, useState, useEffect, useCallback } from "react";
import { useSilenceOnRelease } from "../../hooks/useSilenceOnRelease";
import { AppState, View, Pressable } from "react-native";
import { useVideoPlayer, VideoPlayer } from "expo-video";
import { DrawnVideoView } from "../common/DrawnVideoView";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import { FEED_BUFFER_OPTIONS } from "../../libs/videoBuffering";
import { useNavigation } from "@react-navigation/native";
import {
  registerActivePreview,
  clearActivePreview,
  stopActivePreview,
  ensurePreviewNavigationGuards,
} from "../../libs/previewRegistry";
import { revokeAudioFocus } from "../../libs/audioFocus";
import { markHlsFailed } from "../../libs/hls-fallback";

interface VideoPreviewProps {
  previewUrl: string;
  onStart?: () => void;
  onEnd?: () => void;
  handlePressVideo?: () => void;
}

const PREVIEW_SECONDS = 10; // clamp preview length
const FAKE_MAX = 0.25;
const FAKE_DURATION = 1500;

// A null source still allocates a native player. Only long-pressed cards
// need a decoder, playback clock or navigation listeners.
export default function VideoPreview({ previewUrl, onStart, onEnd, handlePressVideo }: VideoPreviewProps) {
  const [active, setActive] = useState(false);
  const running = useRef(false);
  const stop = useCallback(() => {
    if (!running.current) return;
    running.current = false;
    setActive(false);
    onEnd?.();
  }, [onEnd]);

  return (
    <Pressable
      onLongPress={() => {
        if (active || !previewUrl) return;
        stopActivePreview();
        revokeAudioFocus();
        running.current = true;
        setActive(true);
      }}
      delayLongPress={250}
      onPress={() => {
        if (active) stop();
        handlePressVideo?.();
      }}
      style={{ width: "100%", height: "100%" }}
    >
      {active && <ActivePreview previewUrl={previewUrl} onStart={onStart} onEnd={stop} />}
    </Pressable>
  );
}

function ActivePreview({ previewUrl, onStart, onEnd }: VideoPreviewProps) {
  const [phase, setPhase] = useState<"buffering" | "playing">("buffering");
  const [progress, setProgress] = useState(0); // real buffer progress (0..1)
  const [fakeProgress, setFakeProgress] = useState(0); // synthetic progress (0..FAKE_MAX)
  const [effectivePreview, setEffectivePreview] = useState(
    PREVIEW_SECONDS * 1000
  ); // ms

  const playerRef = useRef<VideoPlayer | null>(null); // keep latest player object
  const loopCountRef = useRef<number>(0);
  const navigation = useNavigation<any>();

  // Create a player only when mounted; keep it assigned to playerRef
  const player: VideoPlayer | null = useVideoPlayer(
    previewUrl,
    (p) => {
      shareAudioWhenSilent(p);
      p.loop = false;
      p.muted = true;
      p.playbackRate = 2.5;
      p.pause();
      p.timeUpdateEventInterval = 0.3;
      p.bufferOptions = FEED_BUFFER_OPTIONS;
    }
  );
  useSilenceOnRelease(player);

  // An HLS ladder that will not load is retired; the card then hands this
  // preview the MP4, and the new player picks up the buffering phase.
  useEffect(() => {
    if (!player) return;
    let sub: { remove: () => void } | undefined;
    try {
      sub = player.addListener("statusChange", ({ status }) => {
        if (status === "error") markHlsFailed(previewUrl);
      });
    } catch {}
    return () => { try { sub?.remove(); } catch {} };
  }, [player, previewUrl]);

  useEffect(() => {
    playerRef.current = player;
    return () => {
      // Stop expo-video's native time-update clock before the instance is
      // released; on Android release() never zeroes it (see FeedVideoPlayer).
      try {
        player.timeUpdateEventInterval = 0;
      } catch {}
    };
  }, [player]);

  const runStopPreview = useCallback(() => {
    try { playerRef.current?.pause(); } catch {}
    onEnd?.();
  }, [onEnd]);

  useEffect(() => {
    registerActivePreview(runStopPreview);
    ensurePreviewNavigationGuards(navigation);
    const blur = navigation.addListener("blur", runStopPreview);
    const remove = navigation.addListener("beforeRemove", runStopPreview);
    const state = AppState.addEventListener("change", next => {
      if (next === "background") runStopPreview();
    });
    return () => {
      clearActivePreview(runStopPreview);
      blur();
      remove();
      state.remove();
    };
  }, [navigation, runStopPreview]);

  // Listeners for player events
  useEffect(() => {
    if (!player) return;
    const subs: Array<{ remove: () => void } | { remove?: () => void }> = [];

    // sourceLoad -> determine preview length (cap to PREVIEW_SECONDS)
    try {
      subs.push(
        player.addListener("sourceLoad", ({ duration }: any) => {
          const durationMs =
            Math.floor((duration ?? 0) * 1000) || PREVIEW_SECONDS * 1000;
          const previewMs = Math.min(PREVIEW_SECONDS * 1000, durationMs);
          setEffectivePreview(previewMs);
        })
      );
    } catch {}

    // timeUpdate -> buffer & playback handling
    try {
      subs.push(
        player.addListener(
          "timeUpdate",
          ({ currentTime, bufferedPosition }: any) => {
            // Buffering: check if enough buffered
            if (phase === "buffering") {
              const playableMs = Math.max(
                0,
                Math.floor((bufferedPosition ?? 0) * 1000)
              );
              const p = Math.min(
                1,
                effectivePreview ? playableMs / effectivePreview : 0
              );
              setProgress(p);
              if (p >= 1) {
                // enough buffered -> start playing from 0
                try {
                  if (playerRef.current)
                    (playerRef.current as any).currentTime = 0;
                  if (playerRef.current && playerRef.current.play)
                    playerRef.current.play();
                } catch {}
                setPhase("playing");
                onStart?.();
              }
            }

            // Playing: check preview expiration and loop logic
            if (phase === "playing") {
              const posMs = Math.floor((currentTime ?? 0) * 1000);
              if (posMs >= effectivePreview) {
                if (loopCountRef.current < 2) {
                  loopCountRef.current += 1;
                  try {
                    if (playerRef.current)
                      (playerRef.current as any).currentTime = 0;
                    if (playerRef.current && playerRef.current.play)
                      playerRef.current.play();
                  } catch {}
                } else {
                  // final end -> stop preview (defer to avoid reentry)
                  setTimeout(() => {
                    try {
                      if (playerRef.current && playerRef.current.pause)
                        playerRef.current.pause();
                    } catch {}
                    runStopPreview();
                  }, 0);
                }
              }
            }
          }
        )
      );
    } catch {}

    return () => {
      subs.forEach((s) => {
        try {
          s.remove && s.remove();
        } catch {}
      });
    };
  }, [player, phase, effectivePreview, onStart, runStopPreview]);

  const showEarlyProgress = phase === "buffering" && progress < FAKE_MAX;
  useEffect(() => {
    if (!showEarlyProgress) return;
    const start = Date.now();
    let raf = 0;
    const step = () => {
      const elapsed = Date.now() - start;
      const pct = Math.min(1, elapsed / FAKE_DURATION);
      const target = pct * FAKE_MAX;
      setFakeProgress((prev) => (target > prev ? target : prev));
      if (pct < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [showEarlyProgress]);

  const displayProgress =
    Math.max(progress, fakeProgress);

  if (!player) return null;
  return (
    <>
      <DrawnVideoView
        player={player}
        contentFit="cover"
        nativeControls={false}
        allowsVideoFrameAnalysis={false}
        style={{ width: "100%", height: "100%" }}
      />
      {phase === "buffering" && (
        <View
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: 3,
            backgroundColor: "rgba(255,255,255,0.3)",
          }}
        >
          <View
            style={{
              width: `${displayProgress * 100}%`,
              height: "100%",
              backgroundColor: "#FFFFFF",
            }}
          />
        </View>
      )}
    </>
  );
}
