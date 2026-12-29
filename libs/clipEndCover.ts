/** A clip goes back to its cover this long before its file runs out. */
export const END_COVER_S = 0.3;
/** How old a tick can be by the time it is heard. */
const LATE_S = 1.5;

type Clip = { currentTime: number; duration: number; playing: boolean; loop: boolean; playbackRate?: number };

/**
 * Android draws black the moment a file runs out, before the end is reported,
 * so a clip that is about to end is covered just ahead of it. Give `tick` every
 * time the clock is heard; `cover` hears true near the end and false once the
 * clip is well under way again.
 */
export function clipEndCover(clip: Clip, cover: (on: boolean) => void, mayCover: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    tick(heard: number | null | undefined) {
      clearTimeout(timer);
      const total = clip.duration;
      if (heard == null || !(total > 0)) return;
      const near = Math.min(END_COVER_S + 0.6, total / 2);
      let left = total - heard;
      // The tick itself can be old by the time it is heard, so close to the end
      // the player is asked. Never before: on Android the answer waits for the
      // drawing thread, which held the whole app up twice a second.
      if (left <= near + LATE_S && clip.playing) left = total - Math.max(heard, clip.currentTime);
      if (left > near) {
        // Sent back to the start it has no picture yet for a moment.
        if (heard > 0.15) cover(false);
        return;
      }
      if (!clip.playing || !mayCover() || clip.loop) return;
      timer = setTimeout(() => {
        try {
          if (mayCover() && clip.playing && !clip.loop && clip.duration - clip.currentTime <= END_COVER_S + 0.1) cover(true);
        } catch { /* The player went away in between. */ }
      }, (Math.max(0, left - END_COVER_S) * 1000) / (clip.playbackRate || 1));
    },
    stop() { clearTimeout(timer); },
  };
}
