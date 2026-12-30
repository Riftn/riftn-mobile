import { useCallback, useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { avatarRadius } from "../../libs/avatar-shape";
import { FEED_BENTO_RADIUS } from '../../libs/feed-image-layout';
import { CINEMATIC_PHONE_MAX_WIDTH } from '../../hooks/useCinematicPhone';
import type { AppThemeName } from '../../theme/colors';

export const PROFILE_BAR_HEIGHT = 60;
export const PROFILE_TABS_TOP_GAP = 16;
// Mobile web seats its 49.5pt tab row directly beneath the Back row.
export const PINNED_PROFILE_TABS_HEIGHT = 53.5;
export const PROFILE_COVER_HEIGHT = 140;

export function profileCoverCorners(choice: AppThemeName, width: number) {
  if (choice !== 'system' && choice !== 'system-light') return undefined;
  const radius = width <= CINEMATIC_PHONE_MAX_WIDTH ? 0 : FEED_BENTO_RADIUS;
  return { borderTopLeftRadius: radius, borderTopRightRadius: radius };
}

export const PROFILE_AVATAR_SIZE = 96;
export const PROFILE_AVATAR_RADIUS = avatarRadius(PROFILE_AVATAR_SIZE);

export function useProfileCollapse(profileKey?: string | null) {
  const scrollY = useSharedValue(0);
  const tabsPinned = useSharedValue(false);
  // The tab row is about to pin: it has reached the floating Back's strip.
  const tabsNear = useSharedValue(false);
  const identityBottom = useSharedValue(220);
  const actionsBottom = useSharedValue(Number.POSITIVE_INFINITY);
  useEffect(() => { scrollY.value = 0; tabsPinned.value = false; tabsNear.value = false; }, [profileKey, scrollY, tabsPinned, tabsNear]);
  // Every kept profile tab carries its own copy of the header, and a hidden
  // copy measures 0. Only a real measurement moves the collapse points.
  const onIdentityBottom = useCallback((bottom: number) => {
    if (bottom > 0) identityBottom.value = bottom;
  }, [identityBottom]);
  const onActionsBottom = useCallback((bottom: number) => { if (bottom > 0) actionsBottom.value = bottom; }, [actionsBottom]);
  return { scrollY, tabsPinned, tabsNear, identityBottom, actionsBottom, onIdentityBottom, onActionsBottom };
}

/** Measure the actual wrapped name, including font scaling, in profile coordinates. */
export function useProfileIdentityLayout(onIdentityBottom?: (bottom: number) => void, onActionsBottom?: (bottom: number) => void) {
  const profileRef = useRef<View>(null);
  const identityRef = useRef<Text>(null);
  const actionsRef = useRef<View>(null);
  const measureIdentity = useCallback(() => {
    if (!profileRef.current) return;
    identityRef.current?.measureLayout(profileRef.current, (_x, y, _width, height) => {
      onIdentityBottom?.(y + height);
    }, () => {});
    actionsRef.current?.measureLayout(profileRef.current, (_x, y, _width, height) => {
      onActionsBottom?.(y + height);
    }, () => {});
  }, [onIdentityBottom, onActionsBottom]);
  return { profileRef, identityRef, actionsRef, measureIdentity };
}
