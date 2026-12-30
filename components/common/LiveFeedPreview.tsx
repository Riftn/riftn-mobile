/**
 * Live Feed Preview
 * =================
 * The picture a live post shows IN THE FEED. Until this existed the card drew
 * a poster — often none at all, since the self-hosted ingest renders no
 * thumbnail — and the stream itself only appeared after opening the post.
 *
 * Muted, no controls, and mounted only on the card the feed has handed
 * autoplay to: a live post is a video player, and a feed full of them is how
 * this app runs ExoPlayer out of memory.
 */

import EntityCover from '../covers/EntityCover';
import { usePlaybackWait } from '../../hooks/usePlaybackWait';
import React, { memo, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFeedPlaybackAllowed, useCallInProgress, visualActivity } from "../../libs/visualActivity";
import { useVolumeUpUnmute } from "../../libs/volumeKeyUnmute";
import { replayDisplayAspect, videoQuarterTurn } from "../../libs/video-display-aspect";
import { Platform, View, StyleSheet, Text, Pressable } from "react-native";
import { useEvent } from "expo";
import { useTranslation } from "react-i18next";
import { DrawnVideoView, LIVE_HANDOVER_MS } from "./DrawnVideoView";
import { NavigationContext } from "@react-navigation/native";
import LiveBufferRing from "../LiveViewer/LiveBufferRing";
import SmartImage from "./SmartImage";
import { MediaControlIcon as BareIcon } from "./MediaControlGlyph";
import { sharedLivePlayerHolders, useSharedLivePlayer } from "../../libs/sharedLivePlayer";
import { pendingLiveSource } from "../../libs/live-source";
import { liveMiniOwnsPlayer, liveMiniShows, subscribeLiveMini } from "../../libs/live-mini";
import { useSettledAutoplay } from "../../hooks/useSettledAutoplay";
import { useStreamPresence } from '../../hooks/useStreamPresence';
import { useLivePaused } from '../../hooks/useLivePaused';
import { useLiveEnded } from '../../hooks/useLiveEnded';
import { rememberLiveShape } from '../../libs/live-frame-size';
import { isRealPicture } from '../../libs/whep-memory';

interface Props {
  replay?: boolean;
  /** Drawn by the Stories viewer, whose being open stops every other preview. */
  inStory?: boolean;
  /** Set by a screen with its own sound key: that key decides, and the corner one goes. */
  sound?: boolean;
  /** Visible, unlocked replay with no cached video dimensions. */
  measureCover?: boolean;
  /** The room said the broadcast is over; the card moves to its replay state. */
  onEnded?: () => void;
  /** Only supplied for an on-air stream viewed by someone other than its host. */
  streamId?: string;
  streamStatus?: string;
  onStreamAspect?: (url: string, ratio: number) => void;
  isOwner?: boolean;
  paused?: boolean;
  onViewerCount?: (count: number) => void;
  /** HLS ladder for the stream. */
  url: string;
  /** Poster frame, shown behind the video (and alone before it starts). */
  thumbnail?: string;
  /** True only on the card the feed is autoplaying, and only while visible. */
  active: boolean;
  /** The stream's title, on the banner drawn when there is no poster. */
  label?: string;
  /** Which stream the drawn banner belongs to, when `streamId` is not set (a replay). */
  coverId?: string;
  /** Opens the live viewer. A tap on the picture is a tap on the post. */
  onPress?: () => void;
}

/**
 * A poster this component can actually point an <Image> at.
 *
 * Callers resolve thumbnails through helpers that answer a SENTINEL rather than
 * a URL when a post has no picture ("default-banner"). Handed to expo-image
 * that throws "no scheme was found", the element paints nothing, and the card
 * shows a bare slab — with the placeholder below skipped, because a poster
 * appeared to exist. Anything without a scheme is no poster.
 */
function usablePoster(thumbnail?: string): string | undefined {
  if (!thumbnail) return undefined;
  return /^(https?:|data:|file:|content:|asset:)/i.test(thumbnail.trim())
    ? thumbnail
    : undefined;
}

