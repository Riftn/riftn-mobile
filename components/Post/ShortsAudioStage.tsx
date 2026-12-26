import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated as RNAnimated, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, ClipPath, Defs, G, Path } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import BlurSafeImage from '../common/BlurSafeImage';
import Icon from '../ui/Icon';
import { generateBars } from '../Home/AudioVisualizers';
import { galleryIndex, rememberGalleryIndex } from '../../libs/media-presentation';

const SKIP = 15;
const WAVE_BARS = 46;
const LOOKS = 3;
const DOTS = 18;
const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

type Pager = ReturnType<typeof Gesture.Native>;

/** Runs beside the pager, like the action buttons: a press never loses to a settling swipe. */
function StageButton({ label, onPress, touchAt, pagerGesture, children }: { label: string; onPress: () => void; touchAt: React.MutableRefObject<number>; pagerGesture: Pager; children: React.ReactNode }) {
  const tap = useMemo(() => Gesture.Tap().maxDistance(12).simultaneousWithExternalGesture(pagerGesture).runOnJS(true)
    .onBegin(() => { touchAt.current = Date.now(); })
    .onEnd((_event, success) => { if (success) onPress(); }), [onPress, touchAt, pagerGesture]);
  return (
    <GestureDetector gesture={tap}>
      <View accessible accessibilityRole="button" accessibilityLabel={label} accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={onPress} collapsable={false} style={styles.button}>{children}</View>
    </GestureDetector>
  );
}

/**
 * An audio post as a slide: a spinning record, and one swipe sideways each the
 * sound wave and the cover. All three draw the slide's own player, so changing
 * the look never touches the sound. Web twin: cards/ShortsAudioStage.
 */
