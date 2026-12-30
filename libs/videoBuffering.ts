import { SETTLED_LIVE_OFFSET_SEC } from "./liveTimeshift";
import { Platform } from "react-native";
import type { BufferOptions, VideoPlayer } from "expo-video";

/**
 * How much a player is allowed to buffer.
 *
 * Nothing set `bufferOptions` on any of the twelve `useVideoPlayer` call sites,
 * so every player ran on media3's defaults, and those are sized for a
 * single-player video app rather than a feed:
 *
 *   DEFAULT_MAX_BUFFER_MS      = 50_000            (50 seconds ahead)
 *   DEFAULT_TARGET_BUFFER_BYTES = C.LENGTH_UNSET   -> computed per track type
 *   DEFAULT_VIDEO_BUFFER_SIZE  = 2000 * 64 KB      = 128 MB
 *   DEFAULT_AUDIO_BUFFER_SIZE  =  200 * 64 KB      = 12.8 MB
 *
 * With `LENGTH_UNSET` the load control keeps allocating until it reaches ~141 MB
 * or 50 seconds of media, whichever comes first. The default Android heap on a
 * mid-range phone is around 256 MB and the app has to fit React Native, Hermes
 * and the image cache in there too, so one feed video buffering ahead was enough
 * to run the process out of memory — which is exactly where Play Console's
 * crashes landed:
 *
 *   java.lang.OutOfMemoryError
 *     at androidx.media3.exoplayer.ExoPlayerImplInternal.shouldContinueLoading
 *     at androidx.media3.exoplayer.ExoPlayerImplInternal.maybeContinueLoading
 *
 * `shouldContinueLoading` is the load control asking "am I under the byte
 * target yet"; against a 141 MB target the answer stays yes until the heap is
 * gone. Capping the bytes is what makes that question terminate.
 *
 * `prioritizeTimeOverSizeThreshold` is left false deliberately — true would let
 * the duration win over the byte cap, which is the thing being fixed.
 */

/**
 * Feed, shorts and preview players — anything that can exist several at a time.
 * Ten seconds is well past the point where a scroll-by clip stalls, and 12 MB
 * covers ten seconds of anything the transcoder produces.
 *
 * On an HLS ladder the cap applies to whichever rung is playing. A lower rung
 * holds more seconds in the same bytes, so there the duration is usually what
 * stops the fetch, and the cap matters most for the MP4.
 */
export const FEED_BUFFER_OPTIONS: BufferOptions = {
  preferredForwardBufferDuration: 10,
  maxBufferBytes: 12 * 1024 * 1024,
  // How much media media3 insists on banking before it will start playing at
  // all. The default is 2 seconds, and it is the single biggest reason a tap
  // on a feed card sat on a still frame for about a second: the source was
  // attached and the network was working, the player just refused to show
  // anything until it held two seconds. Half a second starts cleanly, and
  // preferredForwardBufferDuration still keeps ten seconds ahead once it is
  // running, so the stall protection that matters is unchanged.
  minBufferForPlayback: 0.5,
  // The iOS half of the same delay: AVPlayer defaults to holding playback back
  // to rule out any chance of a stall. A short feed clip is better off
  // starting now and filling as it goes.
  waitsToMinimizeStalling: false,
};

/**
 * iPhone feed previews start the way AVPlayer does by default: play() waits
 * until enough is in to keep going and then starts on its own.
 *
 * With the wait off, AVPlayer tries to start once, at play(). A feed preview
 * is asked to play moments after its source is attached, so on 4G and on
 * plenty of Wi-Fi there is nothing buffered yet: the start fails, the player
 * still reports itself playing, and the card sits on its poster with the
 * clock at 0 until someone taps it (the same thing the Shorts viewer's start
 * watch was built for). Feed cards have no such watch, so most previews never
 * started. With the wait on, the first frame comes a little later on a slow
 * network but the preview always starts. Android keeps the early start; the
 * Shorts viewer keeps its own options and start watch.
 */
const IOS_FEED_START: Partial<BufferOptions> = Platform?.OS === "ios" ? { waitsToMinimizeStalling: true } : {};

/**
 * The feed card's own player once it is actually playing.
 *
 * FEED_BUFFER_OPTIONS was sized when every windowed card held a player. Since
 * the poster split (#401) the full player is mounted for at most two cards —
 * the autoplay candidate and one the viewer tapped — so the feed player no
 * longer needs to be the smallest one in the app. And it was: the same clip
 * ran on 12 MB here and 32 MB in the fullscreen player. expo-video sets
 * media3's min and max buffer both to `preferredForwardBufferDuration`, and
 * the load control stops fetching once the byte target is reached even below
 * that minimum, so for a high-bitrate upload the byte cap is the real limit:
 * a 25 Mbit/s phone recording fits under four seconds in 12 MB. Any dip in
 * throughput longer than that stalls the clip, it restarts after half a
 * second (minBufferForPlayback also sets the after-rebuffer threshold), and
 * stalls again — playback that stutters inline and runs clean in fullscreen,
 * where the same file has more than twice the runway.
 *
 * 24 MB keeps nearly eight seconds of that clip and stays under the
 * fullscreen cap. Two feed players plus the fullscreen one opened from them
 * come to 80 MB at most, against the ~141 MB a single player could take on
 * media3's defaults.
 *
 * Those figures are for the MP4, which old posts, gated posts and a failed
 * ladder still play. On an HLS ladder the same caps bound whichever rung is
 * playing, and a lower rung keeps more seconds in the same bytes; the 80 MB
 * ceiling is unchanged.
 */
