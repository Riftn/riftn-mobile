import { TokenWord } from "../common/TokenAmount";
import { ppvTokenLabel } from '../../libs/token-label';
import { LiveDot } from "../common/LiveDot";
import { isStreamLive } from "../../libs/live-status";
import { extractReplayUrl } from "../../libs/live-replay";
import { compactCoverSize, replayDisplayAspect } from "../../libs/video-display-aspect";
import { knownVideoAspect, rememberVideoAspect, useMediaAspect } from "../../hooks/useMediaAspect";
import { useCommentCount } from '../../libs/comment-count-store';
import { useTranslation as _useCopy } from 'react-i18next';
import BadgeArtwork from "../common/BadgeArtwork";
import { isHoldGated, isSubscriberGated } from "../../libs/content-gate";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import React, { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import SmartImage from "../common/SmartImage";
import Ionicons from "@expo/vector-icons/Ionicons";
import StatusBadge from "./StatusBadge";
import env from "../../config/env"; // kept if needed for other props
import VideoPreview from "./VideoPreview";
import { formatDistance } from "date-fns";
import { secondsToHMMSS } from "../../libs/date.util";
import { getAvatarUrl, resolveThumbnail, DEFAULT_BANNER_SENTINEL, getImageUrl, getBadgeUrlFor, getPlaybackUrl } from "../../libs/misc";
import { useHlsFallback } from "../../libs/hls-fallback";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useUser } from "../../context/AuthContext";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import { canOpenPostVideoViewer, postVideoViewerParams } from '../../navigation/postVideoViewerParams';
import { noteProfileFeedOpen, useProfileFeedSource } from '../../libs/profileFeedOrigin';
import { useWarmVideoViewer } from '../../navigation/useWarmVideoViewer';
import { preparePostMediaNavigation } from '../../libs/post-media-session';
import { useStreamAccessInfo } from "../../libs/validators.util";
import { resolveViewCount } from "../../libs/numbers.util";
import { getBadgeHoverOpticalStyle as getBadgeOpticalStyle } from "../../libs/misc";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_INSET, minimalRow } from "../../theme/minimal";

import { formatCount } from '../../libs/format-count';
import { LinearGradient } from "expo-linear-gradient";

