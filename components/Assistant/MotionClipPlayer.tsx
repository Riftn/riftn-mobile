import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import { shareAudioWhenSilent } from '../../libs/videoAudioMixing';
import { useTranslation } from 'react-i18next';
import { FEED_BUFFER_OPTIONS } from '../../libs/videoBuffering';
import type { MotionClip } from '../../libs/motionLibrary';
import SmartImage from '../common/SmartImage';
import { useKitColors } from '../page/PageKit';

function ComparisonVideo({ url, result, width, height }: { url: string; result: VideoPlayer; width: number; height: number }) {
  const original = useVideoPlayer(url, player => { shareAudioWhenSilent(player); player.bufferOptions = FEED_BUFFER_OPTIONS; player.muted = true; });
  useEffect(() => {
    const wasMuted = result.muted;
    result.muted = true;
    original.currentTime = result.currentTime;
    if (result.playing) original.play();
    const clock = result.addListener('timeUpdate', ({ currentTime }) => { if (Math.abs(original.currentTime - currentTime) > .2) original.currentTime = currentTime; });
    const playing = result.addListener('playingChange', ({ isPlaying }) => { original.currentTime = result.currentTime; if (isPlaying) original.play(); else original.pause(); });
    return () => { clock.remove(); playing.remove(); original.pause(); result.muted = wasMuted; };
  }, [original, result]);
  return <VideoView player={original} nativeControls={false} contentFit="contain" surfaceType="textureView" style={{ width, height }} />;
}

function VersionChip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const c = useKitColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}>
    <View style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1, borderRadius: c.isMinimal ? 0 : 8, borderColor: on ? 'transparent' : c.hairline, backgroundColor: on ? c.activeBg : 'transparent' }}>
      <Text style={{ fontWeight: '600', color: on ? c.activeInk : '#FFFFFF' }}>{label}</Text>
    </View>
  </Pressable>;
}

export default function MotionClipPlayer({ clip, width }: { clip: MotionClip; width: number }) {
  const { t } = useTranslation();
  const [version, setVersion] = useState(-1);
  const [compare, setCompare] = useState(false);
  const wipe = useRef(new Animated.Value(.5)).current;
  const sample = clip.variants[Math.max(0, version)];
  const result = useVideoPlayer(version < 0 && !compare ? clip.url : sample?.url ?? clip.url, player => { shareAudioWhenSilent(player); player.bufferOptions = FEED_BUFFER_OPTIONS; player.timeUpdateEventInterval = .25; });
  const height = Math.min(width * 4 / 3, 500);
  const [playing, setPlaying] = useState(false);
  // A clip that will not load still needs its buttons.
  useEffect(() => {
    const status = result.addListener('statusChange', change => { if (change.status === 'error') setPlaying(true); });
    return () => status.remove();
  }, [result]);
  return <View>
    <View style={{ width, height, borderRadius: 14, overflow: 'hidden', backgroundColor: '#09090b' }}>
      <VideoView player={result} nativeControls={playing || !clip.poster} contentFit="contain" surfaceType="textureView" onFirstFrameRender={() => setPlaying(true)} style={{ width, height }} />
      {/* The picture that was tapped, until the video has one of its own. */}
      {playing || !clip.poster ? null : <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}><SmartImage source={{ uri: clip.poster }} contentFit="contain" style={{ width, height }} /></View>}
      {compare && <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, height, width: wipe.interpolate({ inputRange: [0, 1], outputRange: [0, width] }), overflow: 'hidden', backgroundColor: '#09090b', borderRightWidth: 1, borderColor: 'white' }}>
        <ComparisonVideo url={clip.url} result={result} width={width} height={height} />
      </Animated.View>}
    </View>
    {compare && <View className="mt-2 flex-row items-center gap-2"><Text className="text-xs text-white/70">{t('motionLibrary.original')}</Text>
      <Slider accessibilityLabel={t('motionLibrary.compare')} minimumValue={0} maximumValue={1} value={.5} onValueChange={value => wipe.setValue(value)} minimumTrackTintColor="white" thumbTintColor="white" style={{ flex: 1, height: 44 }} />
      <Text className="text-xs text-white/70">{t('motionLibrary.remake')}</Text></View>}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
      <VersionChip on={!compare && version < 0} label={t('motionLibrary.original')} onPress={() => { setCompare(false); setVersion(-1); }} />
      {clip.variants.map((_, index) => <VersionChip key={index} on={!compare && version === index} label={t('motionLibrary.version', { count: index + 1 })} onPress={() => { setCompare(false); setVersion(index); }} />)}
      {!!clip.variants.length && <VersionChip on={compare} label={t('motionLibrary.compare')} onPress={() => setCompare(value => !value)} />}
    </ScrollView>
  </View>;
}

