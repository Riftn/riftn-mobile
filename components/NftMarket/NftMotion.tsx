/**
 * A minted video or GIF moves on its card: once when it comes on screen, then
 * again when a finger rests on the card. No sound. It lies over the still
 * picture, which is what shows the rest of the time.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { VideoView, useVideoPlayer } from "expo-video";
import { SmartImage } from "../common/SmartImage";
import { getNFT } from "../../services/nft.service";
import { isGatedPost } from "../../libs/content-gate";
import { buildCdnPath, getVideoUrl } from "../../libs/misc";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import { useSilenceOnRelease } from "../../hooks/useSilenceOnRelease";
import { CARD_MOTION_MS, cardMotionOf, takeCardTurn } from "../../libs/market/card-motion";

const LOOK_EVERY_MS = 900;

function Clip({ url, onEnd }: { url: string; onEnd: () => void }) {
  const [drawn, setDrawn] = useState(false);
  const player = useVideoPlayer(url, (p) => {
    shareAudioWhenSilent(p);
    p.loop = false;
    p.muted = true;
  });
  useSilenceOnRelease(player);
  useEffect(() => {
    const subs = [
      player.addListener("playToEnd", onEnd),
      player.addListener("statusChange", ({ status }) => {
        if (status === "error") onEnd();
      }),
    ];
    player.play();
    return () => subs.forEach((s) => s.remove());
  }, [player, onEnd]);
  return (
    <VideoView
      player={player}
      style={[StyleSheet.absoluteFill, { opacity: drawn ? 1 : 0 }]}
      contentFit="cover"
      nativeControls={false}
      allowsVideoFrameAnalysis={false}
      onFirstFrameRender={() => setDrawn(true)}
      surfaceType="textureView"
    />
  );
}

/** `again` goes up by one each time a finger has rested on the card. */
export default function NftMotion({ postTokenId, again }: { postTokenId: string; again: number }) {
  const rootRef = useRef<View>(null);
  const window = useWindowDimensions();
  const still = useReducedMotion();
  const [seen, setSeen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [on, setOn] = useState(false);
  const stop = useCallback(() => {
    setWanted(false);
    setOn(false);
  }, []);

  // Looks for its own place until it has been on screen once. Lists draw rows
  // ahead of the scroll, so being drawn is not being seen.
  useEffect(() => {
    if (seen) return;
    const timer = setInterval(() => {
      rootRef.current?.measureInWindow((x, y, w, h) => {
        if (h > 0 && y >= 0 && y + h * 0.6 <= window.height && x + w * 0.4 >= 0 && x + w * 0.6 <= window.width) setSeen(true);
      });
    }, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [seen, window.height, window.width]);

  const { data: motion } = useQuery({
    queryKey: ["nft-card-motion", postTokenId],
    enabled: seen,
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async () => {
      const { result: post } = await getNFT(postTokenId, { allowAnonymous: true });
      return cardMotionOf(post as any, isGatedPost(post), { video: getVideoUrl, picture: buildCdnPath });
    },
  });

  useEffect(() => {
    if (motion && !still) setWanted(true);
  }, [motion, still]);
  useEffect(() => {
    if (again > 0) setWanted(true);
  }, [again]);

  // Every go waits for room and ends by itself.
  useEffect(() => {
    if (!wanted || !motion) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveBack = takeCardTurn(() => {
      setOn(true);
      timer = setTimeout(stop, CARD_MOTION_MS);
    });
    return () => {
      if (timer) clearTimeout(timer);
      giveBack();
    };
  }, [wanted, motion, stop]);

  return (
    <View ref={rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill}>
      {on && motion?.kind === "video" ? <Clip url={motion.url} onEnd={stop} /> : null}
      {on && motion?.kind === "gif" ? <SmartImage source={{ uri: motion.url }} style={StyleSheet.absoluteFill} contentFit="cover" onError={stop} /> : null}
    </View>
  );
}