/**
 * The player itself, split out so it can be mounted conditionally.
 *
 * useVideoPlayer is a hook, so it cannot be skipped inside a component that
 * sometimes needs it — and calling it allocates a native ExoPlayer whether or
 * not the card is the one playing. Keeping it in a child that only exists
 * while `active` is the difference between one player and one per live card.
 */
function LivePlayer({ url, onPress, streamId, streamStatus, isOwner, onViewerCount, onStreamAspect, replay, sound, inStory }: Pick<Props, 'inStory' | 'sound' | 'url' | 'onPress' | 'streamId' | 'streamStatus' | 'isOwner' | 'onViewerCount' | 'onStreamAspect' | 'replay'>) {
  const [firstFrame, setFirstFrame] = useState(false);
  const [waitingTooLong, setWaitingTooLong] = useState(false);
  const [refreshingPlayback, setRefreshingPlayback] = useState(false);
  const broadcastPaused = useLivePaused(streamId, streamStatus, setRefreshingPlayback);
  const { t } = useTranslation();
  // Shared with the live viewer: opening the post takes this same player
  // over, so the stream carries on instead of reconnecting from a spinner.
  const player = useSharedLivePlayer(url, undefined, broadcastPaused || refreshingPlayback)!;
  useEffect(() => {
    if (!onStreamAspect && (!streamId || replay)) return;
    let active = true;
    const measure = async (size?: { width: number; height: number }) => {
      if (!size || !isRealPicture(size)) return;
      const ratio = size.width / size.height;
      const rotated = replay && Platform.OS !== 'web' && await videoQuarterTurn(url, size);
      if (!active) return;
      // Opening the live from here lays the room out in this shape at once.
      if (streamId && !replay) rememberLiveShape(streamId, ratio);
      onStreamAspect?.(url, rotated ? 1 / ratio : ratio);
    };
    const heard: { remove: () => void }[] = [];
    // Coming back to a card, its player may already be let go: an error here
    // took the whole post out of the feed. The next player measures again.
    try {
      heard.push(player.addListener('sourceLoad', ({ availableVideoTracks }) => { void measure(availableVideoTracks[0]?.size); }));
      heard.push(player.addListener('videoTrackChange', ({ videoTrack }) => { void measure(videoTrack?.size); }));
      void measure(player.videoTrack?.size ?? player.availableVideoTracks[0]?.size);
    } catch { /* Already released. */ }
    return () => { active = false; heard.forEach((one) => { try { one.remove(); } catch { /* Already released. */ } }); };
  }, [player, url, onStreamAspect, replay, streamId]);
  // A story lets go of its player when a page opens over it. The player lives on
  // for a moment in case someone takes it over; it must not be heard meanwhile.
  useEffect(() => {
    if (!inStory) return;
    return () => {
      if (liveMiniOwnsPlayer(url) || sharedLivePlayerHolders(url) > 0) return;
      try { player.pause(); } catch { /* Already released. */ }
    };
  }, [inStory, player, url]);
  const inMini = useSyncExternalStore(subscribeLiveMini, () => liveMiniShows(url));
  // The small window plays another copy of this live: one stream is enough.
  useEffect(() => {
    if (!inMini || liveMiniOwnsPlayer(url) || sharedLivePlayerHolders(url) > 1) return;
    try { player.pause(); } catch { /* Already released. */ }
  }, [inMini, player, url]);
  const focused = useScreenFocused();
  const playbackAllowed = useFeedPlaybackAllowed(inStory);
  const allowedNow = inStory ? visualActivity.isStoryPlaybackAllowed : visualActivity.isFeedPlaybackAllowed;
  const callInProgress = useCallInProgress();
  useEffect(() => {
    const sync = () => {
      if (visualActivity.isCallBusy() || (!allowedNow() && !liveMiniOwnsPlayer(url) && sharedLivePlayerHolders(url) <= 1)) {
        try { player.pause(); } catch {}
      }
    };
    const subscription = player.addListener("playingChange", sync);
    sync();
    return () => subscription.remove();
  }, [player, playbackAllowed, allowedNow, callInProgress, url]);
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  useStreamPresence(isOwner ? undefined : streamId, !inMini && focused && playbackAllowed && isPlaying && firstFrame && status !== 'error', onViewerCount);
  const loading = focused && playbackAllowed && !inMini && !broadcastPaused && status !== 'error' && (!firstFrame || status === 'loading');
  const showLoader = usePlaybackWait(loading, url, firstFrame ? player : undefined);
  useEffect(() => {
    setWaitingTooLong(false);
    if (!showLoader) return;
    const timer = setTimeout(() => setWaitingTooLong(true), 12_000);
    return () => clearTimeout(timer);
  }, [showLoader, url]);
  // Only the speaker in the corner, the same bare glyph a video preview has:
  // the card starts silent and a tap anywhere else opens the live page, which
  // has the full controls.
  const [soundOn, setSoundOn] = useState(false);
  const toggleSound = () => {
    const next = !soundOn;
    try { player.muted = !next; } catch {}
    setSoundOn(next);
  };
  // The phone's volume-up key turns the sound on here too, as on a video card.
  useVolumeUpUnmute(() => {
    try {
      if (!player.playing || !player.muted) return;
      player.muted = false;
      setSoundOn(true);
    } catch { /* Already released. */ }
  }, focused && !inMini && sound === undefined);

  useEffect(() => {
    if (!playbackAllowed || inMini || broadcastPaused || refreshingPlayback) return;
    if (!focused) {
      // Another screen is on top. If it is the live viewer it now owns this
      // player and must be left alone; if nothing else holds it, stop it
      // rather than stream to a screen nobody can see. The wait covers the
      // viewer resolving its stream details before it claims the player;
      // pausing under it would leave it resuming behind the live edge.
      const timer = setTimeout(() => {
        if (!liveMiniOwnsPlayer(url) && sharedLivePlayerHolders(url) <= 1) {
          try { player.pause(); } catch {}
        }
      }, 5000);
      return () => clearTimeout(timer);
    }
    try {
      // Back on the feed: the viewer may have left the player unmuted,
      // backgroundable or paused. The card is always a silent preview.
      player.muted = true;
      setSoundOn(false);
      player.staysActiveInBackground = false;
      player.showNowPlayingNotification = false;
      const restoring = pendingLiveSource(player);
      if (restoring) {
        let cancelled = false;
        void restoring.then(() => {
          if (!cancelled && !visualActivity.isCallBusy() && allowedNow() && !liveMiniShows(url)) player.play();
        }).catch(() => {});
        return () => { cancelled = true; };
      }
      player.play();
    } catch {
      // The player is released with the view; a play() on a torn-down one
      // throws rather than returning, and there is nothing to recover.
    }
  }, [player, focused, url, playbackAllowed, allowedNow, inMini, broadcastPaused, refreshingPlayback]);
  // After the effect above, which starts every preview silent.
  useEffect(() => {
    if (sound === undefined || !focused || inMini) return;
    try { player.muted = !sound; } catch {}
  }, [player, sound, focused, url, playbackAllowed, inMini, broadcastPaused]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Unmounted while another screen is on top: a VideoView that mounts
          takes the player's picture, and the viewer is showing this player.
          Remounting on return is what pulls the picture back to the card.
          Untouchable: on Android the native player view kept the touch, so a
          tap on the moving picture never reached the card and only the frame
          around it opened the live. The tap layer below sits over it. */}
      {focused && !inMini && <DrawnVideoView
      style={StyleSheet.absoluteFill}
      player={player}
      pointerEvents="none"
      focusable={false}
      nativeControls={false}
      allowsVideoFrameAnalysis={false}
      onFirstFrameRender={() => setFirstFrame(true)}
      handoverMs={LIVE_HANDOVER_MS}
      contentFit={onStreamAspect && replay ? "contain" : "cover"}
      />}
      {showLoader && !waitingTooLong && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><LiveBufferRing size={52} /></View>
      )}
      {(broadcastPaused || (showLoader && waitingTooLong) || status === 'error') && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.feedback]}>
          <Text style={styles.feedbackText}>{broadcastPaused
            ? t('liveViewer.streamPaused')
            : t('live.reconnecting')}</Text>
        </View>
      )}
      {/* Any tap opens the live page, like a tap anywhere else on the card. */}
      <Pressable accessibilityRole="button" accessibilityLabel={replay ? t("stageCover.replay") : t("stages.liveNow")} style={StyleSheet.absoluteFill} onPress={(event) => {
        event.stopPropagation();
        onPress?.();
      }} />
      {focused && !inMini && sound === undefined && (
        <Pressable testID="live-preview-mute" hitSlop={8} style={styles.previewMute} onPress={(event) => {
          event.stopPropagation();
          toggleSound();
        }} accessibilityRole="button" accessibilityLabel={t(soundOn ? 'common.mute' : 'common.unmute')}>
          <BareIcon name={soundOn ? 'Volume2' : 'VolumeX'} plain />
        </Pressable>
      )}
    </View>
  );
}

