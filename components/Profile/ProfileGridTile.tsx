import { LiveDot } from "../common/LiveDot";
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import SmartImage from "../common/SmartImage";
import BlurSafeImage from "../common/BlurSafeImage";
import { useTranslation } from "react-i18next";
import { useTranslation as usePostTranslation } from "../../hooks/useTranslation";
import { usePoll } from "../../hooks/usePolls";
import { useFeedSurfaceActive } from "../../libs/visualActivity";
import Icon from "../ui/Icon";
import { PostLikeIcon } from "../ui/PostLikeIcon";
import { useAppTheme } from "../../context/ThemeContext";
import { skeletonFill } from "../../libs/skeleton-fill";
import { resolveContentType } from "../Home/FeedCard";
import { isReelVideo } from "../../libs/profileReel";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { buildFeedImageUrls, getAvatarUrl, getImageUrl, resolveThumbnail, DEFAULT_BANNER_SENTINEL } from "../../libs/misc";
import { formatCompactNumber, resolveViewCount } from "../../libs/numbers.util";
import { secondsToHMMSS } from "../../libs/date.util";
import { isStreamLive } from "../../libs/live-status";
import { useEngagement } from "../../libs/engagementCache";
import { POST_BG_INK, PostBgLayer, SoftLightLayer, usePostBgFor } from "./PostBackground";
import { openPostBgPicker, usePostBgHoldProps } from "./PostBgPicker";
import type { PostLookRow } from "../common/PostOptionsMenu";
import { ArticleTileFace, openArticleTilePicker, useProfileArticleTile } from "./ArticleTile";
import { articleReadMinutes } from "../../libs/articleTile";
import { mediaCardOf, textCardOf, wordsWithoutLinks } from "../../libs/gridCard";
import { GridCardFace, GridPollFace, type GridPalette } from "./GridCardFace";
import MatureTileCover, { useMatureCovered } from "../Home/MatureTileCover";
import { MATURE_CONTENT_ENABLED } from "../../config/storefront";
import { FormatMark, type FormatKind } from "./FormatMark";
import { GRIP_ROOM, GridGrip, useGridDrag } from "./GridDrag";

/**
 * One cell of the profile All grid: every post type side by side, each with
 * a look you can read at a glance. A video shows its length and views, a song
 * is a square cover over its own blur with a waveform, a text post is a poster
 * of its own words, an article shows its cover and title, a live stream wears a
 * LIVE chip with a red dot. Anything that isn't a plain photo carries one small
 * glass badge in the same top-right spot saying what it is. Same tiles as the
 * web profile on phones (ProfileMixedGrid).
 */

const TILE_FETCH_WIDTH = 360;
const LIVE_RED = "#FF2D55";

export type GridTileKind = "photo" | "video" | "audio" | "live" | "text" | "article";

export function gridTileKind(item: UnifiedFeedItem): GridTileKind {
  const type = resolveContentType(item);
  if (type === "audio") return "audio";
  if (type === "live") return isStreamLive((item as any).stream, String((item as any).status ?? "").toUpperCase() === "LIVE") ? "live" : "video";
  if (type === "video" || type === "short" || isReelVideo(item)) return "video";
  if (item.articleBody) return "article";
  const hasPicture = (Array.isArray(item.imageUrls) && item.imageUrls.length > 0) || !!item.imageUrl;
  return hasPicture ? "photo" : "text";
}

