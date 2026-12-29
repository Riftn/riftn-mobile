import { storage } from "./storage";

/**
 * Sound modes for a screen share: Talking, Gaming or Music, one tap each.
 * The app twin of the website's src/lib/studio/sound-modes.ts.
 *
 * A mode sets where the sliders start. Music also keeps the shared sound in
 * the green part of the meter, however heavy the beat, for as long as its
 * slider is at or below where the mode put it. Dragging it higher lifts that
 * limit with it, so louder really is louder.
 */
export type SoundMode = "talking" | "gaming" | "music";
export const SOUND_MODES: readonly SoundMode[] = ["talking", "gaming", "music"];

export interface LiveSound {
  /** The mode last picked, or null before the first pick. */
  mode: SoundMode | null;
  /** The shared sound: a game, a song. 1 is unchanged. */
  app: number;
  mic: number;
}

export const MAX_LEVEL = 2;
export const MODE_LEVELS: Record<SoundMode, { app: number; mic: number }> = {
  talking: { app: 0.25, mic: 1 },
  gaming: { app: 1, mic: 1 },
  music: { app: 0.45, mic: 1 },
};

const METER_FLOOR_DB = -48;
/** Where music is held: just under the top of the green. */
export const MUSIC_CEILING = Math.pow(10, -10 / 20);

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Position along the meter, 0 to 1, of a peak level (1 is full scale). */
export function meterPosition(level: number): number {
  return level > 0 ? clamp01((20 * Math.log10(level) - METER_FLOOR_DB) / -METER_FLOOR_DB) : 0;
}

/** Where the green and the amber end along the meter: -9 and -3 dB. */
export const GREEN_END = (METER_FLOOR_DB + 9) / METER_FLOOR_DB;
export const AMBER_END = (METER_FLOOR_DB + 3) / METER_FLOOR_DB;

/** The loudest peak the shared sound may reach, or undefined for no limit of its own. */
export function appCeiling(sound: LiveSound): number | undefined {
  if (sound.mode !== "music") return undefined;
  const start = MODE_LEVELS.music.app;
  return sound.app <= start ? MUSIC_CEILING : Math.min(1, (MUSIC_CEILING * sound.app) / start);
}

/** What the share is told: no `appCeiling` means no limit. */
export function levelsFor(sound: LiveSound): { app: number; mic: number; appCeiling?: number } {
  const ceiling = appCeiling(sound);
  return { app: sound.app, mic: sound.mic, ...(ceiling === undefined ? {} : { appCeiling: ceiling }) };
}

const KEY = "live-sound:v1";

export function parseLiveSound(raw: string | null | undefined): LiveSound {
  let saved: Partial<LiveSound> | null = null;
  try { saved = raw ? JSON.parse(raw) : null; } catch {}
  const level = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(MAX_LEVEL, Math.max(0, value)) : 1;
  return {
    mode: SOUND_MODES.includes(saved?.mode as SoundMode) ? (saved!.mode as SoundMode) : null,
    app: level(saved?.app),
    mic: level(saved?.mic),
  };
}

export function loadLiveSound(): LiveSound {
  return parseLiveSound(storage.getString(KEY));
}

export function saveLiveSound(sound: LiveSound): void {
  storage.set(KEY, JSON.stringify(sound));
}
