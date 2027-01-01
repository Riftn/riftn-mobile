import { profileAvatarRadius } from "../../libs/avatar-shape";
import { PROFILE_AVATAR_SIZE, PROFILE_COVER_HEIGHT, profileCoverCorners, useProfileIdentityLayout } from './useProfileCollapse';
import BadgeArtwork from "../common/BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { View, Text, TouchableOpacity, Pressable, ActivityIndicator, StyleSheet, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { ProfilePullRing, useProfileAvatarPop, useProfileCoverHidden } from "./ProfilePullRefresh";
import { useProfilePaneArt } from "./usePaneHandover";
import { useFaceHold } from "./useFaceHold";
import SkeletonBlock from "../Feed/SkeletonBlock";
import GlassModal from "../ui/GlassModal";
import { Image } from "react-native";
import SmartImage from "../common/SmartImage";
import { useProfileLobby, LobbyOrbit } from "../games/LobbyDetails";
import Avatar from "../common/Avatar";
import ProfileImageMenu, { useProfileImageMenu, type ProfileImageKind } from "./ProfileImageMenu";
import LiquidGlass from "../ui/LiquidGlass";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { useOwnAvatarTarget } from "../../libs/signInHandoff";
import { ScreenNames } from "../../navigation/ScreenNames";
import { openBadgePromotion, openBadgeShowcase } from "../../libs/badgeShowcase";
import { useTranslation } from "react-i18next";

import { copyToClipboard } from "../../libs";
import { useUser, useAuthActions } from "../../context/AuthContext";
import {
  getAvatarUrl,
  getCoverUrl,
  getBadgeName,
  getProfileBadgeStyle,
  PROFILE_BADGE_SIZE,
  getBadgeUrl,
  getDefaultBanner,
  resolveBadgeBalance,
  resolveBadgeLock,
  resolveBadgeUsername,
} from "../../libs/misc";
import StreamerLevelCard from "../Live/StreamerLevelCard";
import ProfilePetCard from "../Pet/PetCard";
import StreamerBadge from "../Live/StreamerBadge";
import { useBadgeCeremony } from "../../hooks/useBadgeCeremony";
import { ensProfileUrl } from "../../libs/ens-handle";
import { truncateAddress } from "../../libs/strings.util";
import { formatJoinedDate } from "../../libs/date.util";
import { resolveCount } from "../../libs/numbers.util";
import { formatCount } from "../../libs/format-count";
import { shareProfile } from "../../libs/misc";
import CopyAddressSheet from "../Wallet/CopyAddressSheet";
import * as ImagePicker from "expo-image-picker";

import {
  openCroppedImagePicker,
  resizeAndCompress,
  createRNImageFile,
  AVATAR_UPLOAD_SIDE,
} from "../../libs/assets.util";
import { runWithPermissions } from "../../libs/permissions.util";
import { AuthService } from "../../services/auth.service";
import { toastError, toastSuccess } from "../../libs/toast";
import { ShareLinks } from "../../navigation/linking.config";
import NewMemberChip from "../common/NewMemberChip";
import ImageViewerModal from "../common/ImageViewerModal";
import EarlySupporterChip from "../common/EarlySupporterChip";
import { showEarlySupporterBadge } from "../../libs/earlySupporterPref";
import { BadgeMuseumPanel } from "./BadgeMuseum";
import { CategoryBadge } from "./ProfileNameBadges";
import { readBadgeLayout, type NameBadgeId } from "../../libs/badgeOrder";
import Icon from "../ui/Icon";
import { WRAP_YEAR, wrapUpInSeason } from "../../libs/year-wrap";
import { personName, shortWallet } from "../../libs/person-name";
import { useMilestones } from "../../hooks/useMilestones";
import ShareToDmSheet from "../DM/ShareToDmSheet";
import ProfileBio from "./ProfileBio";
import { AVATAR_RATIO, useCoverEditor } from "./useCoverEditor";
import ProfileSongRow from "./ProfileSongRow";
import ListeningCard from "./ListeningCard";
import JoinedInfo from "./JoinedInfo";
import { ColourfulAvatarRing } from "./ColourfulProfile";
import { useColourful } from "../DM/ColourfulChat";
import TotalReachPill from "./TotalReachPill";
import MomentArchive from "./MomentArchive";
import StoryHighlights from "./StoryHighlights";
import { MomentAvatarOutline, useFaceMoment, useOpenMoments } from "../Stories/MomentPeek";
import ProfileLinksPill from "./ProfileLinksPill";
import { useAppTheme } from "../../context/ThemeContext";
import MediaProfileSummary from "../Profile/MediaProfileSummary";
import ProfileReveal from "../Profile/ProfileReveal";
import { likesReceivedOf } from "../Profile/useProfileDislikesCount";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import { useIsUserLive } from "../../hooks/useIsUserLive";
import { MINIMAL_HAIRLINE } from "../../theme/minimal";
import type { Community } from "../../types/community";
import { PinnedCommunityWash } from "../Communities/PinnedCommunityStage";
import ProfileFieldsList from "./ProfileFieldsList";
import ProfileExperience from "./ProfileExperience";
import { localTimeLine, useProfileLocalTime } from "../../hooks/useProfileLocalTime";
import { countWord } from '../../libs/count-word';

