import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { useSilenceOnRelease } from "../../hooks/useSilenceOnRelease";
import { View, Text, Pressable, StyleSheet, PixelRatio, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import SmartImage from "../common/SmartImage";
import MatureTileCover, { useMatureCovered } from "./MatureTileCover";
import { VideoView, useVideoPlayer } from "expo-video";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import { GRID_PREVIEW_BUFFER_OPTIONS } from "../../libs/videoBuffering";
import Icon from "../ui/Icon";
import { PostLikeIcon } from "../ui/PostLikeIcon";
import { getShortsThumbnailUrl, getAvatarUrl, buildCdnPath, buildFeedImageUrls, getBadgeUrlFor } from "../../libs/misc";
import { markHlsFailed } from "../../libs/hls-fallback";
import { usePlaybackUrl } from "../../hooks/usePlaybackUrl";
import Avatar from "../common/Avatar";
import { formatCompactNumber } from "../../libs/numbers.util";
import { cdnImage, isMediaCdnReachable, probeMediaCdn } from "../../libs/cdnImage";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { resolveViewCount } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import { skeletonFill } from "../../libs/skeleton-fill";
import { useSettledAutoplay } from "../../hooks/useSettledAutoplay";
import { isLowEndDevice, maxImageDensity } from "../../libs/deviceTier";
import NameBadge from "../common/NameBadge";
import { knownVideoAspect } from "../../hooks/useMediaAspect";
import { storedVideoAspect, storedVideoSizeShown } from "../../libs/video-aspect";
import { videoNeedsAccess } from "../../libs/video-access";
import { measureCardPicture, type OpenFrom } from "../../libs/videoOpening";

// Old and low-memory phones show the poster only: a looping preview per grid
// cell is an ExoPlayer plus a decoder the phone cannot spare while scrolling.
const LOW_END = isLowEndDevice();

const GRID_GAP = 4;
const GRID_PADDING = 16;

/**
 * Card size from the live window width, so split-screen and unfolding re-flow
 * the grid instead of keeping the width the app started with.
 */
const useShortsCardSize = () => {
  const { width: screenWidth } = useUprightWindow();
  const width = (screenWidth - GRID_PADDING - GRID_GAP) / 2;
  return { width, height: width * (16 / 9) };
};
const AUTOPLAY_DELAY = 250;

/**
 * Width to fetch a grid poster at, in points. Capped at 2x pixels: a 3x phone
 * otherwise fetches a 640px-wide poster per tile, and every new tile's bitmap
 * is copied to the GPU on the frame it scrolls in. Traced on a Galaxy S24+,
 * those copies were 171 of the 191 slow frames scrolling Shorts. A 2x poster
 * is roughly half the bytes and still sharp at tile size.
 */
export function gridPosterWidth(cardWidth: number): number {
  return cardWidth * Math.min(1, maxImageDensity() / PixelRatio.get());
}

/** The poster a grid tile shows; also used to fetch posters ahead of the scroll. */
export function shortsPosterUri(item: UnifiedFeedItem, cardWidth: number): string {
  const tokenId = item.tokenId ?? item.id;
  const widthPt = gridPosterWidth(cardWidth);
  // Photo files live under feed-images/{filename}; the API path 403s.
  if (item.postType === "feed-images") return buildFeedImageUrls(item.imageUrls?.length ? item.imageUrls : [item.imageUrl || ""], widthPt)[0] || "";
  const raw = item.imageUrls?.[0] || item.imageUrl || item.thumbnailUrl;
  return (
    (raw ? cdnImage(raw.startsWith("http") ? raw : buildCdnPath(raw), { width: widthPt }) : undefined) ||
    getShortsThumbnailUrl(tokenId, widthPt) ||
    ""
  );
}

interface ShortsGridCardProps {
  item: UnifiedFeedItem;
  index: number;
  isVisible?: boolean;
  /** `from`: the tile's own picture and place, for the viewer to grow out of. */
  onPress: (index: number, from?: OpenFrom) => void;
  /** Called when the card has no loadable media (broken/missing upload) so the grid can drop it. */
  onUnavailable?: (key: string) => void;
  /** Fixed card width (a carousel tile); defaults to the two-column grid size. */
  width?: number;
  /**
   * Brick-row tiles (Shorts tab): the tile's exact size. A wide video gets a
   * duration chip, its creator and, across the full width, its title.
   */
  frame?: { width: number; height: number; wide?: boolean; hero?: boolean; still?: boolean };
}

/**
 * The autoplaying preview for one visible cell. Mounted only while the cell is
 * in view, so off-screen cells hold no native player at all; unmounting
 * releases the player, which is what used to be done by hand on visibility.
 */
const CellPreview: React.FC<{ previewUrl: string }> = ({ previewUrl }) => {
  const [hasStarted, setHasStarted] = useState(false);
  const [isReady, setIsReady] = useState(false);
  // Android can hand the VideoView a surface still holding a frame from another
  // cell's video; stay transparent until THIS source draws its first frame.
  const [firstFrameRendered, setFirstFrameRendered] = useState(false);
  const autoplayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlayingRef = useRef(false);

  const player = useVideoPlayer(previewUrl, (p) => {
    shareAudioWhenSilent(p);
    p.loop = true;
    p.muted = true;
    p.bufferOptions = GRID_PREVIEW_BUFFER_OPTIONS;
  });
  useSilenceOnRelease(player);

  useEffect(() => {
    // New player instance = new source; the previous first frame no longer counts.
    setFirstFrameRendered(false);
    if (!player) return;
    const subs: Array<{ remove: () => void }> = [];
    try {
      subs.push(
        player.addListener("statusChange", ({ status }) => {
          if (status === "readyToPlay") setIsReady(true);
          // A ladder that will not load is retired; the cell remounts on the MP4.
          if (status === "error") markHlsFailed(previewUrl);
        }),
      );
      subs.push(
        player.addListener("playingChange", ({ isPlaying: playing }) => {
          isPlayingRef.current = playing;
        }),
      );
    } catch {}
    return () => { subs.forEach((s) => { try { s.remove(); } catch {} }); };
  }, [player, previewUrl]);

  useEffect(() => {
    if (!player || hasStarted) return;
    autoplayTimerRef.current = setTimeout(() => {
      // The cell may have been recycled/removed since this was scheduled, which
      // releases the native player — guard so a released VideoPlayer access
      // ("shared object already released") can't crash the JS thread.
      if (!isPlayingRef.current && player) {
        try {
          player.muted = true;
          player.play();
          isPlayingRef.current = true;
          setHasStarted(true);
        } catch {}
      }
    }, AUTOPLAY_DELAY);
    return () => { if (autoplayTimerRef.current) { clearTimeout(autoplayTimerRef.current); autoplayTimerRef.current = null; } };
  }, [player, hasStarted]);

  useEffect(() => {
    return () => {
      if (autoplayTimerRef.current) clearTimeout(autoplayTimerRef.current);
      try { player?.pause(); } catch {}
      // Stop expo-video's native time-update clock before release (Android
      // never zeroes it on close).
      try { player.timeUpdateEventInterval = 0; } catch {}
    };
  }, [player]);

  const showVideo = hasStarted && isReady && firstFrameRendered;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <VideoView
        player={player}
        style={[StyleSheet.absoluteFill, { opacity: showVideo ? 1 : 0 }]}
        contentFit="cover"
        nativeControls={false}
        allowsVideoFrameAnalysis={false}
        onFirstFrameRender={() => setFirstFrameRendered(true)}
        // TextureView instead of Android's default SurfaceView so the video
        // renders in the view hierarchy and can't punch through / overlap
        // other grid cells while scrolling.
        surfaceType="textureView"
      />
    </View>
  );
};

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const rest = String(sec % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

const ShortsGridCardComponent: React.FC<ShortsGridCardProps> = ({ item, index, isVisible = false, onPress, onUnavailable, width, frame }) => {
  const tokenId = item.tokenId ?? item.id;
  const mediaKey = String(tokenId);
  const look = useAppTheme();
  const { isMinimal, theme, skin } = look;
  const immersive = theme === "immersive" && !skin;
  const label = immersive && styles.mediaLabel;
  const gridSize = useShortsCardSize();
  const CARD_WIDTH = frame?.width ?? width ?? gridSize.width;
  const CARD_HEIGHT = frame?.height ?? (width ? width * (16 / 9) : gridSize.height);
  const wide = !!frame?.wide;

  // Sized to the card rather than fetched at full resolution: this is a
  // poster behind an autoplaying video, and the video is worth the bytes.
  const thumbnailUri = useMemo(
    () => shortsPosterUri(item, CARD_WIDTH),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item.postType, item.imageUrls, item.imageUrl, item.thumbnailUrl, tokenId, CARD_WIDTH],
  );

  const avatarUri = useMemo(
    () => getAvatarUrl(item.minterUser?.avatarImageUrl || item.minterAvatarUrl),
    [item.minterUser?.avatarImageUrl, item.minterAvatarUrl],
  );

  // Autoplay (only the one cell the grid picks) the full video like web (ShortsFeed → AutoplayVideo uses videos/{id}.mp4).
  // Only use item.previewUrl if the API actually returns one; the derived
  // previews/{id}.mp4 path does NOT exist on the CDN, so never fall back to it.
  // Otherwise the post's own playback source, the HLS ladder when it has one.
  // Never resolveCdn: that is the image transform, which cannot serve a video.
  const playbackUrl = usePlaybackUrl({ tokenId, hlsUrl: item.hlsUrl });
  const previewUrl = useMemo(() => {
    if (item.postType === "feed-images") return undefined;
    const clip = item.previewUrl;
    if (clip) return clip.startsWith("http") ? clip : buildCdnPath(clip);
    return playbackUrl;
  }, [item.postType, item.previewUrl, playbackUrl]);
  const previewSettled = useSettledAutoplay(isVisible, previewUrl, 400, Platform.OS === "android");

  const covered = useMatureCovered(item.contentRating);

  const username = item.minterUser?.username || item.minterUsername || "";
  const displayName = item.minterUser?.displayName || item.minterDisplayName || username;
  const badgeImage = item.minterUser?.hideBadgeAndBalance ? null : getBadgeUrlFor(item.minterUser || item);
  // Signed-out viewers are already folded into totalViews by the API.
  const views = resolveViewCount(item);
  const likes = (item as any).totalVotes?.for || item.likes || 0;

  // The thumbnail is the always-visible base layer; without one the cell is a
  // grey box, so the grid removes it. A picture that failed only counts when
  // the picture server itself answers: on a bad connection every poster fails,
  // and the whole wall used to leave under "No shorts found".
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    if (!thumbnailUri) setThumbFailed(true);
  }, [thumbnailUri]);

  useEffect(() => {
    if (!thumbFailed || !onUnavailable) return;
    if (!thumbnailUri) {
      onUnavailable(mediaKey);
      return;
    }
    let live = true;
    void probeMediaCdn().then(() => { if (live && isMediaCdnReachable()) onUnavailable(mediaKey); });
    return () => { live = false; };
  }, [thumbFailed, thumbnailUri, mediaKey, onUnavailable]);
  const cardRef = useRef<View>(null);
  const posterAspect = useRef<number | null>(null);
  const handlePress = useCallback(() => {
    // Photos, locked clips and anything behind a warning open their own way.
    const plain = item.postType !== "feed-images" && !covered && !videoNeedsAccess(item) && !String((item as any).spoilerText ?? "").trim();
    const stored = storedVideoSizeShown(item.videoInfo) ? storedVideoAspect(item.videoInfo) : undefined;
    const aspect = plain ? knownVideoAspect(tokenId) ?? stored ?? posterAspect.current : null;
    measureCardPicture(
      { frame: cardRef.current, radius: TILE_RADIUS, bottom: 0, cover: { aspect, fit: "cover" } },
      (from) => onPress(index, from && { ...from, picture: thumbnailUri }),
    );
  }, [onPress, index, item, covered, tokenId, thumbnailUri]);

  // The grid takes a broken tile out itself, and until it does the tile keeps its place.
  if (thumbFailed && !onUnavailable) return null;

  return (
    // Minimal: the cell behind a loading poster is black, not a grey box.
    // Brick tiles: no fill of their own. Any fill behind the picture's rounded
    // corners shows as a thin rim, so the loading tile below stops a point
    // short of the edge.
    <Pressable ref={cardRef} collapsable={false} onPress={handlePress} style={[styles.card, { width: CARD_WIDTH, height: CARD_HEIGHT }, !frame && styles.tall, isMinimal && styles.minimalCard, frame && styles.brickCard]}>
      {/* While the poster loads the tile is a block in the theme's own colour,
          so the tab opens as a grid of tiles and not as names floating on an
          empty page. A dark block on a light page or on glass read as broken. */}
      {frame && !covered ? (
        <View
          testID="shorts-tile-wait"
          style={[
            styles.loadingTile,
            isMinimal && styles.loadingTileMinimal,
            skin?.card ? { backgroundColor: skin.card.backgroundColor } : look.isLight ? { backgroundColor: skeletonFill(look) } : null,
          ]}
          pointerEvents="none"
        />
      ) : null}
      {/* Thumbnail base layer — always rendered. SmartImage so a resize that
          stalls or times out falls back to the original poster; with a bare
          Image that timeout counted as broken media and dropped the video
          from the grid. onError now means the original failed too. */}
      {covered ? <MatureTileCover /> : <SmartImage
        source={thumbnailUri}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        recyclingKey={`short-grid-${tokenId}`}
        cachePolicy="memory-disk"
        transition={Platform.OS === "android" ? 0 : 150}
        onLoad={({ source }) => { posterAspect.current = source.width && source.height ? source.width / source.height : null; }}
        onError={() => setThumbFailed(true)}
      />}

      {/* Video preview layer — only the cell the grid picked mounts a player.
          expo-video builds a native ExoPlayer in the constructor whether or not
          a source is attached, so a player per mounted cell (20+ in this grid)
          was a player object graph per cell regardless of the null source. */}
      {!covered && previewSettled && previewUrl && !LOW_END && !frame?.still && <CellPreview previewUrl={previewUrl} />}


      {/* Shade under the words only: the picture keeps its own colours, so it does not brighten when it opens. */}
      {width != null && <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.6)", "rgba(0,0,0,0)"]} style={styles.topShade} />}
      <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.75)"]} style={styles.bottomShade} />

      {width != null && (
        <View style={styles.topInfo} pointerEvents="none">
          <Avatar uri={avatarUri} size={20} name={displayName} />
          <Text style={[styles.username, label, { flexShrink: 1 }]} numberOfLines={1}>{displayName}</Text>
          <NameBadge address={item.minterUser?.address || item.minter} badge={badgeImage} size={10} lineHeight={11} rowGap={4} />
        </View>
      )}

      {wide ? (
        <>
          <View style={[styles.bottomInfo, { right: immersive ? 68 : 48 }]} pointerEvents="none">
            {frame?.hero && !!item.name && (
              <Text style={[styles.wideTitle, immersive && { fontSize: 14, lineHeight: 18 }]} numberOfLines={1}>{item.name}</Text>
            )}
            {/* The creator, as on the tall tiles beside it. */}
            <View style={styles.metadataRow}>
              <Avatar uri={avatarUri} size={24} radius={5} name={displayName} />
              <View style={styles.creatorInfo}>
                {!!username && <Text style={[styles.username, label]} numberOfLines={1}>@{username}</Text>}
                <View style={styles.stat}>
                  <Icon name="Eye" size={immersive ? 11 : 9} strokeWidth={1.6} color="#EDEDED" />
                  <Text style={[styles.statText, label]} numberOfLines={1}>{formatCompactNumber(views)}</Text>
                </View>
              </View>
            </View>
          </View>
          {(item.videoDuration ?? 0) > 0 && (
            <View style={styles.durationChip} pointerEvents="none">
              <Text style={[styles.durationText, label]}>{formatDuration(item.videoDuration ?? 0)}</Text>
            </View>
          )}
        </>
      ) : (
      <View style={styles.bottomInfo} pointerEvents="none">
        <View style={styles.metadataRow}>
          {width == null && (
          <Avatar uri={avatarUri} size={24} radius={5} name={displayName} />
          )}
          <View style={styles.creatorInfo}>
            {width == null && <Text style={[styles.username, label]} numberOfLines={1}>@{username}</Text>}
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Icon name="Eye" size={immersive ? 11 : 9} strokeWidth={1.6} color="#EDEDED" />
                <Text style={[styles.statText, label]}>{formatCompactNumber(views)}</Text>
              </View>
              <View style={styles.stat}>
                <PostLikeIcon size={immersive ? 11 : 9} strokeWidth={1.6} color="#EDEDED" />
                <Text style={[styles.statText, label]}>{formatCompactNumber(likes)}</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
      )}
    </Pressable>
  );
};

