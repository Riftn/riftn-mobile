import { createElement, useEffect, useMemo, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Hls from 'hls.js';
import type { VideoPlayer as ExpoVideoPlayer } from 'expo-video';
import { holdScreen } from './samsung';
import { onXboxCommand, tellXbox, xboxBridge } from './xbox';

/**
 * Playback on Samsung TVs, with the parts of expo-video's player this app uses.
 *
 * expo-video's own web player is not used for three reasons: it cannot play
 * HLS, it is silent unless a view is on screen (a minimized song has none),
 * and it keeps every player loaded. A Samsung TV has one video decoder, so
 * here the player that starts takes it and the one before lets go.
 */
export type VideoPlayer = ExpoVideoPlayer;

type Status = 'idle' | 'loading' | 'readyToPlay' | 'error';
type Listener = (event: any) => void;

const MAX_RECOVERIES = 3;
let active: WebPlayer | null = null;
/** The player keeping the TV from starting its screen saver. */
let holder: WebPlayer | null = null;
let consoleHidden = false;

// The Xbox Guide controls the one active decoder, including minimized music.
onXboxCommand((command) => {
  if (command === 'hide' || command === 'show') {
    consoleHidden = command === 'hide';
    active?.onVisibility();
    return;
  }
  if (!active || consoleHidden || document.hidden) return;
  if (command === 'pause') active.pause();
  if (command === 'play') active.play();
  if ((command === 'fastForward' || command === 'rewind') && active.duration > 0) {
    active.seekBy(command === 'fastForward' ? 10 : -10);
  }
});

class WebPlayer {
  readonly video = document.createElement('video');
  timeUpdateEventInterval = 0;
  status: Status = 'idle';

  private source: string | null = null;
  private hls: Hls | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private wantsToPlay = false;
  private playAttempt = 0;
  private released = false;
  private resumeAt = 0;
  private lastTick = 0;
  private recoveries = 0;
  private track: { size: { width: number; height: number } } | null = null;

  constructor(source: string | null) {
    const { video } = this;
    video.style.width = '100%';
    video.style.height = '100%';
    video.setAttribute('playsinline', '');
    video.addEventListener('playing', () => { this.setStatus('readyToPlay'); this.playingChanged(); });
    video.addEventListener('pause', () => this.playingChanged());
    video.addEventListener('waiting', () => { if (this.status !== 'error') this.setStatus('loading'); });
    video.addEventListener('canplay', () => this.setStatus('readyToPlay'));
    video.addEventListener('loadedmetadata', () => {
      if (!this.resumeAt) return;
      video.currentTime = this.resumeAt;
      this.resumeAt = 0;
    });
    video.addEventListener('resize', () => this.sizeChanged());
    video.addEventListener('timeupdate', () => this.tick());
    video.addEventListener('ended', () => {
      this.wantsToPlay = false;
      this.playingChanged();
      if (active === this) tellXbox('stopped');
      this.emit('playToEnd', undefined);
    });
    video.addEventListener('error', () => {
      if (this.hls || !video.getAttribute('src')) return;
      this.setStatus('error', video.error?.message || 'This video would not play.');
    });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.source = source;
  }

  get playing() { return !this.video.paused && !this.video.ended; }
  get duration() { return Number.isFinite(this.video.duration) ? this.video.duration : 0; }
  get currentTime() { return this.resumeAt || this.video.currentTime; }
  set currentTime(seconds: number) {
    if (this.video.readyState > 0) this.video.currentTime = seconds;
    else this.resumeAt = seconds;
  }
  get muted() { return this.video.muted; }
  set muted(value: boolean) { this.video.muted = value; }
  get loop() { return this.video.loop; }
  set loop(value: boolean) { this.video.loop = value; }

  play() {
    if (this.released || !this.source) return;
    this.wantsToPlay = true;
    if (active !== this) {
      active?.letGo();
      active = this;
      this.load();
    }
    this.start();
  }

  pause() {
    this.wantsToPlay = false;
    this.video.pause();
  }

  seekBy(seconds: number) {
    this.currentTime = Math.max(0, this.currentTime + seconds);
  }

  replay() {
    this.currentTime = 0;
    this.play();
  }

  async replaceAsync(source: string | null) {
    this.unload();
    this.resumeAt = 0;
    this.source = source;
    if (active === this) active = null;
  }

  release() {
    if (this.released) return;
    this.released = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.unload();
    if (active === this) active = null;
    this.video.remove();
    this.listeners.clear();
  }

  addListener(name: string, listener: Listener) {
    const set = this.listeners.get(name) ?? new Set<Listener>();
    this.listeners.set(name, set);
    set.add(listener);
    return { remove: () => { set.delete(listener); } };
  }

  removeListener(name: string, listener: Listener) {
    this.listeners.get(name)?.delete(listener);
  }

  private start() {
    if (consoleHidden || (document.hidden && xboxBridge())) return;
    // A previous source or a play interrupted by the Guide can reject late.
    const attempt = ++this.playAttempt;
    this.video.play().catch((error: Error) => {
      if (attempt !== this.playAttempt) return;
      if (this.released || active !== this || !this.wantsToPlay) return;
      if (error.name === 'NotAllowedError' && xboxBridge()) {
        this.wantsToPlay = false;
        this.setStatus('error', error.message);
        return;
      }
      // A load that starts while the last one is stopping lands here. The
      // `error` event reports anything real.
      if (error.name === 'NotSupportedError' && !this.hls) this.setStatus('error', error.message);
    });
  }

  private load() {
    const url = this.source;
    if (!url) return;
    this.setStatus('loading');
    if (/\.m3u8(?:[?#]|$)/i.test(url) && Hls.isSupported()) this.loadHls(url);
    else this.video.src = url;
  }

  private loadHls(url: string) {
    this.recoveries = 0;
    const hls = new Hls({
      startPosition: this.resumeAt || -1,
      // TVs have little memory: keep a minute ahead and half a minute behind.
      maxMaxBufferLength: 60,
      backBufferLength: 30,
      capLevelToPlayerSize: true,
    });
    this.hls = hls;
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal || this.hls !== hls) return;
      this.recoveries += 1;
      if (this.recoveries <= MAX_RECOVERIES) {
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && this.video.readyState > 0) {
          hls.startLoad();
          return;
        }
      }
      this.setStatus('error', data.error?.message || 'This video would not play.');
    });
    hls.loadSource(url);
    hls.attachMedia(this.video);
  }

  private unload() {
    this.playAttempt++;
    this.hls?.destroy();
    this.hls = null;
    this.video.pause();
    // Taking the source away below also drops the `pause` event.
    this.playingChanged();
    if (active === this) tellXbox('stopped');
    if (this.video.getAttribute('src')) {
      this.video.removeAttribute('src');
      this.video.load();
    }
    this.setStatus('idle');
  }

  /** Gives up the decoder but keeps the place, for when it plays again. */
  private letGo() {
    this.resumeAt = Number.isFinite(this.video.duration) ? this.video.currentTime : 0;
    this.wantsToPlay = false;
    this.unload();
  }

  /** The TV's Home key hides the app. It must go quiet, then carry on. */
  onVisibility = () => {
    if (document.hidden || consoleHidden) {
      this.playAttempt++;
      if (!this.playing) return;
      this.video.pause();
      this.wantsToPlay = true;
    } else if (this.wantsToPlay && active === this) {
      this.start();
    }
  };

  private setStatus(status: Status, message?: string) {
    if (status === this.status && !message) return;
    const oldStatus = this.status;
    this.status = status;
    this.emit('statusChange', { status, oldStatus, error: message ? { message } : undefined });
  }

  private wasPlaying = false;
  private playingChanged() {
    const isPlaying = this.playing;
    if (isPlaying === this.wasPlaying) return;
    this.wasPlaying = isPlaying;
    if (isPlaying || holder === this) {
      holder = isPlaying ? this : null;
      holdScreen(isPlaying);
      tellXbox(isPlaying ? 'playing' : 'paused');
    }
    this.emit('playingChange', { isPlaying, oldIsPlaying: !isPlaying });
  }

  private sizeChanged() {
    const { videoWidth: width, videoHeight: height } = this.video;
    if (!width || !height) return;
    const oldVideoTrack = this.track;
    this.track = { size: { width, height } };
    this.emit('videoTrackChange', { videoTrack: this.track, oldVideoTrack });
  }

  private tick() {
    const now = Date.now();
    if (now - this.lastTick < this.timeUpdateEventInterval * 1000 - 50) return;
    this.lastTick = now;
    const { video } = this;
    const { buffered, seekable } = video;
    const end = seekable.length ? seekable.end(seekable.length - 1) : null;
    const isLive = this.hls ? this.hls.levels.some((level) => level.details?.live) : video.duration === Infinity;
    this.emit('timeUpdate', {
      currentTime: video.currentTime,
      currentLiveTimestamp: null,
      currentOffsetFromLive: isLive && end != null ? Math.max(0, end - video.currentTime) : null,
      bufferedPosition: buffered.length ? buffered.end(buffered.length - 1) : 0,
    });
  }

  private emit(name: string, event: unknown) {
    [...(this.listeners.get(name) ?? [])].forEach((listener) => listener(event));
  }
}

export function createVideoPlayer(source: string | null): VideoPlayer {
  return new WebPlayer(source) as unknown as VideoPlayer;
}

export function useVideoPlayer(source: string | null, setup?: (player: VideoPlayer) => void): VideoPlayer {
  const player = useMemo(() => {
    const next = createVideoPlayer(source);
    setup?.(next);
    return next;
  }, [source]);
  useEffect(() => () => player.release(), [player]);
  return player;
}

export function VideoView({ player, style, contentFit = 'contain' }: {
  player: VideoPlayer;
  style?: StyleProp<ViewStyle>;
  contentFit?: 'contain' | 'cover' | 'fill';
  nativeControls?: boolean;
  fullscreenOptions?: object;
  allowsPictureInPicture?: boolean;
}) {
  const box = useRef<View>(null);
  useEffect(() => {
    const { video } = player as unknown as WebPlayer;
    video.style.objectFit = contentFit;
    (box.current as unknown as HTMLElement).appendChild(video);
  }, [player, contentFit]);
  return createElement(View, { ref: box, style });
}
