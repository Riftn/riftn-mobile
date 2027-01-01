/**
 * Going from one person's Stories to the next turns a cube that stays under
 * the finger. `turn` is where the cube points: 3 is the fourth person facing
 * you, 3.4 is on the way to the fifth. The person you leave turns away as the
 * real page; the one that opens is a cover of theirs, mounted ahead of time
 * without players or buttons, so nothing has to be built while it moves.
 */
import React, { Suspense, useEffect } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Reanimated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { Image } from "expo-image";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import type { EdgeInsets } from "react-native-safe-area-context";
import Avatar from "../common/Avatar";
import { momentStill, type ShelfEntry, type StoryItem } from "../../services/stories.service";
import type { ActivityPlay } from "./activity-play";
import { captionSize, CardMelt, CardTag, CardWords } from "./CardWords";
import { SharedMomentCard } from "./SharedMomentCard";
import { TEXT_SHADOW } from "./StoryRoom";
import { avatarOf, momentAge, nameOf } from "./story-utils";

const ActivityPage = React.lazy(() => import("./ActivityPage").then((m) => ({ default: m.ActivityPage })));

const nothing = () => {};
/** What plays is only a picture here, with the same words. */
function stillOf(play: ActivityPlay): ActivityPlay {
  const { show } = play;
  const plays = play.live || show?.type === "replay" || show?.type === "tv" || (show?.type === "post" && show.video);
  return plays ? { ...play, live: undefined, show: undefined } : play;
}

/** A cover waits this long for the page under it before letting go. */
const COVER_MS = 500;

/**
 * The picture fills the screen edge to edge when that crops only a little;
 * otherwise the whole of it stays in view, so words near its sides are never cut.
 */
export function storyFit(ratio: number, screen: number): "cover" | "contain" {
  return ratio <= 1 && Math.abs(ratio - screen) / screen <= 0.1 ? "cover" : "contain";
}

/** A picture shown whole fades into the blur around it instead of ending in a line. */
export function SoftEdges({ edge, height, children }: React.PropsWithChildren<{ edge: number; height: number }>) {
  const at = Math.min(0.5, edge / height);
  const soft = Math.min(0.5, at + 40 / height);
  return (
    <MaskedView style={StyleSheet.absoluteFill} pointerEvents="none" maskElement={(
      <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,1)", "rgba(0,0,0,1)", "rgba(0,0,0,0)"]} locations={[at, soft, 1 - soft, 1 - at]} style={StyleSheet.absoluteFill} />
    )}>{children}</MaskedView>
  );
}

/** Where the face of person `at` is. It swings on the edge it shares with the next one. */
export function cubeTurn(turn: Animated.Value, at: number, width: number) {
  const span = [at - 1, at + 1];
  const hinge = (side: number) => turn.interpolate({
    inputRange: [at - 1, at - 0.0001, at + 0.0001, at + 1],
    outputRange: [-side, -side, side, side],
    extrapolate: "clamp",
  });
  return [
    { perspective: Math.max(900, width * 2.5) },
    { translateX: turn.interpolate({ inputRange: span, outputRange: [width, -width], extrapolate: "clamp" }) },
    { translateX: hinge(width / 2) },
    { rotateY: turn.interpolate({ inputRange: span, outputRange: ["90deg", "-90deg"], extrapolate: "clamp" }) },
    { translateX: hinge(-width / 2) },
  ];
}

