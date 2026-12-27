import { usePersistentVideoPlayer } from '../../hooks/usePersistentVideoPlayer';
import { usePlaybackRecovery } from '../../hooks/usePlaybackRecovery';
import { useSettledVideoSource } from '../../hooks/useSettledVideoSource';
import { PersistentVideoView } from './PersistentVideoView';
import { isPictureInPicturePlayer, canStartVideo } from '../../libs/pictureInPicture';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, TouchableOpacity, Text, useWindowDimensions, StyleSheet } from 'react-native';
import DarkPageModal from "../ui/DarkPageModal";
import { LinearGradient } from 'expo-linear-gradient';
import { MediaControlIcon } from './MediaControlGlyph';
import { isSideways, videoTransform, type DmVideoOptions } from '../../libs/dm-video-options';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import PictureInPictureButton from "./PictureInPictureButton";
import { FULLSCREEN_BUFFER_OPTIONS } from "../../libs/videoBuffering";
import * as ScreenOrientation from 'expo-screen-orientation';
import Slider from '@react-native-community/slider';
import { getIsLooping, useMediaLooping } from '../../libs/video-preferences';

export type FullScreenVideoPlayerProps = {
  visible: boolean;
  uri: string | null | undefined;
  onClose: () => void;
  /** A DM video's trim, mirror and rotation, applied while it plays. */
  options?: DmVideoOptions | null;
};