// Minimal header buttons: no glass slab, just a 1px outline, and a 44pt box so
// losing the padded pill does not shrink the tap target.
// The fill sits on an inner layer: on the button itself it would take the
// shared outlined control look.
const ROUND_BUTTON = { height: 40, borderRadius: 20, overflow: "hidden" as const };
const MINIMAL_OUTLINE_BUTTON = {
  height: 44,
  borderWidth: 1,
  borderColor: MINIMAL_HAIRLINE,
  backgroundColor: "transparent",
} as const;

const ProfileHeader = ({ featuredCommunity, onIdentityBottom, onActionsBottom }: { featuredCommunity?: Community | null; onIdentityBottom?: (bottom: number) => void; onActionsBottom?: (bottom: number) => void }) => {
  const { profileRef, identityRef, actionsRef, measureIdentity } = useProfileIdentityLayout(onIdentityBottom, onActionsBottom);
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const { theme, themeChoice, isMinimal, colors } = useAppTheme();
  const scroller = theme === "scroller";
  const immersive = theme === "immersive";
  const media = scroller || theme === "immersive";
  const faceRadius = profileAvatarRadius(themeChoice, PROFILE_AVATAR_SIZE);
  const [expanded, setExpanded] = React.useState(false);
  const colourful = useColourful();
  const coverHidden = useProfileCoverHidden();
  const paneArt = useProfilePaneArt();
  const avatarPop = useProfileAvatarPop();
  const cinematicPhone = useCinematicPhone();
  // The cover is full-bleed, so it is fetched at the window's own (live) width.
  const { width: COVER_WIDTH_PT } = useWindowDimensions();
  const user = useUser() as any;
  React.useEffect(() => setExpanded(false), [theme, user?.walletAddress]);
  const localTime = useProfileLocalTime(user?.customs?.publicTimeZone);
  const { refreshUser, patchUser } = useAuthActions();
  const [copyAddressVisible, setCopyAddressVisible] = useState(false);
  // The reader's chosen language, not the handset's: a Turkish reader on an
  // English phone was being served "translations" back into English.
  //
  // Left on-demand deliberately, unlike every other surface — this is the
  // signed-in user's OWN bio, which they wrote. Auto-translating someone's own
  // words back at them is not the parity anyone wanted.
  const [pendingPhoto, setPendingPhoto] = useState<string | null | undefined>(undefined);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [localAvatarUri, setLocalAvatarUri] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [localCoverUri, setLocalCoverUri] = useState<string | null>(null);

  const displayName = personName(user, shortWallet(user?.walletAddress || user?.address));
  const username = user?.username || user?.address || "";
  const address = user?.walletAddress || user?.address || "";
  useEffect(() => setPendingPhoto(undefined), [address]);
  // The chips by the name (new member, early supporter and the milestone
  // badges) follow your Badge Museum switch: off means none.
  const { data: museum } = useMilestones(address);
  const showBadgeChips = !!museum && !museum.hidden;
  // An alias, not a rename — `username` above is untouched by it, and every
  // share link on this screen still points at the username URL.
  const ensName = user?.ensName || "";

  const shortAddr = truncateAddress(address, 5, 5);
  const live = useIsUserLive(address, user?.username);
  const moment = useFaceMoment(address);
  const lobby = useProfileLobby(address, live || !!moment);
  const openMoments = useOpenMoments(address);
  // Explicit sizes: this avatar renders at 88pt, well above the 48pt default
  // getAvatarUrl assumes for feed and comment rows, and the cover is full-bleed.
  const avatarUrl = getAvatarUrl(user?.avatarImageUrl, PROFILE_AVATAR_SIZE);
  const hasFace = !!localAvatarUri || (!!avatarUrl && avatarUrl !== "default-avatar");
  useEffect(() => { if (!hasFace) paneArt?.("avatar"); }, [hasFace, paneArt]);
  const faceDrawn = useFaceHold(hasFace);
  const coverUrl = getCoverUrl(user?.coverImageUrl, COVER_WIDTH_PT);
  // Both are tappable and open the pinch-zoom viewer, which has to be handed the
  // original — the sized versions above are for the 88pt/140pt boxes on screen,
  // and blowing one of those up to fullscreen is exactly the softness the
  // sizing is meant to be invisible at. `0` / no width means no transform.
  const avatarFullUrl = getAvatarUrl(user?.avatarImageUrl, 0);
  const coverFullUrl = getCoverUrl(user?.coverImageUrl);
  const badgeVal = resolveBadgeBalance(user as any);
  // The lock alongside the balance: a tier earned before the ladder moved is
  // still theirs, and the badge here has to agree with the one on their posts.
  const badgeLock = resolveBadgeLock(user as any);
  // The handle too: a granted account wears its tier here and on its posts,
  // the same way it does on the website.
  const badgeCtx = { lock: badgeLock, username: resolveBadgeUsername(user as any) };
  const badge = getBadgeName(badgeVal, badgeCtx);
  const badgeImage = getBadgeUrl(badgeVal, badgeCtx);

  // Badges by the name, in the order the owner arranged them (Requests
  // 0c38db9c, Settings > Badge Museum > Arrange badges): some beside the
  // name, some under it, next to the @handle.
  const badgeLayout = readBadgeLayout(user?.customs as Record<string, unknown> | undefined);
  const nameBadge = (id: NameBadgeId) => {
    switch (id) {
      case "nft":
        return (
          <PremiumMark key={id} address={address} size={PROFILE_BADGE_SIZE} style={{ height: 30 }}>
            {badge && badgeImage ? (
              <Pressable
                ref={badgeSlotRef}
                collapsable={false}
                style={{ height: 30, justifyContent: "center" }}
                hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                onPress={() => openBadgeShowcase(badge, badgeSlotRef.current, address || username)}
              >
                <BadgeArtwork
                  source={badgeImage as any}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                  style={getProfileBadgeStyle(badgeImage as number)}
                />
              </Pressable>
            ) : null}
          </PremiumMark>
        );
      case "streamer":
        return <StreamerBadge key={id} address={address} canSelect />;
      case "early":
        return showEarlySupporterBadge(user?.customs as Record<string, unknown> | undefined, showBadgeChips) ? <EarlySupporterChip key={id} address={address} username={user?.username} /> : null;
      case "category":
        return <CategoryBadge key={id} customs={user?.customs as Record<string, unknown> | undefined} />;
      default:
        return null;
    }
  };
  // Badge promotion. This header only ever draws the signed-in user, so the
  // ceremony is always looking at its own holder. It opens the badge showcase
  // with the ceremony as its opening, flying out of the badge beside the name
  // exactly as a tap on it would.
  const badgeSlotRef = useRef<View>(null);
  const { ceremony, dismiss } = useBadgeCeremony({
    enabled: true,
    address,
    tier: badge,
    settled: typeof (user as any)?.badgeBalance === "number",
  });
  useEffect(() => {
    if (!ceremony) return;
    openBadgePromotion(ceremony.from, ceremony.to, badgeSlotRef.current);
    // Marked seen as it starts: the showcase owns it from here.
    dismiss();
  }, [ceremony, dismiss]);

  // account_info returns followers/followings as arrays of addresses (or a
  // plain number elsewhere) — resolveCount normalises both to a count.
  const followersCount = resolveCount(user?.followers, (user as any)?.follower_count);
  const followingCount = resolveCount(user?.followings, (user as any)?.following_count);

  // Deterministic default banner based on user ID/address
  const defaultBanner = useMemo(
    () => getDefaultBanner(user?.address || ""),
    [user?.address]
  );

  const createdAtFormatted = useMemo(
    () => formatJoinedDate(user?.createdAt) || undefined,
    [user?.createdAt]
  );

  const aboutText = (user?.aboutMe || "").trim();

  const [shareDmOpen, setShareDmOpen] = useState(false);
  const handleShare = useCallback(async () => {
    const profileSlug = username || address;
    if (!profileSlug) return;
    const url = ShareLinks.profile(profileSlug);
    const message = t("copy.d70477ce3733", { defaultValue: "Check out my Riftn profile {{value1}}", value1: url });
    await shareProfile(url, message);
  }, [username, address, t]);

  // In place, as on other people's profiles, rather than a pushed screen.
  const [viewerImages, setViewerImages] = useState<string[] | null>(null);
  // Handed the sized copies on screen; the viewer finds the originals itself.
  const openViewer = useCallback((uri?: string) => {
    if (uri) setViewerImages([uri]);
  }, []);

  const goToFollowList = useCallback(
    (tab: "followers" | "following") => {
      if (!address) return;
      navigation.navigate(ScreenNames.FollowList, {
        address,
        username: user?.username,
        initialTab: tab,
        hideFollowers: user?.hideFollowers,
        isOwnProfile: true,
      });
    },
    [address, user?.username, user?.hideFollowers, navigation]
  );

  const processAndUpload = useCallback(
    async (kind: "avatar" | "cover", uri: string) => {
      const isAvatar = kind === "avatar";
      try {
        isAvatar ? setUploadingAvatar(true) : setUploadingCover(true);
        const target = isAvatar
          ? { width: AVATAR_UPLOAD_SIDE, height: AVATAR_UPLOAD_SIDE }
          : { width: 1500, height: 500 };
        const manipUri = await resizeAndCompress(uri, {
          width: target.width,
          height: target.height,
          compress: 0.85,
          format: "jpeg",
        });
        if (isAvatar) setLocalAvatarUri(manipUri);
        else setLocalCoverUri(manipUri);
        const file = createRNImageFile(manipUri, kind);
        const payload = isAvatar
          ? { avatar: file, avatarImg: file }
          : { cover: file, coverImg: file };
        await AuthService.updateProfile(payload);
        if (isAvatar) {
          await patchUser?.({ avatarImageUrl: `${user?.avatarImageUrl || ""}` });
        } else {
          await patchUser?.({ coverImageUrl: `${user?.coverImageUrl || ""}` });
        }
        await refreshUser?.();
        toastSuccess(isAvatar ? t("profile.avatarUpdated") : t("profile.coverUpdated"));
      } catch (e) {
        toastError(e, t("stores.uploadFailed"));
        if (isAvatar) setLocalAvatarUri(null);
        else setLocalCoverUri(null);
      } finally {
        isAvatar ? setUploadingAvatar(false) : setUploadingCover(false);
      }
    },
    [user, patchUser, refreshUser, t]
  );

  const startChangeAvatar = useCallback(async () => {
    try {
      await runWithPermissions(["photos"], async () => {
        const pickedUri = await openCroppedImagePicker({
          width: AVATAR_UPLOAD_SIDE,
          height: AVATAR_UPLOAD_SIDE,
          circle: false,
          quality: 0.9,
          forceJpg: true,
          keepGif: true,
        });
        if (!pickedUri) return;
        setPendingPhoto(pickedUri);
      });
    } catch (e) {
      toastError(e, t("profile.couldNotPickImage"));
    }
  }, [processAndUpload, t]);

  const { pickCover, editCurrent: editCover, editor: coverEditor } = useCoverEditor(useCallback((uri: string) => {
    setLocalCoverUri(uri);
    void processAndUpload("cover", uri);
  }, [processAndUpload]));
  const { editCurrent: editAvatar, editor: avatarEditor } = useCoverEditor(useCallback((uri: string) => {
    setPendingPhoto(uri);
  }, []), AVATAR_RATIO);
  const startChangeCover = useCallback(async () => {
    try {
      await runWithPermissions(["photos"], pickCover);
    } catch (e) {
      toastError(e, t("profile.couldNotPickImage"));
    }
  }, [pickCover, t]);

  // Hold the picture or banner: Change, Paste, Copy, Delete.
  const imageMenu = useProfileImageMenu(faceRadius);
  // A log-in landing here sends the account's picture into this one.
  const ownAvatarRef = useRef<View>(null);
  const ownAvatarHidden = useOwnAvatarTarget(ownAvatarRef, faceRadius, useIsFocused());
  const removeImage = useCallback(
    async (kind: ProfileImageKind) => {
      const isAvatar = kind === "avatar";
      try {
        isAvatar ? setUploadingAvatar(true) : setUploadingCover(true);
        await AuthService.updateProfile(isAvatar ? { removeAvatar: true } : { removeCover: true });
        if (isAvatar) setLocalAvatarUri(null);
        else setLocalCoverUri(null);
        await patchUser?.(isAvatar ? { avatarImageUrl: "" } : { coverImageUrl: "" });
        await refreshUser?.();
        toastSuccess(t("copy.4118fb4fed0e"));
      } catch (e) {
        toastError(e, t("settings.failedUpdateProfile"));
      } finally {
        isAvatar ? setUploadingAvatar(false) : setUploadingCover(false);
      }
    },
    [patchUser, refreshUser, t]
  );
  const hasAvatar = !!localAvatarUri || avatarFullUrl !== "default-avatar";
  const hasCover = !!localCoverUri || coverFullUrl !== "default-banner";

  // A ring round the photo touches it, so the photo drops its own edge.
  const ringed = colourful || live || !!lobby.open || !!moment;
  const avatar = (
          <Animated.View ref={imageMenu.avatarRef as any} collapsable={false} style={avatarPop}>
            <View ref={ownAvatarRef} collapsable={false} style={ownAvatarHidden ? { opacity: 0 } : undefined}>
            {colourful && <ColourfulAvatarRing size={PROFILE_AVATAR_SIZE} radius={faceRadius} />}
            <Avatar
              uri={avatarUrl === "default-avatar" ? undefined : avatarUrl}
              name={displayName}
              size={PROFILE_AVATAR_SIZE}
              radius={faceRadius}
              style={ringed ? { borderWidth: 0, backgroundColor: "#18181b" } : immersive ? { borderWidth: 4, borderColor: colors.background, backgroundColor: colors.background } : { borderWidth: 1.5, borderColor: "#18181b", backgroundColor: "#18181b" }}
              live={live}
              liveOrbit="flush"
              onLongPress={() => imageMenu.open("avatar")}
              onPress={lobby.open ?? (() =>
                moment
                  ? imageMenu.open("avatar", true)
                  : openViewer(
                      localAvatarUri || (avatarUrl === "default-avatar" ? undefined : avatarUrl)
                    ))
              }
              steady
              onLoad={() => { faceDrawn(); paneArt?.("avatar"); }}
            />
            {lobby.details}
            {lobby.open && <LobbyOrbit size={PROFILE_AVATAR_SIZE} radius={faceRadius} />}
            <MomentAvatarOutline peek={live ? null : moment} radius={faceRadius} orbit={{ size: PROFILE_AVATAR_SIZE }} />
            </View>
            <ProfilePullRing size={PROFILE_AVATAR_SIZE} radius={faceRadius} color={colors.accent} />
            <TouchableOpacity
              onPress={startChangeAvatar}
              className="absolute right-0 bottom-0 dark-surface bg-black/60 rounded-lg p-1.5 border border-white/20"
              accessibilityLabel={t("profile.changeAvatar")}
              activeOpacity={0.85}
            >
              <Icon name="Camera" size={13} color="#fff" />
            </TouchableOpacity>
            {uploadingAvatar && (
              <View className="absolute inset-0 items-center justify-center">
                <ActivityIndicator color="#fff" />
              </View>
            )}
          </Animated.View>
  );
  // Yours alone, and in season only. Beside it Edit keeps just its pencil, so the row fits.
  const wrapUp = wrapUpInSeason() ? t("wrapUp.button", { year: WRAP_YEAR, defaultValue: "{{year}} wrap up" }) : null;
  const openWrapUp = () => navigation.navigate(ScreenNames.WrapUp);
  const actions = (
    <>
          {isMinimal || media ? (
            <View ref={actionsRef} collapsable={false} onLayout={measureIdentity} className="flex-row items-center gap-2 self-start" style={media ? { alignSelf: scroller ? "center" : "flex-end", justifyContent: scroller ? "center" : "flex-end", flexWrap: "wrap", maxWidth: "100%" } : { marginTop: 60, marginRight: cinematicPhone ? -4 : -8 }}>
              {wrapUp && (
                <TouchableOpacity
                  onPress={openWrapUp}
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  className="px-4 flex-row items-center"
                  style={[immersive ? ROUND_BUTTON : media ? { height: 40, backgroundColor: "#252528", borderRadius: 20 } : MINIMAL_OUTLINE_BUTTON]}
                >
                  {immersive && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#27272a" }]} />}
                  <View className="flex-row items-center" style={{ gap: 6 }}>
                    <Icon name="Trophy" size={15} color="#fff" />
                    <Text className="font-semibold text-[13px]" style={{ color: "#fff" }}>{wrapUp}</Text>
                  </View>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => navigation.navigate(ScreenNames.EditProfile)}
                accessibilityLabel={t("settings.editProfile")}
                activeOpacity={0.85}
                className={wrapUp ? "items-center justify-center" : "px-4 flex-row items-center"}
                style={[immersive ? ROUND_BUTTON : media ? { height: 40, backgroundColor: "#252528", borderRadius: 20 } : MINIMAL_OUTLINE_BUTTON, !!wrapUp && { width: immersive ? 40 : 44 }]}
              >
                {immersive && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#fff" }]} />}
                <View className="flex-row items-center" style={{ gap: 6 }}>
                  <Icon name="Pencil" size={14} color={immersive ? "#0f0f0f" : "#fff"} />
                  {!wrapUp && <Text className="font-semibold text-[13px]" style={{ color: immersive ? "#0f0f0f" : "#fff" }}>{t("screens.editProfile")}</Text>}
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShareDmOpen(true)}
                accessibilityLabel={t("profileOptions.shareProfile")}
                activeOpacity={0.85}
                className="items-center justify-center"
                style={[immersive ? ROUND_BUTTON : media ? { height: 40, backgroundColor: "#252528", borderRadius: 20 } : MINIMAL_OUTLINE_BUTTON, { width: immersive ? 40 : 44 }]}
              >
                {immersive && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#27272a" }]} />}
                <View><Icon name="Share" size={16} color="#fff" /></View>
              </TouchableOpacity>
            </View>
          ) : (
          <View ref={actionsRef} collapsable={false} onLayout={measureIdentity} className="flex-row items-center gap-2 self-start" style={{ marginTop: 60, marginRight: cinematicPhone ? -4 : -8 }}>
            {wrapUp && (
              <LiquidGlass className="rounded-xl" intensity={40} noBlur>
                <TouchableOpacity
                  onPress={openWrapUp}
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  className="px-4 flex-row items-center"
                  style={{ height: 36, gap: 6 }}
                >
                  <Icon name="Trophy" size={15} color="#fff" />
                  <Text className="text-white font-semibold text-[13px]">{wrapUp}</Text>
                </TouchableOpacity>
              </LiquidGlass>
            )}
            <LiquidGlass className="rounded-xl" intensity={40} noBlur>
              <TouchableOpacity
                onPress={() => navigation.navigate(ScreenNames.EditProfile)}
                accessibilityLabel={t("settings.editProfile")}
                activeOpacity={0.85}
                className={wrapUp ? "items-center justify-center" : "px-4 flex-row items-center"}
                style={wrapUp ? { height: 36, width: 36 } : { height: 36, gap: 6 }}
              >
                <Icon name="Pencil" size={wrapUp ? 16 : 14} color="#fff" />
                {!wrapUp && <Text className="text-white font-semibold text-[13px]">{t("screens.editProfile")}</Text>}
              </TouchableOpacity>
            </LiquidGlass>
            <TouchableOpacity
              onPress={() => setShareDmOpen(true)}
              accessibilityLabel={t("profileOptions.shareProfile")}
              activeOpacity={0.85}
            >
              <LiquidGlass className="rounded-xl" intensity={40} noBlur>
                <View className="items-center justify-center" style={{ width: 36, height: 36 }}>
                  <Icon name="Share" size={16} color="#fff" />
                </View>
              </LiquidGlass>
            </TouchableOpacity>
          </View>
          )}
    </>
  );
  const identityDetails = (
    <>
      {!!address && (
        <View className="flex-row items-center">
          <View style={{ marginRight: 4 }}><Icon name="Wallet" size={13} color="#808089" /></View>
          <Text className="text-zinc-400 text-xs mr-1" numberOfLines={1}>
            {shortAddr}
          </Text>
          <TouchableOpacity
            onPress={() => setCopyAddressVisible(true)}
            accessibilityLabel={t("wallet.copyAddress")}
            hitSlop={{ top: 16, right: 16, bottom: 16, left: 16 }}
          >
            <Icon name="Copy" size={13} color="#808089" />
          </TouchableOpacity>
        </View>
      )}
      {/* Beside the handle, never instead of it. Tapping copies the .eth
          URL rather than the bare name — that is the half a recipient
          can act on, and the reason to have claimed one. */}
      {!!ensName && (
        <TouchableOpacity
          onPress={() => {
            copyToClipboard(ensProfileUrl(ensName));
            toastSuccess(t("profile.ensUrlCopied"));
          }}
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
      {showBadgeChips && (
        <>
          {/* Temporary — gone 30 days after signup, and immediately if they
              switch it off in Settings › Privacy. Renders nothing otherwise. */}
          <NewMemberChip address={address} />
        </>
      )}
    </>
  );
  const identity = (
    <>
          <View className="flex-row flex-wrap items-end gap-x-1.5" style={scroller ? { justifyContent: "center" } : undefined}>
            <Text ref={identityRef} onLayout={measureIdentity} className="text-white font-bold" numberOfLines={2} style={{ flexShrink: 1, fontSize: scroller ? 22 : 24, lineHeight: scroller ? 28 : 30, textAlign: scroller ? "center" : "left" }}>
              {displayName}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 7, maxWidth: "100%" }}>
              {badgeLayout.beside.map(nameBadge)}
            </View>
          </View>

          {/* Username + wallet address */}
          <View className="flex-row items-center mt-0.5 gap-2 flex-wrap" style={scroller ? { justifyContent: "center" } : undefined}>
              {badgeLayout.under.map(nameBadge)}
            {!!user?.username && (
              <TouchableOpacity onPress={() => copyToClipboard(username)} activeOpacity={0.7} style={{ flexShrink: 1, maxWidth: "100%" }}>
                <Text className="text-zinc-400" numberOfLines={1} style={{ fontSize: 15, lineHeight: 21 }}>@{username}</Text>
              </TouchableOpacity>
            )}
            {!media && identityDetails}
          </View>
    </>
  );
  const bioBlock = (
    <>
          {!!aboutText && (
            <View className={media ? undefined : "mt-3"}>
              {/* Your own bio is in your own words: no translate control, as on web. */}
              <ProfileReveal enabled={scroller} open={expanded} resizeOnly>
                <ProfileBio text={aboutText} centered={scroller} compact={immersive} numberOfLines={!media || expanded ? undefined : scroller ? 3 : 2} />
              </ProfileReveal>
            </View>
          )}
    </>
  );

  return (
    <View ref={profileRef} collapsable={false} onLayout={measureIdentity} className="w-full">
      {shareDmOpen && (username || address) && (
        <ShareToDmSheet visible url={ShareLinks.profile(username || address)} onClose={() => setShareDmOpen(false)} onSystemShare={handleShare} />
      )}
      {/* Cover */}
      <ProfileReveal enabled={scroller} open={!scroller || expanded} fixedHeight={108}>
      <TouchableOpacity
        activeOpacity={0.9}
        onLongPress={() => imageMenu.open("cover")}
        delayLongPress={450}
        onPress={() =>
          openViewer(
            localCoverUri ||
              (coverUrl !== "default-banner" ? coverUrl : undefined)
          )
        }
      >
        {/* Align the cover with the full-width details and pinned community. */}
        <View
          ref={imageMenu.coverRef}
          collapsable={false}
          className={isMinimal || cinematicPhone ? "overflow-hidden" : "rounded-t-xl overflow-hidden"}
          style={[immersive ? { aspectRatio: 3 } : { height: media ? 108 : PROFILE_COVER_HEIGHT }, profileCoverCorners(themeChoice, COVER_WIDTH_PT)]}
        >
          <Animated.View style={[StyleSheet.absoluteFill, coverHidden]}>
          {/* The same wash as the opening placeholder, until the cover is in. */}
          <SkeletonBlock style={[StyleSheet.absoluteFill, { borderRadius: 0 }]} />
          <SmartImage
            source={
              localCoverUri
                ? { uri: localCoverUri }
                : coverUrl === "default-banner"
                ? defaultBanner
                : { uri: coverUrl }
            }
            contentFit="cover"
            cachePolicy="memory-disk"
            style={{ width: "100%", height: "100%", opacity: uploadingCover ? 0.6 : 1 }}
            onLoad={paneArt ? () => paneArt("cover") : undefined}
          />
          </Animated.View>
          <TouchableOpacity
            onPress={startChangeCover}
            className="absolute right-2 bottom-2 dark-surface bg-black/50 rounded-xl p-2"
            accessibilityLabel={t("profile.changeCoverImage")}
            activeOpacity={0.85}
          >
            <Icon name="Camera" size={16} color="#fff" />
          </TouchableOpacity>
          {uploadingCover && (
            <View className="absolute inset-0 items-center justify-center">
              <ActivityIndicator color="#fff" />
            </View>
          )}
        </View>
      </TouchableOpacity>
      </ProfileReveal>
      {media && (
        <MediaProfileSummary scroller={scroller} avatar={avatar} actions={actions}
          identity={identity} bio={bioBlock} expanded={expanded} toggle={() => setExpanded(!expanded)}
          following={followingCount} followers={followersCount} likes={likesReceivedOf(user)}
          onStatPress={goToFollowList}
        />
      )}

      {/* Content */}
      <ProfileReveal enabled={media} open={!media || expanded}>
      <View collapsable={false} className={featuredCommunity?.banner_url ? 'page-surface dark-surface' : 'page-surface'} style={{ paddingHorizontal: cinematicPhone ? 16 : 20, paddingBottom: featuredCommunity ? 16 : undefined }}>
        <PinnedCommunityWash community={featuredCommunity} />
        {!media && (
          <View className="flex-row items-start justify-between" style={{ marginTop: -48 }}>
            {avatar}
            {actions}
          </View>
        )}
        <View className="mt-2">
          {media ? (
            <View className="flex-row items-center mt-0.5 gap-2 flex-wrap">
              {identityDetails}
            </View>
          ) : identity}

          {/* Bio */}
          {!media && bioBlock}

          {/* The song under the bio: tap to play. */}
          <ProfileSongRow customs={user?.customs as Record<string, unknown> | undefined} isOwn />
          {/* What you're playing on Riftn right now (others see it with Listen along). */}
          <ListeningCard address={(user as any)?.address} isOwn customs={user?.customs as Record<string, unknown> | undefined} />

          <ProfileFieldsList fields={(user as any)?.profileFields} />
          {/* Where you work: company logos, tap for every job and its dates. */}
          <ProfileExperience experience={(user as any)?.experience} />
          {localTime ? (
            <Text className="mt-1 text-sm text-zinc-400">
              {localTimeLine(t as never, localTime, user?.customs?.publicTimeZone)}
            </Text>
          ) : null}

          <View className="flex-row flex-wrap items-center mt-3" style={{ columnGap: 12, rowGap: 4 }}>
            {!media && <>
            <TouchableOpacity onPress={() => goToFollowList("following")} activeOpacity={0.7}>
              <Text style={{ fontSize: 14, lineHeight: 20 }}>
                <Text className="text-white font-bold">
                  {formatCount(followingCount)}
                </Text>
                <Text className="text-zinc-400"> {t("profile.following")}</Text>
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => goToFollowList("followers")} activeOpacity={0.7}>
              <Text style={{ fontSize: 14, lineHeight: 20 }}>
                <Text className="text-white font-bold">
                  {formatCount(followersCount)}
                </Text>
                <Text className="text-zinc-400"> {countWord(t("profile.followers"), followersCount)}</Text>
              </Text>
            </TouchableOpacity>
            </>}
            {/* Riftn followers plus the creator's own figures for their linked
                socials. Absent until a social carries a count. */}
            <TotalReachPill wallet={address} source={user} followers={followersCount} />
            {/* Colourful: the joined date joins the counts as one slim line (still plain text). */}
            {colourful && <JoinedInfo date={createdAtFormatted} />}
          </View>
          {/* The joined date and the social links get their own line under the counts. */}
          <View className="flex-row flex-wrap items-center" style={{ marginTop: 6, columnGap: 12, rowGap: 4 }}>
            {!colourful && <JoinedInfo date={createdAtFormatted} />}
            <ProfileLinksPill source={user} />
          </View>

          {/* Badge Museum: the rarest earned medals under the counts, only
              when the owner has switched it on in Settings (off by default). */}
          <BadgeMuseumPanel address={address} />

          {/* The streamer ladder. Renders nothing until a stream has ended,
              so a non-streamer's profile is unchanged. */}
          <StoryHighlights key={`highlights-${address}`} address={address} />
          <MomentArchive key={address} />
          <StreamerLevelCard address={address} className="mt-4" />
          {/* The creator's stream pet. Nothing until they hatch one. */}
          <ProfilePetCard address={address} own className="mt-4" />
        </View>
      </View>
      </ProfileReveal>

      {/* This is your own profile, so both address spaces are known — which is
          why the picker belongs here and not on someone else's header, where
          only the EVM address is ever available. */}
      <CopyAddressSheet
        visible={copyAddressVisible}
        onClose={() => setCopyAddressVisible(false)}
        evmAddress={address}
      />
      <ImageViewerModal images={viewerImages} onClose={() => setViewerImages(null)} />
      <ProfileImageMenu
        target={imageMenu.target}
        onClose={imageMenu.close}
        canEdit
        onMoment={moment ? () => void openMoments() : undefined}
        onView={moment ? (kind) => openViewer(kind === "avatar"
          ? localAvatarUri || (avatarUrl !== "default-avatar" ? avatarUrl : undefined)
          : localCoverUri || (coverUrl !== "default-banner" ? coverUrl : undefined)) : undefined}
        imageUrl={(kind) =>
          kind === "avatar"
            ? localAvatarUri || (avatarFullUrl !== "default-avatar" ? avatarFullUrl : undefined)
            : localCoverUri || (coverFullUrl !== "default-banner" ? coverFullUrl : undefined)
        }
        hasImage={(kind) => (kind === "avatar" ? hasAvatar : hasCover)}
        onChange={(kind) => (kind === "avatar" ? startChangeAvatar() : startChangeCover())}
        onEdit={editAvatar && editCover ? (kind, url) => {
          (kind === "avatar" ? editAvatar(url) : editCover(url)).catch((e) => toastError(e, t("profile.couldNotPickImage")));
        } : undefined}
        onPasted={(kind, uri) => {
          if (kind === "avatar") return setPendingPhoto(uri);
          else setLocalCoverUri(uri);
          void processAndUpload(kind, uri);
        }}
        onRemove={(kind) => { if (kind === "avatar") setPendingPhoto(null); else void removeImage(kind); }}
      />
      {coverEditor}
      {avatarEditor}
      {pendingPhoto !== undefined && (
        <GlassModal visible presentation="bottom" onClose={() => setPendingPhoto(undefined)}>
          <View className="items-center p-4">
            {pendingPhoto ? <Image source={{ uri: pendingPhoto }} style={{ width: 128, height: 128, borderRadius: 64 }} /> :
              <Text className="text-white">{t("profileImage.avatarRemove", "Remove profile picture?")}</Text>}
            <View className="flex-row flex-wrap mt-3">
              <TouchableOpacity accessibilityRole="button" className="p-3" onPress={() => setPendingPhoto(undefined)}>
                <Text className="text-white">{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" className="p-3" disabled={uploadingAvatar} onPress={() => {
                setPendingPhoto(undefined);
                if (pendingPhoto) void processAndUpload("avatar", pendingPhoto);
                else void removeImage("avatar");
              }}>
                <Text className="text-white font-semibold">{t("common.save")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </GlassModal>
      )}
    </View>
  );
};

export default ProfileHeader;