export function StoryCover({ entry, item, at, turn, width, height, insets, here, ready }: {
  entry: ShelfEntry;
  /** The Story this person opens on. */
  item: StoryItem | undefined;
  at: number;
  turn: Animated.Value;
  width: number;
  height: number;
  insets: EdgeInsets;
  /** This person is the page now; once it is `ready` the cover lets go of it. */
  here: boolean;
  ready: boolean;
}) {
  // On the drawing thread, start to end: a value React also knows was put back
  // by the next render, and the cover flashed up again just after it had left.
  const shown = useSharedValue(here ? 0 : 1);
  useEffect(() => {
    shown.value = here ? withDelay(ready ? 0 : COVER_MS, withTiming(0, { duration: 180 })) : 1;
  }, [here, ready, shown]);
  const letGo = useAnimatedStyle(() => ({ opacity: shown.value }));

  const { author } = entry;
  const house = item?.activity?.house;
  const still = momentStill(item);
  const ratio = item?.width && item.height ? item.width / item.height : 9 / 16;
  const kind = item?.postKind ?? (item?.type === "video" ? "video" : "photo");
  const quotes = item?.postTokenId != null && kind === "text";
  const boxed = item?.postTokenId != null && !item.postFill && !quotes;
  const fit = boxed ? "cover" : storyFit(ratio, width / height);
  const edge = fit === "contain" && !quotes ? Math.max(0, (height - width / ratio) / 2) : 0;
  const picture = still ? <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit={fit} />
    : item?.type === "video" ? (
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        <Avatar uri={avatarOf(author, 96)} size={96} name={author.username || author.address} />
      </View>
    ) : null;
  return (
    // It lets go as one picture: fading each layer on its own let the black
    // under them through, and every change of person dimmed for a moment.
    <Reanimated.View testID="story-cover" needsOffscreenAlphaCompositing pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, letGo]}>
    <Animated.View style={[StyleSheet.absoluteFill, pageStyles.cubeFace, { transform: cubeTurn(turn, at, width) }]}>
      {item?.activity ? (
        <Suspense fallback={null}>
          <ActivityPage play={stillOf(item.activity)} cover={item.posterUrl} face={avatarOf(author, 112)} paused muted onReady={nothing} />
        </Suspense>
      ) : item ? (
        <>
          <Image source={{ uri: still ?? avatarOf(author, 96) ?? undefined }} style={pageStyles.around} contentFit="cover" blurRadius={40} />
          <View style={[StyleSheet.absoluteFill, pageStyles.aroundShade]} />
          {boxed ? <SharedMomentCard plain stageW={width} stageH={height} kind={kind} ratio={ratio} fallback={{ authorName: nameOf(author) }}>{picture}</SharedMomentCard>
            : edge > 0 && item.type !== "video" ? <SoftEdges edge={edge} height={height}>{picture}</SoftEdges> : quotes ? null : picture}
          {boxed || quotes || (!item.caption && item.postTokenId == null) ? null : <CardMelt src={still} kind="moment" fade={item.postTokenId == null ? "soft" : "picture"} />}
          {quotes || (!item.caption && item.postTokenId == null) ? null : <CardWords kind="moment" tag={null} title={item.caption ? <Text style={captionSize(item.caption)} numberOfLines={3}>{item.caption}</Text> : null}
            line={item.postTokenId != null ? item.postAuthorName : null} />}
        </>
      ) : null}
      <LinearGradient colors={["rgba(0,0,0,0.7)", "rgba(0,0,0,0)"]} style={[pageStyles.topShade, { height: insets.top + 128 }]} />
      <View style={[pageStyles.timing, { top: insets.top + 5 }]}>
        {entry.items.map((x) => <View key={x.id} style={pageStyles.timingBar} />)}
      </View>
      <View style={[pageStyles.head, { top: insets.top + 14 }]}>
        <View style={pageStyles.faceSlot}>
          <Avatar uri={house ? house.face : avatarOf(author, 36)} size={36} radius={house ? 18 : undefined} name={author.username || author.address} />
        </View>
        <View style={pageStyles.who}>
          <View style={pageStyles.whoRow}>
            <Text style={pageStyles.whoName} numberOfLines={1}>{nameOf(author)}</Text>
            {item?.activity ? null : <CardTag kind="moment" small />}
          </View>
          <Text style={pageStyles.whoSub} numberOfLines={1}>{item?.activity ? item.activity.when ?? item.activity.detail : item ? momentAge(item.createdAt) : ""}</Text>
        </View>
      </View>
    </Animated.View>
    </Reanimated.View>
  );
}

/** What the cover and the real page both draw, so one takes over from the other unseen. */
export const pageStyles = StyleSheet.create({
  // Never toggled on a mounted view: Android crashes when backfaceVisibility is dropped.
  cubeFace: { backgroundColor: "#000", backfaceVisibility: "hidden", overflow: "hidden" },
  around: { position: "absolute", left: "-15%", top: "-15%", width: "130%", height: "130%" },
  aroundShade: { backgroundColor: "rgba(0,0,0,0.4)" },
  topShade: { position: "absolute", top: 0, left: 0, right: 0, height: 140 },
  timing: { position: "absolute", left: 16, right: 16, height: 3, flexDirection: "row", gap: 3 },
  timingBar: {
    flex: 1,
    minWidth: 0,
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  head: { position: "absolute", left: 0, right: 0, minHeight: 48, paddingLeft: 12, paddingRight: 8, flexDirection: "row", alignItems: "center", gap: 4 },
  faceSlot: { marginRight: 6 },
  who: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center" },
  whoRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  whoName: { flexShrink: 1, color: "#fff", fontSize: 14, fontWeight: "800", ...TEXT_SHADOW },
  whoSub: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "600", marginTop: 1, ...TEXT_SHADOW },
});