/**
 * Whether the screen holding this card is the one in front. A card rendered
 * outside any navigator counts as always in front.
 */
function useScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return;
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener("focus", () => setFocused(true));
    const offBlur = navigation.addListener("blur", () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  return focused;
}

function LiveFeedPreviewComponent({ url, thumbnail, active, label, onPress, streamId, streamStatus, isOwner, paused, onViewerCount, onStreamAspect, replay, sound, measureCover, onEnded, coverId, inStory }: Props) {
  const { t } = useTranslation();
  const poster = usablePoster(thumbnail);
  // A viewability tick can hand this slot to a card passing through a fling.
  // Wait before mounting LivePlayer: even a paused native player allocates its
  // decoder and buffers, and doing that at each live row interrupts scrolling.
  const settled = useSettledAutoplay(active, url, 400, true);
  // An inactive card can still be on screen. Read its recording header
  // after scrolling settles, without allocating a decoder or starting playback.
  const readCover = useSettledAutoplay(!!(measureCover && replay && poster && onStreamAspect), url, 100, true);
  useEffect(() => {
    if (!readCover || !onStreamAspect) return;
    let cancelled = false;
    void replayDisplayAspect(url).then(ratio => {
      if (!cancelled && ratio != null) onStreamAspect(url, ratio);
    });
    return () => { cancelled = true; };
  }, [readCover, url, onStreamAspect]);
  const [failedPoster, setFailedPoster] = useState<string | undefined>();
  const ended = useLiveEnded(streamId);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  useEffect(() => { if (ended) onEndedRef.current?.(); }, [ended]);
  return (
    <View style={StyleSheet.absoluteFill}>
      {poster && poster !== failedPoster ? (
        <SmartImage
          source={{ uri: poster }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          recyclingKey={poster}
          onError={() => setFailedPoster(poster)}
        />
      ) : inStory ? null : (
        // The self-hosted ingest renders no thumbnail, so this is the common
        // case, not the rare one: the live gets its own drawn banner.
        <EntityCover kind="live" source={{ id: coverId || streamId, title: label }} />
      )}
      {/* Only the autoplaying card holds a player. Pausing was not enough: a
          paused ExoPlayer is still allocated, still holds its buffers, and a
          feed of live posts mounted one per card — which is the shape that
          produced the OutOfMemoryError in ExoPlayerImplInternal. The poster
          below stays put, so an inactive card still shows the stream's frame. */}
      {settled && !ended && <LivePlayer inStory={inStory} replay={replay} sound={sound} onStreamAspect={onStreamAspect} key={url} url={url} onPress={onPress} streamId={streamId} streamStatus={streamStatus} isOwner={isOwner} onViewerCount={onViewerCount} />}
      {ended && (
        <Pressable accessibilityRole="button" accessibilityLabel={t('liveViewer.streamEnded')} style={[StyleSheet.absoluteFill, styles.feedback]} onPress={(event) => {
          event.stopPropagation();
          onPress?.();
        }}>
          <Text style={styles.feedbackText}>{t('liveViewer.streamEnded')}</Text>
        </Pressable>
      )}
      {paused && !ended && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.feedback]}><Text style={styles.feedbackText}>{t('liveViewer.streamPaused')}</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  feedback: { alignItems: 'center', justifyContent: 'center' },
  // Same corner and size as the video preview's speaker (FeedVideoPlayer).
  previewMute: { position: 'absolute', top: 6, right: 6, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', zIndex: 20 },
  feedbackText: { color: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, fontSize: 14 },
});

export default memo(LiveFeedPreviewComponent);
