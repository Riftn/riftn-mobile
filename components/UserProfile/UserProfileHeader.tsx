import { profileAvatarRadius } from "../../libs/avatar-shape";
import { measureGem, openPostGem, profileGem } from "../../libs/post-gifts";
import ProfileBellButton from "./ProfileBellButton";
import { PROFILE_AVATAR_SIZE, PROFILE_COVER_HEIGHT, profileCoverCorners, useProfileIdentityLayout } from '../Profile/useProfileCollapse';
import { useTranslation as _useCopy } from 'react-i18next';
import BadgeArtwork from "../common/BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { View, Text, TouchableOpacity, Pressable, ActivityIndicator, StyleSheet, useWindowDimensions, Linking } from "react-native";
import { readContactEmail } from "../../libs/account-type";
import Animated from "react-native-reanimated";
import { openBadgeShowcase } from "../../libs/badgeShowcase";
import SmartImage from "../common/SmartImage";
import { storageImage } from "../../libs/cdnImage";
import { ProfilePullRing, useProfileAvatarPop, useProfileCoverHidden } from "../Profile/ProfilePullRefresh";
import { useProfilePaneArt } from "../Profile/usePaneHandover";
import { useFaceHold } from "../Profile/useFaceHold";
import { LinearGradient } from "expo-linear-gradient";
import { useProfileLobby, LobbyOrbit } from "../games/LobbyDetails";
import Avatar from "../common/Avatar";
import ProfileImageMenu, { useProfileImageMenu } from "../Profile/ProfileImageMenu";
import { MomentAvatarOutline, useFaceMoment, useOpenMoments } from "../Stories/MomentPeek";
import Icon from "../ui/Icon";
import { copyToClipboard, getProfileBadgeStyle, PROFILE_BADGE_SIZE } from "../../libs";
import { toastSuccess } from "../../libs/toast";
import { ensProfileUrl } from "../../libs/ens-handle";
import { useTranslation } from "../../hooks/useTranslation";
import { TranslateButton } from "../ui/TranslateButton";
import MutualFollowers from "./MutualFollowers";
import StreamerLevelCard from "../Live/StreamerLevelCard";
import ProfilePetCard from "../Pet/PetCard";
import StreamerBadge from "../Live/StreamerBadge";
import SkeletonBlock from "../Feed/SkeletonBlock";
import EarlySupporterChip from "../common/EarlySupporterChip";
import { showEarlySupporterBadge } from "../../libs/earlySupporterPref";
import { BadgeMuseumPanel } from "../Profile/BadgeMuseum";
import StoryHighlights from "../Profile/StoryHighlights";
import { CategoryBadge } from "../Profile/ProfileNameBadges";
import { readBadgeLayout, type NameBadgeId } from "../../libs/badgeOrder";
import { useMilestones } from "../../hooks/useMilestones";
import { useTranslation as useI18n } from "react-i18next";
import { formatCount } from "../../libs/format-count";
import type { FollowListItem } from "../../services/user.service";
import ProfileBio from "../Profile/ProfileBio";
import ProfileSongRow from "../Profile/ProfileSongRow";
import ListeningCard from "../Profile/ListeningCard";
import { avatarTarget } from "../../libs/avatar-nft";
import { ScreenNames } from "../../navigation/ScreenNames";
import JoinedInfo from "../Profile/JoinedInfo";
import { ColourfulAvatarRing, CF_FOLLOW } from "../Profile/ColourfulProfile";
import { CF_CARD, GradientFill, useColourful } from "../DM/ColourfulChat";
import TotalReachPill from "../Profile/TotalReachPill";
import ProfileLinksPill from "../Profile/ProfileLinksPill";
import { useAppTheme } from "../../context/ThemeContext";
import MediaProfileSummary from "../Profile/MediaProfileSummary";
import ProfileReveal from "../Profile/ProfileReveal";
import { likesReceivedOf } from "../Profile/useProfileDislikesCount";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import { useLiveTarget } from "../../hooks/useIsUserLive";
import { openLiveTarget } from "../../libs/openLiveTarget";
import { MINIMAL_HAIRLINE } from "../../theme/minimal";
import type { Community } from "../../types/community";
import { PinnedCommunityWash } from "../Communities/PinnedCommunityStage";
import ProfileFieldsList, { type ProfileField } from "../Profile/ProfileFieldsList";
import ProfileExperience from "../Profile/ProfileExperience";
import { localTimeLine, useProfileLocalTime } from "../../hooks/useProfileLocalTime";
import { countWord } from '../../libs/count-word';

