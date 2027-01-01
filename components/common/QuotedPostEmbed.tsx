import React, { memo, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, TouchableOpacity, } from "react-native";
import SmartImage from "./SmartImage";
import { MediaControlIcon } from "./MediaControlGlyph";
import Icon from "../ui/Icon";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import { usePoll } from "../../hooks/usePolls";
import { quotedPostViewerParams } from "../../navigation/quotedPostViewerParams";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { getAvatarUrl, getImageUrl, getImageUrlApiSimple, buildFeedImageUrls, getAudioUrl, getBadgeUrlFor, buildCdnPath } from "../../libs/misc";
import { cdnImage, cdnImageSource } from "../../libs/cdnImage";
import { isHoldGated, isSubscriberGated } from "../../libs/content-gate";
import { useTokenUnlocked } from "../../libs/unlocked-tokens";
import { formatCount } from "../../libs/format-count";
import { truncate } from "../../libs/strings.util";
import { getNFT, revokeQuote } from "../../services/nft.service";
import { useAuth } from "../../context/AuthContext";
import { toastError, toastSuccess } from "../../libs/toast";
import FeedCardHeader from "../Home/FeedCardHeader";
import FeedGatePreview from "../Home/FeedGatePreview";
import AudioPostPlayer from "../Home/AudioPostPlayer";
import SoundtrackBadge from "../Post/SoundtrackBadge";
import { closeCutSoundtrackTag, parseSoundtrack, stripSoundtrackTag } from "../../libs/parseSoundtrack";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_TAB_LINE } from "../../theme/minimal";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";
import MatureTileCover, { useMatureCovered } from "../Home/MatureTileCover";
import SkeletonBlock from "../Feed/SkeletonBlock";

// Minimal theme: a quote is not a box. It keeps no border or fill and is
// marked instead by a 2pt rule down its left edge, the way web draws it.
const MINIMAL_QUOTE_CLASS = "mt-3 pl-3 border-l-2 overflow-hidden";
const MINIMAL_QUOTE_STYLE = { borderLeftColor: MINIMAL_TAB_LINE } as const;
/** A quote is short: a small square picture beside the words, so the next post is close. */
const TILE = 88;

interface QuotedPostEmbedProps {
  /** Full quoted post object from the API (may be null/undefined if unavailable) */
  quotedPost?: any;
  /** Token ID of the quoted post (fallback when quotedPost is null) */
  quotedTokenId?: number | string | null;
  /**
   * The quoted author took their post back out of this quote. The API stops
   * sending it inline, so without this the fallback fetch below would put it
   * straight back.
   */
  revoked?: boolean;
  /** The quote this embed sits in. Given, the quoted author sees Remove. */
  quoteTokenId?: number | string;
}

// The enclosing card opens the original. Only the new post's own poll accepts votes here.
function QuotedPoll({ tokenId }: { tokenId: number }) {
  const { poll } = usePoll(tokenId);
  if (!poll) return null;
  return (
    <View className="mt-2">
      <Text className="text-white font-semibold" numberOfLines={2}>{poll.question}</Text>
      <Text className="text-white/70 text-sm mt-1" numberOfLines={2}>{poll.options.map(option => option.text).join(" · ")}</Text>
    </View>
  );
}