export const ACTIVE_FEED_BUFFER_OPTIONS: BufferOptions = {
  ...FEED_BUFFER_OPTIONS,
  preferredForwardBufferDuration: 15,
  maxBufferBytes: 24 * 1024 * 1024,
  ...IOS_FEED_START,
};

/**
 * The muted, looping preview on a shorts grid tile. It is a glance, not a
 * watch, and a tap opens the full player, so a few seconds is plenty.
 */
export const GRID_PREVIEW_BUFFER_OPTIONS: BufferOptions = {
  ...FEED_BUFFER_OPTIONS,
  preferredForwardBufferDuration: 5,
  maxBufferBytes: 4 * 1024 * 1024,
  ...IOS_FEED_START,
};

/**
 * The full-screen, TV and mini-player surfaces, where one player has the screen
 * to itself and a stall is far more annoying than the memory is expensive.
 */
export const FULLSCREEN_BUFFER_OPTIONS: BufferOptions = {
  preferredForwardBufferDuration: 30,
  maxBufferBytes: 32 * 1024 * 1024,
};

/**
 * Keep HLS close to the live edge when WebRTC is unavailable.
 *
 * The wait stays ON for iPhone (Android has no such setting). A live is asked
 * to play before any of it has arrived. With the wait off, AVPlayer tries to
 * start exactly once, at that moment, and then gives up: it paints the first
 * frame, drops its rate to 0 and never starts, however much arrives after.
 * Timed on a real broadcast with AVPlayer itself, 2026-12-26: one frame, then
 * frozen until the recovery's reload, on a fast line as well as a slow one.
 * With the wait on, the same broadcast ran from its first frame.
 */
export const LIVE_BUFFER_OPTIONS: BufferOptions = {
  preferredForwardBufferDuration: 3,
  maxBufferBytes: 12 * 1024 * 1024,
  minBufferForPlayback: 0.5,
  waitsToMinimizeStalling: true,
};

/**
 * A big-event broadcast: HLS by design, played well behind the live edge, so a
 * crowd on mixed networks rides out a hiccup in the buffer instead of stalling.
 * Latency is the price, and the creator chose it when they marked the event.
 */
export const EVENT_LIVE_BUFFER_OPTIONS: BufferOptions = {
  preferredForwardBufferDuration: 20,
  maxBufferBytes: 32 * 1024 * 1024,
  minBufferForPlayback: 2,
  waitsToMinimizeStalling: true,
};

/**
 * How far behind live a big event plays on iOS: about ten two-second segments,
 * the depth the web player syncs to. AVPlayer is the only player here that
 * takes a target offset; ExoPlayer follows the playlist's own hold-back.
 */
export const EVENT_TARGET_OFFSET_FROM_LIVE_SEC = 20;

/**
 * How far behind live a stream settles once it has stalled, in seconds (see
 * libs/sharedLivePlayer). With LIVE_BUFFER_OPTIONS' three seconds of forward
 * buffer, the next thing the player fetches from six seconds back is always a
 * finished two-second segment, never the newest 0.2s part.
 */
export { SETTLED_LIVE_OFFSET_SEC };

/**
 * A live the playback recovery has just reloaded: on an iPhone, start it a few
 * seconds behind the edge instead of on the newest parts that just failed it.
 * The new item exists once the reload has resolved, which is when this runs.
 */
export function startReloadedLiveBehindEdge(player: VideoPlayer): void {
  if (Platform.OS !== "ios") return;
  try {
    player.targetOffsetFromLive = SETTLED_LIVE_OFFSET_SEC;
  } catch {
    /* Older native module without the property. */
  }
}

/**
 * A live reloaded after a long freeze carries on from where it froze rather
 * than at the edge: the server keeps the last few minutes, so a viewer on a
 * slow connection does not lose what they were watching. `behind` is how far
 * back the player was (its own currentOffsetFromLive) before the reload.
 */
export function keepLiveOffsetAfterReload(player: VideoPlayer, behind: number | null): void {
  if (behind == null || !Number.isFinite(behind) || behind <= SETTLED_LIVE_OFFSET_SEC + 2) return;
  const target = Math.min(170, behind);
  if (Platform.OS === "ios") {
    try {
      player.targetOffsetFromLive = target;
      return;
    } catch {
      /* Older native module: fall through to a seek. */
    }
  }
  const seek = () => {
    try {
      const now = player.currentOffsetFromLive;
      const back = target - (typeof now === "number" && Number.isFinite(now) ? now : 0);
      if (back > 1) player.seekBy(-back);
    } catch {
      /* Released player. */
    }
  };
  try {
    if (player.status === "readyToPlay") {
      seek();
      return;
    }
    const sub = player.addListener("statusChange", ({ status }) => {
      if (status !== "readyToPlay" && status !== "error") return;
      sub.remove();
      if (status === "readyToPlay") seek();
    });
  } catch {
    /* Released player. */
  }
}
