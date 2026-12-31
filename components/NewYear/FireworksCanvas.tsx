import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { Canvas, Picture, Skia, type SkPicture } from '@shopify/react-native-skia';
import { Easing, ReduceMotion, useDerivedValue, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { logoPicture, LOGO_SECONDS, makeKit, markArt, skyPicture, wordArt } from './fireworks';

type Look = { choice: string; theme: string; light: boolean };
const FRAME = 1 / 31;
const NOTCH = initialWindowMetrics?.insets.top ?? 0;
/** Where Home's top bars end: bursts stay whole below them. */
const BARS_END = NOTCH + 100;
/** Room around the logo for its sparks. */
const PAD = 48;

/** A frame that can't be drawn is left out: an error on the UI thread closes the app. */
function safely(draw: () => SkPicture): SkPicture {
  'worklet';
  try {
    return draw();
  } catch {
    const recorder = Skia.PictureRecorder();
    recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
    return recorder.finishRecordingAsPicture();
  }
}

/** The whole sky, 30 pictures a second at most; stopped, it holds the last one. */
export function Sky({ choice, theme, light, running, gap }: Look & { running: boolean; gap: number }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const kit = useMemo(() => makeKit(choice, theme, light), [choice, theme, light]);
  // Starts with something in the sky.
  const time = useSharedValue(6);
  const due = useSharedValue(0);
  const clock = useFrameCallback(info => {
    due.value += Math.min(0.1, (info.timeSincePreviousFrame ?? 16) / 1000);
    if (due.value < FRAME) return;
    time.value += due.value;
    due.value = 0;
  }, running);
  useEffect(() => { clock.setActive(running); }, [clock, running]);
  const { width, height } = size;
  const picture = useDerivedValue(() => {
    const t = time.value;
    return safely(() => {
      'worklet';
      return skyPicture(kit, width, height, t, gap, BARS_END);
    });
  }, [kit, width, height, gap]);
  return <View style={StyleSheet.absoluteFill} onLayout={({ nativeEvent: { layout } }) => {
    setSize(now => now.width === layout.width && now.height === layout.height ? now : { width: layout.width, height: layout.height });
  }}>
    {width > 0 && height > 0 && <Canvas style={StyleSheet.absoluteFill}><Picture picture={picture} /></Canvas>}
  </View>;
}

/** One lift-off, drawn over the place of a `width` by `height` logo picture. */
export function LogoShow({ choice, theme, light, width, height, wide, tight, tint }: Look & { width: number; height: number; /** The wordmark. */ wide: boolean; /** The mark's picture has no room around it. */ tight: boolean; tint: string }) {
  const kit = useMemo(() => makeKit(choice, theme, light), [choice, theme, light]);
  const ink = useMemo(() => Skia.Color(tint), [tint]);
  const art = wide ? wordArt() : markArt();
  const size = { width: width + PAD * 2, height: height + PAD * 2 };
  const at = useMemo(() => {
    // The mark's own place inside its 192 x 164 picture.
    const [w, h, x, y, aw, ah] = wide ? [720, 213, 0, 0, 720, 213] : tight ? [143, 185, 2, 2, 139, 181] : [192, 164, 50, 23, 91, 118];
    const s = Math.min(width / w, height / h);
    return { x: PAD + (width - w * s) / 2 + x * s, y: PAD + (height - h * s) / 2 + y * s, width: aw * s, height: ah * s };
  }, [width, height, wide, tight]);
  const u = useSharedValue(0);
  useEffect(() => {
    // Only shown where the fireworks may move (libs/newYearMotion).
    u.value = withTiming(LOGO_SECONDS, { duration: LOGO_SECONDS * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
  }, [u]);
  const picture = useDerivedValue(() => {
    const now = u.value;
    return safely(() => {
      'worklet';
      return logoPicture(kit, art, at, ink, now, size, NOTCH + at.y - PAD);
    });
  });
  return <Canvas pointerEvents="none" style={{ position: 'absolute', left: -PAD, top: -PAD, ...size }}><Picture picture={picture} /></Canvas>;
}