export function ShortsAudioStage({ id, cover, artist, width, top, bottom, stackHeight, active, sounding, progress, getDuration, onSeek, onToggle, touchAt, pagerGesture }: {
  id: string;
  cover?: string;
  artist: string;
  width: number;
  top: number;
  bottom: number;
  /** The caption block under the stage, as measured by the slide. */
  stackHeight: SharedValue<number>;
  active: boolean;
  sounding: boolean;
  /** 0 to 1, the slide's own timeline. */
  progress: RNAnimated.Value;
  getDuration: () => number;
  onSeek: (seconds: number) => void;
  onToggle: () => void;
  /** Stamped when a control is touched, so the slide's own tap leaves it alone. */
  touchAt: React.MutableRefObject<number>;
  pagerGesture: Pager;
}) {
  const { t } = useTranslation();
  const key = `audio:${id}`;
  const [look, setLook] = useState(() => galleryIndex(key));
  const [played, setPlayed] = useState(0);
  const [height, setHeight] = useState(0);
  const total = getDuration() || 0;
  const at = played * total;

  useEffect(() => {
    if (!active) return;
    const sub = progress.addListener(({ value }) => setPlayed(value));
    return () => progress.removeListener(sub);
  }, [active, progress]);
  useEffect(() => { rememberGalleryIndex(key, look); }, [key, look]);

  const turn = useSharedValue(0);
  const spinning = active && sounding && look === 0;
  useEffect(() => {
    if (spinning) turn.value = withRepeat(withTiming(turn.value + 360, { duration: 7000, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [spinning, turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value % 360}deg` }] }));

  const slide = useSharedValue(-look * width);
  useEffect(() => { slide.value = withTiming(-look * width, { duration: 240, easing: Easing.out(Easing.cubic) }); }, [look, width, slide]);
  const track = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value }] }));
  const area = useAnimatedStyle(() => ({ bottom: bottom + Math.max(96, stackHeight.value) + 6 }));

  // Past the first or last look the swipe is left to the feed's own tabs.
  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetX([look < LOOKS - 1 ? -15 : -9999, look > 0 ? 15 : 9999])
    .failOffsetY([-15, 15])
    .blocksExternalGesture(pagerGesture)
    .runOnJS(true)
    .onEnd(event => {
      if (Math.abs(event.translationX) < 45 && Math.abs(event.velocityX) < 400) return;
      setLook(was => Math.max(0, Math.min(LOOKS - 1, was + (event.translationX < 0 ? 1 : -1))));
    }), [look, pagerGesture]);

  const coverWidth = Math.min(380, width * 0.62, Math.max(80, height - DOTS - 150));
  const seekAt = useCallback((x: number) => onSeek(Math.max(0, Math.min(1, x / coverWidth)) * total), [onSeek, coverWidth, total]);
  const line = useMemo(() => Gesture.Pan().minDistance(0).blocksExternalGesture(pagerGesture, pan).runOnJS(true)
    .onBegin(event => { touchAt.current = Date.now(); seekAt(event.x); }).onUpdate(event => seekAt(event.x)), [pagerGesture, pan, seekAt, touchAt]);

  const bars = useMemo(() => generateBars(id, WAVE_BARS), [id]);
  const disc = Math.min(400, width * 0.68, Math.max(100, height - DOTS - 136));
  const ring = 2 * Math.PI * 133;
  const wide = Math.min(420, width - 124);
  const waveHeight = Math.max(72, Math.min(190, height - 200));
  const picture = cover ? { uri: cover } : require('../../assets/web-icons/dehub-mark.png');
  const back = useCallback(() => onSeek(at - SKIP), [onSeek, at]);
  const forward = useCallback(() => onSeek(at + SKIP), [onSeek, at]);
  const controls = (
    <View style={styles.controls}>
      <StageButton label={t('audioPost.back15')} onPress={back} touchAt={touchAt} pagerGesture={pagerGesture}>
        <Icon name="RotateCcw" size={30} color="#fff" strokeWidth={1.7} /><Text style={styles.skip}>{SKIP}</Text>
      </StageButton>
      <StageButton label={sounding ? t('audioPost.pause') : t('audioPost.play')} onPress={onToggle} touchAt={touchAt} pagerGesture={pagerGesture}>
        <Icon name={sounding ? 'Pause' : 'Play'} size={38} color="#fff" />
      </StageButton>
      <StageButton label={t('audioPost.forward15')} onPress={forward} touchAt={touchAt} pagerGesture={pagerGesture}>
        <Icon name="RotateCw" size={30} color="#fff" strokeWidth={1.7} /><Text style={styles.skip}>{SKIP}</Text>
      </StageButton>
    </View>
  );
  const times = <View style={styles.times}><Text style={styles.time}>{clock(at)}</Text><Text style={styles.time}>{clock(total)}</Text></View>;
  const section = (n: number, children: React.ReactNode) => (
    <View key={n} collapsable={false} style={[styles.section, { width }]} pointerEvents={look === n ? 'auto' : 'none'}
      accessibilityElementsHidden={look !== n} importantForAccessibility={look === n ? 'auto' : 'no-hide-descendants'}>{children}</View>
  );

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.stage} className="dark-surface" testID="shorts-audio">
        {!!cover && <BlurSafeImage source={cover} autoplay={false} style={[StyleSheet.absoluteFill, { opacity: 0.42 }]} contentFit="cover" blurRadius={48}
          transition={0} accessible={false} pointerEvents="none" />}
        <Animated.View style={[styles.area, { top }, area]} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
          {height > 0 && <Animated.View style={[styles.track, { width: width * LOOKS }, track]}>
            {section(0, <>
              <View style={{ width: disc, height: disc }}>
                <Svg width={disc} height={disc} viewBox="0 0 272 272">
                  <Defs><ClipPath id="record"><Circle cx={136} cy={136} r={127} /></ClipPath></Defs>
                  <Circle cx={136} cy={136} r={127} fill="#0b0b0d" />
                  {Array.from({ length: 11 }, (_, i) => <Circle key={i} cx={136} cy={136} r={66 + i * 5.7} fill="none" stroke="#fff" strokeOpacity={i % 3 ? 0.06 : 0.13} />)}
                  <G clipPath="url(#record)" fill="#fff" opacity={0.07}><Path d="M136 136 54 0h62z" /><Path d="M136 136 218 272h-62z" /></G>
                  <Circle cx={136} cy={136} r={133} fill="none" stroke="#fff" strokeOpacity={0.2} strokeWidth={4} />
                  {played > 0 && <Circle cx={136} cy={136} r={133} fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round"
                    strokeDasharray={[played * ring, ring * 2]} transform="rotate(-90 136 136)" />}
                </Svg>
                <Animated.View style={[styles.label, { borderRadius: disc }, spin]}>
                  <Image source={picture} style={StyleSheet.absoluteFill} contentFit={cover ? 'cover' : 'contain'} />
                </Animated.View>
                <View style={styles.hole} />
              </View>
              <Text style={styles.time}>{clock(at)} <Text style={styles.dim}>/ {clock(total)}</Text></Text>
              {controls}
            </>)}
            {section(1, <>
              <View style={{ width: wide }}>
                <View style={styles.name}>
                  <Image source={picture} style={styles.thumb} contentFit={cover ? 'cover' : 'contain'} />
                  <Text style={styles.artist} numberOfLines={1}>{artist}</Text>
                </View>
                <View style={[styles.wave, { height: waveHeight }]}>
                  {bars.map((bar, i) => <View key={i} style={[styles.bar, { height: waveHeight * (0.08 + bar * 0.92), opacity: i < played * WAVE_BARS ? 1 : 0.34 }]} />)}
                </View>
                {times}
              </View>
              {controls}
            </>)}
            {section(2, <>
              <Image source={picture} style={{ width: coverWidth, height: coverWidth, borderRadius: 16 }} contentFit={cover ? 'cover' : 'contain'} />
              <View style={{ width: coverWidth }}>
                <GestureDetector gesture={line}>
                  <View style={styles.line} collapsable={false}>
                    <View style={styles.rail}><View style={[styles.fill, { width: `${played * 100}%` }]} /></View>
                    <View style={[styles.knob, { left: played * coverWidth - 6 }]} />
                  </View>
                </GestureDetector>
                {times}
              </View>
              {controls}
            </>)}
          </Animated.View>}
          <View style={styles.dots}>{Array.from({ length: LOOKS }, (_, i) => <View key={i} style={[styles.dot, i === look && { opacity: 1 }]} />)}</View>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const shadow = { textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 };
const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000', overflow: 'hidden' },
  area: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row' },
  section: { alignItems: 'center', justifyContent: 'center', gap: 14 },
  label: { position: 'absolute', left: '28%', top: '28%', width: '44%', height: '44%', overflow: 'hidden' },
  hole: { position: 'absolute', left: '50%', top: '50%', width: 10, height: 10, margin: -5, borderRadius: 5, backgroundColor: '#0b0b0d', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.4)' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  skip: { position: 'absolute', color: '#fff', fontSize: 9, lineHeight: 12, fontWeight: '800' },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: '#fff', fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'], ...shadow },
  dim: { opacity: 0.72 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 52, height: 52, borderRadius: 10 },
  artist: { flex: 1, color: '#fff', fontSize: 18, lineHeight: 24, fontWeight: '700', ...shadow },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 },
  bar: { width: 3, borderRadius: 2, backgroundColor: '#fff' },
  line: { height: 28, justifyContent: 'center' },
  rail: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.27)', overflow: 'hidden' },
  fill: { height: 4, backgroundColor: '#fff' },
  knob: { position: 'absolute', top: 8, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' },
  dots: { height: DOTS, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff', opacity: 0.36 },
});
