/**
 * The built-in ringtones, written as notes and drawn into sound on the device
 * (no audio files to download). Web keeps the same file at
 * src/lib/ringtone-tones.ts, so a ringtone sounds the same everywhere.
 */

export const RINGTONE_IDS = [
  'riftn', 'aurora', 'nightDrive', 'marimba', 'softBells', 'retroPhone',
  'pulse', 'harbour', 'sunrise', 'arcade', 'raindrops', 'musicBox',
] as const;
export type RingtoneId = (typeof RINGTONE_IDS)[number];

export function isRingtoneId(value: unknown): value is RingtoneId {
  return typeof value === 'string' && (RINGTONE_IDS as readonly string[]).includes(value);
}

export const RINGTONE_RATE = 22050;

/** [partial of the note, its share of the level]. */
type Partials = ReadonlyArray<readonly [number, number]>;
interface Voice {
  partials: Partials;
  /** Seconds to full level. */
  attack: number;
  /** Seconds for the note to fall to about a third; 0 holds it level. */
  decay: number;
  /** Tremolo: how often a second the level swings, for a bell or an engine. */
  shake?: number;
}

const VOICES = {
  phone: { partials: [[1, 0.5], [1.125, 0.5]], attack: 0.02, decay: 0 },
  bell: { partials: [[1, 0.6], [2.76, 0.25], [5.4, 0.1]], attack: 0.004, decay: 0.7 },
  wood: { partials: [[1, 0.8], [3.93, 0.2]], attack: 0.003, decay: 0.16 },
  pad: { partials: [[1, 0.45], [1.004, 0.35], [2, 0.2]], attack: 0.18, decay: 0 },
  pluck: { partials: [[1, 0.6], [2, 0.25], [3, 0.12]], attack: 0.004, decay: 0.28 },
  hammer: { partials: [[1, 0.4], [1.26, 0.35], [2.7, 0.2]], attack: 0.004, decay: 0, shake: 20 },
  chip: { partials: [[1, 0.6], [3, 0.2], [5, 0.12]], attack: 0.003, decay: 0 },
  low: { partials: [[1, 0.7], [2, 0.22], [3, 0.08]], attack: 0.01, decay: 0.22 },
  horn: { partials: [[1, 0.5], [2, 0.3], [3, 0.15]], attack: 0.12, decay: 0 },
  drop: { partials: [[1, 0.85], [2, 0.12]], attack: 0.002, decay: 0.09 },
  comb: { partials: [[1, 0.65], [4, 0.2], [6.2, 0.08]], attack: 0.002, decay: 0.45 },
} satisfies Record<string, Voice>;
type VoiceName = keyof typeof VOICES;

/** [start in seconds, MIDI note, length in seconds, level 0-1, voice]. */
type Note = readonly [number, number, number, number, VoiceName];
interface Tone { seconds: number; notes: Note[] }

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** One note after another, `step` seconds apart; null is a rest. */
function run(from: number, step: number, notes: Array<number | null>, length: number, level: number, voice: VoiceName): Note[] {
  return notes.flatMap((note, i): Note[] => (note === null ? [] : [[from + i * step, note, length, level, voice]]));
}
/** Several notes at once. */
function chord(at: number, notes: number[], length: number, level: number, voice: VoiceName): Note[] {
  return notes.map((note): Note => [at, note, length, level, voice]);
}

const TONES: Record<RingtoneId, () => Tone> = {
  // The double ring calls have always had.
  riftn: () => ({ seconds: 3, notes: [[0, 67.35, 0.4, 0.55, 'phone'], [0.6, 67.35, 0.4, 0.55, 'phone']] }),
  aurora: () => ({
    seconds: 5,
    notes: [
      ...chord(0, [57, 64, 69], 2.3, 0.16, 'pad'), ...chord(2.4, [53, 60, 69], 2.2, 0.16, 'pad'),
      ...run(0.1, 0.3, [76, 81, 83, 88, 85, 81, 76], 1.2, 0.3, 'bell'),
      ...run(2.5, 0.3, [77, 81, 84, 89, 84, 81], 1.2, 0.3, 'bell'),
    ],
  }),
  nightDrive: () => ({
    seconds: 4.8,
    notes: [
      ...run(0, 0.3, [45, 45, 57, 45, 45, 57, 45, 57, 41, 41, 53, 41, 43, 43, 55, 43], 0.28, 0.42, 'low'),
      ...run(0.6, 0.3, [69, 72, 76, null, 74, 72, null, 69, 72, 76, null, 79, 76], 0.7, 0.3, 'pluck'),
    ],
  }),
  marimba: () => ({
    seconds: 3.6,
    notes: [
      ...run(0, 0.15, [72, 76, 79, 84, 79, 76, 72, null, 74, 77, 81, 86, 81, 77, 74], 0.7, 0.6, 'wood'),
      ...run(0, 1.2, [48, 50], 0.7, 0.45, 'wood'),
    ],
  }),
  softBells: () => ({
    seconds: 5,
    notes: [...run(0, 0.55, [79, 76, 72, 67], 2.2, 0.38, 'bell'), ...run(2.4, 0.55, [67, 74, 76, 72], 2.2, 0.38, 'bell')],
  }),
  retroPhone: () => ({ seconds: 4, notes: [[0, 86, 1.8, 0.55, 'hammer']] }),
  pulse: () => ({
    seconds: 3.2,
    notes: [
      ...run(0, 0.4, [48, 48, 48, 48, 51, 51, 46, 46], 0.34, 0.55, 'low'),
      ...run(0.2, 0.4, [72, 72, 75, 72, 75, 75, 70, 70], 0.16, 0.24, 'chip'),
    ],
  }),
  harbour: () => ({
    seconds: 5,
    notes: [
      ...chord(0, [48, 55, 60], 1.1, 0.24, 'horn'), ...chord(1.4, [53, 57, 60], 1.6, 0.24, 'horn'),
      ...run(3.2, 0.25, [84, 79, 84], 1.1, 0.26, 'bell'),
    ],
  }),
  sunrise: () => ({
    seconds: 4.8,
    notes: [
      ...chord(0, [60, 67], 2.2, 0.16, 'pad'), ...chord(2.4, [65, 69], 2, 0.16, 'pad'),
      ...run(0, 0.3, [67, 72, 74, 76, null, 79, 76, null, 77, 76, 74, 72, null, 74], 0.8, 0.34, 'pluck'),
    ],
  }),
  arcade: () => ({
    seconds: 3.2,
    notes: [
      ...run(0, 0.1, [72, 76, 79, 84, 79, 84, 88, null, 72, 76, 79, 84, 88, 84, 91], 0.09, 0.26, 'chip'),
      ...run(1.7, 0.2, [79, 77, 76, 72], 0.17, 0.26, 'chip'),
    ],
  }),
  raindrops: () => ({
    seconds: 4,
    notes: run(0, 0.2, [88, 81, 93, null, 84, 91, 79, null, 86, 93, 81, 88, null, 96, 84], 0.5, 0.5, 'drop'),
  }),
  musicBox: () => ({
    seconds: 5,
    notes: [
      ...run(0, 0.32, [84, 88, 91, 88, 86, 89, 93, 89, 88, 84, 86, 79, 84], 1.4, 0.34, 'comb'),
      ...run(0, 1.28, [60, 62, 60], 1.6, 0.26, 'comb'),
    ],
  }),
};

