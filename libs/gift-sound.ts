/**
 * The sound of a tip gift on a live, played on this phone with the animation.
 * Gifts from 1,000 up have one; the small ones are silent.
 * Twin of riftn-web src/lib/live/gift-sound.ts; both play the same files from
 * riftn.com. It is never part of the stream's video, which reaches viewers
 * seconds later and would be heard as an echo.
 *
 * Played by the app and not by the web view that draws the gift, so it shares
 * the live's own audio session. While a tip message is read out, or the
 * sender's recording plays, gifts drop to a murmur so the words are heard.
 */
import type { AudioPlayer } from "expo-audio";
import { onTipReading } from "./tipTts";

/** Same number as VERSION in the web file. */
const VERSION = 1;
export const giftSoundUrl = (key: string) => `https://riftn.com/gift-show/sound/${key}.mp3?v=${VERSION}`;

/** What is left of a gift's sound under a tip message. */
export const UNDER_SPEECH = 0.25;
/** The most gifts heard at once in a flood. */
const MOST = 4;
/** Longer than any gift: a player that never reports its end is let go. */
const LONGEST_MS = 12_000;

type Sounding = { player: AudioPlayer; volume: number; end: () => void };
const sounding = new Set<Sounding>();
/** Loaded and waiting for its animation's first frame. */
const ready = new Map<string, AudioPlayer>();
let speaking = false;

onTipReading((on) => {
  speaking = on;
  sounding.forEach((one) => {
    try { one.player.volume = one.volume * (on ? UNDER_SPEECH : 1); } catch {}
  });
});

function load(key: string): AudioPlayer | null {
  if (key === "applesauce") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createAudioPlayer } = require("expo-audio") as typeof import("expo-audio");
    return createAudioPlayer({ uri: giftSoundUrl(key) });
  } catch {
    return null;
  }
}

/** Fetch a gift's sound while its animation is being brought up. */
export function prepareGiftSound(key: string): void {
  if (ready.has(key)) return;
  const player = load(key);
  if (player) ready.set(key, player);
}

/** Let go of sounds that were fetched and never played: the live closed. */
export function dropGiftSounds(): void {
  ready.forEach((player) => { try { player.remove(); } catch {} });
  ready.clear();
}

/** Play a gift's sound. `volume` is 0 for a player that is muted. */
export function playGiftSound(key: string, volume: number): void {
  if (!(volume > 0)) return;
  if (sounding.size >= MOST) return;
  const player = ready.get(key) ?? load(key);
  ready.delete(key);
  if (!player) return;
  let listener: { remove: () => void } | null = null;
  const one: Sounding = {
    player,
    volume: Math.min(1, volume),
    end: () => {
      if (!sounding.delete(one)) return;
      clearTimeout(timer);
      try { listener?.remove(); } catch {}
      try { player.remove(); } catch {}
    },
  };
  const timer = setTimeout(one.end, LONGEST_MS);
  sounding.add(one);
  try {
    player.volume = one.volume * (speaking ? UNDER_SPEECH : 1);
    listener = player.addListener("playbackStatusUpdate", (status) => { if (status?.didJustFinish) one.end(); });
    player.play();
  } catch {
    // A gift without its sound is still a gift.
    one.end();
  }
}

/** Cut every gift short: the viewer muted the live or left it. */
export function stopGiftSounds(): void {
  [...sounding].forEach((one) => one.end());
}
