/**
 * Tip-to-speech on a live stream (mobile half)
 * ============================================
 * A gift can carry a line of text, and this reads it out loud to the viewer
 * while they watch.
 *
 * The voice is the phone's own, through expo-speech: the same engine and the
 * same voice picking (hooks/useVoiceDub `findVoice`) as dubbed videos. It costs
 * nothing per tip, needs no download, and sounds like a person. A phone with
 * no voice for the language stays silent; the celebration and the on-screen
 * text still play.
 *
 * Mirrors src/lib/live/tip-tts.ts in dehubweb. The sanitising and language
 * rules have to agree across the two, because both ends read the SAME
 * broadcast: a message one platform trims and the other does not is one the
 * room hears differently.
 *
 * A sender can record the line themselves. Their clip then takes the reading's
 * place in the same queue, under the same switches, and the typed words are
 * only spoken if the clip will not play.
 */
import i18n from "i18next";
import type * as SpeechModule from "expo-speech";
import { findVoice, speechAvailable } from "../hooks/useVoiceDub";
import { tipVoiceUrl } from "./tipVoice";

/** Matches dehubweb's MAX_TTS_CHARS. Roughly 15 seconds of speech. */
export const MAX_TTS_CHARS = 200;

/** Past this the oldest waiting line is dropped; the newest tip is the live one. */
const MAX_QUEUE = 5;

/** Longest a line may hold the queue if the engine never reports the end. */
const LINE_TIMEOUT_MS = 20_000;

/**
 * Strip a tip message down to something worth speaking aloud.
 *
 * URLs go because a speech engine reads them letter by letter, and a link is
 * thirty seconds of "aitch tee tee pee colon slash slash". Control characters
 * and runs of punctuation go because they are how you make the synthesiser
 * stutter for a minute on a two-word message.
 */
export function sanitiseTtsText(raw: string | undefined | null): string {
  if (!raw) return "";
  return raw
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\p{C}/gu, " ")
    .replace(/[^\p{L}\p{N}\s.,!?'-]/gu, " ")
    .replace(/([.,!?'-])\1{2,}/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TTS_CHARS);
}

const SCRIPT_LANGS: [RegExp, string][] = [
  [/\p{Script=Hangul}/u, "ko"],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, "ja"],
  [/\p{Script=Han}/u, "zh"],
  [/\p{Script=Cyrillic}/u, "ru"],
  [/\p{Script=Arabic}/u, "ar"],
  [/\p{Script=Hebrew}/u, "he"],
  [/\p{Script=Greek}/u, "el"],
  [/\p{Script=Devanagari}/u, "hi"],
  [/\p{Script=Thai}/u, "th"],
];
const SCRIPT_OF_LANG: Record<string, string> = {
  ko: "ko", ja: "ja", zh: "zh", yue: "zh", ru: "ru", uk: "ru", bg: "ru", sr: "ru", kk: "ru", mn: "ru",
  ar: "ar", fa: "ar", ur: "ar", ps: "ar", he: "he", iw: "he", yi: "he", el: "el", hi: "hi", mr: "hi", ne: "hi", th: "th",
};

/**
 * Which language to read a message in.
 *
 * A tip is not translated, so it is read in the language it was written in.
 * The script decides that for anything non-Latin. Latin text is read in the
 * viewer's language when that is itself a Latin-script one (a Spanish viewer
 * most likely got a Spanish tip), and in English otherwise, rather than a
 * Russian voice spelling out English words.
 */
export function tipVoiceLang(text: string, viewerLang: string | null | undefined): string {
  const viewer = (viewerLang || "en").toLowerCase().replace("_", "-");
  const base = viewer.split("-")[0];
  for (const [re, lang] of SCRIPT_LANGS) {
    if (re.test(text)) return SCRIPT_OF_LANG[base] === lang ? viewer : lang;
  }
  return SCRIPT_OF_LANG[base] ? "en" : viewer;
}

let Speech: typeof SpeechModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Speech = speechAvailable ? require("expo-speech") : null;
} catch {
  Speech = null;
}

/** `clip` is the sender's own recording: it plays in place of the reading of `text`. */
type Line = { text: string; clip?: string; host?: symbol };
const queue: Line[] = [];
let current: Line | undefined;
let draining = false;
let enabled = true;
/** Told when a line starts being read, and when the last one ends. */
const listeners = new Set<(on: boolean) => void>();
export function onTipReading(listener: (on: boolean) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const tellReading = (on: boolean) => listeners.forEach((listener) => listener(on));
/** Settles the line being read when it is cut short. */
let cutCurrent: (() => void) | null = null;

/** Turn tip readings on or off. Honoured by the player's mute control. */
export function setTipTtsEnabled(on: boolean): void {
  enabled = on;
  if (!on) cancelLines(undefined);
}

export function isTipTtsEnabled(): boolean {
  return enabled;
}

/** Cut the current reading and drop anything waiting. */
export function stopTipTts(): void {
  current = undefined;
  queue.length = 0;
  cutCurrent?.();
}

/** A recorded clip is capped at 15 seconds; a little more for a slow network. */
const CLIP_TIMEOUT_MS = 20_000;
/** A clip that has not begun by now is not going to: read the line instead. */
const CLIP_START_MS = 5_000;

/**
 * Play the sender's own recording. Answers false when it could not start, so
 * the line can still be read instead; true once it played or was cut short.
 */
function playClip(url: string): Promise<boolean> {
  let create: typeof import("expo-audio").createAudioPlayer | undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    create = require("expo-audio").createAudioPlayer;
  } catch {
    create = undefined;
  }
  if (typeof create !== "function") return Promise.resolve(false);
  const createPlayer = create;
  return new Promise((resolve) => {
    let started = false;
    let settled = false;
    let player: ReturnType<typeof createPlayer> | null = null;
    let listener: { remove: () => void } | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const finish = (played: boolean) => {
      if (settled) return;
      settled = true;
      timers.forEach(clearTimeout);
      try { listener?.remove(); } catch {}
      try { player?.pause(); } catch {}
      try { player?.remove(); } catch {}
      if (cutCurrent === cut) cutCurrent = null;
      resolve(played);
    };
    const cut = () => finish(true);
    cutCurrent = cut;
    timers.push(setTimeout(() => { if (!started) finish(false); }, CLIP_START_MS));
    timers.push(setTimeout(() => finish(started), CLIP_TIMEOUT_MS));
    try {
      player = createPlayer({ uri: url });
      listener = player.addListener("playbackStatusUpdate", (status) => {
        if (status?.playing) started = true;
        if (status?.didJustFinish) finish(true);
      });
      player.play();
    } catch {
      finish(false);
    }
  });
}

function speakLine(text: string, language: string, voice: string | undefined): Promise<void> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (cutCurrent === cut) cutCurrent = null;
      resolve();
    };
    const cut = () => {
      void Speech?.stop().catch(() => undefined);
      done();
    };
    cutCurrent = cut;
    // An engine that never reports the end must not silence every tip behind it.
    timer = setTimeout(done, LINE_TIMEOUT_MS);
    Speech?.speak(text, {
      language,
      voice,
      useApplicationAudioSession: true,
      onDone: done,
      onStopped: done,
      onError: done,
    });
  });
}

