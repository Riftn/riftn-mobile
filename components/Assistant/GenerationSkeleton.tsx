import SkeletonBlock from '../Feed/SkeletonBlock';
/**
 * What stands in for a picture, a video or a sound while it is made: what is
 * happening, then the shape of what comes, at the size it comes in. The makers
 * report no progress, so none is shown.
 */

import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import MarkdownText from '../ui/MarkdownText';
import { useTranslation } from 'react-i18next';

const STATUS_TEXT = { fontSize: 14 };

/** The theme's placeholder wash with a slow light passing over it, so a long wait still looks alive. */
const WaitingShape: React.FC<{ style: StyleProp<ViewStyle>; children?: React.ReactNode }> = ({ style, children }) => {
  const width = useSharedValue(0);
  const pass = useSharedValue(0);
  useEffect(() => {
    pass.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(pass);
  }, [pass]);
  const light = useAnimatedStyle(() => ({
    width: width.value * 0.5,
    transform: [{ translateX: -width.value + pass.value * width.value * 2 }],
  }));
  return (
    <View style={[s.shape, style]} onLayout={(event) => { width.value = event.nativeEvent.layout.width; }}>
      <SkeletonBlock style={[StyleSheet.absoluteFill, s.wash]} />
      <Animated.View pointerEvents="none" style={[s.light, light]} />
      {children}
    </View>
  );
};

const Status: React.FC<{ content: string }> = ({ content }) => content ? (
  <View style={s.statusBubble}>
    <MarkdownText content={content} style={STATUS_TEXT} />
  </View>
) : null;

export const ImageGenerationSkeleton: React.FC<{ size?: number }> = memo(({ size = 240 }) => {
  const { t } = useTranslation();
  return (
    <WaitingShape style={{ width: size, height: size }}>
      <Text style={s.words}>{t('assistant.generatingImage')}</Text>
    </WaitingShape>
  );
});

export const VideoGenerationSkeleton: React.FC<{ content: string }> = memo(({ content }) => (
  <View style={s.block}>
    <Status content={content} />
    <WaitingShape style={s.video} />
  </View>
));

export const AiToolProcessingSkeleton: React.FC<{ content: string }> = memo(({ content }) => (
  <View style={s.block}>
    <Status content={content} />
    <View style={s.player}>
      <WaitingShape style={s.play} />
      <View style={s.lines}>
        <WaitingShape style={[s.line, { width: '55%' }]} />
        <WaitingShape style={[s.line, { width: '32%' }]} />
      </View>
    </View>
  </View>
));

const s = StyleSheet.create({
  block: { width: '100%', gap: 8 },
  statusBubble: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  shape: { borderRadius: 12, overflow: 'hidden', justifyContent: 'flex-end' },
  wash: { borderRadius: 0 },
  light: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: 'rgba(255,255,255,0.05)' },
  words: { padding: 12, color: '#A6A9AC', fontSize: 13 },
  video: { width: '100%', aspectRatio: 16 / 9 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  play: { width: 40, height: 40, borderRadius: 20 },
  lines: { flex: 1, gap: 8 },
  line: { height: 10, borderRadius: 5 },
});
