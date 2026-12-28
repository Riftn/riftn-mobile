import { useEffect, useState } from "react";
import type { VideoPlayer } from "expo-video";

/**
 * Playing this far with a picture means the first frame is drawn. Not sooner:
 * the sound of a recorded live can start two seconds before its picture.
 */
const PLAYED_SECONDS = 2.5;

/**
 * Whether the first picture of `source` is on the screen. The player says so
 * itself (`reported`), but some never do, and a moving picture must not stay
 * covered. No source: nothing to watch.
 */
export function useFirstPicture(player: VideoPlayer, source: string | null, reported: boolean): boolean {
  const [played, setPlayed] = useState<string | null>(null);
  const drawn = reported || (!!source && played === source);

  useEffect(() => {
    if (drawn || !source) return;
    let last: number | null = null;
    let moved = 0;
    const timer = setInterval(() => {
      try {
        if (!player.videoTrack) return;
        const at = player.currentTime;
        // A live jumps to its latest moment: only real playing counts.
        if (last !== null && player.playing && at > last && at - last < 1) moved += at - last;
        last = at;
        if (moved >= PLAYED_SECONDS) setPlayed(source);
      } catch {
        // The player can be released while the page closes.
      }
    }, 250);
    return () => clearInterval(timer);
  }, [drawn, player, source]);

  return drawn;
}
