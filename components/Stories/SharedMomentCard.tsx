import React, { useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { formatCount } from "../../libs/format-count";
import type { PostMomentDetails, PostMomentKind } from "./post-moment";

/** Widest share of the Moment a card takes (same as web). */
export const SHARED_MOMENT_CARD_FRACTION = 0.78;
/** Tallest share of the Moment a card takes, header and footer included. */
export const SHARED_MOMENT_CARD_MAX_HEIGHT = 0.8;
/** Room kept for the header (photo + name) and footer (2 lines + counts). */
export const SHARED_MOMENT_CARD_CHROME = 128;

/** Media keeps its own shape, between a tall phone video and a wide photo. */
export function clampMomentRatio(ratio: number | undefined | null, kind?: PostMomentKind): number {
  const fallback = kind === "video" ? 9 / 16 : 1;
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return fallback;
  return Math.min(1.91, Math.max(9 / 16, ratio));
}

/** The card's width on a stage of this size. */
export function sharedCardWidth(stageW: number, stageH: number, ratio: number): number {
  const widest = stageW * SHARED_MOMENT_CARD_FRACTION;
  return Math.max(Math.min(widest, 220), Math.min(widest, (stageH * SHARED_MOMENT_CARD_MAX_HEIGHT - SHARED_MOMENT_CARD_CHROME) * ratio));
}

/** With its words under it, only the media stays in the card: smaller, and a little above the middle. */
export const PLAIN_CARD_MIDDLE = 0.41;
export const plainCardWidth = (stageW: number, stageH: number, ratio: number) =>
  Math.min(stageW * SHARED_MOMENT_CARD_FRACTION, stageH * 0.56 * ratio);

/**
 * A post quoted in a Moment: creator on top, the media at its real shape,
 * two lines of the post's words and its counts underneath. Text posts show
 * their words in place of media. `fill` makes the post cover the Moment with
 * a small creator chip instead.
 */
export function SharedMomentCard({
  stageW, stageH, kind = "photo", ratio, fill, children, details, fallback, pending,
  onPress, onHold, onRelease, chipBottom = 140, chip = true, plain, accessibilityLabel, onMediaFrame,
}: {
  stageW: number;
  stageH: number;
  kind?: PostMomentKind;
  ratio?: number;
  fill?: boolean;
  children?: ReactNode;
  details?: PostMomentDetails | null;
  fallback?: PostMomentDetails;
  pending?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  onHold?: () => void;
  onRelease?: () => void;
  /** Filled: how far above the bottom the creator chip sits. */
  chipBottom?: number;
  /** Filled: false when the page says who made it itself. */
  chip?: boolean;
  /** The page says whose post it is and what it is about, so the card is the media alone. */
  plain?: boolean;
  accessibilityLabel?: string;
  /** Where the media sits on the stage (card mode), for editing layers over it. */
  onMediaFrame?: (frame: { x: number; y: number; width: number; height: number }) => void;
}) {
  const cardAt = useRef<{ x: number; y: number } | null>(null);
  const mediaAt = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const report = () => {
    if (!onMediaFrame || !cardAt.current || !mediaAt.current) return;
    const m = mediaAt.current;
    onMediaFrame({ x: cardAt.current.x + m.x, y: cardAt.current.y + m.y, width: m.width, height: m.height });
  };
  const { t } = useTranslation();
  const name = details?.authorName || fallback?.authorName;
  const handle = details?.authorHandle || fallback?.authorHandle;
  const avatar = details?.avatarUrl || fallback?.avatarUrl;
  const isText = kind === "text";
  const r = clampMomentRatio(ratio, kind);
  const width = isText ? stageW * 0.82 : sharedCardWidth(stageW, stageH, r);
  const words = [details?.title, details?.description].filter(Boolean).join(isText ? "\n\n" : " · ");
  const views = details?.views ?? 0;
  const likes = details?.likes ?? 0;
  const stats = !!details && (views > 0 || likes > 0) ? (
    <View style={styles.stats}>
      {views > 0 ? <View style={styles.stat}><Icon name="Eye" size={14} color="rgba(255,255,255,0.68)" /><Text style={styles.statText}>{formatCount(views)}</Text></View> : null}
      {likes > 0 ? <View style={styles.stat}><Icon name="Heart" size={14} color="rgba(255,255,255,0.68)" /><Text style={styles.statText}>{formatCount(likes)}</Text></View> : null}
    </View>
  ) : null;
  const head = (chip: boolean) => (
    <View style={chip ? [styles.head, styles.chip] : styles.head} pointerEvents="none">
      <Avatar uri={avatar} size={32} name={name} />
      <View style={styles.who}>
        <Text style={styles.name} numberOfLines={1}>{name || t("stories.fromAPost", { defaultValue: "From a post" })}</Text>
        {handle && handle !== name ? <Text style={styles.handle} numberOfLines={1}>@{handle}</Text> : null}
      </View>
      <Icon name="ArrowUpRight" size={16} color="rgba(255,255,255,0.7)" />
    </View>
  );
  const label = accessibilityLabel ?? t("stories.openPostBy", { defaultValue: "Open post by {{name}}", name: name || "" });
  const press = onPress ? (
    <Pressable style={StyleSheet.absoluteFill} onPress={onPress} onLongPress={onHold} onPressOut={onRelease}
      delayLongPress={180} accessibilityRole="button" accessibilityLabel={label} />
  ) : null;

  if (fill && !isText) {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View style={StyleSheet.absoluteFill} pointerEvents="none">{children}</View>
        {press}
        {chip ? <View style={[styles.chipWrap, { bottom: chipBottom }]} pointerEvents="none">{head(true)}</View> : null}
      </View>
    );
  }

  if (plain && !isText) {
    const side = plainCardWidth(stageW, stageH, r);
    return (
      <View style={[styles.card, styles.plain, { width: side, height: side / r, left: (stageW - side) / 2, top: stageH * PLAIN_CARD_MIDDLE - side / r / 2 }]}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">{children}</View>
        {press}
      </View>
    );
  }

  const body = isText ? (
    <Text style={[styles.body, fill && styles.bodyFill]} numberOfLines={fill ? 14 : 9}>
      {words || (pending ? "" : t("stories.postDetailsUnavailable", { defaultValue: "Post details unavailable" }))}
    </Text>
  ) : words ? (
    <Text style={styles.text} numberOfLines={2}>{words}</Text>
  ) : pending ? <View style={styles.skeleton} /> : null;

  return (
    <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="box-none">
      <View style={fill ? [styles.textFill, { width: stageW, height: stageH }] : [styles.card, { width, maxHeight: stageH * SHARED_MOMENT_CARD_MAX_HEIGHT }]}
        onLayout={({ nativeEvent: { layout } }) => { cardAt.current = { x: layout.x, y: layout.y }; report(); }}>
        {head(false)}
        {!isText ? (
          <View style={{ width: "100%", aspectRatio: r, backgroundColor: "#000", overflow: "hidden" }} pointerEvents="none"
            onLayout={({ nativeEvent: { layout } }) => { mediaAt.current = layout; report(); }}>{children}</View>
        ) : null}
        {body}
        {stats ?? <View style={{ height: 10 }} />}
        {press}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  card: {
    borderRadius: 22, overflow: "hidden", backgroundColor: "rgba(16,15,22,0.94)",
    borderWidth: StyleSheet.hairlineWidth * 2, borderColor: "rgba(255,255,255,0.14)",
    shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 24, shadowOffset: { width: 0, height: 14 }, elevation: 12,
  },
  plain: { position: "absolute", borderRadius: 16 },
  textFill: { justifyContent: "center", paddingHorizontal: "10%" },
  head: { flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10 },
  chipWrap: { position: "absolute", left: 12, right: 12, flexDirection: "row" },
  chip: { paddingVertical: 5, paddingLeft: 5, paddingRight: 12, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.55)", maxWidth: "100%" },
  who: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  name: { color: "#fff", fontSize: 14, fontWeight: "700" },
  handle: { color: "rgba(255,255,255,0.62)", fontSize: 12 },
  text: { color: "rgba(255,255,255,0.9)", fontSize: 13, lineHeight: 18, paddingHorizontal: 12, paddingTop: 9 },
  body: { color: "#fff", fontSize: 17, lineHeight: 24, fontWeight: "500", paddingHorizontal: 16, paddingTop: 2, paddingBottom: 4 },
  bodyFill: { fontSize: 22, lineHeight: 31, paddingHorizontal: 0 },
  skeleton: { height: 12, width: "70%", borderRadius: 6, marginHorizontal: 12, marginTop: 12, backgroundColor: "rgba(255,255,255,0.14)" },
  stats: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 12, paddingTop: 7, paddingBottom: 11 },
  stat: { flexDirection: "row", alignItems: "center", gap: 4 },
  statText: { color: "rgba(255,255,255,0.68)", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
