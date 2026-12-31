/**
 * One realtime channel per stage for subtitles, shared by the listener half and
 * the speaker half. A second subscribe to the same topic on one client throws,
 * and the first to leave would close it for the other.
 *
 * Presence carries the language each reader picked. Speakers translate into
 * those languages, and send nothing while nobody is reading.
 */
import { supabase } from "../services/supabase";
import { readCaptionReader, readSpokenLine } from "./stage-room-messages";

export const CAPTION_EVENT = "caption";
export const CAPTION_TRANSLATION_EVENT = "caption-translation";
/** Spoken translations travel on their own channel: a clip is far bigger than a line of text. */
export const DUB_AUDIO_EVENT = "caption-audio";
export const SOURCE_LANGUAGE = "source";

export interface CaptionReaders {
  /** Languages somebody is reading, the original left out. */
  languages: string[];
  /** People reading, this phone left out. */
  others: number;
  /** Languages somebody is paying to hear, each with the pass that proves it. */
  paid: Record<string, string>;
}

interface Listener {
  onCaption?: (payload: any) => void;
  onTranslation?: (payload: any) => void;
  onReaders?: (readers: CaptionReaders) => void;
}

interface Shared {
  channel: any;
  listeners: Set<Listener>;
  joined: boolean;
  lang: string | null;
  /** What this phone is paying to hear, with the pass speakers need to read it out. */
  hearing: { lang: string; pass: string } | null;
  readers: CaptionReaders;
}

const open = new Map<string, Shared>();

export function countReaders(state: Record<string, { lang?: unknown; dub?: unknown }[]>, mine: string): CaptionReaders {
  const languages = new Set<string>();
  const paid: Record<string, string> = {};
  let others = 0;
  for (const [key, entries] of Object.entries(state)) {
    if (key !== mine && entries.some((entry) => typeof entry.lang === "string")) others += 1;
    for (const entry of entries) {
      const reader = readCaptionReader(entry);
      if (!reader) continue;
      languages.add(reader.lang);
      if (reader.dub) paid[reader.lang] = reader.dub;
    }
  }
  return { languages: [...languages], others, paid };
}

/** Speakers match the pass to the language beside it, so a paid language goes out ahead of the one being read. */
function announce(shared: Shared) {
  if (!shared.joined) return;
  const { hearing, lang } = shared;
  const entry = hearing ? { lang: hearing.lang, dub: hearing.pass } : lang ? { lang } : null;
  void (entry ? shared.channel.track(entry) : shared.channel.untrack()).catch(() => {});
}

function start(spaceId: string): Shared {
  const mine = `viewer-${Math.random().toString(36).slice(2, 10)}`;
  const shared: Shared = { channel: null, listeners: new Set(), joined: false, lang: null, hearing: null, readers: { languages: [], others: 0, paid: {} } };
  shared.channel = supabase
    .channel(`stage-captions:${spaceId}`, { config: { presence: { key: mine } } })
    .on("broadcast", { event: CAPTION_EVENT }, ({ payload }: any) => shared.listeners.forEach((l) => l.onCaption?.(payload)))
    .on("broadcast", { event: CAPTION_TRANSLATION_EVENT }, ({ payload }: any) => shared.listeners.forEach((l) => l.onTranslation?.(payload)))
    .on("presence", { event: "sync" }, () => {
      shared.readers = countReaders(shared.channel.presenceState(), mine);
      shared.listeners.forEach((l) => l.onReaders?.(shared.readers));
    })
    .subscribe((status: string) => {
      shared.joined = status === "SUBSCRIBED";
      if (shared.lang || shared.hearing) announce(shared);
    });
  return shared;
}

/** Join a stage's subtitles. Call `leave` when done; the last one out closes the channel. */
export function joinCaptionChannel(spaceId: string, listener: Listener) {
  let shared = open.get(spaceId);
  if (!shared) {
    shared = start(spaceId);
    open.set(spaceId, shared);
  }
  const mine = shared;
  mine.listeners.add(listener);
  listener.onReaders?.(mine.readers);
  return {
    /** Read in this language. Null stops reading without leaving. */
    read(lang: string | null) {
      if (mine.lang === lang) return;
      mine.lang = lang;
      announce(mine);
    },
    /** Pay to hear this language spoken. Null goes back to reading only. */
    hear(hearing: { lang: string; pass: string } | null) {
      mine.hearing = hearing;
      announce(mine);
    },
    /** To the room, and straight to this phone too: a broadcast never comes back to its sender. */
    send(event: typeof CAPTION_EVENT | typeof CAPTION_TRANSLATION_EVENT, payload: any) {
      mine.listeners.forEach((l) => (event === CAPTION_EVENT ? l.onCaption : l.onTranslation)?.(payload));
      if (mine.joined) void mine.channel.send({ type: "broadcast", event, payload }).catch(() => {});
    },
    leave() {
      if (!mine.listeners.delete(listener) || mine.listeners.size) return;
      open.delete(spaceId);
      void supabase.removeChannel(mine.channel);
    },
  };
}

/** One spoken line, base64 MP3. */
export interface SpokenLine {
  id: string;
  lang: string;
  audio: string;
}

const clips = new Map<string, { channel: any; listeners: Set<(line: SpokenLine) => void> }>();

/** The stage's spoken lines, shared the same way: a speaker can send them and hear someone else's at once. */
export function joinSpokenLines(spaceId: string, onLine: (line: SpokenLine) => void = () => {}) {
  let shared = clips.get(spaceId);
  if (!shared) {
    const listeners = new Set<(line: SpokenLine) => void>();
    const channel = supabase
      .channel(`stage-captions:${spaceId}:audio`)
      .on("broadcast", { event: DUB_AUDIO_EVENT }, ({ payload }: any) => {
        const line = readSpokenLine(payload);
        if (line) listeners.forEach((l) => l(line));
      })
      .subscribe();
    shared = { channel, listeners };
    clips.set(spaceId, shared);
  }
  const mine = shared;
  // Its own function each time, so two callers handing over the same one stay two.
  const listener = (line: SpokenLine) => onLine(line);
  mine.listeners.add(listener);
  return {
    send(line: SpokenLine) {
      void mine.channel.send({ type: "broadcast", event: DUB_AUDIO_EVENT, payload: line }).catch(() => {});
    },
    leave() {
      if (!mine.listeners.delete(listener) || mine.listeners.size) return;
      clips.delete(spaceId);
      void supabase.removeChannel(mine.channel);
    },
  };
}
