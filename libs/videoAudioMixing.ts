import type { VideoPlayer } from "expo-video";
import { followSoundInBackground } from "./backgroundVideoAudio";

/**
 * Let muted video share the audio session with other apps.
 *
 * expo-video's iOS player defaults to `doNotMix`, and while any player in
 * that mode is playing the session is forced non-mixable and active. So a
 * muted feed preview, a Shorts grid tile or the sign-in clips stopped the
 * viewer's music or podcast the moment they autoplayed, and left the app
 * open to being interrupted back by it. Android's default is already `auto`.
 *
 * `auto` mixes while every playing player is silent and takes the session
 * (no mixing, Now Playing shown) as soon as one plays sound, so unmuted
 * playback and lock-screen controls behave exactly as before.
 *
 * It also keeps voices at their normal pitch when the video is sped up.
 * expo-video's Android player defaults `preservesPitch` to false, so 1.5x,
 * 2x and hold-to-speed-up played chipmunk audio there (iOS already
 * corrected pitch). Every app player passes through here before its rate is
 * set, and the property is plain JS, so this needs no new build.
 */
/**
 * Only the mixing part of shareAudioWhenSilent, for players that should keep
 * expo-video's own background behaviour (stories, DM clips, request videos,
 * editors). Left on expo-video's iOS default of `doNotMix`, any of them
 * playing, even muted, forced the session non-mixing and stopped the
 * viewer's Spotify or Apple Music.
 */
export function mixWhileSilent(player: VideoPlayer | null | undefined): void {
  if (!player) return;
  try { player.audioMixingMode = "auto"; } catch {}
}

export function shareAudioWhenSilent(player: VideoPlayer | null | undefined): void {
  if (!player) return;
  try { player.audioMixingMode = "auto"; } catch {}
  try { player.preservesPitch = true; } catch {}
  // Sound keeps playing when the app is minimised (libs/backgroundVideoAudio).
  followSoundInBackground(player);
}