/** One loop of the ringtone as samples from -1 to 1. */
export function drawRingtone(id: RingtoneId): Float32Array {
  const { seconds, notes } = TONES[id]();
  const total = Math.round(seconds * RINGTONE_RATE);
  const out = new Float32Array(total);
  for (const [at, midi, length, level, name] of notes) {
    const voice: Voice = VOICES[name];
    const first = Math.round(at * RINGTONE_RATE);
    const count = Math.min(Math.round(length * RINGTONE_RATE), total - first);
    const rise = Math.max(1, voice.attack * RINGTONE_RATE);
    // Every note lets go over 30 ms, so nothing clicks at its end or at the loop.
    const release = Math.min(0.03 * RINGTONE_RATE, count / 2);
    const fall = voice.decay > 0 ? Math.exp(-1 / (voice.decay * RINGTONE_RATE)) : 1;
    for (const [ratio, share] of voice.partials) {
      const step = (2 * Math.PI * hz(midi) * ratio) / RINGTONE_RATE;
      if (step >= Math.PI) continue;
      // A sine by recurrence: two multiplies a sample instead of Math.sin.
      const turn = 2 * Math.cos(step);
      let before = -Math.sin(step);
      let now = 0;
      let strength = level * share;
      for (let i = 0; i < count; i++) {
        const left = count - i;
        const edge = Math.min(1, i / rise, left / release);
        out[first + i] += now * strength * edge;
        const next = turn * now - before;
        before = now;
        now = next;
        strength *= fall;
      }
    }
    if (voice.shake) {
      for (let i = 0; i < count; i++) {
        out[first + i] *= 0.55 + 0.45 * Math.cos((2 * Math.PI * voice.shake * i) / RINGTONE_RATE);
      }
    }
  }
  // Peaks even out most ringtones; the average level holds back the busy ones.
  let peak = 0;
  let power = 0;
  for (let i = 0; i < total; i++) { peak = Math.max(peak, Math.abs(out[i])); power += out[i] * out[i]; }
  const gain = peak > 0 ? Math.min(0.8 / peak, 0.26 / Math.sqrt(power / total)) : 0;
  for (let i = 0; i < total; i++) out[i] *= gain;
  return out;
}

/** One loop as a mono 16-bit WAV file. */
export function ringtoneWav(id: RingtoneId): Uint8Array {
  return wavBytes(drawRingtone(id), RINGTONE_RATE);
}

/** Samples (-1 to 1) as a mono 16-bit WAV file. */
export function wavBytes(samples: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(samples[i] * 32767), true);
  return bytes;
}

/** Longest part of your own sound that rings. */
export const RING_SECONDS = 20;
/** The start of the ring gets louder over this long when "Fade in" is on. */
export const RING_FADE_SECONDS = 4;
/** Biggest sound file you can add. */
export const RING_FILE_MAX_MB = 15;

/** Volume 0-1 for a fading ring, `elapsed` seconds after it began. */
export function ringVolume(fadeIn: boolean, elapsed: number): number {
  if (!fadeIn) return 1;
  return Math.max(0.08, Math.min(1, elapsed / RING_FADE_SECONDS)) ** 1.5;
}

/** Start and length of the ringing part, kept inside the sound. */
export function ringPart(start: number, duration: number): { start: number; length: number } {
  const length = Math.min(RING_SECONDS, duration);
  const latest = Math.max(0, duration - length);
  return { start: Math.round(Math.max(0, Math.min(latest, start)) * 10) / 10, length };
}
