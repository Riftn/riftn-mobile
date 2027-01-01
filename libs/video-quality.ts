import { Platform } from "react-native";
import type { VideoPlayer } from "expo-video";
import { qualityMaster } from "./quality-master";
import { replaceVideoSource } from "./video-source";

type Selectable = VideoPlayer & {
  selectVideoSizeAsync?: (width: number, height: number) => Promise<boolean>;
};
type Sizes = Map<number, { width: number; height: number }>;
const selections = new WeakMap<VideoPlayer, number>();
const sources = new WeakMap<VideoPlayer, { master: string; sizes?: Sizes; switching?: boolean }>();

export function bindQualityMaster(player: VideoPlayer, url?: string | null) {
  if (sources.get(player)?.master === url) return;
  selections.delete(player);
  sources.delete(player);
  if (url && qualityMaster(url, 360) && !url.includes("&quality=low")) sources.set(player, { master: url });
}

const canOverride = (player: Selectable) => Platform.OS === "android" && typeof player.selectVideoSizeAsync === "function";

export function videoQuality(player: Selectable) {
  const source = sources.get(player);
  const sizes: Sizes = new Map(source?.sizes);
  try {
    if (!source?.sizes && (source || canOverride(player))) {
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

// AVPlayer's preferredMaximumResolution is only a ceiling. Switch the same
// player to a one-variant master and restore its clock after the item loads.
async function switchMaster(player: VideoPlayer, url: string) {
  const { currentTime, playing, playbackRate, muted, volume, audioTrack, subtitleTrack } = player;
  let loaded: () => void;
  const ready = new Promise<void>(resolve => { loaded = resolve; });
  const listener = player.addListener("sourceLoad", event => {
    const source = event.videoSource;
    const uri = typeof source === "string" ? source : typeof source === "object" ? source?.uri : null;
    if (uri === url) loaded();
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await replaceVideoSource(player, url);
    await Promise.race([ready, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Video source timed out")), 15000);
    })]);
    player.currentTime = currentTime;
    player.playbackRate = playbackRate;
    player.volume = volume;
    player.muted = muted;
    if (audioTrack) {
      const match = player.availableAudioTracks.find(t => t.language === audioTrack.language && t.label === audioTrack.label);
      if (match) player.audioTrack = match;
    }
    player.subtitleTrack = subtitleTrack
      ? player.availableSubtitleTracks.find(t => t.language === subtitleTrack.language && t.label === subtitleTrack.label) ?? null
      : null;
    if (playing) player.play();
    else player.pause();
  } finally {
    clearTimeout(timer);
    listener.remove();
  }
}

export async function selectVideoQuality(player: Selectable, resolution: number) {
  const { sizes, selected } = videoQuality(player);
  const size = sizes.get(resolution);
  if ((!size && resolution !== 0) || selected === resolution) return;
  if (canOverride(player)) {
    const applied = await player.selectVideoSizeAsync!(size?.width ?? 0, size?.height ?? 0);
    if (applied) selections.set(player, resolution);
    return;
  }
  const source = sources.get(player);
  if (!source || source.switching) return;
  const url = qualityMaster(source.master, resolution);
  if (!url) return;
  source.sizes = sizes;
  source.switching = true;
  try {
    await switchMaster(player, url);
    if (sources.get(player) === source) selections.set(player, resolution);
  } finally {
    source.switching = false;
  }
}