/** Words for a poster tile: no markdown, no link schemes. */
function plainText(text?: string): string {
  return (text || "")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/(www\.)?/g, "")
    .replace(/[#*_>`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface ProfileGridTileProps {
  tileWidth?: number;
  isVisible?: boolean;
  item: UnifiedFeedItem;
  pinned?: boolean;
  onPress: (item: UnifiedFeedItem, kind: GridTileKind, images: string[]) => void;
  /** Your own profile: holding one of your text posts opens the background picker. */
  ownerHold?: boolean;
  /**
   * Its place in the grid. Inside a GridDragHost a tile with a place carries
   * a grip in its bottom right corner: hold it to move the post.
   */
  index?: number;
  /**
   * A hold opens the post's full menu. On your own text post or article the
   * menu also carries its look picker (`look`).
   */
  onHold?: (item: UnifiedFeedItem, look?: PostLookRow) => void;
}

const noPress = () => {};

const ProfileGridTile: React.FC<ProfileGridTileProps> = ({ item, pinned, onPress, ownerHold, index, onHold, isVisible = false, tileWidth = TILE_FETCH_WIDTH }) => {
  const { t } = useTranslation();
  const drag = useGridDrag();
  const hasGrip = !!drag && index != null && !pinned && !(item as any).isRepost;
  const { theme, isLight, isMinimal, skin, accent } = useAppTheme();
  // Marked mature: covered here as in the feed. The owner arranging their own
  // posts sees them as they are, except where the store build never shows any.
  const mature = useMatureCovered(item.contentRating);
  const covered = mature && (!ownerHold || !MATURE_CONTENT_ENABLED);
  const kind = gridTileKind(item);
  const id = String(item.tokenId ?? item.id ?? "");
  const isOsaka = theme === "osaka";
  const solid = isOsaka ? "#FF6FB5" : "#FFFFFF";
  const solidInk = isOsaka ? "#1A0C16" : "#000000";
  const views = resolveViewCount(item as any);
  const images = useMemo(() => {
    if (Array.isArray(item.imageUrls) && item.imageUrls.length > 0) return buildFeedImageUrls(item.imageUrls, tileWidth);
    const single = item.imageUrl ? getImageUrl(item.imageUrl, tileWidth) : "";
    return single ? [single] : [];
  }, [item, tileWidth]);

  const cover = useMemo(() => {
    if (kind === "photo") return images[0] ?? "";
    if (kind === "article") return item.articleImageUrl ? buildFeedImageUrls([item.articleImageUrl], tileWidth)[0] ?? "" : "";
    const raw = (item as any).thumbnail || (item as any).stream?.thumbnail || item.thumbnailUrl || item.imageUrl || "";
    if (raw) return getImageUrl(raw, tileWidth);
    const resolved = resolveThumbnail(item as any, tileWidth);
    return resolved === DEFAULT_BANNER_SENTINEL ? "" : resolved;
  }, [item, kind, images, tileWidth]);

  const pinChip = pinned ? (
    <View style={[styles.chip, { backgroundColor: solid }]}>
      <Icon name="Pin" size={9} color={solidInk} />
      <Text style={[styles.chipText, { color: solidInk }]}>{t("profile.pinnedShort", "Pinned")}</Text>
    </View>
  ) : (item as any).isRepost ? (
    // Somebody else's post this person reposted, as on web's grid.
    <View style={[styles.chip, { backgroundColor: solid }]}>
      <Icon name="Repeat2" size={9} color={solidInk} />
      <Text style={[styles.chipText, { color: solidInk }]}>{t("feedCard.reposted", "Reposted")}</Text>
    </View>
  ) : null;

  const frame = {
    item, kind, images, index, onPress,
    gripLabel: hasGrip ? t("profile.arrange.drag", "Drag to move") : undefined,
  };
  if (covered) {
    return (
      <TileFrame
        {...frame}
        label={t("upload.matureContent")}
        onLongPress={onHold ? () => onHold(item) : undefined}
        body={(
          <View className="dark-surface" style={styles.fill}>
            <MatureTileCover />
            {kind === "live" ? (
              <View style={[styles.chip, styles.liveChip]}>
                <LiveDot size={5} />
                <Text style={[styles.chipText, { color: "#FFFFFF", letterSpacing: 0.5 }]}>{t("live.liveBadge", "LIVE")}</Text>
              </View>
            ) : pinChip}
          </View>
        )}
      />
    );
  }
  // Recycled cells can change kind. Mount the poll, translation and
  // engagement hooks only for posters, keeping media tiles lightweight.
  if (kind === "text" || kind === "article") {
    return (
      <PosterTile
        frame={frame}
        cover={cover}
        pinChip={pinChip}
        views={views}
        ownerHold={ownerHold}
        onHold={onHold}
        isVisible={isVisible}
      />
    );
  }

  const label = plainText(item.name || item.title || item.description) || t("profile.post", "Post");
  const seconds = (item as any).videoDuration || item.audioDuration;
  // Same clock as web tiles: 0:46, 12:05, 1:02:09 (no padded leading zero).
  const duration = seconds ? (secondsToHMMSS(seconds) ?? "").replace(/^0(\d)/, "$1") : "";
  const mediaKind = kind === "photo" || kind === "video" ? mediaCardOf(item, resolveContentType(item) === "short") : null;

  let body: React.ReactNode;
  if (kind === "audio") {
    // A song is drawn as a record: its cover art (or, for the many songs
    // posted without one, the poster's own photo) is the label, over a
    // blurred copy of the same picture, so the tile never reads as empty.
    const rawAvatar = (item as any).minterUser?.avatarImageUrl || (item as any).minterAvatarUrl || "";
    const avatar = rawAvatar ? getAvatarUrl(rawAvatar, Math.round(tileWidth / 2)) : "";
    const art = cover || (avatar && avatar !== "default-avatar" ? avatar : "");
    const listens = Number((item as any).listens) || 0;
    const facts = [
      listens > 0 ? t("profile.gridCard.listens", { count: listens, value: formatCompactNumber(listens), defaultValue: "{{value}} listens" }) : "",
      duration,
    ].filter(Boolean).join(" · ");
    body = (
      <View className="dark-surface" style={[styles.fill, styles.audioBg]}>
        {!!art && <BlurSafeImage source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={18} recyclingKey={`${id}-blur`} transition={0} />}
        <View style={[StyleSheet.absoluteFill, styles.audioDim]} />
        <View style={styles.vinylWrap} pointerEvents="none">
          <View style={styles.vinyl}>
            <View style={[styles.groove, { width: "92%" }]} />
            <View style={[styles.groove, { width: "80%" }]} />
            <View style={[styles.groove, { width: "68%" }]} />
            <View style={[styles.groove, { width: "56%" }]} />
            <View style={styles.vinylLabel}>
              {art ? (
                <SmartImage source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={id} transition={0} />
              ) : (
                <Icon name="Music" size={12} color="rgba(255,255,255,0.75)" />
              )}
              <View style={styles.vinylHole} />
            </View>
          </View>
        </View>
        {!!facts && <Text numberOfLines={1} style={[styles.audioFacts, hasGrip && styles.audioTitleGrip]}>{facts}</Text>}
        <Text numberOfLines={1} style={[styles.audioTitle, hasGrip && styles.audioTitleGrip]}>{label}</Text>
        <FormatMark kind="audio" />
        {pinChip}
      </View>
    );
  } else {
    const isLive = kind === "live";
    const multi = kind === "photo" && images.length > 1;
    // Until its picture is in, the tile keeps the wash the grid waited in: it
    // went from that wash to a black square and only then to the picture.
    const waiting = cover ? skeletonFill({ isLight, isMinimal, skin, accent }) : isOsaka ? "rgba(17,14,28,0.82)" : "#111111";
    body = (
      <View className="dark-surface" style={[styles.fill, { backgroundColor: waiting }]}>
        {!!cover && <SmartImage source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={id} transition={0} />}
        <View style={[StyleSheet.absoluteFill, styles.shade]} pointerEvents="none" />
        {isLive ? (
          <View style={[styles.chip, styles.liveChip]}>
            <LiveDot size={5} />
            <Text style={[styles.chipText, { color: "#FFFFFF", letterSpacing: 0.5 }]}>{t("live.liveBadge", "LIVE")}</Text>
          </View>
        ) : (
          <>
            {pinChip}
            <FormatMark kind={mediaKind ?? (kind === "photo" ? (multi ? "photos" : "photo") : resolveContentType(item) === "live" ? "replay" : "video")} />
          </>
        )}
        {kind === "video" && !!duration && <View style={styles.dur}><Text style={styles.durText}>{duration}</Text></View>}
        {(kind === "video" || isLive) && views > 0 && <Text style={[styles.views, hasGrip && styles.viewsGrip]}>{hasGrip ? formatCompactNumber(views) : t("music.viewsCount", { count: views, views: formatCompactNumber(views) })}</Text>}
        {isLive && <View style={[StyleSheet.absoluteFill, styles.liveRing]} pointerEvents="none" />}
      </View>
    );
  }

  return (
    <TileFrame {...frame} label={label} body={body} onLongPress={onHold ? () => onHold(item) : undefined} />
  );
};

type FrameProps = Pick<ProfileGridTileProps, "item" | "onPress" | "index"> & {
  kind: GridTileKind;
  images: string[];
  gripLabel?: string;
};

function PosterTile({ frame, cover, pinChip, views, ownerHold, onHold, isVisible }: {
  frame: FrameProps;
  cover: string;
  pinChip: React.ReactElement | null;
  views: number;
  ownerHold?: boolean;
  onHold?: ProfileGridTileProps["onHold"];
  isVisible: boolean;
}) {
  const { item, kind } = frame;
  const { t } = useTranslation();
  const { theme, isLight } = useAppTheme();
  const isOsaka = theme === "osaka";
  const id = String(item.tokenId ?? item.id ?? "");
  const tokenNum = Number(item.tokenId) || 0;
  const surfaceActive = useFeedSurfaceActive();
  // The list API sends likes as totalVotes.for (there is no `likes` field), so
  // read it the way feed cards do; a like made elsewhere shows here too.
  const { likeCount } = useEngagement(item);
  // Poster tiles carry their own solid card and ink, kept out of the System
  // Light tone pass (dark-surface): a see-through fill toned on a page that
  // stayed dark left near-black words on near-black, only the emoji showing.
  const lightPoster = isLight && !isOsaka;
  const posterBg = isOsaka ? "rgba(17,14,28,0.82)" : lightPoster ? "#F2F2F4" : "#141416";
  const posterLine = isOsaka ? "rgba(255,111,181,0.22)" : lightPoster ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)";
  // A text post whose feed card is a stage, poll, event, link... is drawn as
  // a small copy of that card (GridCardFace). Locked words stay hidden.
  const locked = !!item.isLocked && !item.isUnlocked;
  const card = kind === "text" && !locked ? textCardOf(item as any) : null;
  const probePoll = kind === "text" && !card && !locked && tokenNum > 0;
  const { poll, loading: pollPending } = usePoll(probePoll ? tokenNum : null);
  const rawWords = kind === "article" ? item.title || item.name : item.description || item.name;
  const originalWords = plainText(card ? wordsWithoutLinks(rawWords || "") : rawWords);
  const hasPreview = (!card && !poll?.question) || card?.kind === "quote" || card?.kind === "sharedPost";
  const translatable = kind === "text" && hasPreview && !!originalWords && !item.isLocked && !item.isPPV &&
    (!item.visibility || item.visibility === "public");
  const translationTexts = useMemo(() => {
    const name = (item.name || item.title || "").trim();
    return {
      title: translatable && name.toLowerCase() !== "untitled" ? name : "",
      description: translatable ? item.description || "" : "",
    };
  }, [item.name, item.title, item.description, translatable]);
  const { isTranslated, translatedTexts, isLoading: translating, shouldShow, handleTranslate, handleShowOriginal } =
    usePostTranslation(translationTexts, item.detectedLanguage, isVisible && surfaceActive && !pollPending, true, id);
  const translatedWords = item.description ? translatedTexts.description : translatedTexts.title;
  const words = isTranslated && translatedWords
    ? plainText(card ? wordsWithoutLinks(translatedWords) : translatedWords)
    : originalWords;
  // The owner's text-post backdrop (customs.postBg) on their own words only.
  const ownOrProfileBg = usePostBgFor(item as any);
  const postBg = kind === "text" && !card && !(item as any).isRepost ? ownOrProfileBg : null;
  const ink = postBg ? POST_BG_INK[postBg.tone].ink : lightPoster ? "#17161B" : "#FFFFFF";
  const sub = postBg ? POST_BG_INK[postBg.tone].sub : lightPoster ? "rgba(23,22,27,0.62)" : "rgba(255,255,255,0.6)";
  const holdSample = useMemo(() => plainText(item.description || item.name || item.title) || undefined, [item.description, item.name, item.title]);
  const postBgHold = usePostBgHoldProps(!!ownerHold && kind === "text" && !(item as any).isRepost, holdSample, item as any);
  // Articles: the owner's chosen look (customs.articleTile); holding one of
  // your own opens the picker, like holding a text post opens backdrops.
  const articleLook = useProfileArticleTile();
  const articleSample = useMemo(() => ({
    cover: cover || undefined,
    title: plainText(item.title || item.name || item.description),
    minutes: articleReadMinutes(item.articleBody),
    views: views ? formatCompactNumber(views) : undefined,
  }), [cover, item.title, item.name, item.description, item.articleBody, views]);
  const ownArticle = !!ownerHold && kind === "article" && !(item as any).isRepost;
  const ownText = !!ownerHold && kind === "text" && !(item as any).isRepost;
  const openArticleLook = () => openArticleTilePicker({
    ...articleSample,
    cover: item.articleImageUrl ? buildFeedImageUrls([item.articleImageUrl], 640)[0] : articleSample.cover,
  });
  // With a menu to open, a hold opens the post's full menu and the look
  // picker is one row in it. Without one, the hold opens the picker itself.
  const holdProps = onHold
    ? {
        onLongPress: () => onHold(
          item,
          ownArticle ? { label: t("articleTile.title", "Article tiles"), onPress: openArticleLook }
            : ownText ? { label: t("postBg.title", "Post background"), onPress: () => openPostBgPicker(holdSample, item as any) }
            : undefined,
        ),
      }
    : ownArticle
      ? { onLongPress: openArticleLook }
      : postBgHold;

  const label = (isTranslated ? words : plainText(item.name || item.title || item.description)) || t("profile.post", "Post");
  const palette: GridPalette = {
    ink,
    sub,
    glass: isOsaka ? "rgba(255,111,181,0.14)" : lightPoster ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)",
    line: posterLine,
  };
  // A link whose picture fills the tile: the grip sits on that picture.
  const [pictured, setPictured] = useState(false);
  // A plain text post with no chosen backdrop sits on Soft Light.
  const softLight = kind === "text" && !card && !postBg;
  const posterInner = (format: FormatKind = "text") => (
    <View style={styles.textInner}>
      {pinChip ? <View style={styles.inlineChip}>{pinChip}</View> : softLight ? <View style={styles.softGap} /> : <Text style={[styles.quote, { color: ink }]}>{"“"}</Text>}
      {softLight && <Text pointerEvents="none" style={[styles.softQuote, { color: ink }]}>{"“"}</Text>}
      <Text numberOfLines={5} style={[styles.words, { color: ink }]}>{words}</Text>
      <View style={styles.stats}>
        <View style={styles.stat}><Icon name="MessageSquare" size={10} color={sub} /><Text style={[styles.meta, { color: sub }]}>{formatCompactNumber(item.commentCount ?? 0)}</Text></View>
        <View style={styles.stat}><PostLikeIcon size={10} color={sub} /><Text style={[styles.meta, { color: sub }]}>{formatCompactNumber(likeCount)}</Text></View>
      </View>
      <FormatMark kind={format} poster={palette} />
    </View>
  );
  const body = (
    <View className="dark-surface" style={[styles.fill, postBg ? null : { backgroundColor: posterBg, borderColor: posterLine, borderWidth: StyleSheet.hairlineWidth }]}>
      {postBg && <PostBgLayer bg={postBg} seed={id} />}
      {softLight && <SoftLightLayer theme={theme} light={lightPoster} seed={id} />}
      {kind === "article" ? (
        <>
          <ArticleTileFace look={articleLook} {...articleSample} />
          <FormatMark kind="article" />
        </>
      ) : card ? (
        <GridCardFace card={card} tokenId={tokenNum} item={item} words={words} chip={pinChip ?? undefined} palette={palette} hasGrip={!!frame.gripLabel} onPicture={setPictured} fallback={posterInner(card.kind)} />
      ) : poll ? (
        <GridPollFace poll={poll} words={words} chip={pinChip ?? undefined} palette={palette} />
      ) : (
        posterInner()
      )}
      {kind === "article" && pinChip}
    </View>
  );
  return (
    <TileFrame {...frame} label={label} body={body} light={lightPoster && !postBg && !pictured} onLongPress={holdProps.onLongPress}>
      {frame.onPress !== noPress && translatable && shouldShow && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={translating ? t("common.translating") : isTranslated ? t("common.showOriginal") : t("common.translate")}
          accessibilityState={{ busy: translating, disabled: translating }}
          disabled={translating}
          onPress={isTranslated ? handleShowOriginal : handleTranslate}
          style={[styles.translate, { backgroundColor: palette.glass }]}
        >
          {translating
            ? <ActivityIndicator size="small" color={ink} />
            : <Icon name={isTranslated ? "RotateCcw" : "Languages"} size={15} color={ink} />}
        </Pressable>
      )}
    </TileFrame>
  );
}

