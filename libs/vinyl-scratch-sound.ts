/**
 * The sound of a record being scratched
 * =====================================
 * One short loop, drawn in code: the hiss of the needle over a vocal-like
 * buzz. It is silent until the record moves; the speed of the finger sets
 * both its pitch and its level, so a slow drag growls and a flick squeaks.
 * The website draws the same loop (riftn-web src/lib/vinyl-scratch-sound.ts).
 *
 * @module libs/vinyl-scratch-sound
 */

import * as FileSystem from "expo-file-system/legacy";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { base64 } from "./call-ringback";
import { wavBytes } from "./ringtone-tones";

export const SCRATCH_RATE = 22050;
/** Half a second: every tone in it is a multiple of 2 Hz, so the loop has no seam. */
const LENGTH = SCRATCH_RATE / 2;
/** Radians per second at which the scratch is at full level (about two turns). */
const FULL_SPEED = 12;
/** The hand has stopped once no move arrived for this long. */
const REST_MS = 90;
const LEVEL = 0.5;

/** The loop as mono samples, -1 to 1. */
export function drawScratch(): Float32Array {
  const out = new Float32Array(LENGTH);
  let seed = 7;
  const noise = Float32Array.from({ length: LENGTH }, () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed / 0x7fffffff) * 2 - 1;
  });
  // Two passes over the same noise, so the filters end where they began.
  let low = 0;
  let band = 0;
  for (let i = 0; i < LENGTH * 2; i++) {
    const n = i % LENGTH;
    low += 0.45 * (noise[n] - low);
    band += 0.12 * (low - band);
    if (i >= LENGTH) out[n] = (low - band) * 0.9;
  }
  for (let harmonic = 1; harmonic <= 16; harmonic++) {
    const hz = harmonic * 160;
    // Louder around 900 Hz and 2 kHz, like an open vowel under the needle.
    const level = 0.3 * Math.exp(-(((hz - 900) / 420) ** 2)) + 0.18 * Math.exp(-(((hz - 2000) / 380) ** 2)) + 0.05;
    for (let n = 0; n < LENGTH; n++) out[n] += level * Math.sin((2 * Math.PI * hz * n) / SCRATCH_RATE + harmonic * harmonic);
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let n = 0; n < LENGTH; n++) out[n] = (out[n] / peak) * 0.8;
  return out;
}

/** Level (0-1) and playback rate for a hand turning at this many radians a second. */
export function scratchTone(speed: number): { level: number; rate: number } {
  const pull = Math.min(1, Math.abs(speed) / FULL_SPEED);
  return { level: Math.sqrt(pull), rate: 0.6 + 1.2 * pull };
}

/** Bump when the sound changes, so an old cached file is not reused. */
const VERSION = 1;
let player: AudioPlayer | null = null;
let loading = false;
let sounding = false;
let movedAt = 0;
let rest: ReturnType<typeof setTimeout> | undefined;

/** Get the loop ready, so the first scratch is not silent. Safe to call often. */
export async function readyScratch(): Promise<void> {
  if (player || loading) return;
  loading = true;
  try {
    const dir = FileSystem.cacheDirectory;
    if (!dir) return;
    const uri = `${dir}vinyl-scratch-v${VERSION}.wav`;
    if (!(await FileSystem.getInfoAsync(uri)).exists) {
      await FileSystem.writeAsStringAsync(uri, base64(wavBytes(drawScratch(), SCRATCH_RATE)), { encoding: FileSystem.EncodingType.Base64 });
    }
    const made = createAudioPlayer({ uri });
    made.loop = true;
    // The pitch has to follow the finger.
    made.shouldCorrectPitch = false;
    made.volume = 0;
    player = made;
  } catch {
    // The song still follows the finger without the sound.
  } finally {
    loading = false;
  }
}

/** The record turned by `radians`. `volume` is the song's own volume (0 when muted). */
export function scratchBy(radians: number, volume: number): void {
  if (volume <= 0) { stopScratch(); return; }
  if (!player) { void readyScratch(); return; }
  try {
    const now = Date.now();
    if (!sounding) {
      sounding = true;
      movedAt = now - 16;
      player.play();
    }
    const { level, rate } = scratchTone(radians / (Math.max(8, Math.min(REST_MS, now - movedAt)) / 1000));
    movedAt = now;
    player.setPlaybackRate(rate);
    player.volume = level * LEVEL * volume;
    clearTimeout(rest);
    // A finger holding the record still makes no sound.
    rest = setTimeout(() => { if (player) player.volume = 0; }, REST_MS);
  } catch {
    // The song still follows the finger without the sound.
  }
}

/** The finger is off the record. */
export function stopScratch(): void {
  clearTimeout(rest);
  if (!sounding) return;
  sounding = false;
  try {
    if (player) { player.volume = 0; player.pause(); }
  } catch {
    // Already gone.
  }
}

/** The record left the screen: let the phone's player go. */
export function dropScratch(): void {
  stopScratch();
  const old = player;
  player = null;
  try { old?.remove(); } catch { /* already gone */ }
}