const QuotedPostEmbed: React.FC<QuotedPostEmbedProps> = memo(
  (props) => {
    const { t } = useTranslation();
    const navigation = useNavigation<any>();
    const { hideUserProfile } = useUserProfileSheet();
    const { isMinimal } = useAppTheme();

    // `quotedTokenId` was documented as "fallback when quotedPost is null" but
    // was only ever used for navigation — it was never actually fetched, so
    // any post whose feed/list response omitted the inline `quotedPost`
    // (leaving only the id) always fell straight to "This post is
    // unavailable" with no author, image, or text. Fetch it here instead.
    // Only when quotedPost is missing entirely — a quotedPost explicitly
    // marked `unavailable: true` is the backend telling us it's really gone
    // (deleted/blocked), and re-fetching that would just waste a request.
    const [fetchedPost, setFetchedPost] = useState<any>(null);
    const [isFetching, setIsFetching] = useState(false);
    const [fetchFailed, setFetchFailed] = useState(false);

    const { user } = useAuth();
    const [removed, setRemoved] = useState(false);
    const [removing, setRemoving] = useState(false);
    // Thumbnails that failed to load. The next candidate takes over, and with
    // none left the box is dropped instead of staying an empty grey slab.
    const [failedThumbs, setFailedThumbs] = useState<string[]>([]);
    const isRemoved = !!props.revoked || removed;

    const inlinePost = props.quotedPost;
    const needsFetch = !isRemoved && !inlinePost && !fetchedPost && !fetchFailed;
    const fetchTokenId = props.quotedTokenId ?? undefined;

    useEffect(() => {
      if (!needsFetch || !fetchTokenId) return;
      let cancelled = false;
      setIsFetching(true);
      getNFT(fetchTokenId)
        .then((res: any) => {
          if (cancelled) return;
          const post = res?.result;
          if (post) setFetchedPost(post);
          else setFetchFailed(true);
        })
        .catch(() => {
          if (!cancelled) setFetchFailed(true);
        })
        .finally(() => {
          if (!cancelled) setIsFetching(false);
        });
      return () => {
        cancelled = true;
      };
    }, [needsFetch, fetchTokenId]);

    const quotedPost = inlinePost || fetchedPost;
    const quotedTokenId = props.quotedTokenId;
    const tokenUnlocked = useTokenUnlocked(quotedPost?.tokenId ?? quotedPost?.id ?? quotedTokenId);
    const isAvailable = !!quotedPost && !(quotedPost as any).unavailable;
    const mature = useMatureCovered(quotedPost?.contentRating);

    const handlePress = useCallback(() => {
      const targetTokenId = quotedPost?.tokenId ?? quotedPost?.id ?? quotedTokenId;
      if (!targetTokenId) return;

      hideUserProfile();
      const viewerParams = isAvailable ? quotedPostViewerParams(quotedPost, targetTokenId) : null;
      if (viewerParams) {
        navigation.navigate(ScreenNames.ShortsViewer, viewerParams);
        return;
      }
      navigation.navigate(ScreenNames.PostResolver, { tokenId: String(targetTokenId) });
    }, [navigation, quotedPost, quotedTokenId, hideUserProfile, isAvailable]);

    const viewer = (user?.address || user?.walletAddress || "").toLowerCase();
    const isQuotedAuthor =
      !!viewer && !!props.quoteTokenId &&
      (quotedPost?.minter || quotedPost?.minterUser?.address || "").toLowerCase() === viewer;

    const handleRemove = useCallback(async () => {
      if (!props.quoteTokenId || removing) return;
      setRemoving(true);
      try {
        await revokeQuote(props.quoteTokenId);
        setRemoved(true);
        toastSuccess(t("quotePolicy.removedToast"));
      } catch {
        toastError(t("quotePolicy.removeFailed"));
      } finally {
        setRemoving(false);
      }
    }, [props.quoteTokenId, removing, t]);

    if (isRemoved) {
      return (
        <View
          className={isMinimal ? `${MINIMAL_QUOTE_CLASS} py-1` : "mt-3 rounded-xl border border-theme-neutrals-800 p-3"}
          style={isMinimal ? MINIMAL_QUOTE_STYLE : undefined}
        >
          <Text className="text-theme-neutrals-500 text-sm">{t("quotePolicy.removed")}</Text>
        </View>
      );
    }

    if (!isAvailable && isFetching) {
      return (
        <View
          className={isMinimal ? `${MINIMAL_QUOTE_CLASS} py-1` : "mt-3 rounded-xl border border-theme-neutrals-800 p-3"}
          style={isMinimal ? MINIMAL_QUOTE_STYLE : undefined}
        >
          <View accessibilityLabel={t("feedCard.loadingQuoted")} style={{ gap: 8 }}>
            <SkeletonBlock style={{ height: 12, width: "42%" }} />
            <SkeletonBlock style={{ height: 11, width: "78%" }} />
          </View>
        </View>
      );
    }

    if (!isAvailable) {
      return (
        <View
          className={isMinimal ? `${MINIMAL_QUOTE_CLASS} py-1` : "mt-3 rounded-xl border border-theme-neutrals-800 p-3"}
          style={isMinimal ? MINIMAL_QUOTE_STYLE : undefined}
        >
          <View className="flex-row items-center gap-2">
            <Icon name="CircleAlert" size={16} color="#6F7174" />
            <Text className="text-theme-neutrals-500 text-sm">
              {t("profile.replyThread.postUnavailable")}
            </Text>
          </View>
        </View>
      );
    }

    const minterUser = quotedPost.minterUser;
    const displayName =
      minterUser?.displayName ||
      minterUser?.username ||
      quotedPost.minterDisplayName ||
      quotedPost.minterUsername ||
      truncate(quotedPost.minter || "", 10, "..");
    const username =
      minterUser?.username || quotedPost.minterUsername;
    const avatarUrl = getAvatarUrl(
      minterUser?.avatarImageUrl || quotedPost.minterAvatarUrl || ""
    );
    const badgeImage = minterUser?.hideBadgeAndBalance
      ? null
      : getBadgeUrlFor(minterUser || quotedPost);
    // A photo post with a song carries it as a [soundtrack:...] tag in its
    // description. The feed strips it and shows the song badge; the quote
    // showed the raw tag, a long code-like link, instead.
    const soundtrack = parseSoundtrack(closeCutSoundtrackTag(quotedPost.description));
    const text = stripSoundtrackTag(quotedPost.description) || quotedPost.name || quotedPost.title || "";

    const postType = quotedPost.postType;
    const isLivePost = postType === "live";
    const isAudioPost = postType === "feed-audio" || postType === "audio";
    const isVideoPost = !isAudioPost && (postType === "video" || postType === "feed-video" || quotedPost.media_type === "video" || !!quotedPost.videoUrl);
    const imageUrls: string[] = Array.isArray(quotedPost.imageUrls) ? quotedPost.imageUrls.filter(Boolean) : [];
    const photoPath = quotedPost.articleImageUrl || imageUrls[0];
    const isPhoto = !isLivePost && !isAudioPost && !isVideoPost && !!(photoPath || quotedPost.imageUrl);
    const streamInfo = quotedPost.streamInfo;
    const isPPV = !!(quotedPost.is_ppv || streamInfo?.isPayPerView);
    const isHoldLocked = isHoldGated(quotedPost.is_locked || streamInfo?.isLockContent, quotedPost.locked_price ?? streamInfo?.lockAmount ?? streamInfo?.lockContentAmount);
    const canBypassGating = !!(quotedPost.isOwner || quotedPost.isUnlocked || tokenUnlocked);
    const gated = ((isPPV || isHoldLocked) && !canBypassGating) || isSubscriberGated(quotedPost.plansDetails, canBypassGating);
    const covered = mature && !gated;
    const showPhoto = isPhoto && !gated && !covered;

    // A live's cover is stored at images/{tokenId}.{ext}, where web reads it.
    // The API's imageUrl names the stream's own frame under live/thumbnails/
    // instead, and getImageUrl kept only that file name and put it under
    // images/, a file that does not exist: the quote showed an empty grey box.
    const liveThumbnails = (): string[] => {
      const raw: string = quotedPost.imageUrl || quotedPost.thumbnailUrl || "";
      const id = quotedPost.tokenId ?? quotedPost.id ?? quotedTokenId;
      const ext = (raw.split("?")[0].split(".").pop() || "").toLowerCase();
      const cover = raw.startsWith("http") || raw.startsWith("images/")
        ? raw
        : id != null ? `images/${id}.${/^[a-z0-9]{2,5}$/.test(ext) ? ext : "jpg"}` : "";
      // Then the stream's own frame, for a live set up without a cover.
      const frame: string = quotedPost.stream?.thumbnail || (raw.startsWith("live/") ? raw : "");
      const urls = [cover, frame]
        .filter(Boolean)
        .map((path) => cdnImage(path.startsWith("http") ? path : buildCdnPath(path)!, { width: gated ? 96 : 264 }));
      return Array.from(new Set(urls));
    };

    const posterPath = quotedPost.thumbnail_url || quotedPost.thumbnailUrl;
    const photoUrl = photoPath ? buildFeedImageUrls([photoPath])[0] : getImageUrl(quotedPost.imageUrl || "");
    const photoSource = cdnImageSource(photoUrl);
    const preferredPhoto = cdnImage(photoSource, { width: showPhoto ? 264 : 96 });
    const legacyPhoto = showPhoto && postType === "feed-images" && imageUrls[0] && !/^https?:/i.test(imageUrls[0])
      ? getImageUrlApiSimple(imageUrls[0]) : undefined;
    const posterWidth = gated ? 96 : 264;
    const posterUrl = quotedPost.thumbnail_url && !/^https?:/i.test(quotedPost.thumbnail_url)
      ? cdnImage(buildCdnPath(quotedPost.thumbnail_url), { width: posterWidth })
      : getImageUrl(posterPath || quotedPost.imageUrl || "", posterWidth);
    const fallbackPosterUrl = getImageUrl(quotedPost.imageUrl || quotedPost.thumbnailUrl || "", posterWidth);
    const thumbnailCandidates = isLivePost ? liveThumbnails() : isPhoto ? [preferredPhoto, legacyPhoto] : [posterUrl, fallbackPosterUrl];
    const thumbnailUrl = thumbnailCandidates.find((url) => url && !failedThumbs.includes(url));
    const hasMediaFrame = !isAudioPost && !!(thumbnailUrl || gated);
    const tile = hasMediaFrame ? (
      <View className="overflow-hidden bg-theme-neutrals-800/40" style={{ width: TILE, height: TILE, borderRadius: 8, flexShrink: 0 }}>
        {gated ? (
          <>
            <FeedGatePreview uri={thumbnailUrl} priority="normal" />
            <View
              className="absolute inset-0 items-center justify-center bg-black/40 dark-surface"
              accessible
              accessibilityLabel={isPPV ? t("drawers.ppvTitle") : t("drawers.gatedTitle")}
            >
              <Icon name="Lock" size={19} color="#fff" />
            </View>
          </>
        ) : covered ? <MatureTileCover /> : thumbnailUrl && (
          <SmartImage
            source={{ uri: thumbnailUrl }}
            recyclingKey={thumbnailUrl}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            onError={() => setFailedThumbs((failed) => failed.includes(thumbnailUrl) ? failed : [...failed, thumbnailUrl])}
          />
        )}
        {!gated && !covered && (isVideoPost || isLivePost) && (
          <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
            <MediaControlIcon name="Play" size={24} />
          </View>
        )}
        {showPhoto && imageUrls.length > 1 && (
          <View className="absolute top-1 right-1 flex-row items-center gap-1 dark-surface" pointerEvents="none">
            <MediaControlIcon name="Images" size={14} />
            <Text className="text-white text-xs font-semibold">{formatCount(imageUrls.length)}</Text>
          </View>
        )}
      </View>
    ) : null;

    return (
      <TouchableOpacity
        onPress={handlePress}
        onLongPress={() => holdPage({
          title: displayName, sub: text, image: gated || covered ? null : thumbnailUrl,
          url: ShareLinks.post(quotedPost.tokenId ?? quotedPost.id ?? quotedTokenId), open: handlePress,
        })}
        activeOpacity={0.7}
        className={isMinimal ? MINIMAL_QUOTE_CLASS : "mt-3 rounded-2xl border border-theme-neutrals-700 overflow-hidden"}
        style={isMinimal ? MINIMAL_QUOTE_STYLE : undefined}
      >
        {/* Content */}
        {/* Minimal: the rule's pl-3 already insets the text, so only vertical padding here. */}
        <View className={isMinimal ? "py-1" : "p-2"}>
          {!!quotedPost.articleBody && <Text className="text-white/60 text-xs font-semibold mb-1">{t("articles.label")}</Text>}
          {/* Creator row: the same header a normal post uses (avatar, name,
              badge, handle on its own line), minus the post controls. */}
          <View className="flex-row items-start">
            <View className="flex-1 min-w-0">
              <FeedCardHeader
                avatarSize={28}
                nameSize={13}
                avatarUrl={avatarUrl}
                displayName={displayName}
                username={username}
                address={minterUser?.address || quotedPost.minter}
                badgeImage={badgeImage}
                onUserPress={handlePress}
                ringInset
              />
            </View>
            {isQuotedAuthor && (
              <TouchableOpacity
                onPress={handleRemove}
                disabled={removing}
                accessibilityRole="button"
                hitSlop={8}
                className="rounded-lg border border-white/15 px-3 py-1"
                style={{ opacity: removing ? 0.5 : 1 }}
              >
                <Text className="text-theme-neutrals-300 text-xs">{t("quotePolicy.remove")}</Text>
              </TouchableOpacity>
            )}
          </View>

          <View className="flex-row mt-1" style={{ gap: 12 }}>
            {tile}
            {text.length > 0 && (
              <Text className="flex-1 text-theme-neutrals-100" style={{ fontSize: 14, lineHeight: 21 }} numberOfLines={tile ? 4 : 6}>
                {text.replace(/\s*\n\s*/g, " ")}
              </Text>
            )}
          </View>

          {!!soundtrack && !gated && (
            <View className="mt-2">
              <SoundtrackBadge onPage title={soundtrack.title} creator={soundtrack.creator} url={soundtrack.url} />
            </View>
          )}

          {!gated && !isLivePost && !!(quotedPost.tokenId || quotedTokenId) && (
            <QuotedPoll tokenId={Number(quotedPost.tokenId || quotedTokenId)} />
          )}
        </View>

        {isAudioPost && !!quotedPost.audioUrl && (
          <View className={isMinimal ? "pb-1" : "px-3 pb-3"}>
            <AudioPostPlayer
              audioUrl={getAudioUrl(quotedPost.audioUrl)}
              duration={quotedPost.audioDuration || 0}
              tokenId={quotedPost.tokenId || quotedPost.id || quotedTokenId || 0}
              title={quotedPost.name || quotedPost.title || t("audioPost.untitled")}
              artist={displayName || t("feedCard.dehubCreator")}
              artworkUrl={avatarUrl || undefined}
              compact
            />
          </View>
        )}
      </TouchableOpacity>
    );
  }
);

QuotedPostEmbed.displayName = "QuotedPostEmbed";

export default QuotedPostEmbed;