const FullScreenVideoPlayer: React.FC<FullScreenVideoPlayerProps> = ({ visible, uri, onClose, options }) => {
  const win = useWindowDimensions();
  const trimStart = options?.trimStart ?? 0;
  const trimEnd = options?.trimEnd;
  const trim = useRef({ trimStart, trimEnd });
  trim.current = { trimStart, trimEnd };
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The Modal is edge-to-edge, so the controls pay the nav bar themselves.
  // After Rotate the 3-button bar moves to a side edge; taking the larger side
  // inset on both sides keeps it clear whichever way round it lands (and in RTL,
  // where left/right swap).
  const sideInset = Math.max(insets.left, insets.right);
  const sourceUrl = useMemo(() => (uri ? String(uri) : null), [uri]);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [position, setPosition] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isLandscape, setIsLandscape] = useState<boolean>(false);
  const videoViewRef = useRef<VideoView>(null);
  const seekingRef = useRef<boolean>(false);
  // A fresh key for each time the player opens. Picked while rendering: set
  // from an effect it arrived one render late, so the video view was built
  // with the old key, thrown away and built again on every open.
  const [session, setSession] = useState(() => ({
    visible,
    key: visible ? `${Date.now()}-${sourceUrl || 'novid'}` : (null as string | null),
  }));
  if (session.visible !== visible) {
    setSession({ visible, key: visible ? `${Date.now()}-${sourceUrl || 'novid'}` : session.key });
  }
  const sessionKey = session.key;
  const player: VideoPlayer = usePersistentVideoPlayer(null, (p) => {
    p.staysActiveInBackground = true;
    p.loop = getIsLooping();
    p.muted = false;
    p.timeUpdateEventInterval = 0.5; // ensure frequent progress updates
    p.bufferOptions = FULLSCREEN_BUFFER_OPTIONS;
    // do not auto-play here; wait for sourceLoad
  });

  const isLooping = useMediaLooping();
  useEffect(() => { player.loop = isLooping; }, [player, isLooping]);

  const { recovery, phase } = usePlaybackRecovery(player, sourceUrl, {
    component: 'FullScreenVideoPlayer',
    allowed: () => (visible || isPictureInPicturePlayer(player)) && canStartVideo(player),
  });
  useSettledVideoSource(player, visible || isPictureInPicturePlayer(player) ? sourceUrl : null, visible,
    () => { if (recovery.wanted) recovery.start(); }, () => recovery.fail('source-rejected'));
  useEffect(() => {
    if (visible) recovery.start();
    else if (!isPictureInPicturePlayer(player)) recovery.stop();
  }, [visible, recovery, player]);

  useEffect(() => {
    return () => {
      // Stop expo-video's native time-update clock before the instance is
      // released; on Android release() never zeroes it (see FeedVideoPlayer).
      try {
        player.timeUpdateEventInterval = 0;
      } catch {}
    };
  }, [player]);

  const unlockOrientation = useCallback(async () => {
    try { await ScreenOrientation.unlockAsync(); } catch {}
  }, []);

  // On visible toggle: reset UI state (the session key above changes with it)
  useEffect(() => {
    if (visible) {
      setPosition(0);
      setDuration(0);
      setIsPlaying(true);
    } else {
      if (isPictureInPicturePlayer(player)) return;
      try { player.pause(); } catch {}
      setIsPlaying(false);
      setIsLandscape(false);
      ScreenOrientation.unlockAsync().catch(() => {});
    }
    return () => {
      // Ensure orientation is unlocked on unmount
      ScreenOrientation.unlockAsync().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Subscribe to player events and reflect into local state
  useEffect(() => {
    const subs = [
      player.addListener('playingChange', ({ isPlaying }) => {
        setIsPlaying(Boolean(isPlaying));
      }),
      player.addListener('sourceLoad', ({ duration: durSec }) => {
        const durMs = Math.max(0, Math.floor((durSec ?? 0) * 1000));
        setDuration(durMs);
        if (trim.current.trimStart > 0) {
          try { player.currentTime = trim.current.trimStart; } catch {}
        }
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        if (seekingRef.current) return;
        // Only the part the sender kept plays.
        const { trimStart: s, trimEnd: e } = trim.current;
        if (e != null && (currentTime ?? 0) >= e) {
          try {
            player.currentTime = s;
            if (!player.loop) player.pause();
          } catch {}
        } else if (s > 0 && (currentTime ?? 0) < s - 0.3) {
          try { player.currentTime = s; } catch {}
        }
        const curMs = Math.max(0, Math.floor((currentTime ?? 0) * 1000));
        setPosition(curMs);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player, visible]);

  // The sound session and lock-screen controls follow the sound itself
  // (libs/backgroundVideoAudio), so a muted clip never stops other apps' music.

  const handleClose = useCallback(async () => {
    recovery.stop();
    try { player.pause(); } catch {}
    // Upright there is nothing to turn back, so the player closes at once and
    // the unlock follows. After Rotate the screen turns back first, as before.
    if (!isLandscape) {
      onClose();
      void unlockOrientation();
      return;
    }
    await unlockOrientation();
    onClose();
  }, [onClose, unlockOrientation, player, recovery, isLandscape]);

  const handlePlayPause = useCallback(async () => {
    try {
      if (player.playing) {
        recovery.stop();
        player.pause();
        setIsPlaying(false);
      } else {
        recovery.start();
        setIsPlaying(true);
      }
    } catch {}
  }, [player, recovery]);

  const handleRotate = useCallback(async () => {
    try {
      if (isLandscape) {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
        setIsLandscape(false);
      } else {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT);
        setIsLandscape(true);
      }
    } catch {}
  }, [isLandscape]);

  const handleSlidingStart = useCallback(() => {
    seekingRef.current = true;
  }, []);

  const handleSlidingComplete = useCallback(async (value: number) => {
    seekingRef.current = false;
    setPosition(value);
    try { player.currentTime = Math.floor(value) / 1000; } catch {}
  }, [player]);

  const formatTime = useCallback((ms: number) => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }, []);

  return (
    <DarkPageModal visible={visible} animationType="fade" onRequestClose={handleClose}>
      <View className="flex-1 dark-surface bg-black">
        {/* Close button */}
        <View className="absolute z-50" style={{ top: insets.top + 8, left: sideInset + 16 }}>
          <TouchableOpacity
            onPress={handleClose}
            className="p-2.5"
            accessibilityLabel={t('player.closeVideo')}
            activeOpacity={0.8}
          >
            <MediaControlIcon name="X" size={22} />
          </TouchableOpacity>
        </View>

        {/* Video Area */}
        {visible && sourceUrl ? (
          <PersistentVideoView
            ref={videoViewRef}
            allowsPictureInPicture
            startsPictureInPictureAutomatically={visible && isPlaying}
            key={sessionKey || undefined}
            player={player}
            style={
              isSideways(options)
                ? { position: 'absolute', width: win.height, height: win.width, left: (win.width - win.height) / 2, top: (win.height - win.width) / 2, backgroundColor: 'black', transform: videoTransform(options) }
                : { flex: 1, backgroundColor: 'black', transform: videoTransform(options) }
            }
            contentFit="contain"
            nativeControls={false}
            onFirstFrameRender={() => recovery.progress()}
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <Text className="text-white">{t('player.noVideo')}</Text>
          </View>
        )}

        {phase === 'failed' && <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('player.retry')}
          style={{ position: 'absolute', top: '45%', alignSelf: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 16 }}
          onPress={() => recovery.start()}><Text style={{ color: '#fff' }}>{t('player.retry')}</Text></TouchableOpacity>}

        {/* Controls */}
        <View
          className="absolute left-0 right-0 bottom-0 pt-3"
          style={{ paddingBottom: insets.bottom + 24, paddingHorizontal: sideInset + 16 }}
        >
          <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]} style={StyleSheet.absoluteFill} />
          <View className="dark-surface px-3 py-2">
            <View className="flex-row items-center gap-3">
              <Text className="text-white text-xs w-10 text-center">{formatTime(Math.max(0, position - trimStart * 1000))}</Text>
              <Slider
                style={{ flex: 1, height: 28 }}
                minimumValue={trimStart * 1000}
                maximumValue={Math.max(trimEnd != null ? trimEnd * 1000 : duration, trimStart * 1000 + 1)}
                value={Math.max(trimStart * 1000, Math.min(position, trimEnd != null ? trimEnd * 1000 : duration))}
                onSlidingStart={handleSlidingStart}
                onSlidingComplete={handleSlidingComplete}
                minimumTrackTintColor="#FFFFFF"
                maximumTrackTintColor="#8B8D90"
                thumbTintColor="#FFFFFF"
                disabled={!sourceUrl}
              />
              <Text className="text-white text-xs w-10 text-center">{formatTime((trimEnd != null ? trimEnd * 1000 : duration) - trimStart * 1000)}</Text>
            </View>
            <View className="flex-row items-center justify-between mt-2">
              <PictureInPictureButton videoRef={videoViewRef} plain />
              <TouchableOpacity
                onPress={handlePlayPause}
                className="self-center p-3"
                activeOpacity={0.9}
                accessibilityLabel={isPlaying ? t('audioPost.pause') : t('audioPost.play')}
              >
                <MediaControlIcon name={isPlaying ? 'Pause' : 'Play'} size={28} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleRotate}
                className="self-center p-2.5"
                activeOpacity={0.9}
                accessibilityLabel={t('player.rotate')}
              >
                <MediaControlIcon name="RefreshCw" size={22} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </DarkPageModal>
  );
};

export default FullScreenVideoPlayer;
