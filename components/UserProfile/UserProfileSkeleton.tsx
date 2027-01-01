import { profileAvatarRadius } from '../../libs/avatar-shape';
import SkeletonBlock from '../Feed/SkeletonBlock';
import { useRouteBusy } from '../../context/RouteBusyContext';
import React, { useRef } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import Avatar from '../common/Avatar';
import { PROFILE_AVATAR_RADIUS, PROFILE_AVATAR_SIZE, PROFILE_COVER_HEIGHT, profileCoverCorners } from '../Profile/useProfileCollapse';
import BadgeArtwork from '../common/BadgeArtwork';
import { PremiumMark } from '../Premium/PremiumMark';
import { getProfileBadgeStyle, PROFILE_BADGE_SIZE } from '../../libs/misc';
import { openBadgeShowcase, tierForBadgeImage } from '../../libs/badgeShowcase';
import type { ProfileIdentitySeed } from '../../hooks/useUserProfileData';
import { useAppTheme } from '../../context/ThemeContext';
import { useCinematicPhone } from '../../hooks/useCinematicPhone';
import { MINIMAL_HAIRLINE } from '../../theme/minimal';
import { useSceneText } from '../../theme/sceneText';
import ProfilePane, { PROFILE_PANE_END } from '../Profile/ProfilePane';
import NavPillSurface from '../ui/NavPillSurface';
import { SceneGlass } from '../page/tileGlass';

