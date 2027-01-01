import type { VideoPlayer } from "expo-video";

type Selectable = VideoPlayer & {
  setVideoSize?: (width: number, height: number) => void;
};

const selections = new WeakMap<VideoPlayer, number>();

export function videoQuality(player: Selectable) {
  const sizes = new Map<number, { width: number; height: number }>();
  try {
    if (typeof player.setVideoSize === "function") {
      const tracks = player.availableVideoTracks;
      for (const track of tracks) {
        if (!track.size || track.isSupported === false || (!track.url && tracks.length < 2)) continue;
        const size = Math.min(track.size.width, track.size.height);
        if (size > 0 && size <= 2160) sizes.set(size, track.size);
      }
    }
  } catch { /* The shared player was released. */ }
  const selected = selections.get(player) ?? 0;
  return { sizes, choices: [...sizes.keys()].sort((a, b) => b - a), selected: sizes.has(selected) ? selected : 0 };
}

export function selectVideoQuality(player: Selectable, resolution: number) {
  const size = videoQuality(player).sizes.get(resolution);
  if (!player.setVideoSize || (!size && resolution !== 0)) return;
  player.setVideoSize(size?.width ?? 0, size?.height ?? 0);
  selections.set(player, resolution);
}
