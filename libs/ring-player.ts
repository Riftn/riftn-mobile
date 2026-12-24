/** Finds the sound behind a ringtone and loops it, for calls and for previews. */
import * as FileSystem from "expo-file-system/legacy";
import { createAudioPlayer } from "expo-audio";
import { base64 } from "./call-ringback";
import type { OwnRingtone, RingtoneState } from "./ringtone-choice";
import { isRingtoneId, ringtoneWav, ringVolume, type RingtoneId } from "./ringtone-tones";

export interface Ring {
  uri: string;
  start?: number;
  /** Leave out to loop the whole sound. */
  length?: number;
  fadeIn?: boolean;
}

/** Bump when the ringtones change, so old cached files are not reused. */
const VERSION = 1;
/** A ring that has made no sound after this long is given up on. */
const SILENT_MS = 5000;
const KEEP_VIDEO_MAX_BYTES = 40 * 1024 * 1024;
const drawn = new Map<RingtoneId, Promise<string>>();

/** One of the 12 ringtones as a file. */
export function toneUri(id: RingtoneId): Promise<string> {
  let pending = drawn.get(id);
  if (!pending) {
    pending = (async () => {
      const dir = FileSystem.cacheDirectory;
      if (!dir) throw new Error("No cache directory");
      const uri = `${dir}ringtone-${id}-v${VERSION}.wav`;
      if (!(await FileSystem.getInfoAsync(uri)).exists) {
        await FileSystem.writeAsStringAsync(uri, base64(ringtoneWav(id)), { encoding: FileSystem.EncodingType.Base64 });
      }
      return uri;
    })();
    pending.catch(() => drawn.delete(id));
    drawn.set(id, pending);
  }
  return pending;
}

const ownPath = (file: string) => `${FileSystem.documentDirectory}${file}`;

/** The sound to ring for a saved pick; null when there is nothing left to play. */
export async function savedRing({ pick, own }: RingtoneState): Promise<Ring | null> {
  if (isRingtoneId(pick)) return { uri: await toneUri(pick) };
  if (pick !== "own" || !own) return null;
  const part = { start: own.start, length: own.length, fadeIn: own.fadeIn };
  if (own.file) {
    const uri = ownPath(own.file);
    if ((await FileSystem.getInfoAsync(uri)).exists) return { uri, ...part };
  }
  return own.url ? { uri: own.url, ...part } : null;
}

/** Keep a copy of a picked file or song on this phone. Returns its name. */
export async function keepSound(id: string, uri: string, extension: string): Promise<string> {
  const file = `ringtone-${id}.${extension}`;
  if (/^https?:/.test(uri)) {
    // A big video is not kept whole just for its sound; it rings from its link.
    if (extension === "mp4") {
      const size = Number((await fetch(uri, { method: "HEAD" })).headers.get("content-length"));
      if (!size || size > KEEP_VIDEO_MAX_BYTES) throw new Error("Video too big to keep");
    }
    const { status } = await FileSystem.downloadAsync(uri, ownPath(file));
    if (status !== 200) {
      await FileSystem.deleteAsync(ownPath(file), { idempotent: true }).catch(() => {});
      throw new Error(`Song answered ${status}`);
    }
  } else {
    await FileSystem.copyAsync({ from: uri, to: ownPath(file) });
  }
  return file;
}

/** Drop the copy of a ringtone that was replaced. */
export function forgetSound(own: OwnRingtone | undefined): void {
  if (own?.file) void FileSystem.deleteAsync(ownPath(own.file), { idempotent: true }).catch(() => {});
}

/** Play a ring round and round until the returned function is called. */
export function loopRing(ring: Ring, onFail?: () => void): () => void {
  const from = ring.start ?? 0;
  const whole = !ring.length;
  const player = createAudioPlayer({ uri: ring.uri }, { updateInterval: 100 });
  let stopped = false;
  let began = 0;
  let jumping = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(silent);
    sub.remove();
    try { player.pause(); } catch { /* already stopped */ }
    try { player.remove(); } catch { /* already released */ }
  };
  const fail = () => { if (!stopped) { stop(); onFail?.(); } };
  const silent = setTimeout(fail, SILENT_MS);
  const back = () => {
    if (jumping) return;
    jumping = true;
    void player.seekTo(from).then(() => { if (!stopped) player.play(); }).catch(() => {}).finally(() => { jumping = false; });
  };
  const sub = player.addListener("playbackStatusUpdate", status => {
    if (stopped || !status.isLoaded) return;
    if (!began && status.playing && (status.currentTime ?? 0) > 0) {
      began = Date.now();
      clearTimeout(silent);
    }
    if (ring.fadeIn) player.volume = ringVolume(true, began ? (Date.now() - began) / 1000 : 0);
    if (!whole && (status.didJustFinish || (status.currentTime ?? 0) >= from + ring.length!)) back();
  });
  player.loop = whole;
  player.volume = ringVolume(!!ring.fadeIn, 0);
  if (from > 0) back();
  else player.play();
  return stop;
}
