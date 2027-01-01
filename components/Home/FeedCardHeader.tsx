import { usePerfProbe } from "../../libs/perfTrace";
import React, { memo, useCallback, useEffect, useRef } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useAmbientMotion } from "../../hooks/useAmbientMotion";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { useSocialAvatar } from "../../hooks/useSocialAvatar";
import { useAppTheme } from "../../context/ThemeContext";
import { useSceneText } from "../../theme/sceneText";
import { View, Text, Pressable } from "react-native";
import Avatar from "../common/Avatar";
import NewMemberChip from "../common/NewMemberChip";
import Icon from "../ui/Icon";
import { useTranslation } from "react-i18next";
import { useLiveTarget } from "../../hooks/useIsUserLive";
import { openLiveTarget } from "../../libs/openLiveTarget";
import { prefetchUserProfile } from "../../hooks/useUserProfileData";
import { CoAuthorAvatarBadge, CoAuthorNames } from "../common/CoAuthorBits";
import { MomentAvatarOutline, useFaceMoment, useOpenMoments } from "../Stories/MomentPeek";
import type { CoAuthorUser } from "../../libs/coAuthors";
import { avatarRadius } from "../../libs/avatar-shape";
import NameBadge from "../common/NameBadge";
import { PostShopButton } from "./PostShopButton";
import { FeedFollowButton } from "./FeedFollowButton";

const ICON_GREY = "#6F7174";
/** Grey sinks into a theme's picture, so there the corner icons are drawn as light as the row below. */
const ICON_ON_SCENE = "hsla(0, 0%, 100%, 0.85)";
// Cancel the buttons' padding so their artwork starts at the card's inset.
const HEADER_ICON_SIZE = 20;
const HEADER_ICON_PAD = 4;
// How far the visible dots sit inside the card's content, from the top and
// from the side alike: 18px from the bento's edge, matching web.
const CORNER_INSET = 6;
// The cut vertical dots fill x 14-18, y 4-28 of a 32-unit grid. Shift them by
// that spare room, less the inset, so the corner reads evenly padded.
const MENU_ICON_END_SPACE = HEADER_ICON_SIZE * (14 / 32) - CORNER_INSET;
const CORNER_ICON_DROP = CORNER_INSET - HEADER_ICON_SIZE * (4 / 32);
// Boost keeps 14px between its glyph box and the dots' (row gap 8, two pads).
const BOOST_END_SPACE = 14 - 8 - 2 * HEADER_ICON_PAD - MENU_ICON_END_SPACE;
const DISPLAY_NAME_FONT_SIZE = 16;
const DISPLAY_NAME_LINE_HEIGHT = 20;
const TEXT_LIFT = 4;
// A bare Text onPress is the least forgiving target on Android: a thin line of
// 14pt type with no slop, cancelled by a few pixels of finger travel. Name,
// handle and avatar are real Pressables with room around them.
const IDENTITY_HIT_SLOP = { top: 6, bottom: 6, left: 4, right: 8 };

export interface FeedCardHeaderProps {
  avatarUrl?: string;
  displayName: string;
  username?: string;
  address?: string;
  badgeImage?: any;
  onUserPress?: () => void;
  postPage?: boolean;
  avatarSize?: number;
  nameSize?: number;
  onMenuPress?: () => void;
  /** The post, so it gets a trolley when it is for sale. */
  shopTokenId?: string | number | null;
  onBoostPress?: () => void;
  /** The post is in a paid boost slot: the bolt shows for everyone, solid and glowing. */
  boosted?: boolean;
  /** Where the lit bolt goes for a viewer who cannot boost this post. */
  onBoostedPress?: () => void;
  isHidden?: boolean;
  /** On a feed post: shows the follow icon for people the viewer doesn't follow. */
  onFollowChange?: (following: boolean, pending?: boolean) => void;
  /** People who made the post with its creator and said yes to it. */
  coAuthors?: CoAuthorUser[];
  /** Inside a quote: the live or Moment ring lines up with the picture below it instead of the face. */
  ringInset?: boolean;
}

/** How far a live ring stands outside the face. */
const RING_OUTSET = 3;

// Written as hsla() so the readability and System Light colour passes leave
// the lit bolt at full white / near-black.
const LIT_DARK = "hsla(0,0%,100%,1)";
const LIT_LIGHT = "hsla(240,6%,10%,1)";

// The cut bolt's own outline (cut-icons SuperPowers), filled for the lit state.
const BOLT_PATH = "M18 3L5 18H14L12 29L27 13H18Z";
const GLOW_SIZE = HEADER_ICON_SIZE + 16;

