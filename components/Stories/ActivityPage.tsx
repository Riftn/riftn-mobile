import React, { Suspense, lazy, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import type { ActivityPlay } from "./activity-play";
import { colors } from "./activity";

const LiveFeedPreview = lazy(() => import("../common/LiveFeedPreview"));

/**
 * One page of activity inside the Moments viewer: an on-air stream plays right
 * here; everything else shows its picture (or the person's face on the
 * activity colour when there is none) with what it is in plain words.
 */
export function ActivityPage({ play, cover, face, paused, onReady }: {
  play: ActivityPlay;
  cover: string | null;
  face: string | null;
  paused: boolean;
  onReady: () => void;
}) {
  const [broken, setBroken] = useState(false);
  const picture = broken ? null : cover;
  useEffect(() => {
    if (!picture || play.live) return onReady();
    // A slow picture never holds the page: the clock starts after 4 s anyway.
    const id = setTimeout(onReady, 4000);
    return () => clearTimeout(id);
  }, [picture, play.live, onReady]);
  const tint = colors[play.kind][0];
  if (play.live) {
    return (
      <View style={StyleSheet.absoluteFill}>
        <Suspense fallback={cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}>
          <LiveFeedPreview url={play.live.urls[0]} thumbnail={cover ?? undefined} active paused={paused} streamId={play.live.streamId} />
        </Suspense>
      </View>
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.root]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.16 }]} />
      {picture ? <Image source={{ uri: picture }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} contentFit="cover" blurRadius={28} /> : null}
      <View style={styles.body}>
        {picture ? (
          <Image source={{ uri: picture }} style={styles.cover} contentFit="contain" onLoad={onReady} onError={() => setBroken(true)} />
        ) : (
          <View style={[styles.face, { borderColor: tint }]}>
            {face ? <Image source={{ uri: face }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </View>
        )}
        {play.title ? <Text style={styles.title} numberOfLines={3}>{play.title}</Text> : null}
        {play.detail ? <Text style={styles.detail} numberOfLines={1}>{play.detail}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: "#000", overflow: "hidden" },
  body: { position: "absolute", top: 110, bottom: 110, left: 12, right: 12, alignItems: "center", justifyContent: "center", gap: 12 },
  cover: { width: "100%", flexShrink: 1, aspectRatio: 1, maxHeight: "70%", borderRadius: 12 },
  face: { width: 112, height: 112, borderRadius: 56, borderWidth: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.12)" },
  title: { color: "#fff", fontSize: 20, fontWeight: "700", textAlign: "center", lineHeight: 26, paddingHorizontal: 12 },
  detail: { color: "rgba(255,255,255,0.78)", fontSize: 14, textAlign: "center" },
});
