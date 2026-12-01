/**
 * Home's View row and the two looks it switches to (libs/feedViewMode):
 *
 * - FeedViewSwitch: "View" with Posts / List / Grid chips, at the top of Home.
 * - FeedListRow: one big 16:9 thumbnail, then the creator's picture beside the
 *   title and one quiet line of channel, views and age. ⋮ opens the post menu.
 * - FeedGridRow: three profile-grid tiles side by side.
 *
 * Same looks and the same saved choice as web (FeedViewSwitch, FeedListCard,
 * ProfileMixedGrid).
 */
import React, { memo, useCallback, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { PageTabs, useKitColors } from "../page/PageKit";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { useUser } from "../../context/AuthContext";
import { setFeedViewMode, useFeedViewMode, type FeedViewMode, type FeedViewTab } from "../../libs/feedViewMode";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { getAvatarUrl, getImageUrl, resolveThumbnail, DEFAULT_BANNER_SENTINEL, buildFeedImageUrls } from "../../libs/misc";
import { resolveViewCount } from "../../libs/numbers.util";
import { formatCount } from "../../libs/format-count";
import { formatShortAgo, secondsToHMMSS } from "../../libs/date.util";
import { isStreamLive } from "../../libs/live-status";
import { resolveContentType } from "./FeedCard";
import ProfileGridTile, { type GridTileKind } from "../Profile/ProfileGridTile";
import type { PostLookRow } from "../common/PostOptionsMenu";

/** The row's height, so the header never jumps when it mounts. */
export const FEED_VIEW_SWITCH_HEIGHT = 40;
const THUMB_FETCH_WIDTH = 720;

export function FeedViewSwitch({ tab }: { tab: FeedViewTab }) {
  const { t } = useTranslation();
  const mode = useFeedViewMode(tab);
  const user = useUser() as any;
  const wallet = ((user?.walletAddress || user?.address || "") as string).toLowerCase() || null;
  const select = useCallback((next: FeedViewMode) => { void setFeedViewMode(tab, next, wallet); }, [tab, wallet]);
  const tabs = useMemo(() => [
    { id: "posts" as const, label: t("feedView.posts", "Posts"), icon: (ink: string) => <Icon name="GalleryVerticalEnd" size={14} color={ink} /> },
    { id: "list" as const, label: t("feedView.list", "List"), icon: (ink: string) => <Icon name="LayoutList" size={14} color={ink} /> },
    { id: "grid" as const, label: t("feedView.grid", "Grid"), icon: (ink: string) => <Icon name="LayoutGrid" size={14} color={ink} /> },
  ], [t]);
  return (
    <View testID="feed-view-switch" style={styles.switchRow} accessibilityRole="radiogroup" accessibilityLabel={t("feedView.label", "View")}>
      <Text style={styles.switchLabel}>{t("feedView.label", "View")}</Text>
      <PageTabs<FeedViewMode> tabs={tabs} value={mode} onChange={select} size="sm" style={styles.switchTabs} />
    </View>
  );
}

interface Face {
  cover: string;
  poster: string;
  title: string;
  channel: string;
  avatar: string;
  views: number;
  age: string;
  duration: string;
  live: boolean;
  audio: boolean;
  photos: number;
}

/** Strip markdown-ish noise so a poster shows words, not syntax. */
function plainText(text?: string): string {
  return (text || "")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/(www\.)?/g, "")
    .replace(/[#*_>`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function faceOf(item: UnifiedFeedItem, fallbackTitle: string): Face {
  const it = item as any;
  const type = resolveContentType(item);
  const stream = it.stream;
  const live = type === "live" && isStreamLive(stream, String(it.status ?? "").toUpperCase() === "LIVE");
  const photos = Array.isArray(it.imageUrls) && it.imageUrls.length > 0 ? it.imageUrls.length : it.imageUrl ? 1 : 0;
  let cover = "";
  if (type === "image" && photos) {
    cover = Array.isArray(it.imageUrls) && it.imageUrls.length > 0 ? buildFeedImageUrls(it.imageUrls, THUMB_FETCH_WIDTH)[0] ?? "" : getImageUrl(it.imageUrl, THUMB_FETCH_WIDTH);
  } else if (type === "image" && it.articleImageUrl) {
    cover = buildFeedImageUrls([it.articleImageUrl], THUMB_FETCH_WIDTH)[0] ?? "";
  } else if (type !== "image") {
    const raw = it.thumbnail || stream?.thumbnail || it.thumbnailUrl || it.imageUrl || "";
    if (raw) cover = getImageUrl(raw, THUMB_FETCH_WIDTH);
    else {
      const resolved = resolveThumbnail(it, THUMB_FETCH_WIDTH);
      cover = resolved === DEFAULT_BANNER_SENTINEL ? "" : resolved;
    }
  }
  const name = plainText(String(it.name || it.title || stream?.title || ""));
  const words = plainText(it.description || it.articleBody || "");
  const seconds = it.videoDuration || it.audioDuration;
  const user = it.minterUser;
  return {
    cover,
    poster: cover ? "" : words || name,
    title: (name && name.toLowerCase() !== "untitled" ? name : "") || words || fallbackTitle,
    channel: user?.displayName || user?.username || it.minterDisplayName || it.minterUsername || "",
    avatar: getAvatarUrl(user?.avatarImageUrl || it.minterAvatarUrl || "", 36),
    views: resolveViewCount(it),
    age: formatShortAgo(it.createdAt || stream?.createdAt),
    // Same clock as web: 2:46, 12:05, 1:02:09 (no padded leading zero).
    duration: (!live && seconds ? secondsToHMMSS(seconds) : "")?.replace(/^0(\d:)/, "$1") || "",
    live,
    audio: type === "audio",
    photos: type === "image" && photos > 1 ? photos : 0,
  };
}

function FeedListRowImpl({ item, onOpen, onHold }: {
  item: UnifiedFeedItem;
  onOpen: (item: UnifiedFeedItem) => void;
  onHold: (item: UnifiedFeedItem) => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const face = useMemo(() => faceOf(item, t("feedView.untitled", "Post")), [item, t]);
  const meta = [
    face.channel,
    face.views > 0 ? t("feedView.views", "{{views}} views", { views: formatCount(face.views) }) : "",
    face.age,
  ].filter(Boolean).join(" · ");
  const open = useCallback(() => onOpen(item), [onOpen, item]);
  const hold = useCallback(() => onHold(item), [onHold, item]);
  const frame = c.flat ? styles.flatFrame : [styles.cardFrame, { backgroundColor: c.card }, c.cardMaterial as object];

  return (
    <View style={frame}>
      <Pressable onPress={open} onLongPress={hold} accessibilityRole="button" accessibilityLabel={face.title} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
        <View style={styles.thumb}>
          {face.cover ? (
            <Image source={{ uri: face.cover }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={face.cover} transition={120} />
          ) : face.poster ? (
            <View style={styles.poster}>
              <Text style={styles.posterText} numberOfLines={4}>{face.poster}</Text>
            </View>
          ) : null}
          <KeepDarkScope>
            <View style={styles.chips} pointerEvents="none">
              {face.live ? (
                <View style={[styles.chip, styles.liveChip]}><Text style={styles.chipText}>{t("feedView.live", "LIVE")}</Text></View>
              ) : face.audio ? (
                <View style={styles.chip}><Icon name="Music" size={12} color="#FFFFFF" />{face.duration ? <Text style={styles.chipText}>{face.duration}</Text> : null}</View>
              ) : face.photos ? (
                <View style={styles.chip}><Icon name="Images" size={12} color="#FFFFFF" /><Text style={styles.chipText}>{formatCount(face.photos)}</Text></View>
              ) : face.duration ? (
                <View style={styles.chip}><Text style={styles.chipText}>{face.duration}</Text></View>
              ) : null}
            </View>
          </KeepDarkScope>
        </View>
      </Pressable>
      <View style={styles.body}>
        <Avatar uri={face.avatar} size={36} name={face.channel} />
        <Pressable onPress={open} onLongPress={hold} style={styles.words} accessibilityRole="button">
          <Text style={styles.title} numberOfLines={2}>{face.title}</Text>
          <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
        </Pressable>
        <Pressable onPress={hold} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("feedView.more", "More options")} style={({ pressed }) => [styles.more, { opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="EllipsisVertical" size={18} color="rgba(255,255,255,0.62)" />
        </Pressable>
      </View>
    </View>
  );
}

export const FeedListRow = memo(FeedListRowImpl);

function FeedGridRowImpl({ items, onOpen, onHold }: {
  items: UnifiedFeedItem[];
  onOpen: (item: UnifiedFeedItem) => void;
  onHold: (item: UnifiedFeedItem, look?: PostLookRow) => void;
}) {
  const press = useCallback((item: UnifiedFeedItem, _kind: GridTileKind) => onOpen(item), [onOpen]);
  return (
    <View style={styles.gridRow}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.gridCell}>
          {items[i] ? <ProfileGridTile item={items[i]} isVisible onPress={press} onHold={onHold} /> : null}
        </View>
      ))}
    </View>
  );
}

export const FeedGridRow = memo(FeedGridRowImpl);

const styles = StyleSheet.create({
  switchRow: { height: FEED_VIEW_SWITCH_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 4 },
  switchLabel: { color: "rgba(255,255,255,0.62)", fontSize: 13, fontWeight: "500" },
  switchTabs: { paddingHorizontal: 0, paddingVertical: 0, gap: 6 },
  flatFrame: { paddingVertical: 12 },
  cardFrame: { borderRadius: 16, padding: 10, marginBottom: 10, overflow: "hidden" },
  thumb: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  poster: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 16 },
  posterText: { color: "rgba(255,255,255,0.92)", fontSize: 17, fontWeight: "600", lineHeight: 23, textAlign: "center" },
  chips: { position: "absolute", right: 8, bottom: 8, flexDirection: "row", gap: 4 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, height: 22, paddingHorizontal: 6, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.78)" },
  liveChip: { backgroundColor: "#E5163F" },
  chipText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  body: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 10 },
  words: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", lineHeight: 19 },
  meta: { color: "rgba(255,255,255,0.62)", fontSize: 12.5, lineHeight: 17 },
  more: { width: 32, height: 32, marginTop: -4, marginRight: -6, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  gridRow: { flexDirection: "row", gap: 2, marginBottom: 2 },
  gridCell: { flex: 1, minWidth: 0 },
});