const GLASS_GRADIENT: [string, string, string] = [
  "rgba(255,255,255,0.20)",
  "rgba(255,255,255,0.10)",
  "rgba(255,255,255,0.05)",
];
const BTN_RADIUS = 12;
const BTN_H = 36;
/** The Following / Followers counts are one 22pt line of text: widen the tap. */
const STAT_HIT_SLOP = { top: 8, bottom: 8, left: 6, right: 6 } as const;

export interface UserProfileHeaderProps {
  onIdentityBottom?: (bottom: number) => void;
  onActionsBottom?: (bottom: number) => void;
  featuredCommunity?: Community | null;
  avatarUrl?: string | null;
  /** Untouched original avatar, for Copy on the hold menu. */
  avatarFullUrl?: string | null;
  coverUrl?: string | null;
  displayName: string;
  badge?: string | null;
  badgeImage?: number | undefined;
  address?: string;
  shortAddr?: string;
  username?: string | null;
  /** A verified `.eth` name, shown beside the handle. Never instead of it. */
  ensName?: string | null;
  hasUsername: boolean;
  joinedDate?: string | null;
  followsYou?: boolean;
  isPrivate?: boolean;
  canViewContent?: boolean;
  bio?: string | null;
  /** ISO 639-1 the backend detected for the bio, so a bio already in the
   *  reader's language costs no request at all. */
  bioLanguage?: string | null;
  /** Label/value lines under the bio — see ProfileFieldsList. */
  profileFields?: ProfileField[] | null;
  /** Jobs and company logos — see ProfileExperience. */
  experience?: unknown;
  publicTimeZone?: string;
  /** The profile's `customs`: account type, category and business contact email. */
  customs?: Record<string, unknown>;
  isFollowing?: boolean;
  isFollowRequestPending?: boolean;
  followLoading?: boolean;
  disableActions?: boolean;
  isOwnProfile?: boolean;
  isBlocked?: boolean;
  onFollow?: () => void;
  onOpenUnfollow?: () => void;
  onNavigateToNft?: () => void;
  onOpenImage: (type: "avatar" | "cover") => void;
  onShare: () => void;
  onMessage?: () => void;
  onOpenOptions?: () => void;
  onEditProfile?: () => void;
  stats?: { key: string; label: string; value: number }[];
  onStatPress?: (key: string) => void;
  FallbackAvatar: any;
  FallbackBanner: any;
  socials?: Partial<Record<string, string>>;
  mutuals?: FollowListItem[];
  /** True number of mutual followers (`mutuals` holds the first few faces). */
  mutualsTotal?: number;
  /** The creator has published at least one subscription plan. */
  hasPlans?: boolean;
  /** True while the creator's plans are still loading — reserves the
   *  Subscribe button's height instead of popping it in once known. */
  plansLoading?: boolean;
  onSubscribe?: () => void;
}