// Skeleton placeholder matching the current UserProfileHeader layout. With a
// seed from the tapped card it draws the real avatar, name and badge in their
// final places, and the badge opens its showcase straight away.
const UserProfileSkeleton: React.FC<{ seed?: ProfileIdentitySeed | null }> = ({ seed }) => {
  // A page's main placeholder: its route keeps the opening shell over it.
  useRouteBusy();
  const { theme, themeChoice, isMinimal, colors } = useAppTheme();
  const cinematicPhone = useCinematicPhone();
  const { width } = useWindowDimensions();
  const onScene = !!useSceneText();
  const badgeRef = useRef<View>(null);
  const seedAvatar = seed?.avatarUrl && seed.avatarUrl !== 'default-avatar' ? seed.avatarUrl : undefined;
  const hasIdentity = !!(seed?.displayName || seedAvatar);
  if (theme === 'scroller' || theme === 'immersive') {
    const faceRadius = profileAvatarRadius(themeChoice, PROFILE_AVATAR_SIZE);
    const scroller = theme === 'scroller';
    return (
      <View>
        {!scroller && <SkeletonBlock className="w-full animate-pulse" style={{ aspectRatio: 3 }} />}
        <View style={{ alignItems: scroller ? 'center' : 'flex-start', paddingHorizontal: 16, paddingTop: scroller ? 56 : 0, marginTop: scroller ? 0 : -48, gap: scroller ? 10 : 8 }}>
          {hasIdentity ? <Avatar steady uri={seedAvatar} name={seed?.displayName} size={PROFILE_AVATAR_SIZE} radius={faceRadius} />
            : <SkeletonBlock style={{ width: PROFILE_AVATAR_SIZE, height: PROFILE_AVATAR_SIZE, borderRadius: faceRadius }} />}
          <View style={scroller ? { alignItems: 'center', alignSelf: 'stretch', gap: 12 } : { alignSelf: 'stretch', gap: 12 }}>
            <SkeletonBlock style={{ width: scroller ? '40%' : '70%', height: 22, borderRadius: 4 }} />
            <SkeletonBlock style={{ width: scroller ? '26%' : '50%', height: 14, borderRadius: 4 }} />
            <SkeletonBlock style={{ width: scroller ? '64%' : '100%', height: 28, borderRadius: 6 }} />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View>
      <ProfilePane>
      {/* Match the full-width cover while the profile loads. */}
      <View
        className={isMinimal || cinematicPhone ? 'overflow-hidden' : 'rounded-t-xl overflow-hidden'}
        style={[{ height: PROFILE_COVER_HEIGHT }, profileCoverCorners(themeChoice, width)]}
      >
        <SkeletonBlock area className="w-full h-full animate-pulse" />
      </View>

      <View className={cinematicPhone ? 'px-4' : 'px-5'}>
        {/* Avatar + follow button row */}
        {/* Same seat, size and corner as the real header photo, so the
            hand-over from placeholder to profile moves and reshapes nothing. */}
        <View className="flex-row items-start justify-between" style={{ marginTop: -48 }}>
          {hasIdentity ? (
            <Avatar
              steady
              uri={seedAvatar}
              name={seed?.displayName}
              size={PROFILE_AVATAR_SIZE}
              radius={PROFILE_AVATAR_RADIUS}
              style={{ borderWidth: 1.5, borderColor: '#18181b', backgroundColor: '#18181b' }}
            />
          ) : (
            <SkeletonBlock
              className="animate-pulse"
              style={{ width: PROFILE_AVATAR_SIZE, height: PROFILE_AVATAR_SIZE, borderRadius: PROFILE_AVATAR_RADIUS }}
            />
          )}
          {/* Follow, message and more. Minimal's are 44pt hairline outlines, not slabs. */}
          <View className="flex-row items-center gap-2 self-start" style={{ marginTop: 60, marginRight: cinematicPhone ? -4 : -8 }}>
            {[92, 36, 36].map((width, i) => isMinimal ? (
              <View key={i} className="animate-pulse" style={{ width: Math.max(width, 44), height: 44, borderWidth: 1, borderColor: MINIMAL_HAIRLINE }} />
            ) : (
              <SkeletonBlock key={i} className="rounded-xl animate-pulse" style={{ width, height: 36 }} />
            ))}
          </View>
        </View>

        {/* Name */}
        <View className="mt-2 flex-row items-center justify-between">
          {seed?.displayName ? (
            <View className="flex-row items-center gap-1.5" style={{ flexShrink: 1 }}>
              <Text className="text-white font-bold" numberOfLines={1} style={{ flexShrink: 1, fontSize: 24, lineHeight: 30 }}>{seed.displayName}</Text>
              <PremiumMark address={seed.address} size={PROFILE_BADGE_SIZE} style={{ height: 30 }}>
                {seed.badgeImage ? (
                  <Pressable
                    ref={badgeRef}
                    testID="profile-skeleton-badge"
                    style={{ height: 30, justifyContent: 'center' }}
                    hitSlop={8}
                    onPress={() => openBadgeShowcase(tierForBadgeImage(seed.badgeImage), badgeRef.current)}
                  >
                    <BadgeArtwork source={seed.badgeImage} style={getProfileBadgeStyle(seed.badgeImage)} contentFit="contain" />
                  </Pressable>
                ) : null}
              </PremiumMark>
            </View>
          ) : (
            <SkeletonBlock className="h-6 w-36 rounded animate-pulse" />
          )}
        </View>

        {/* @username */}
        {seed?.handle
          ? <Text className="mt-0.5 text-zinc-400" numberOfLines={1} style={{ fontSize: 16, lineHeight: 22 }}>@{seed.handle}</Text>
          : <SkeletonBlock className="mt-1.5 h-4 w-24 rounded animate-pulse" />}

        {/* Following / Followers, then the joined date */}
        <View className="flex-row items-center gap-4 mt-3">
          <SkeletonBlock className="h-4 w-20 rounded animate-pulse" />
          <SkeletonBlock className="h-4 w-20 rounded animate-pulse" />
        </View>
        <SkeletonBlock className="mt-3 h-3.5 w-28 rounded animate-pulse" />
      </View>
      </ProfilePane>

      {/* The tab row, then the first posts three across, as every profile opens. */}
      <View className="flex-row items-center justify-around" style={{ height: 49, marginTop: onScene ? 28 - PROFILE_PANE_END : 28, marginHorizontal: 9 }}>
        {onScene ? <NavPillSurface borderRadius={12} /> : null}
        {Array.from({ length: 6 }).map((_, i) => <SkeletonBlock key={i} style={{ width: 20, height: 20, borderRadius: isMinimal ? 0 : 6 }} />)}
      </View>
      {/* View, order, search and filter, then posts down to the foot of the screen. */}
      <View className="flex-row items-center animate-pulse" style={onScene ? { height: 40, marginVertical: 12, marginHorizontal: 9, paddingHorizontal: 12, gap: 12 } : { height: 64, paddingHorizontal: 16, gap: 12 }}>
        <SceneGlass />
        <SkeletonBlock style={{ width: 16, height: 16, borderRadius: 4 }} />
        <SkeletonBlock style={{ width: 16, height: 16, borderRadius: 4 }} />
        <SkeletonBlock style={{ width: 84, height: 12, borderRadius: 4 }} />
        <View style={{ flex: 1 }} />
        <SkeletonBlock style={{ width: 16, height: 16, borderRadius: 4 }} />
        <SkeletonBlock style={{ width: 16, height: 16, borderRadius: 4 }} />
      </View>
      {[0, 1, 2].map((row) => (
        <View key={row} className="flex-row animate-pulse" style={{ marginHorizontal: 1, marginBottom: 1, gap: 1 }}>
          {[0, 1, 2].map((i) => <SkeletonBlock key={i} area style={{ flex: 1, aspectRatio: 3 / 4 }} />)}
        </View>
      ))}
    </View>
  );
};

export default UserProfileSkeleton;