const tallStyles = StyleSheet.create({
  tile: { width: "100%", aspectRatio: 9 / 16, borderRadius: 14, overflow: "hidden", backgroundColor: "hsla(240,6%,14%,1)" },
  shadeTop: { position: "absolute", left: 0, right: 0, top: 0, height: 56 },
  shadeBottom: { position: "absolute", left: 0, right: 0, bottom: 0, height: 72 },
  foot: { position: "absolute", left: 10, right: 10, bottom: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  views: { flexDirection: "row", alignItems: "center", gap: 4 },
  mark: { color: "hsla(0,0%,100%,1)", fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"], textShadowColor: "hsla(0,0%,0%,0.45)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  menu: { position: "absolute", top: 10, right: 8, width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  tileThree: { borderRadius: 10 },
  footThree: { left: 7, right: 7, bottom: 7 },
  markThree: { fontSize: 12 },
  menuThree: { top: 4, right: 2 },
});
/** Maximum edge of a compact thumbnail, in points. */
const COMPACT_THUMB_PT = 150;

/** A tall tile is about half the screen wide; ask for a sharp picture at that size. */
const TALL_THUMB_PT = 220;

interface CompactVideoCardProps {
  nft: any;
  visibleLiveRow?: boolean;
  grid?: boolean;
  /**
   * Profile Videos gallery: tall 9:16 tiles, two across, views bottom-left,
   * length bottom-right and a ⋮ top-right that calls `onMenu`.
   */
  tall?: boolean;
  /** Tall tiles per row: 3 on phones, 2 on tablets. */
  tallColumns?: 2 | 3;
  onMenu?: (nft: any) => void;
  enablePreview?: boolean;
  showCreator?: boolean;
  onBeforeNavigate?: () => void;
}

const CompactVideoCardComponent: React.FC<CompactVideoCardProps> = ({
  nft,
  visibleLiveRow,
  grid = false,
  tall = false,
  tallColumns = 2,
  onMenu,
  enablePreview,
  showCreator = true,
  onBeforeNavigate,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const streamInfo = nft.streamInfo || (nft as any).stream?.streamInfo;
  const tokenId = nft.tokenId || (nft as any).stream?.tokenId;
  // The HLS ladder when the post has one; VideoPreview retires it for the MP4
  // if it will not play.
  const playbackUrl = useHlsFallback(() => getPlaybackUrl({ tokenId, hlsUrl: nft.hlsUrl }));
  const stream = nft.stream ?? nft;
  const status: string | undefined = stream.status;
  const isBroadcastActive = isStreamLive(stream, !!streamInfo?.isLive) && status?.toUpperCase() !== "PAUSED";
  const isLive = !!(nft as any).streamKey || !!streamInfo?.isLive;
  const duration = nft.videoDuration
    ? secondsToHMMSS(nft.videoDuration)
    : undefined;
  const rawThumb =
    (nft as any).thumbnail ||
    (nft as any).stream?.thumbnail ||
    nft.thumbnailUrl ||
    nft.imageUrl ||
    "";
  // Sized to the 150pt box it renders into. This asked for 640 before, and
  // because getImageUrl discarded the size it was served the full-resolution
  // original either way.
  const thumbPt = tall ? TALL_THUMB_PT : COMPACT_THUMB_PT;
  const thumbUrl = isLive
    ? resolveThumbnail(nft as any, thumbPt)
    : getImageUrl(rawThumb, thumbPt);
  // A live row usually has no cover at all, and resolveThumbnail answers that
  // with the "default-banner" sentinel rather than an empty string. Kept as a
  // thumbnail it becomes an <Image> with no URL scheme — nothing painted, and
  // the placeholder below skipped because a thumbnail appeared to exist.
  const thumbnail =
    thumbUrl && thumbUrl.length > 0 && thumbUrl !== DEFAULT_BANNER_SENTINEL
      ? thumbUrl
      : "";
  const title =
    (nft as any).name ||
    (nft as any).title ||
    (nft as any).stream?.title ||
    "";
  const creator =
    (nft as any).minterDisplayName ||
    (nft as any).minterUsername ||
    (nft as any).mintername ||
    (nft as any).minter ||
    (nft as any).owner ||
    (nft as any).account?.displayName ||
    (nft as any).account?.username ||
    (nft as any).account?.address ||
    (nft as any).minterUser?.displayName ||
    (nft as any).minterUser?.username ||
    "";
  const username =
    (nft as any).minterUsername ||
    (nft as any).account?.username ||
    (nft as any).mintername ||
    (nft as any).minterUser?.username ||
    undefined;
  const address =
    (nft as any).account?.address ||
    (nft as any).minter ||
    (nft as any).owner ||
    (nft as any).minterUser?.address ||
    undefined;
  const rawAvatar =
    (nft as any).minterAvatarUrl ||
    (nft as any).minterUser?.avatarImageUrl ||
    (nft as any).account?.avatarImageUrl ||
    "";
  const avatarUrl = rawAvatar ? getAvatarUrl(rawAvatar) : undefined;
  const likes =
    (nft as any).totalVotes?.for ||
    (nft as any).stream?.likes ||
    (nft as any).likes ||
    0;
  // Signed-out and badge-weighted viewers are already folded into totalViews by
  // the API — see resolveViewCount. A live post's stream fields are an audience
  // figure, not a view count, so they are not a fallback for one: peakViewers
  // is a high-water mark and the stream's totalViews counts reconnects.
  const views = resolveViewCount(nft);
  const commentCount = useCommentCount(tokenId, (nft as any).commentCount ?? 0);
  const createdAt =
    nft.createdAt || (nft as any).stream?.createdAt || new Date().toISOString();
  const isPayPerView = streamInfo?.isPayPerView;
  const payPerViewAmount = streamInfo?.payPerViewAmount;
  const payPerViewTokenSymbol = streamInfo?.payPerViewTokenSymbol;
  const isLocked = isHoldGated(streamInfo?.isLockContent, streamInfo?.lockContentAmount);
  const isSubGated = isSubscriberGated((nft as any).plansDetails, (nft as any).isOwner === true);
  const lockContentAmount = streamInfo?.lockContentAmount;
  const lockContentTokenSymbol = streamInfo?.lockContentTokenSymbol;
  const isBounty = !!(streamInfo?.isAddBounty || nft.is_w2e);
  const bountyAmount = streamInfo?.addBountyAmount;
  const bountyTokenSymbol = streamInfo?.addBountyTokenSymbol;
  const badgeImage = getBadgeUrlFor((nft as any).minterUser || nft);
  const { showUserProfile, hideUserProfile } = useUserProfileSheet();
  const user = useUser();
  const navigation = useNavigation<any>();
  const profileFeed = useProfileFeedSource();
  const { isMinimal } = useAppTheme();
  // Minimal: metadata chips read as plain muted text, not filled pills.
  const chipClass = isMinimal ? "" : "bg-theme-neutrals-700 px-1.5 py-0.5 rounded";
  const chipTextClass = isMinimal
    ? "text-theme-neutrals-400 text-[9px] font-bold"
    : "text-theme-neutrals-200 text-[9px] font-bold";
  const pillClass = isMinimal
    ? "flex-row items-center"
    : "flex-row items-center bg-theme-neutrals-700 rounded-full px-2 py-0.5";
  const pillTextClass = isMinimal
    ? "ml-1 text-[9px] text-theme-neutrals-400"
    : "ml-1 text-[9px] text-theme-neutrals-200";
  const handlePressCreator = useCallback(() => {
    const id = username || creator || address;
    if (!id) return;
    showUserProfile(id);
  }, [username, creator, address, showUserProfile]);
  const handlePressAvatar = handlePressCreator;
  let relativeTime = createdAt as string;
  // Only the row layout prints the age; the tall and grid tiles skip the
  // date-fns work, which otherwise runs for every tile on every render.
  if (!tall && !grid) {
    try {
      const dateObj = new Date(createdAt);
      if (!isNaN(dateObj.getTime())) {
        relativeTime = formatDistance(dateObj, new Date(), { addSuffix: true });
      }
    } catch {}
  }

  const hasThumbnail =
    typeof thumbnail === "string" && thumbnail.trim().length > 0;
  const accessInfo = useStreamAccessInfo(nft);
  const liveRow = visibleLiveRow !== undefined;
  const replay = liveRow && !isStreamLive(stream) ? extractReplayUrl(stream) : undefined;
  const [measured, setMeasured] = React.useState<{ url: string; ratio: number }>();
  const known = replay && measured?.url === replay ? measured.ratio : knownVideoAspect(replay);
  const posterAspect = useMediaAspect(visibleLiveRow && !known ? thumbnail : undefined, replay ?? thumbnail);
  const gate = accessInfo?.streamStatus;
  const canMeasure = visibleLiveRow && !known && hasThumbnail && gate &&
    !gate.isLockedWithPPV && !gate.isLockedWithLockContent && !gate.isLockedWithSubscription;
  React.useEffect(() => {
    if (!replay || !canMeasure) return;
    let active = true;
    // Skip rows passing through a fling and share the feed player's header probe.
    const timer = setTimeout(() => {
      void replayDisplayAspect(replay).then(ratio => {
        if (!active || ratio == null) return;
        rememberVideoAspect(replay, ratio);
        setMeasured({ url: replay, ratio });
      });
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [replay, canMeasure]);
  const coverSize = compactCoverSize(liveRow ? known ?? posterAspect : 16 / 9, COMPACT_THUMB_PT);
  useWarmVideoViewer(!isLive && canOpenPostVideoViewer(nft));
  const handlePressVideo = useCallback(() => {
    if (tokenId == null) return;
    onBeforeNavigate?.();
    hideUserProfile();
    if (!isLive && canOpenPostVideoViewer(nft)) {
      preparePostMediaNavigation(playbackUrl);
      navigation.navigate(ScreenNames.ShortsViewer, postVideoViewerParams(nft, tokenId, thumbnail, noteProfileFeedOpen(profileFeed, tokenId)));
      return;
    }
    // This card can be rendered inside the native profile sheet. Let that
    // dialog close before starting the next screen transition on Android.
    requestAnimationFrame(() => {
      if (isLive) {
        navigation.navigate(ScreenNames.LiveViewer, {
          isLive,
          nft,
          accessInfo,
          streamId: (nft as any)?.stream?._id || (nft as any)?.stream?.id || nft?._id,
          ...(thumbnail ? { poster: thumbnail } : {}),
          tokenId,
        });
      } else {
        noteProfileFeedOpen(profileFeed, tokenId);
        navigation.navigate(ScreenNames.FeedDetail, {
          tokenId: String(tokenId),
          postId: String(tokenId),
        });
      }
    });
  }, [navigation, tokenId, isLive, nft, accessInfo, hideUserProfile, onBeforeNavigate, playbackUrl, thumbnail, profileFeed]);
  const cover = (
    <View
      className="rounded-xl overflow-hidden bg-theme-neutrals-800 justify-center items-center"
      style={grid ? { width: "100%", aspectRatio: 3 / 4 } : isMinimal
        ? { ...coverSize, backgroundColor: "rgba(255,255,255,0.04)" }
        : coverSize}
    >
      {hasThumbnail ? (
        <SmartImage
          source={{ uri: thumbnail }}
          recyclingKey={thumbnail}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      ) : (
        <View className={isMinimal
          ? "absolute inset-0 w-full h-full items-center justify-center"
          : "absolute inset-0 w-full h-full bg-theme-neutrals-800 items-center justify-center"}>
          <Ionicons name="videocam-off" size={28} color="#666" />
        </View>
      )}
      {enablePreview && !isLive && tokenId && hasThumbnail && (
        <View className="absolute inset-0">
          <VideoPreview
            previewUrl={playbackUrl || ""}
            handlePressVideo={handlePressVideo}
          />
        </View>
      )}
      {isLive && status && <StatusBadge status={status as any} />}
      {duration && (
        <View className="absolute bottom-2 right-2 dark-surface bg-black/60 rounded px-1.5 py-0.5">
          <Text className="text-theme-neutrals-200 text-xs">
            {duration}
          </Text>
        </View>
      )}
    </View>
  );
  if (tall) {
    const three = tallColumns === 3;
    return (
      <View style={{ width: three ? "33.3333%" : "50%", padding: three ? 2 : 4 }}>
        <TouchableOpacity
          testID="profile-video-tile"
          accessibilityRole="button"
          accessibilityLabel={title || _copy("copy.c9a9639463c2", { defaultValue: "Videos" })}
          activeOpacity={0.88}
          onPress={handlePressVideo}
        >
          <View style={[tallStyles.tile, three && tallStyles.tileThree]}>
            {hasThumbnail ? (
              <SmartImage source={{ uri: thumbnail }} recyclingKey={thumbnail} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
                <Ionicons name="videocam-off" size={28} color="hsla(0,0%,100%,0.45)" />
              </View>
            )}
            {/* Soft shade top and bottom so the white marks read on any picture. */}
            <LinearGradient pointerEvents="none" colors={["hsla(0,0%,0%,0.38)", "hsla(0,0%,0%,0)"]} style={tallStyles.shadeTop} />
            <LinearGradient pointerEvents="none" colors={["hsla(0,0%,0%,0)", "hsla(0,0%,0%,0.62)"]} style={tallStyles.shadeBottom} />
            {isLive && status && <StatusBadge status={status as any} />}
            <View style={[tallStyles.foot, three && tallStyles.footThree]} pointerEvents="none">
              <View style={tallStyles.views}>
                <Ionicons name="play-outline" size={three ? 12 : 14} color="hsla(0,0%,100%,1)" />
                <Text style={[tallStyles.mark, three && tallStyles.markThree]}>{formatCount(views)}</Text>
              </View>
              {duration ? <Text style={[tallStyles.mark, three && tallStyles.markThree]}>{duration}</Text> : null}
            </View>
          </View>
        </TouchableOpacity>
        {onMenu ? (
          <TouchableOpacity
            testID="profile-video-tile-menu"
            accessibilityRole="button"
            accessibilityLabel={_copy("profile.videoOptions", { defaultValue: "Video options" })}
            hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
            onPress={() => onMenu(nft)}
            style={[tallStyles.menu, three && tallStyles.menuThree]}
          >
            <Ionicons name="ellipsis-vertical" size={16} color="hsla(0,0%,100%,1)" />
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }
  if (grid) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={title || _copy("copy.c9a9639463c2", { defaultValue: "Videos" })}
        activeOpacity={0.85}
        onPress={handlePressVideo}
        style={{ width: "33.3333%", padding: 1 }}
      >
        {cover}
      </TouchableOpacity>
    );
  }
  return (
    // Minimal: a row, not a bordered card — no margins, box or fill, the 16pt
    // inset, and one hairline under each row running the list's full width.
    <View className={isMinimal ? undefined : "m-1 px-4 py-1"}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={handlePressVideo}
        className={isMinimal
          ? "overflow-hidden flex-row items-start"
          : "bg-theme-neutrals-900 rounded-xl overflow-hidden flex-row items-start p-2 border border-theme-neutrals-700"}
        style={isMinimal ? { ...minimalRow, paddingHorizontal: MINIMAL_INSET, paddingVertical: 10 } : undefined}
      >
        {cover}
        <View className="flex-1 ml-3">
          <Text
            className="text-theme-neutrals-100 text-sm font-bold"
            numberOfLines={2}
          >
            {title}
          </Text>
          {showCreator && creator && (
            <View className="flex-row items-baseline mt-1">
              {avatarUrl ? (
                <TouchableOpacity activeOpacity={0.7} onPress={handlePressAvatar}>
                  <SmartImage
                    source={{ uri: avatarUrl }}
                    recyclingKey={avatarUrl}
                    style={{ width: 16, height: 16, borderRadius: 4, marginRight: 4 }}
                  />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handlePressCreator}
                style={{ flexShrink: 1 }}
              >
                <Text
                  className="text-theme-neutrals-300 text-sm flex-shrink"
                  numberOfLines={1}
                >
                  {creator}
                </Text>
              </TouchableOpacity>
              {badgeImage && (
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={handlePressCreator}
                  className="self-center"
                >
                  <BadgeArtwork source={badgeImage} style={getBadgeOpticalStyle(badgeImage, 14)} contentFit="contain" />
                </TouchableOpacity>
              )}
            </View>
          )}

          <View className="flex-row items-center mt-1">
            <Text className="text-theme-neutrals-300 text-xs">
              {formatCount(views)}{_copy("copy.46e244a50f70", { defaultValue: " views" })}</Text>
            <Ionicons
              name="ellipse"
              size={4}
              color="#A3A3A3"
              style={{ marginHorizontal: 4 }}
            />
            <Text className="text-theme-neutrals-300 text-xs">
              {relativeTime}
            </Text>
          </View>
          {/* The App Store build shows no price, reward or holding chip (config/storefront). */}
          {(isBroadcastActive || isSubGated || ((TOKEN_SPENDING_ENABLED && (isPayPerView || isBounty)) || (DIGITAL_PURCHASES_ENABLED && isLocked))) && (
            <View className="flex-row flex-wrap items-center mt-1 gap-1">
              {isBroadcastActive && (
                <View className={`flex-row items-center gap-1 ${chipClass}`}>
                  <LiveDot />
                  <Text className={chipTextClass}>{_copy("copy.35e0d0360a0a", { defaultValue: "LIVE" })}</Text>
                </View>
              )}
              {TOKEN_SPENDING_ENABLED && isPayPerView && (
                <View className={chipClass}>
                  <Text className={chipTextClass}>{_copy("copy.1226cd46b31a", { defaultValue: "PPV " })}{payPerViewAmount} <TokenWord symbol={payPerViewTokenSymbol} size={10} />
                  </Text>
                </View>
              )}
              {TOKEN_SPENDING_ENABLED && isBounty && (
                <View className={chipClass}>
                  <Text className={chipTextClass}>
                    W2E {bountyAmount} <TokenWord symbol={bountyTokenSymbol} size={10} count={bountyAmount} />
                  </Text>
                </View>
              )}
              {DIGITAL_PURCHASES_ENABLED && isLocked && (
                <View className={chipClass}>
                  <Text className={chipTextClass}>{_copy("copy.92452ecd3d29", { defaultValue: "LOCK " })}{lockContentAmount} <TokenWord symbol={lockContentTokenSymbol} size={10} />
                  </Text>
                </View>
              )}
              {isSubGated && (
                <View className={chipClass}>
                  <Text className={chipTextClass}>
                    {t("feedCard.subsOnly")}
                  </Text>
                </View>
              )}
            </View>
          )}
          <View className="flex-row items-center gap-2 mt-1.5">
            <View className={pillClass}>
              <Ionicons name="heart" size={8} color="#D1D5DB" />
              <Text className={pillTextClass}>
                {formatCount(likes)}
              </Text>
            </View>
            {commentCount > 0 && (
              <View className={pillClass}>
                <Ionicons name="chatbubble-outline" size={8} color="#D1D5DB" />
                <Text className={pillTextClass}>
                  {formatCount(commentCount)}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const CompactVideoCard = memo(CompactVideoCardComponent);

export default CompactVideoCard;