const ShortsGridCard = memo(ShortsGridCardComponent, (prev, next) =>
  prev.onPress === next.onPress &&
  prev.onUnavailable === next.onUnavailable &&
  prev.item === next.item &&
  prev.item.tokenId === next.item.tokenId &&
  prev.item.likes === next.item.likes &&
  // Compare the same number the card renders. Comparing the raw `views` half
  // meant a card whose totalViews moved (an anon or badge-weighted view) never
  // re-rendered, so the grid held a stale count until something else changed.
  resolveViewCount(prev.item) === resolveViewCount(next.item) &&
  prev.index === next.index &&
  prev.width === next.width &&
  prev.frame?.width === next.frame?.width &&
  prev.frame?.height === next.frame?.height &&
  prev.frame?.wide === next.frame?.wide &&
  prev.frame?.hero === next.frame?.hero &&
  prev.frame?.still === next.frame?.still &&
  prev.isVisible === next.isVisible,
);

export default ShortsGridCard;
export { useShortsCardSize, GRID_GAP };

const TILE_RADIUS = 12;
const styles = StyleSheet.create({
  card: {
    borderRadius: TILE_RADIUS,
    overflow: "hidden",
    backgroundColor: "#1A1A1A",
  },
  // Only a plain grid card is held to 9:16. A brick-row frame sets both sides,
  // and the ratio used to win over its width: full-width wide videos drew as a
  // narrow tile with blank space beside it.
  tall: { aspectRatio: 9 / 16 },
  minimalCard: { backgroundColor: "#000" },
  brickCard: { backgroundColor: "transparent" },
  loadingTile: { position: "absolute", top: 1, left: 1, right: 1, bottom: 1, borderRadius: 11, backgroundColor: "hsla(240, 4%, 14%, 1)" },
  loadingTileMinimal: { backgroundColor: "hsla(0, 0%, 6%, 1)" },
  topShade: { position: "absolute", top: 0, left: 0, right: 0, height: 64 },
  bottomShade: { position: "absolute", bottom: 0, left: 0, right: 0, height: "45%" },
  bottomInfo: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 8,
    paddingBottom: 6,
    paddingTop: 20,
  },
  topInfo: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    columnGap: 4,
    padding: 3,
  },
  metadataRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    columnGap: 4,
  },
  creatorInfo: {
    flex: 1,
    minWidth: 0,
    minHeight: 24,
    justifyContent: "space-between",
    rowGap: 4,
  },
  mediaLabel: { fontSize: 12, lineHeight: 15, textShadowColor: "#000", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  username: {
    color: "#FFFFFF",
    fontSize: 10,
    lineHeight: 11,
    fontWeight: "500",
    letterSpacing: -0.1,
    includeFontPadding: false,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 10,
    rowGap: 2,
  },
  stat: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 2,
  },
  wideTitle: {
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "600",
    marginBottom: 2,
    includeFontPadding: false,
  },
  durationChip: {
    position: "absolute",
    right: 6,
    bottom: 6,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  durationText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  statText: {
    color: "#EDEDED",
    fontSize: 9,
    lineHeight: 10,
    includeFontPadding: false,
  },
});
