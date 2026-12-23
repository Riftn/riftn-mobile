/**
 * One realtime channel per stage for subtitles, shared by the listener half and
 * the speaker half. A second subscribe to the same topic on one client throws,
 * and the first to leave would close it for the other.
 *
 * Presence carries the language each reader picked. Speakers translate into
 * those languages, and send nothing while nobody is reading.
 */
import { supabase } from "../services/supabase";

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
  readers: CaptionReaders;
}

const open = new Map<string, Shared>();

export function countReaders(state: Record<string, { lang?: string; dub?: string }[]>, mine: string): CaptionReaders {
  const languages = new Set<string>();
  const paid: Record<string, string> = {};
  let others = 0;
  for (const [key, entries] of Object.entries(state)) {
    const langs = entries.map((e) => e.lang).filter((l): l is string => typeof l === "string");
    if (langs.length && key !== mine) others += 1;
    for (const lang of langs) if (lang !== SOURCE_LANGUAGE) languages.add(lang);
    for (const entry of entries) if (entry.lang && entry.dub) paid[entry.lang] = entry.dub;
  }
  return { languages: [...languages], others, paid };
}

function start(spaceId: string): Shared {
  const mine = `viewer-${Math.random().toString(36).slice(2, 10)}`;
  const shared: Shared = { channel: null, listeners: new Set(), joined: false, lang: null, readers: { languages: [], others: 0, paid: {} } };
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
      if (shared.joined && shared.lang) void shared.channel.track({ lang: shared.lang }).catch(() => {});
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
      if (!mine.joined) return;
      void (lang ? mine.channel.track({ lang }) : mine.channel.untrack()).catch(() => {});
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
