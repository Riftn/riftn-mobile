import React, { memo, useEffect, useLayoutEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '../../context/ThemeContext';
import { visualActivity } from '../../libs/visualActivity';
import { isThemeBackdropVisible, subscribeThemeBackdrop } from '../../libs/themeBackdrop';
import { isAmbientHeld, subscribeAmbientHold, isAnyListScrolling, subscribeListsMoving, subscribeListsIdle } from '../../libs/scrollActivity';
import { optionalSkia } from '../../libs/skia';
import { isLowEndDevice } from '../../libs/deviceTier';
import { setBackdropFrost, setBackdropFrostSize } from '../../libs/backdropFrost';

const PoolLight = optionalSkia(() => require('./GlassPoolLight') as typeof import('./GlassPoolLight'));

// Old and low-memory phones keep one still frame of the light (libs/deviceTier).
const LOW_END = isLowEndDevice();
const sceneHeld = Platform.OS === 'android' ? isAmbientHeld : isAnyListScrolling;
const hex = (c: readonly number[]) => `rgb(${c.map(Math.round).join(',')})`;

/**
 * Glass: rippling pool light under thin clear glass, shared by every screen.
 * The ripples pause while a feed scrolls and when the backdrop is
 * covered, the app is in the background or motion is reduced. Without Skia
 * the deep water gradient shows on its own.
 */
function GlassBackdrop({ frost = false }: { frost?: boolean }) {
  const { accent, skin } = useAppTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [reduced, setReduced] = useState(true);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduced(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { alive = false; sub.remove(); };
  }, []);
  useEffect(() => {
    const sync = () => {
      setRunning(!LOW_END && !reduced && visualActivity.isVisualActive() && isThemeBackdropVisible() && !sceneHeld());
    };
    sync();
    const motion = Platform.OS === 'android'
      ? [subscribeAmbientHold(sync)]
      : [subscribeListsMoving(sync), subscribeListsIdle(sync)];
    const subscriptions = [visualActivity.subscribe(sync), subscribeThemeBackdrop(sync), ...motion];
    return () => subscriptions.forEach(unsubscribe => unsubscribe());
  }, [reduced]);
  const dim = skin?.dim ?? 1;
  const colour = accent.join(',');
  // `frost`: the app's own backdrop. Posts, page boxes and bars frost over a
  // blurred copy of the same light.
  useLayoutEffect(() => {
    if (!frost || !PoolLight || !size.width || !size.height) return;
    setBackdropFrostSize(size.width, size.height);
    setBackdropFrost(PoolLight.poolFrost(colour.split(',').map(Number), size, dim));
  }, [colour, dim, frost, size]);
  useEffect(() => frost ? () => setBackdropFrost(null) : undefined, [frost]);
  const water = PoolLight ? PoolLight.poolWater(accent) : { top: [4, 45, 55], bottom: [2, 24, 30] };
  return <View pointerEvents="none" onLayout={({ nativeEvent: { layout: { width, height } } }) => setSize((was) => (was.width === width && was.height === height ? was : { width, height }))} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { backgroundColor: hex(water.bottom), overflow: 'hidden' }]}>
    {PoolLight
      ? <PoolLight.default accent={accent} running={running} />
      : <LinearGradient colors={[hex(water.top), hex(water.bottom)]} locations={[0, .7]} style={StyleSheet.absoluteFill} />}
  </View>;
}
export default memo(GlassBackdrop);
