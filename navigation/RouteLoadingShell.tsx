import React from 'react';
import { Pressable, StatusBar, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import ScreenBones, { HEADER_ONLY_BONES, isBareRoute, screenBonesFor } from '../components/skeleton/ScreenBones';
import { ChatLinesSkeleton } from '../components/LiveChat/ChatLinesSkeleton';
import { useAppTheme } from '../context/ThemeContext';
import { LIGHT_PAGE_FILL } from '../theme/colors';
import { ButtonLoader } from '../components/DeHubLoader';

/** Required here so the other pages' shells do not load the profile's modules. */
function ProfileOpening({ who }: { who?: string | null }) {
  const Skeleton = require('../components/UserProfile/UserProfileSkeleton').default as typeof import('../components/UserProfile/UserProfileSkeleton').default;
  const { getProfileIdentitySeed } = require('../hooks/useUserProfileData') as typeof import('../hooks/useUserProfileData');
  return <Skeleton seed={getProfileIdentitySeed(who)} />;
}
function ProfileBack({ onPress }: { onPress: () => void }) {
  const Back = require('../components/Profile/ProfileCoverBack').default as typeof import('../components/Profile/ProfileCoverBack').default;
  return <Back onBackPress={onPress} />;
}

/** The Arcade is a street at night, not a page of rows. */
function StreetOpening(props: { onBack: () => void }) {
  const Wait = require('../components/Arcade/StreetWait').default as typeof import('../components/Arcade/StreetWait').default;
  return <Wait {...props} />;
}

/** A post keeps the bars it was opened under, so its shell draws the real ones. */
const POST_ROUTES = new Set(['FeedDetail', 'PostResolver', 'PostResolverNewPost']);
function PostOpening(props: { onBack: () => void; params?: object }) {
  const Opening = require('../components/Home/PostPageOpening').default as typeof import('../components/Home/PostPageOpening').default;
  return <Opening {...props} />;
}

/**
 * What a page shows while it opens, before its own code has run: the page's
 * measured layout as grey shapes (components/skeleton/ScreenBones), so the
 * shell has the shape of the page that replaces it. A page with no measured
 * layout gets only the top bar every page shares, and a page that opens on a
 * player, a camera or a game gets the bare page: shapes the page will not
 * have are a second layout to watch change. A profile opens on the placeholder
 * its page goes on to show, with the photo and name already known.
 *
 * Native-stack can animate this before evaluating the destination module.
 */
export default function RouteLoadingShell({ onBack, profile: asProfile = false, who: seed, route }: {
  onBack?: () => void;
  profile?: boolean;
  /** The profile being opened: its photo and name show at once when a card already loaded them. */
  who?: string | null;
  route?: { name?: string; params?: object };
}) {
  // Someone from a live's audience opens on a page of the stack, and it is their profile.
  const guest = route?.name === 'LiveAttendeeProfile';
  const profile = asProfile || guest;
  const who = seed ?? (guest ? (route?.params as { identifier?: string } | undefined)?.identifier : undefined);
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { pageColors, isLight, skin, theme, themeChoice } = useAppTheme();
  // System Light's colour pass turns a plain white fill written here into
  // near-black: every page opened behind a black sheet, then turned white.
  // hsla() is the pass's own output, which it leaves alone.
  // On a canvas theme this near-black is what every page wrapper is written in
  // and the pass makes see-through (solid over a modal), so the live wallpaper
  // stays put from the tap to the finished page.
  const fill = isLight ? LIGHT_PAGE_FILL : skin ? '#010305' : pageColors.background;
  const { t } = useTranslation();
  const canBack = !!onBack || navigation.canGoBack?.();
  const post = !profile && !!route?.name && POST_ROUTES.has(route.name);
  const bare = !profile && isBareRoute(route?.name);
  // Both Legacy tones open with the same title and word tabs. Keep the light
  // fill above independent of the layout, including on the very first frame.
  const legacy = theme === 'system' && (themeChoice === 'system' || themeChoice === 'system-light');
  const look = skin ? 'scene' : theme === 'scroller' ? 'scroller' : legacy ? 'legacy' : isLight ? 'light' : 'plain';
  const bones = profile || bare ? undefined : screenBonesFor(route?.name, look) ?? HEADER_ONLY_BONES;
  if (post) {
    return (
      <View testID="route-loading-shell" style={{ flex: 1, backgroundColor: fill }}>
        <PostOpening onBack={onBack ?? (() => navigation.goBack())} params={route?.params} />
      </View>
    );
  }
  if (route?.name === 'Arcade') {
    return (
      // The street adds no room for the clock either: with it, the name and the
      // mark stood a clock's height too low, then jumped as the page came.
      <View testID="route-loading-shell" style={{ flex: 1, backgroundColor: fill }}>
        <StreetOpening onBack={onBack ?? (() => navigation.goBack())} />
      </View>
    );
  }
  if (route?.name === 'ArcadeGame' || route?.name === 'WrapUp') {
    // Black on every theme: bare scenery (or a white page) first looked like nothing had opened.
    return (
      <View testID="route-loading-shell" className="dark-surface" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }}>
        <StatusBar barStyle="light-content" />
        <View accessibilityRole="progressbar"><ButtonLoader size={36} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.goBack')} onPress={onBack ?? (() => navigation.goBack())}
          style={{ position: 'absolute', top: 0, left: 8, width: 48, height: insets.top + 56 }} />
      </View>
    );
  }
  return (
    <View testID="route-loading-shell" style={{ flex: 1, paddingTop: insets.top, backgroundColor: fill }}>
      {bones ? <ScreenBones entry={bones} /> : bare ? null : (
        <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, paddingHorizontal: 1 }}>
          <ProfileOpening who={who} />
        </View>
      )}
      {/* Public Chat goes on to wait on these same lines, above its message box. */}
      {route?.name === 'LiveChat' ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 56, left: 0, right: 0, bottom: 0 }}>
          <ChatLinesSkeleton style={{ bottom: 115 }} />
        </View>
      ) : null}
      {/* Back works from the first frame, where the page's own arrow lands. */}
      {!canBack ? null : profile ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: 56 }}>
          <ProfileBack onPress={onBack ?? (() => navigation.goBack())} />
        </View>
      ) : <Pressable testID="route-loading-back" accessibilityRole="button"
        accessibilityLabel={t('common.goBack')} hitSlop={8}
        onPress={onBack ?? (() => navigation.goBack())}
        // The page may already sit below the clock, so this covers both places.
        style={{ position: 'absolute', top: 0, left: 8, width: 48, height: insets.top + 56 }} />}
    </View>
  );
}
