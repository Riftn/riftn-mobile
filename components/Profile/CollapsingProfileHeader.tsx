import React, { useState } from 'react';
import { StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useAppTheme } from '../../context/ThemeContext';
import { PROFILE_BAR_HEIGHT } from './useProfileCollapse';
import ProfileCoverBack from './ProfileCoverBack';
import ScrollerMenuButton from './ScrollerMenuButton';

export interface CollapsingProfileHeaderProps {
  scrollY: SharedValue<number>;
  tabsPinned: SharedValue<boolean>;
  /** The tab row has scrolled up into the Back's strip, just before it pins. */
  tabsNear?: SharedValue<boolean>;
  identityBottom: SharedValue<number>;
  actionsBottom: SharedValue<number>;
  name?: string;
  handle?: string;
  cover?: ImageSourcePropType;
  canGoBack?: boolean;
  onBackPress?: () => void;
  menu?: React.ReactNode;
  showFollow?: boolean;
  isFollowing?: boolean;
  isPending?: boolean;
  followLoading?: boolean;
  disableFollow?: boolean;
  onFollow?: () => void;
  onOpenUnfollow?: () => void;
}

/** Floating Back over the cover, until the tab row pins and carries its own
 *  Back and Follow. There is no compact name bar in between. */
export default function CollapsingProfileHeader({ scrollY, tabsPinned, tabsNear, canGoBack = true, onBackPress, menu }: CollapsingProfileHeaderProps) {
  const { theme } = useAppTheme();
  const scroller = theme === 'scroller';
  const [pinned, setPinned] = useState(false);
  // Back steps aside as soon as the tab row slides up into its strip, so the
  // floating chip never sits on top of the first tab while the row pins.
  useAnimatedReaction(
    () => tabsPinned.value || !!tabsNear?.value,
    (next, previous) => {
      if (next !== previous) runOnJS(setPinned)(next);
    },
  );
  const barVisibility = useAnimatedStyle(() => ({ opacity: tabsPinned.value || tabsNear?.value ? 0 : 1 }));

  return (
    <Animated.View pointerEvents={pinned ? 'none' : 'box-none'} accessibilityElementsHidden={pinned} importantForAccessibility={pinned ? 'no-hide-descendants' : 'auto'} style={[styles.bar, barVisibility]}>
      <ProfileCoverBack scrollY={scrollY} canGoBack={canGoBack} onBackPress={onBackPress} />
      {!!menu && <View pointerEvents="box-none" style={styles.content}>{menu}</View>}
      {scroller && !menu && <ScrollerMenuButton />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: PROFILE_BAR_HEIGHT, zIndex: 30, elevation: 30 },
  content: { height: PROFILE_BAR_HEIGHT, paddingRight: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
});