function TileFrame({ item, kind, images, index, onPress, gripLabel, light = false, onLongPress, label, body, children }: FrameProps & {
  light?: boolean;
  onLongPress?: () => void;
  label: string;
  body: React.ReactNode;
  children?: React.ReactNode;
}) {
  const cellRef = useRef<View>(null);
  const ghost = useCallback(() => <MemoTile item={item} onPress={noPress} />, [item]);
  return (
    // The size lives on a plain View and the Pressable gets a plain style
    // object. System Light's tone pass re-creates a style *function*, and
    // NativeWind drops a style function on a native Pressable, so the 3:4
    // size went with it: picture tiles (all absolute layers) came out 0 tall
    // and only text tiles showed on a light-theme profile.
    <View ref={cellRef} collapsable={false} style={styles.cell}>
      <Pressable
        onPress={() => onPress(item, kind, images)}
        onLongPress={onLongPress}
        delayLongPress={450}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.press}
      >
        {({ pressed }) => <View style={[styles.press, pressed && styles.pressed]}>{body}</View>}
      </Pressable>
      {children}
      {gripLabel && (
        <GridGrip
          index={index as number}
          cellRef={cellRef}
          ghost={ghost}
          light={light}
          label={gripLabel}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Width, not flex: inside a FlashList column the cell has no set height,
  // so flex:1 sized it by its content and a picture tile (all absolute
  // children) came out 0 tall on phones.
  cell: { width: "100%", aspectRatio: 3 / 4, padding: 1 },
  press: { flex: 1 },
  pressed: { transform: [{ scale: 0.97 }] },
  translate: { position: "absolute", top: 3, right: 26, zIndex: 3, width: 26, height: 26, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  fill: { flex: 1, borderRadius: 3, overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center" },
  shade: { backgroundColor: "rgba(0,0,0,0.16)" },
  chip: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  liveChip: { backgroundColor: "rgba(0,0,0,0.8)" },
  inlineChip: { height: 18 },
  chipText: { fontSize: 9.5, fontWeight: "800" },
  liveRing: { borderWidth: 1.5, borderColor: LIVE_RED, borderRadius: 3 },
  dur: { position: "absolute", left: 6, bottom: 6, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.5)" },
  durText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
  views: { position: "absolute", right: 7, bottom: 6, color: "#FFFFFF", fontSize: 10, fontWeight: "700", textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 2 },
  viewsGrip: { right: GRIP_ROOM, bottom: 9 },
  audioTitleGrip: { right: GRIP_ROOM },
  textInner: { flex: 1, paddingHorizontal: 8, paddingTop: 9, paddingBottom: 8, gap: 4 },
  quote: { fontSize: 26, lineHeight: 22, height: 14, fontWeight: "800", opacity: 0.3 },
  softGap: { height: 14 },
  softQuote: { position: "absolute", right: 4, bottom: -22, fontSize: 84, lineHeight: 90, fontWeight: "800", opacity: 0.09 },
  words: { fontSize: 12.5, lineHeight: 15.5, fontWeight: "700", paddingRight: 8 },
  stats: { marginTop: "auto", flexDirection: "row", gap: 8 },
  stat: { flexDirection: "row", alignItems: "center", gap: 3 },
  meta: { fontSize: 10, fontWeight: "600" },
  audioBg: { backgroundColor: "#111111" },
  audioDim: { backgroundColor: "rgba(0,0,0,0.42)" },
  vinylWrap: { position: "absolute", top: "12%", left: 0, right: 0, alignItems: "center" },
  vinyl: { width: "68%", aspectRatio: 1, borderRadius: 999, backgroundColor: "#0B0B0B", alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)" },
  groove: { position: "absolute", aspectRatio: 1, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.09)" },
  vinylLabel: { width: "40%", aspectRatio: 1, borderRadius: 999, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#1C1C1F" },
  vinylHole: { width: "16%", aspectRatio: 1, borderRadius: 999, backgroundColor: "#000000" },
  audioFacts: { position: "absolute", left: 7, right: 7, bottom: 20, color: "rgba(255,255,255,0.72)", fontSize: 9.5, fontWeight: "600" },
  audioTitle: { position: "absolute", left: 7, right: 7, bottom: 6, color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
});

const MemoTile = memo(ProfileGridTile);

export default MemoTile;
