import React, { memo, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useAppTheme } from '../../context/ThemeContext';
import { isLowEndDevice } from '../../libs/deviceTier';
import { newYearFinale } from '../../libs/newYear';
import { isAmbientHeld, isAnyListScrolling, subscribeAmbientHold, subscribeListsIdle, subscribeListsMoving } from '../../libs/scrollActivity';
import { optionalSkia } from '../../libs/skia';
import { isThemeBackdropVisible, subscribeThemeBackdrop } from '../../libs/themeBackdrop';
import { visualActivity } from '../../libs/visualActivity';
import { useNewYear } from './useNewYear';

// Old and low-memory phones keep their power for the feed.
const Fireworks = isLowEndDevice() ? null : optionalSkia(() => require('./FireworksCanvas') as typeof import('./FireworksCanvas'));
const held = Platform.OS === 'android' ? isAmbientHeld : isAnyListScrolling;
const GAP = 1.4;
const FINALE_GAP = 0.4;

/** Running only while the sky can be seen and nothing scrolls over it. */
function useRunning() {
  const reduced = useReducedMotion();
  const [running, setRunning] = useState(false);
  useEffect(() => {
    const sync = () => setRunning(!reduced && visualActivity.isVisualActive() && isThemeBackdropVisible() && !held());
    sync();
    const motion = Platform.OS === 'android' ? [subscribeAmbientHold(sync)] : [subscribeListsMoving(sync), subscribeListsIdle(sync)];
    const subscriptions = [visualActivity.subscribe(sync), subscribeThemeBackdrop(sync), ...motion];
    return () => subscriptions.forEach(unsubscribe => unsubscribe());
  }, [reduced]);
  return running;
}

/** True for the first half minute of the year. */
function useFinale() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const { startsIn, endsIn } = newYearFinale();
    if (endsIn <= 0) return;
    const start = setTimeout(() => setOn(true), Math.max(0, startsIn));
    const end = setTimeout(() => setOn(false), endsIn);
    return () => { clearTimeout(start); clearTimeout(end); };
  }, []);
  return on;
}

function Sky() {
  const { theme, themeChoice, isLight } = useAppTheme();
  const running = useRunning();
  const gap = useFinale() ? FINALE_GAP : GAP;
  if (!Fireworks) return null;
  return <View testID="new-year-sky" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <Fireworks.Sky choice={themeChoice} theme={theme} light={isLight} running={running} gap={gap} />
  </View>;
}

/**
 * New Year fireworks behind the app. Picture themes are see-through, so one sky
 * at the root (`place="root"`) shows on every screen. The plain themes paint
 * their pages solid: there Home draws it on its own page (`place="page"`).
 */
function NewYearSky({ place }: { place: 'root' | 'page' }) {
  const { skin } = useAppTheme();
  const on = useNewYear();
  return on && Fireworks && (place === 'root') === !!skin ? <Sky /> : null;
}
export default memo(NewYearSky);