const UserProfileHeader: React.FC<UserProfileHeaderProps> = ({
  featuredCommunity,
  onIdentityBottom,
  onActionsBottom,
  avatarUrl,
  avatarFullUrl,
  coverUrl,
  displayName,
  badge,
  badgeImage,
  address,
  shortAddr,
  username,
  ensName,
  hasUsername,
  joinedDate,
  followsYou,
  isPrivate,
  bio,
  bioLanguage,
  profileFields,
  experience,
  publicTimeZone,
  customs,
  isFollowing = false,
  isFollowRequestPending = false,
  followLoading = false,
  disableActions = false,
  isOwnProfile = false,
  isBlocked = false,
  onFollow,
  onOpenUnfollow,
  onOpenImage,
  onNavigateToNft,
  onShare,
  onMessage,
  onOpenOptions,
  onEditProfile,
  stats,
  onStatPress,
  FallbackAvatar,
  FallbackBanner,
  socials,
  mutuals,
  mutualsTotal,
  hasPlans = false,
  plansLoading = false,
  onSubscribe,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useI18n();
  const { theme, themeChoice, isMinimal, skin, colors } = useAppTheme();
  const scroller = theme === "scroller";
  const immersive = theme === "immersive";
  const media = scroller || theme === "immersive";
  const faceRadius = profileAvatarRadius(themeChoice, PROFILE_AVATAR_SIZE);
  const [expanded, setExpanded] = React.useState(false);
  React.useEffect(() => setExpanded(false), [theme, address]);
  const colourful = useColourful();
  const coverHidden = useProfileCoverHidden();
  const paneArt = useProfilePaneArt();
  const hasFace = !!avatarUrl && avatarUrl !== "default-avatar";
  useEffect(() => { if (!hasFace) paneArt?.("avatar"); }, [hasFace, paneArt]);
  const faceDrawn = useFaceHold(hasFace);
  const avatarPop = useProfileAvatarPop();
  const cinematicPhone = useCinematicPhone();
  const { width: windowWidth } = useWindowDimensions();
  const badgeRef = useRef<View>(null);
  const liveTarget = useLiveTarget(address, username);
  const moment = useFaceMoment(address);
  const lobby = useProfileLobby(address, !!liveTarget || !!isBlocked || !!moment);
  const openMoments = useOpenMoments(address);
  // The chips by the name (early supporter and the milestone badges) follow
  // the owner's Badge Museum switch: off means none.
  const { data: museum } = useMilestones(address || username);
  const showBadgeChips = !!museum && !museum.hidden;
  // Badges by the name, in the order the owner arranged them (Requests
  // 0c38db9c, Settings > Badge Museum > Arrange badges): some beside the
  // name, some under it, next to the @handle.
  const badgeLayout = readBadgeLayout(customs);
  const nameBadge = (id: NameBadgeId) => {
    switch (id) {
      case "nft":
        return (
          <PremiumMark key={id} address={address} size={PROFILE_BADGE_SIZE} style={{ height: 30 }}>
            {badge && badgeImage ? (
              <Pressable ref={badgeRef} style={{ height: 30, justifyContent: "center" }} hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }} onPress={() => openBadgeShowcase(badge, badgeRef.current, address || username)}>
                <BadgeArtwork source={badgeImage} style={getProfileBadgeStyle(badgeImage)} contentFit="contain" />
              </Pressable>
            ) : null}
          </PremiumMark>
        );
      case "streamer":
        return <StreamerBadge key={id} address={address} canSelect={isOwnProfile} />;
      case "early":
        return showEarlySupporterBadge(customs, showBadgeChips) ? <EarlySupporterChip key={id} address={address} username={username} /> : null;
      case "category":
        return <CategoryBadge key={id} customs={customs} />;
      default:
        return null;
    }
  };
  const live = !!liveTarget;
  // Bios go through the shared hook rather than a private translateText call,
  // which is what gets them auto-translation, the persisted cache and — the
  // reason the old code was wrong — the reader's CHOSEN language. It targeted
  // the device locale, so a Turkish reader on an English handset was served
  // "translations" back into English.
  const bioTexts = useMemo(() => ({ bio: bio || "" }), [bio]);
  const {
    isTranslated: isBioTranslated,
    translatedTexts: translatedBioTexts,
    isLoading: isTranslatingBio,
    handleTranslate: handleTranslateBio,
    handleShowOriginal: handleShowOriginalBio,
    shouldShow: showBioTranslate,
  } = useTranslation(bioTexts, bioLanguage, true, true);
  const displayBio = isBioTranslated ? translatedBioTexts.bio || bio : bio;
  const localTime = useProfileLocalTime(publicTimeZone);

  const handleCopyUsername = useCallback(() => {
    if (username) copyToClipboard(username);
  }, [username]);

  // The chip hands over the .eth URL rather than the bare name, because that
  // is the thing worth showing off and the only half a recipient can act on.
  const handleCopyEns = useCallback(() => {
    if (!ensName) return;
    copyToClipboard(ensProfileUrl(ensName));
    toastSuccess(t("profile.ensUrlCopied"));
  }, [ensName]);

  // The glass fill every header button is painted with. Minimal drops it for a
  // 1px outline (s.minimalBtn), and grows the box to 44pt so the tap target
  // does not shrink with the slab.
  // Colourful: the round actions are indigo glass with a violet rim, not grey.
  // Immersive paints its round fills on an inner layer: a fill on the button
  // itself takes the shared outlined control look instead.
  const glassLayers = immersive ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.roundFill]} /> : media ? null : colourful ? (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.cfGlass]}>
      <GradientFill colors={CF_CARD} down />
    </View>
  ) : isMinimal ? null : skin ? (
    <View style={[StyleSheet.absoluteFill, skin.centre]} />
  ) : (
    <>
      <View style={[StyleSheet.absoluteFill, { borderRadius: BTN_RADIUS, backgroundColor: "#18181B" }]} />
      <LinearGradient colors={GLASS_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: BTN_RADIUS }]} />
      <View style={[StyleSheet.absoluteFill, s.glassOverlay]} />
    </>
  );
  const solidLayer = <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.roundFill, s.solidFill]} />;
  const btn = immersive ? [s.glassBtn, s.roundBtn] : media ? [s.glassBtn, { backgroundColor: "#27272a", borderRadius: 20 }] : isMinimal ? [s.glassBtn, s.minimalBtn] : [s.glassBtn, skin?.centre];

  const followingItem = stats?.find((s) => s.key === "following");
  const followersItem = stats?.find((s) => s.key === "followers");

  const { profileRef, identityRef, actionsRef, measureIdentity } = useProfileIdentityLayout(onIdentityBottom, onActionsBottom);

  const renderFollowButton = () => {
    if (isOwnProfile) {
      return (
        <TouchableOpacity
          onPress={onEditProfile}
          activeOpacity={0.7}
          style={[btn, immersive && s.solidKey]}
        >
          {immersive ? solidLayer : glassLayers}
          <View style={s.glassBtnContent}>
            <Icon name="Pencil" size={14} color={immersive ? KEY_INK : "#fff"} />
            <Text style={[s.glassBtnLabel, immersive && s.solidKeyLabel]}>{t("screens.editProfile")}</Text>
          </View>
        </TouchableOpacity>
      );
    }

    const disabled = disableActions || followLoading;
    const action = isFollowing || isFollowRequestPending ? onOpenUnfollow : onFollow;
    // Colourful: Follow is the gradient key (Following / Requested stay glass).
    const gradientFollow = colourful && !isFollowing && !isFollowRequestPending;
    return (
      <TouchableOpacity
        onPress={disabled ? undefined : action}
        disabled={disabled}
        accessibilityState={{ disabled, busy: followLoading }}
        activeOpacity={0.7}
        style={[btn, media && !isFollowing && !isFollowRequestPending && (scroller ? { backgroundColor: colors.accent } : s.solidKey), gradientFollow && s.cfFollow, disabled && { opacity: followLoading ? 0.6 : 0.4 }]}
      >
        {gradientFollow ? <GradientFill colors={CF_FOLLOW} style={{ borderRadius: BTN_RADIUS }} /> : immersive && !isFollowing && !isFollowRequestPending ? solidLayer : glassLayers}
        <View style={s.glassBtnContent}>
          {followLoading ? (
            <ActivityIndicator size="small" color={immersive && !isFollowing && !isFollowRequestPending ? KEY_INK : "#fff"} />
          ) : isFollowRequestPending ? (
            <>
              <Icon name="Clock" size={14} color="#fff" />
              <Text style={s.glassBtnLabel}>{t("follow.requested")}</Text>
            </>
          ) : isFollowing ? (
            <>
              <Text style={s.glassBtnLabel}>{t("filters.following")}</Text>
              {/* The tick sits inset in its box: pull it in so both sides of the pill match. */}
              <View style={s.followingTick}>
                <Icon name="Check" size={14} color="#fff" />
              </View>
            </>
          ) : (
            <>
              <Icon name="UserPlus" size={14} color={scroller ? colors.accentForeground : immersive ? KEY_INK : "#fff"} />
              <Text style={[s.glassBtnLabel, scroller && { color: colors.accentForeground }, immersive && s.solidKeyLabel]}>
                {followsYou ? _copy("copy.fd3fdb5a65ea", { defaultValue: "Follow back" }) : _copy("copy.641d1ef657bd", { defaultValue: "Follow" })}
              </Text>
            </>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  // Hold the picture or banner to copy it.
  const imageMenu = useProfileImageMenu(faceRadius);
  // A gift tipped from here flies into the picture.
  const { avatarRef } = imageMenu;
  useEffect(() => {
    if (!address || isOwnProfile) return;
    return openPostGem(profileGem(address), { light: false, measure: measureGem(() => avatarRef.current) });
  }, [address, isOwnProfile, avatarRef]);

  // A ring round the photo touches it, so the photo drops its own edge.
  const nft = hasFace && !isBlocked && (!isPrivate || isFollowing || isOwnProfile)
    ? avatarTarget(customs?.avatarNft) : null;
  const ringed = colourful || live || !!lobby.open || !!moment;
  const avatar = (
          <Animated.View ref={imageMenu.avatarRef as any} collapsable={false} style={avatarPop}>
          {colourful && <ColourfulAvatarRing size={PROFILE_AVATAR_SIZE} radius={faceRadius} />}
          <Avatar
            uri={avatarUrl || undefined}
            name={displayName}
            size={PROFILE_AVATAR_SIZE}
            radius={faceRadius}
            style={ringed ? { borderWidth: 0, backgroundColor: "#18181b" } : immersive ? { borderWidth: 4, borderColor: colors.background, backgroundColor: colors.background } : { borderWidth: 1.5, borderColor: "#18181b", backgroundColor: "#18181b" }}
            live={live}
            liveOrbit="flush"
            onPress={nft ? () => {
              const { navigationRef } = require("../../App") as typeof import("../../App");
              if (!navigationRef.isReady()) return;
              onNavigateToNft?.();
              (navigationRef.navigate as (screen: string, params: object) => void)(ScreenNames.NftMarket, nft);
            } : lobby.open ?? (moment ? () => imageMenu.open("avatar", true) : liveTarget ? () => openLiveTarget(liveTarget) : () => onOpenImage("avatar"))}
            onLongPress={() => imageMenu.open("avatar")}
            onLoad={() => { faceDrawn(); paneArt?.("avatar"); }}
          />
          {lobby.details}
          {lobby.open && <LobbyOrbit size={PROFILE_AVATAR_SIZE} radius={faceRadius} />}
          <MomentAvatarOutline peek={live ? null : moment} radius={faceRadius} orbit={{ size: PROFILE_AVATAR_SIZE }} />
          <ProfilePullRing size={PROFILE_AVATAR_SIZE} radius={faceRadius} color={colors.accent} />
          </Animated.View>
  );
  const actions = (
    <>
          {(!isBlocked || !!onOpenOptions) && (
            <View ref={actionsRef} collapsable={false} onLayout={measureIdentity} className="flex-row items-center gap-2 self-start" style={media ? { alignSelf: scroller ? "center" : "flex-end", justifyContent: scroller ? "center" : "flex-end", flexWrap: "wrap", maxWidth: "100%" } : { marginTop: 60, marginRight: cinematicPhone ? -4 : -8 }}>
              {!isBlocked && renderFollowButton()}
              {!isBlocked && !isOwnProfile && isFollowing && !!address && (
                <ProfileBellButton
                  address={address}
                  name={displayName}
                  style={[btn, s.iconBtn, isMinimal && s.minimalIconBtn, immersive && s.roundIconBtn]}
                  layers={glassLayers}
                  contentStyle={s.glassBtnContent}
                />
              )}
              {!isBlocked && !!onMessage && (
                <TouchableOpacity
                  onPress={onMessage}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={t("profile.messageUser")}
                  style={[btn, s.iconBtn, isMinimal && s.minimalIconBtn, immersive && s.roundIconBtn]}
                >
                  {glassLayers}
                  <View style={s.glassBtnContent}>
                    <Icon name="MessageEnvelope" size={16} color="#fff" />
                  </View>
                </TouchableOpacity>
              )}
              {!isBlocked && !isOwnProfile && !!readContactEmail(customs) && (
                <TouchableOpacity
                  onPress={() => { void Linking.openURL(`mailto:${readContactEmail(customs)}`); }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={t("accountType.contact")}
                  style={[btn, s.iconBtn, isMinimal && s.minimalIconBtn, immersive && s.roundIconBtn]}
                >
                  {glassLayers}
                  <View style={s.glassBtnContent}>
                    <Icon name="Mail" size={16} color="#fff" />
                  </View>
                </TouchableOpacity>
              )}
              {!!onOpenOptions && (
                <TouchableOpacity
                  onPress={onOpenOptions}
                  activeOpacity={0.7}
                  testID="profile-options"
                  accessibilityRole="button"
                  accessibilityLabel={t("profileOptions.a11yLabel")}
                  style={[btn, s.iconBtn, isMinimal && s.minimalIconBtn, immersive && s.roundIconBtn]}
                >
                  {glassLayers}
                  <View style={s.glassBtnContent}>
                    <Icon name="EllipsisVertical" size={16} color="#fff" />
                  </View>
                </TouchableOpacity>
              )}
            </View>
          )}
    </>
  );
  // Always beside the handle: the cinematic and Scroller profiles fold the rest away under "more".
  const followsYouChip = followsYou ? (
    <View>
      <Text className="text-theme-neutrals-400 text-xs">{t("follow.followsYou")}</Text>
    </View>
  ) : null;
  const identityDetails = (
    <>
      {/* Beside the handle, never instead of it: the username is what
          this account is called, while the .eth name is a claim on
          something that can be sold or left to expire. */}
      {!!ensName && (
        <TouchableOpacity
          onPress={handleCopyEns}
          activeOpacity={0.7}
          accessibilityLabel={t("profile.verifiedEnsName", { name: ensName })}
          className="px-2 py-0.5 bg-theme-neutrals-800 rounded-md flex-row items-center"
        >
          <Icon name="Globe" size={11} color="#A1A1AA" />
          <Text className="text-theme-neutrals-300 text-[11px] font-medium ml-1">
            {ensName}
          </Text>
        </TouchableOpacity>
      )}
    </>
  );
  const identity = (
    <>
          <View className="flex-row flex-wrap items-end gap-x-1.5" style={scroller ? { justifyContent: "center" } : undefined}>
            <Text ref={identityRef} onLayout={measureIdentity} className="text-white font-bold" numberOfLines={2} style={{ flexShrink: 1, fontSize: scroller ? 22 : 24, lineHeight: scroller ? 28 : 30, textAlign: scroller ? "center" : "left" }}>{displayName}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 7, maxWidth: "100%" }}>
              {badgeLayout.beside.map(nameBadge)}
            </View>
          </View>

          {/* Wraps, so a long handle plus the .eth / follows-you / patron
              chips drop to a second line instead of running off the edge, and
              a handle too long for a line on its own truncates. */}
          <View className="flex-row flex-wrap items-center mt-0.5 gap-2">
              {badgeLayout.under.map(nameBadge)}
            {hasUsername && (
              <TouchableOpacity onPress={handleCopyUsername} activeOpacity={0.7} style={{ flexShrink: 1, maxWidth: "100%" }}>
                <Text className="text-zinc-400" style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={1}>@{username}</Text>
              </TouchableOpacity>
            )}
            {/* Nobody has claimed this wallet: its address is all there is to go by. */}
            {!hasUsername && !isOwnProfile && !!address && (
              <TouchableOpacity
                onPress={() => { copyToClipboard(address); toastSuccess(t("ensCard.copied")); }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t("ensCard.copyAddress")}
                hitSlop={8}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" }}
              >
                <Text className="text-zinc-400" style={{ flexShrink: 1, fontSize: 12, lineHeight: 17 }}>{address}</Text>
                <Icon name="Copy" size={13} color="#808089" />
              </TouchableOpacity>
            )}
            {!media && identityDetails}
            {followsYouChip}
          </View>
    </>
  );
  const bioBlock = (
    <>
          {!!displayBio && (
            <View className={media ? undefined : "mt-3"}>
              <ProfileReveal enabled={scroller} open={expanded} resizeOnly>
                <ProfileBio text={displayBio} centered={scroller} compact={immersive} numberOfLines={!media || expanded ? undefined : scroller ? 3 : 2} />
              </ProfileReveal>
            </View>
          )}
    </>
  );

  return (
    <View ref={profileRef} collapsable={false} onLayout={measureIdentity}>
      <ProfileReveal enabled={scroller} open={!scroller || expanded} fixedHeight={108}>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => onOpenImage("cover")}
        onLongPress={() => imageMenu.open("cover")}
        delayLongPress={450}
        accessibilityRole="button"
        accessibilityLabel={t("profile.viewCoverImage")}
      >
        {/* Align the cover with the full-width details and pinned community. */}
        <View
          ref={imageMenu.coverRef}
          collapsable={false}
          className={isMinimal || cinematicPhone ? "overflow-hidden" : "rounded-t-xl overflow-hidden"}
          style={[immersive ? { aspectRatio: 3 } : { height: media ? 108 : PROFILE_COVER_HEIGHT }, profileCoverCorners(themeChoice, windowWidth)]}
        >
          {/* coverUrl is the unsized original (the viewer opens it too); expo-image
              decodes it at banner size where ImageBackground decoded every pixel.
              A cover in Supabase Storage is fetched at banner width as well. */}
          <Animated.View style={[StyleSheet.absoluteFill, coverHidden]}>
          {/* The same wash as the opening placeholder, until the cover is in. */}
          <SkeletonBlock style={[StyleSheet.absoluteFill, { borderRadius: 0 }]} />
          <SmartImage
            source={
              coverUrl === "default-banner"
                ? FallbackBanner
                : { uri: storageImage(coverUrl as string, windowWidth) }
            }
            recyclingKey={coverUrl}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            onLoad={paneArt ? () => paneArt("cover") : undefined}
          />
          </Animated.View>
        </View>
      </TouchableOpacity>
      </ProfileReveal>
      {media && (
        <MediaProfileSummary scroller={scroller} avatar={avatar} actions={actions}
          identity={identity} bio={bioBlock} expanded={expanded} toggle={() => setExpanded(!expanded)}
          following={followingItem?.value} followers={followersItem?.value} likes={likesReceivedOf(socials)}
          onStatPress={onStatPress ? key => onStatPress(key) : undefined}
        />
      )}

      <View collapsable={false} style={{ paddingHorizontal: cinematicPhone ? 16 : 20, paddingBottom: featuredCommunity ? 16 : undefined }} className={featuredCommunity?.banner_url ? 'page-surface dark-surface' : 'page-surface'}>
        <ProfileReveal enabled={media} open={!media || expanded}>
        <PinnedCommunityWash community={featuredCommunity} />
        {!media && (
          <View className="flex-row items-start justify-between" style={{ marginTop: -48 }}>
            {avatar}
            {actions}
          </View>
        )}
        <View className="mt-2">
          {media ? (
            <View className="flex-row items-center mt-0.5 gap-2 flex-wrap" style={scroller ? { justifyContent: "center" } : undefined}>
              {identityDetails}
            </View>
          ) : identity}

          {!media && bioBlock}

          {/* The song under the bio: tap to play; may start by itself for visitors. */}
          <ProfileSongRow customs={customs} isOwn={!!isOwnProfile} />
          {/* What they're playing on Riftn right now, with Listen along. */}
          <ListeningCard address={address} isOwn={!!isOwnProfile} customs={customs} />

          <ProfileFieldsList fields={profileFields} />
          <ProfileExperience experience={experience} />
          {localTime ? (
            <Text className="mt-1 text-sm text-zinc-400">
              {localTimeLine(t as never, localTime, publicTimeZone)}
            </Text>
          ) : null}

          <View className="flex-row flex-wrap items-center mt-3" style={{ columnGap: 12, rowGap: 4 }}>
            {!media && <>
            {followingItem && (
              <TouchableOpacity
                onPress={onStatPress ? () => onStatPress("following") : undefined}
                activeOpacity={onStatPress ? 0.7 : 1}
                hitSlop={STAT_HIT_SLOP}
              >
                <Text style={{ fontSize: 14, lineHeight: 20 }}>
                  <Text className="text-white font-bold">{formatCount(followingItem.value)}</Text>
                  <Text className="text-zinc-400"> {t("profile.following")}</Text>
                </Text>
              </TouchableOpacity>
            )}
            {followersItem && (
              <TouchableOpacity
                onPress={onStatPress ? () => onStatPress("followers") : undefined}
                activeOpacity={onStatPress ? 0.7 : 1}
                hitSlop={STAT_HIT_SLOP}
              >
                <Text style={{ fontSize: 14, lineHeight: 20 }}>
                  <Text className="text-white font-bold">{formatCount(followersItem.value)}</Text>
                  <Text className="text-zinc-400"> {countWord(t("profile.followers"), followersItem.value)}</Text>
                </Text>
              </TouchableOpacity>
            )}
            </>}
            {/* `socials` is the whole account record, so the self-reported
                counts under its `customs` come along with the links. */}
            {followersItem && (
              <TotalReachPill
                wallet={address}
                source={socials as Record<string, unknown> | undefined}
                followers={followersItem.value}
              />
            )}
            {/* Colourful: the joined date joins the counts as one slim line (still plain text). */}
            {colourful && <JoinedInfo date={joinedDate} />}
            {!!bio && showBioTranslate && (
              <TranslateButton
                isTranslated={isBioTranslated}
                isLoading={isTranslatingBio}
                onTranslate={handleTranslateBio}
                onShowOriginal={handleShowOriginalBio}
                inline
              />
            )}
          </View>
          {/* The joined date and the social links get their own line under the counts. */}
          <View className="flex-row flex-wrap items-center" style={{ marginTop: 6, columnGap: 12, rowGap: 4 }}>
            {!colourful && <JoinedInfo date={joinedDate} />}
            <ProfileLinksPill source={socials as Record<string, unknown> | undefined} />
          </View>
        </View>

        {/* Mutual followers. Nothing is reserved while the request runs: a
            profile with no mutuals must not show an empty bar under the
            counts, so the row only appears once there is someone to show. */}
        <MutualFollowers mutuals={mutuals || []} totalCount={mutualsTotal} />

        {/* Badge Museum: the rarest earned medals under the counts, only
            when the owner has switched it on in Settings (off by default). */}
        {!isBlocked && <BadgeMuseumPanel address={address || username} />}

        {/* Stories they keep on their profile, in named circles. */}
        {!isBlocked && <StoryHighlights key={address} address={address} />}

        {/* The streamer ladder. Renders nothing until a stream has ended,
            so a non-streamer's profile is unchanged. */}
        {isOwnProfile && !isBlocked && <StreamerLevelCard address={address} className="mt-3" />}

        {/* The creator's stream pet, for everyone. Nothing for someone without one. */}
        {!isBlocked && <ProfilePetCard address={address} own={isOwnProfile} className="mt-3" />}
        </ProfileReveal>

        {/* Followers can subscribe to the creator's pinned plans. */}
        {!isOwnProfile && !isBlocked && isFollowing && plansLoading && !hasPlans ? (
          <View style={[btn, s.subscribePlaceholder]} />
        ) : (
          !isOwnProfile && !isBlocked && isFollowing && hasPlans && !!onSubscribe && (
            <TouchableOpacity
              onPress={onSubscribe}
              activeOpacity={0.7}
              style={[btn, { marginTop: 12, paddingHorizontal: 0 }]}
            >
              {glassLayers}
              <View style={s.glassBtnContent}>
                <Icon name="Star" size={14} color="#fff" />
                <Text style={s.glassBtnLabel}>{t("profile.subscribeNow")}</Text>
              </View>
            </TouchableOpacity>
          )
        )}

        {!hasUsername && (
          <View className="mt-3 bg-theme-neutrals-800/60 rounded-lg p-3">
            <Text className="text-theme-neutrals-200 text-xs leading-4">
              {t("profile.notFullyJoined")}
            </Text>
          </View>
        )}
      </View>
      <ProfileImageMenu
        target={imageMenu.target}
        onClose={imageMenu.close}
        canEdit={false}
        onMoment={moment ? () => void openMoments() : undefined}
        onView={moment ? (kind) => onOpenImage(kind) : undefined}
        imageUrl={(kind) => {
          const url = kind === "avatar" ? (avatarFullUrl || avatarUrl) : coverUrl;
          return url && !url.startsWith("default") ? url : undefined;
        }}
        hasImage={() => false}
      />
    </View>
  );
};

// Immersive: Follow and Edit Profile are the one solid key of the header.
const KEY_INK = "#0f0f0f";
const s = StyleSheet.create({
  roundBtn: { height: 40, borderRadius: 20 },
  roundFill: { backgroundColor: "#27272a", borderRadius: 20 },
  solidFill: { backgroundColor: "#fff" },
  solidKey: { paddingHorizontal: 18 },
  roundIconBtn: { width: 40 },
  solidKeyLabel: { color: KEY_INK, fontSize: 14 },
  glassBtn: {
    height: BTN_H,
    paddingHorizontal: 16,
    borderRadius: BTN_RADIUS,
    overflow: "hidden",
  },
  // Same box the real row/button occupies, so the mutuals-loading and
  // plans-loading states don't change the header's height once real content
  // (or nothing) replaces them.
  subscribePlaceholder: {
    marginTop: 12,
    paddingHorizontal: 0,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  cfGlass: {
    borderRadius: BTN_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(167,139,250,0.45)",
    overflow: "hidden",
  },
  cfFollow: {
    borderWidth: 0,
    boxShadow: "0px 6px 18px rgba(193,63,217,0.45)",
  },
  iconBtn: {
    width: BTN_H,
    paddingHorizontal: 0,
  },
  minimalBtn: {
    height: 44,
    borderWidth: 1,
    borderColor: MINIMAL_HAIRLINE,
  },
  minimalIconBtn: {
    width: 44,
  },
  glassOverlay: {
    backgroundColor: "rgba(24,24,27,0.3)",
    borderRadius: BTN_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  glassBtnContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  followingTick: {
    marginRight: -1,
  },
  glassBtnLabel: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
});

export default UserProfileHeader;
