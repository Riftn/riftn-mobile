import React, { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import landscape from '../../assets/winter/landscape.json';
import portrait from '../../assets/winter/portrait.json';
import landscapeFrost from '../../assets/winter/landscape-frost.json';
import portraitFrost from '../../assets/winter/portrait-frost.json';
import { setBackdropFrost, setBackdropFrostSize } from '../../libs/backdropFrost';
import { isLowEndDevice } from '../../libs/deviceTier';
import { subscribeFeedContact, remainingListQuietMs, isAnyListScrolling, subscribeListsIdle, subscribeListsMoving } from '../../libs/scrollActivity';
import { isThemeBackdropVisible, subscribeThemeBackdrop } from '../../libs/themeBackdrop';
import { visualActivity } from '../../libs/visualActivity';
import { snowCount, snowDots, winterSwatch } from '../../theme/winterSky';

const STILL = isLowEndDevice();
const SHADE = ['rgba(3,12,25,0.33)', 'rgba(3,12,25,0.09)', 'rgba(3,12,25,0.12)', 'rgba(3,12,25,0.36)'] as const;
const MARGIN = 20;

interface LayerProps {
  width: number;
  height: number;
  seconds: SharedValue<number>;
  near?: boolean;
}

// Two sheets of powder at different depths. Only their transforms move.
// Repeat one short tile vertically so the wrap is seamless at any orientation.
const SnowLayer = memo(function SnowLayer({ width, height, seconds, near }: LayerProps) {
  const tile = Math.min(height, near ? 395 : 453);
  const span = width + MARGIN * 2;
  const count = Math.ceil(snowCount(width, height) * (near ? .32 : .68) * tile / height);
  const dots = useMemo(
    () => snowDots(span, tile, count, near ? 937 : 241, near ? 2.45 : 1.25),
    [span, tile, count, near],
  );
  const drift = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.sin(seconds.value * (near ? .5 : .34)) * (near ? 16 : 10) },
      { translateY: seconds.value * (near ? 34 : 15) % tile - tile },
    ],
  }));
  return (
    <Animated.View style={[styles.sheet, drift]}>
      <Svg width={span} height={height + tile}>
        {Array.from({ length: Math.ceil(height / tile) + 1 }, (_, i) => (
          <Path key={i} d={dots} transform={`translate(0 ${i * tile})`} fill="#e1f5ff" opacity={near ? .84 : .49} />
        ))}
      </Svg>
    </Animated.View>
  );
});

function WinterBackdrop() {
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Posts, page bentos and nav pills frost over a blurred copy of the same
  // painting (made ahead of time; the snow is left out), so Winter reads as
  // liquid glass like the other canvas themes instead of a clear pane.
  const wide = size.width >= size.height;
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    setBackdropFrostSize(size.width, size.height);
    setBackdropFrost((wide ? landscapeFrost : portraitFrost).uri, 'cover');
  }, [size.width, size.height, wide]);
  useEffect(() => () => setBackdropFrost(null), []);
  const seconds = useSharedValue(0);
  const pending = useSharedValue(0);
  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    pending.value += Math.min(100, timeSincePreviousFrame ?? 0);
    if (pending.value < 32) return;
    seconds.value += pending.value / 1000;
    pending.value = 0;
  }, false);

  useEffect(() => {
    if (STILL) return;
    let reduced = true;
    let live = true;
    let quietUntil = 0;
    let resume: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(resume);
      const visible = !reduced && visualActivity.isVisualActive() && isThemeBackdropVisible() && !isAnyListScrolling();
      const wait = visible ? Math.max(remainingListQuietMs(300), quietUntil - Date.now()) : 0;
      clock.setActive(visible && wait === 0);
      if (wait > 0) resume = setTimeout(sync, wait);
    };
    const setMotion = (value: boolean) => {
      if (!live) return;
      reduced = value;
      sync();
    };
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then(setMotion).catch(() => {});
    const onContact = () => {
      quietUntil = Date.now() + 300;
      sync();
    };
    const listeners = [subscribeFeedContact(onContact), visualActivity.subscribe(sync), subscribeThemeBackdrop(sync), subscribeListsMoving(sync), subscribeListsIdle(sync)];
    return () => {
      live = false;
      clearTimeout(resume);
      motion.remove();
      listeners.forEach(unsubscribe => unsubscribe());
      clock.setActive(false);
    };
  }, [clock]);

  return (
    <View
      style={styles.sky}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={({ nativeEvent: { layout } }) => {
        setSize(old => old.width === layout.width && old.height === layout.height
          ? old : { width: layout.width, height: layout.height });
      }}
    >
      {size.width > 0 && size.height > 0 && (
        <>
          <Image
            source={size.width >= size.height ? landscape : portrait}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory"
            allowDownscaling
            transition={250}
          />
          <LinearGradient colors={SHADE} locations={[0, .32, .72, 1]} style={StyleSheet.absoluteFill} />
          <SnowLayer {...size} seconds={seconds} />
          {!STILL && <SnowLayer {...size} seconds={seconds} near />}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', backgroundColor: winterSwatch.page },
  sheet: { position: 'absolute', left: -MARGIN, top: 0 },
});

export default memo(WinterBackdrop);