/** The lit bolt: the same cut bolt, solid, over a soft radial glow that breathes. */
function LitBolt({ color, glow }: { color: string; glow: string }) {
  const breath = useSharedValue(1);
  const running = useAmbientMotion();
  useEffect(() => {
    if (!running) {
      cancelAnimation(breath);
      breath.value = 1;
      return;
    }
    breath.value = withRepeat(withTiming(0.35, { duration: 1300, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(breath);
  }, [breath, running]);
  const style = useAnimatedStyle(() => ({ opacity: breath.value }));
  return (
    <View style={{ width: HEADER_ICON_SIZE, height: HEADER_ICON_SIZE }}>
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", left: -8, top: -8, width: GLOW_SIZE, height: GLOW_SIZE }, style]}
      >
        <Svg width={GLOW_SIZE} height={GLOW_SIZE}>
          <Defs>
            <RadialGradient id="boostGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={glow} stopOpacity={0.55} />
              <Stop offset="0.55" stopColor={glow} stopOpacity={0.18} />
              <Stop offset="1" stopColor={glow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={GLOW_SIZE / 2} cy={GLOW_SIZE / 2} r={GLOW_SIZE / 2} fill="url(#boostGlow)" />
        </Svg>
      </Animated.View>
      <Svg width={HEADER_ICON_SIZE} height={HEADER_ICON_SIZE} viewBox="0 0 32 32">
        <Path d={BOLT_PATH} fill={color} stroke={color} strokeWidth={2.4} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

const FeedCardHeaderComponent: React.FC<FeedCardHeaderProps> = ({
  avatarUrl: feedAvatarUrl,
  displayName,
  username,
  address,
  badgeImage,
  onUserPress,
  postPage = false,
  avatarSize = 32,
  nameSize = DISPLAY_NAME_FONT_SIZE,
  onMenuPress,
  shopTokenId,
  onBoostPress,
  boosted,
  onBoostedPress,
  isHidden,
  onFollowChange,
  coAuthors,
  ringInset = false,
}) => {
  usePerfProbe("CardHeader");
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const iconColor = useSceneText() ? ICON_ON_SCENE : ICON_GREY;
  const litColor = isLight ? LIT_LIGHT : LIT_DARK;
  const boltPress = onBoostPress ?? (boosted ? onBoostedPress : undefined);
  // In the feed the face can open a live or Moment. On the post page it
  // opens the same profile as the name and handle.
  const liveTarget = useLiveTarget(postPage ? undefined : address, postPage ? undefined : username);
  const live = !!liveTarget;
  // A Moment uses the avatar ring. Live and co-author badges take precedence.
  const moment = useFaceMoment(postPage || coAuthors?.length ? null : address);
  const openMoments = useOpenMoments(address);
  const inset = ringInset && (live || moment) ? RING_OUTSET : 0;
  const avatarCorner = avatarRadius(avatarSize);
  const avatarUrl = useSocialAvatar(address, feedAvatarUrl);
  // Start fetching the profile as the finger lands, so it is usually in hand
  // by the time the tap is released and the page slides in.
  // What this card shows goes along too, so the profile draws the name and a
  // working badge on its first frame instead of a blank skeleton.
  const warmProfile = useCallback(
    () => prefetchUserProfile(username || address, { displayName, avatarUrl, badgeImage }),
    [username, address, displayName, avatarUrl, badgeImage],
  );
  return (
    <View className="flex-row items-start pb-2" style={{ minHeight: Math.max(avatarSize, username ? 36 : 20) + 8 + inset, paddingLeft: inset, paddingTop: inset }}>
      <Pressable
        onPress={liveTarget ? () => openLiveTarget(liveTarget) : moment ? () => void openMoments() : onUserPress}
        onPressIn={liveTarget || moment || !onUserPress ? undefined : warmProfile}
        accessibilityRole={postPage ? "button" : undefined}
        accessibilityLabel={postPage ? t("liveViewer.openProfileOf", { name: displayName }) : undefined}
        style={{ flexShrink: 0, marginRight: 8 }}
        hitSlop={IDENTITY_HIT_SLOP}
      >
        <Avatar
          uri={avatarUrl && avatarUrl !== "default-avatar" ? avatarUrl : undefined}
          size={avatarSize}
          radius={avatarCorner}
          name={displayName || username}
          live={live}
          liveOrbit
        />
        {coAuthors?.length ? <CoAuthorAvatarBadge users={coAuthors} size={avatarSize} /> : null}
        <MomentAvatarOutline peek={live ? null : moment} radius={avatarCorner} />
      </Pressable>

      {/* Only the name row and the @handle open the profile, each sized to
          its text. The column around them is a plain View, so a tap in the
          blank space beside the name falls through to the card and opens
          the post. The column still fills the space left by the avatar and
          controls, so names truncate only at the available edge. */}
      {/* Lifted 4px: the 36px name + @handle stack sat low against the 32px
          avatar. Now the name's tallest letters meet the avatar's top and the
          handle's tails meet its bottom. */}
      <View style={{ flex: 1, minWidth: 0, marginRight: 8, alignItems: "flex-start", top: -TEXT_LIFT }}>
        <View style={{ flexDirection: "row", alignItems: "center", minWidth: 0, maxWidth: "100%" }}>
        <Pressable
          onPress={onUserPress}
          onPressIn={onUserPress ? warmProfile : undefined}
          hitSlop={IDENTITY_HIT_SLOP}
          style={{ flexDirection: "row", alignItems: "center", minWidth: 0, height: DISPLAY_NAME_LINE_HEIGHT, flexShrink: 1, maxWidth: "100%" }}
        >
          <Text
            className="font-semibold"
            style={{ flexShrink: 1, minWidth: 0, color: "#F9FBFF", fontSize: nameSize, lineHeight: DISPLAY_NAME_LINE_HEIGHT, includeFontPadding: false }}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {displayName}
          </Text>
          <NameBadge address={address} badge={badgeImage} size={DISPLAY_NAME_FONT_SIZE} lineHeight={DISPLAY_NAME_LINE_HEIGHT} />
          {address && (
            <View
              style={{
                flexShrink: 0,
                height: DISPLAY_NAME_LINE_HEIGHT,
                marginLeft: 4,
                justifyContent: "center",
                // An offset rather than a transform: a layout-only wrapper is
                // flattened away, and for everyone who is not new the chip
                // renders nothing, so this cost every card a native view.
                top: -1,
              }}
            >
              <NewMemberChip address={address} />
            </View>
          )}
        </Pressable>
        {coAuthors?.length ? <CoAuthorNames users={coAuthors} fontSize={DISPLAY_NAME_FONT_SIZE} lineHeight={DISPLAY_NAME_LINE_HEIGHT} /> : null}
        </View>
        {username ? (
          <Pressable onPress={onUserPress} onPressIn={onUserPress ? warmProfile : undefined} hitSlop={IDENTITY_HIT_SLOP} style={{ maxWidth: "100%" }}>
            <Text
              style={{ color: "#A6A9AC", fontSize: 14, lineHeight: 16, includeFontPadding: false }}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              @{username}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View
        style={{
          flexDirection: "row",
          flexShrink: 0,
          alignItems: "center",
          gap: 8,
          alignSelf: "flex-start",
          marginTop: -HEADER_ICON_PAD,
          marginRight: -HEADER_ICON_PAD,
        }}
      >
        {isHidden && <Icon name="EyeOff" size={16} color={iconColor} />}
        {onFollowChange && !postPage && address ? (
          <FeedFollowButton
            address={address}
            name={displayName}
            size={HEADER_ICON_SIZE}
            color={iconColor}
            pad={HEADER_ICON_PAD}
            shopTokenId={shopTokenId}
            dotsSpace={BOOST_END_SPACE}
            iconSpace={14 - 8 - 2 * HEADER_ICON_PAD}
            boosted={boosted}
            drop={CORNER_ICON_DROP}
            onFollowChange={onFollowChange}
          />
        ) : null}
        {shopTokenId != null && (
          <PostShopButton tokenId={shopTokenId}>
            {(open) => (
              <Pressable
                onPress={open}
                accessibilityRole="button"
                accessibilityLabel={t("fractions.forSaleTab")}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                // The bolt has its own room on both sides; the dots are pushed in like the bolt's.
                style={{ padding: HEADER_ICON_PAD, marginRight: onBoostPress || boosted ? 14 - 8 - 2 * HEADER_ICON_PAD : BOOST_END_SPACE }}
              >
                <View style={{ top: CORNER_ICON_DROP }}>
                  <Icon name="ShoppingCart" size={HEADER_ICON_SIZE} color={iconColor} />
                </View>
              </Pressable>
            )}
          </PostShopButton>
        )}
        {(onBoostPress || boosted) && (
          <Pressable
            onPress={boltPress}
            disabled={!boltPress}
            accessibilityRole="button"
            accessibilityLabel={onBoostPress ? t("feedCard.boostPost") : t("work.boosted")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{ padding: HEADER_ICON_PAD, marginRight: BOOST_END_SPACE }}
          >
            <View style={{ top: CORNER_ICON_DROP }}>
              {boosted ? (
                <LitBolt color={litColor} glow={isLight ? "#18181b" : "#ffffff"} />
              ) : (
                <Icon name="Zap" size={HEADER_ICON_SIZE} color={iconColor} />
              )}
            </View>
          </Pressable>
        )}
        {onMenuPress && (
          <Pressable
            onPress={onMenuPress}
            accessibilityRole="button"
            accessibilityLabel={t("player.moreOptions")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{ padding: HEADER_ICON_PAD }}
          >
            <View style={{ left: MENU_ICON_END_SPACE, top: CORNER_ICON_DROP }}>
              <Icon name="EllipsisVertical" size={HEADER_ICON_SIZE} color={iconColor} />
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );
};

export const FeedCardHeader = memo(FeedCardHeaderComponent);
export default FeedCardHeader;