async function drain(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      const line = queue.shift();
      if (!line) break;
      if (!line.host && !enabled) continue;
      current = line;
      tellReading(true);
      const { text } = line;
      try {
        if (line.clip && (await playClip(line.clip))) continue;
        if (!text || !Speech || current !== line) continue;
        const lang = tipVoiceLang(text, i18n.language);
        const voice = await findVoice(lang);
        // null: the phone has no voice for this language at all.
        if (voice === null || current !== line) continue;
        await speakLine(text, lang, voice?.identifier);
      } catch {
        // One unreadable message must not stall the ones behind it.
      }
    }
  } finally {
    current = undefined;
    draining = false;
    tellReading(false);
  }
}

/**
 * Read a tip message out over the stream, or play the sender's own recording
 * of it when the gift came with one.
 *
 * Safe to call for every gift: one with no message and no recording, or
 * nothing left after sanitising, is simply not queued.
 */
export function speakTipMessage(message: string | undefined | null, voice?: string | null): void {
  if (!enabled) return;
  const text = Speech ? sanitiseTtsText(message) : "";
  const clip = tipVoiceUrl(voice);
  if (!text && !clip) return;
  enqueueLine({ text, clip });
}

function enqueueLine(line: Line) {
  queue.push(line);
  while (queue.length > MAX_QUEUE) queue.shift();
  void drain();
}

// A feed player can mute itself behind the studio. It must not mute the host.
function cancelLines(host: symbol | undefined) {
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].host === host) queue.splice(i, 1);
  }
  if (!current || current.host !== host) return;
  current = undefined;
  cutCurrent?.();
}

/** One reader per broadcast. Only the payment confirmation may feed it. */
export function createHostTipReader() {
  const host = Symbol();
  const recent = new Set<string>();
  return {
    stop: () => cancelLines(host),
    confirmed(payment: { paidAmount?: unknown; transactionHash?: unknown; message?: unknown; voice?: unknown }) {
      const amount = Number(payment?.paidAmount);
      if (!Number.isFinite(amount) || amount <= 0) return;
      const text = Speech && typeof payment?.message === "string" ? sanitiseTtsText(payment.message) : "";
      const clip = tipVoiceUrl(payment?.voice);
      if (!text && !clip) return;
      const hash = typeof payment.transactionHash === "string" ? payment.transactionHash.trim().toLowerCase() : "";
      if (hash) {
        if (recent.has(hash)) return;
        recent.add(hash);
        if (recent.size > 256) {
          const first = recent.values().next();
          if (!first.done) recent.delete(first.value);
        }
      }
      enqueueLine({ text, clip, host });
    },
  };
}
