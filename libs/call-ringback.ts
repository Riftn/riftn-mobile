/**
 * What the caller hears while waiting for an answer.
 *
 * "calling": a soft single beep while the other person's device hasn't got
 * the call yet. "ringing": the double ring once it has. Both are drawn here
 * as small WAV files in the cache (no bundled sound) and played through the
 * call's own Agora engine with loopback on, so only the caller hears them and
 * the call's audio session is never fought over.
 */
import * as FileSystem from "expo-file-system/legacy";
import type { IRtcEngine } from "react-native-agora";

export type RingbackKind = "calling" | "ringing";

const RATE = 16000;
const TONES: Record<RingbackKind, { freqs: number[]; bursts: Array<[number, number]>; cycle: number; level: number }> = {
  calling: { freqs: [425], bursts: [[0, 0.3]], cycle: 2.2, level: 0.22 },
  ringing: { freqs: [400, 450], bursts: [[0, 0.4], [0.6, 0.4]], cycle: 3, level: 0.28 },
};
/** Bump when the tones change, so old cached files are not reused. */
const VERSION = 1;

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + "==";
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + "=";
  }
  return out;
}

/** One cycle of the tone as a 16 kHz mono 16-bit WAV. */
export function ringbackWav(kind: RingbackKind): Uint8Array {
  const { freqs, bursts, cycle, level } = TONES[kind];
  const samples = Math.round(cycle * RATE);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => { for (let k = 0; k < value.length; k++) view.setUint8(at + k, value.charCodeAt(k)); };
  text(0, "RIFF"); view.setUint32(4, 36 + samples * 2, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples * 2, true);
  const fade = 0.02 * RATE;
  for (let s = 0; s < samples; s++) {
    const t = s / RATE;
    let value = 0;
    for (const [start, length] of bursts) {
      if (t < start || t >= start + length) continue;
      const into = (t - start) * RATE;
      const left = (start + length - t) * RATE;
      const envelope = Math.min(1, into / fade, left / fade);
      for (const freq of freqs) value += Math.sin(2 * Math.PI * freq * t) * envelope / freqs.length;
    }
    view.setInt16(44 + s * 2, Math.round(Math.max(-1, Math.min(1, value * level)) * 32767), true);
  }
  return bytes;
}

const ready = new Map<RingbackKind, Promise<string>>();

/** Share the cached phone tone between the incoming player and caller audio. */
export function ringbackUri(kind: RingbackKind): Promise<string> {
  let pending = ready.get(kind);
  if (!pending) {
    pending = (async () => {
      const dir = FileSystem.cacheDirectory;
      if (!dir) throw new Error("No cache directory");
      const uri = `${dir}call-ringback-${kind}-v${VERSION}.wav`;
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) {
        await FileSystem.writeAsStringAsync(uri, base64(ringbackWav(kind)), { encoding: FileSystem.EncodingType.Base64 });
      }
      return uri;
    })();
    pending.catch(() => ready.delete(kind));
    ready.set(kind, pending);
  }
  return pending;
}

/**
 * Loop the tone on this engine until stopped. Returns a stop function; a stop
 * before the file is ready means it never starts.
 */
export function playRingback(engine: IRtcEngine, kind: RingbackKind): () => void {
  let stopped = false;
  let started = false;
  void ringbackUri(kind).then(uri => {
    if (stopped) return;
    try {
      // Agora needs a plain path, while the incoming player uses the URI.
      const path = uri.startsWith("file://") ? decodeURIComponent(uri.substring(7)) : uri;
      if (engine.startAudioMixing(path, true, -1) === 0) {
        started = true;
        try { engine.adjustAudioMixingPlayoutVolume(60); } catch { /* keep the default level */ }
      }
    } catch {
      // A silent wait never blocks the call.
    }
  }).catch(() => {});
  return () => {
    stopped = true;
    if (!started) return;
    started = false;
    try { engine.stopAudioMixing(); } catch { /* engine already released */ }
  };
}
