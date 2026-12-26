import React, { useEffect, useMemo, useRef, useState } from 'react';
import { galleryIndex, rememberGalleryIndex } from '../../libs/media-presentation';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import BlurSafeImage from '../common/BlurSafeImage';
import PhotoAsDrawn from '../common/PhotoAsDrawn';
import { photoAsDrawn } from '../../libs/photos-on-hand';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

const EDGES_MS = 220;

/** Horizontal photo navigation competes with, rather than moves, the vertical feed. */
export function ShortsPhotoPager({ images, active, width, height, pagerGesture, galleryKey = '', counterTop = 100, overPicture = false, onShown }: {
  active: boolean;
  images: string[]; width: number;
  /** The page's height, so the blurred edges are there with the photo. */
  height?: number;
  pagerGesture: ReturnType<typeof Gesture.Native>; galleryKey?: string;
  /** Where the "1 / 6" pill sits: just under the viewer's top buttons, or under the feed's row of tabs. */
  counterTop?: number;
  /** The picture that was tapped is still in view under this page. */
  overPicture?: boolean;
  /** Once, when the photo and its blurred copy are both on screen. */
  onShown?: () => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(() => Math.min(galleryIndex(galleryKey), images.length - 1));
  useEffect(() => { if (galleryKey) rememberGalleryIndex(galleryKey, index); }, [galleryKey, index]);
  const url = images[index];
  const [shownUrl, setShownUrl] = useState<string>();
  // A sharp picture is up before this page's own, so the blurred edges melt in
  // once the photo is there: alone they covered it, and it went soft and back.
  const [melts] = useState(() => overPicture || !!photoAsDrawn(url));
  const edges = useSharedValue(melts ? 0 : 1);
  const edgesStyle = useAnimatedStyle(() => ({ opacity: edges.value }));
  const waiting = useRef(new Set(['photo', 'edges']));
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(settling.current), []);
  const drawn = (part: 'photo' | 'edges') => {
    if (!waiting.current.delete(part) || waiting.current.size > 0) return;
    if (!melts) { onShown?.(); return; }
    edges.value = withTiming(1, { duration: EDGES_MS });
    settling.current = setTimeout(() => onShown?.(), EDGES_MS + 60);
  };
  const pan = useMemo(() => Gesture.Pan()
    .enabled(images.length > 1)
    .activeOffsetX([-15, 15])
    .failOffsetY([-15, 15])
    .blocksExternalGesture(pagerGesture)
    .runOnJS(true)
    .onEnd(event => {
      if (Math.abs(event.translationX) < Math.min(width * 0.15, 60) && Math.abs(event.velocityX) < 400) return;
      const direction = event.translationX < 0 ? 1 : -1;
      setIndex(current => Math.max(0, Math.min(images.length - 1, current + direction)));
    }), [images.length, width, pagerGesture]);
  return <GestureDetector gesture={pan}>
    <View style={StyleSheet.absoluteFill}>
      {/* Every photo shows whole, never cropped: its own blurred copy fills
          the screen around it, whatever its shape. */}
      <Reanimated.View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, edgesStyle]} pointerEvents="none">
        <BlurSafeImage source={url} autoplay={false} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} contentFit="cover" blurRadius={40}
          startSize={height ? { width, height } : undefined} transition={0} accessible={false} pointerEvents="none" onLoadEnd={() => drawn('edges')} />
      </Reanimated.View>
      {height && shownUrl !== url ? <PhotoAsDrawn uri={url} width={width} height={height} onShown={() => drawn('photo')} /> : null}
      <Image source={url} autoplay={active} style={StyleSheet.absoluteFill} contentFit="contain"
        onDisplay={() => { setShownUrl(url); drawn('photo'); }} onError={() => drawn('photo')}
        accessibilityLabel={`${t('dm.photo')} ${index + 1} / ${images.length}`} accessible
        accessibilityActions={[{ name: 'increment', label: t('dex.next') }, { name: 'decrement', label: t('dex.previous') }]}
        onAccessibilityAction={event => setIndex(current => Math.max(0, Math.min(images.length - 1,
          current + (event.nativeEvent.actionName === 'increment' ? 1 : -1))))} />
      {images.length > 1 && <Text style={[styles.counter, { top: counterTop }]} accessibilityLiveRegion="polite">{index + 1} / {images.length}</Text>}
    </View>
  </GestureDetector>;
}

const styles = StyleSheet.create({
  counter: { position: 'absolute', right: 16, color: '#fff', backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontSize: 13 },
});
