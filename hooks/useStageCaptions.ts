/**
 * Live captions in a stage, listener side
 * =======================================
 * Port of web's useStageCaptionFeed (dehubweb hooks/use-stage-captions.ts).
 * Speakers stream their mic to speech-to-text (web, and the app through
 * useStageCaptionPublisher) and broadcast each line
 * on `stage-captions:{spaceId}`; this reads those lines, and the server's
 * translations of them, so an app listener sees the same subtitles a web
 * listener does.
 *
 * The chosen language goes out over Realtime presence. That is what the
 * speakers' clients read to decide which languages to translate into, so
 * picking Turkish here is what gets Turkish translated.
 *
 * Broadcasts carry no verified sender, so a line is shown only when its wallet
 * is the host's or a speaker's (the room's current roster), and under the name
 * on that seat.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n from "i18next";
import { joinCaptionChannel, SOURCE_LANGUAGE } from "../libs/stage-caption-channel";
import { readCaption, readCaptionTranslation } from "../libs/stage-room-messages";

const FINAL_TTL_MS = 9000;
const INTERIM_TTL_MS = 5000;
const MAX_LINES = 3;

/** Same list and codes as web; the server holds the same allowlist. */
export const CAPTION_LANGUAGES: Array<{ code: string; name: string }> = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "pt", name: "Português" },
  { code: "it", name: "Italiano" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
  { code: "zh", name: "中文" },
  { code: "ar", name: "العربية" },
  { code: "hi", name: "हिन्दी" },
  { code: "ru", name: "Русский" },
  { code: "tr", name: "Türkçe" },
  { code: "id", name: "Bahasa Indonesia" },
];

export interface StageCaptionLine {
  id: string;
  wallet: string;
  name: string;
  text: string;
  final: boolean;
  at: number;
  translations?: Record<string, string>;
}

// ── Viewer prefs (show + language), shared by every caption surface ─────────
const SHOW_KEY = "dehub.stage.captions.show";
const LANG_KEY = "dehub.stage.captions.lang";
const SEND_KEY = "dehub.stage.captions.send";
/** Over a live they start off: a live is only listened to while somebody reads it. */
const LIVE_SHOW_KEY = "dehub.live.captions.show";
let showLive = false;
let showLivePicked = false;
let show = true;
let sending = true;
let sendPicked = false;
const validLanguage = (value: string | null | undefined): value is string =>
  !!value && CAPTION_LANGUAGES.some((option) => option.code === value);
const uiLanguage = () => {
  const code = (i18n.language || "").split(/[-_]/)[0].toLowerCase();
  return validLanguage(code) ? code : null;
};
let pickedLanguage: string | null | undefined;
let language: string | null = uiLanguage();
let showPicked = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((cb) => cb());
const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
};
AsyncStorage.multiGet([SHOW_KEY, LANG_KEY, SEND_KEY, LIVE_SHOW_KEY])
  .then(([[, s], [, l], voice, live]) => {
    // A choice made while storage is loading wins over the old saved value.
    if (!showPicked && s !== null) show = s === "1";
    if (!showLivePicked && live?.[1]) showLive = live[1] === "1";
    if (!sendPicked && voice?.[1]) sending = voice[1] === "1";
    if (pickedLanguage === undefined) {
      pickedLanguage = l === SOURCE_LANGUAGE ? null : validLanguage(l) ? l : undefined;
      language = pickedLanguage === undefined ? uiLanguage() : pickedLanguage;
    }
    emit();
  })
  .catch(() => {});

i18n.on?.("languageChanged", () => {
  if (pickedLanguage !== undefined) return;
  const next = uiLanguage();
  if (next === language) return;
  language = next;
  emit();
});

export const useShowCaptions = () => useSyncExternalStore(subscribe, () => show);
export const useShowLiveCaptions = () => useSyncExternalStore(subscribe, () => showLive);
export function setShowLiveCaptions(value: boolean) {
  showLivePicked = true;
  showLive = value;
  AsyncStorage.setItem(LIVE_SHOW_KEY, value ? "1" : "0").catch(() => {});
  emit();
}
export const useCaptionLanguage = () => useSyncExternalStore(subscribe, () => language);
/** Whether my own voice is subtitled while I speak. On until switched off, as on web. */
export const useSendCaptions = () => useSyncExternalStore(subscribe, () => sending);
export function setSendCaptions(value: boolean) {
  sendPicked = true;
  sending = value;
  AsyncStorage.setItem(SEND_KEY, value ? "1" : "0").catch(() => {});
  emit();
}
export function setShowCaptions(value: boolean) {
  showPicked = true;
  show = value;
  AsyncStorage.setItem(SHOW_KEY, value ? "1" : "0").catch(() => {});
  emit();
}
export function setCaptionLanguage(value: string | null) {
  if (value !== null && !validLanguage(value)) return;
  pickedLanguage = value;
  language = value;
  AsyncStorage.setItem(LANG_KEY, value ?? SOURCE_LANGUAGE).catch(() => {});
  emit();
}

// ── Folding (same rules as web) ──────────────────────────────────────────────
export function foldCaption(lines: StageCaptionLine[], next: StageCaptionLine): StageCaptionLine[] {
  const i = lines.findIndex((l) => l.id === next.id);
  if (i >= 0) {
    const copy = lines.slice();
    const prior = copy[i];
    copy[i] = prior.translations ? { ...next, translations: { ...prior.translations, ...next.translations } } : next;
    return copy;
  }
  return [...lines, next].slice(-MAX_LINES);
}

export function foldTranslation(
  lines: StageCaptionLine[],
  payload: { id: string; translations: Record<string, string> },
): StageCaptionLine[] {
  const i = lines.findIndex((l) => l.id === payload.id);
  if (i < 0) return lines;
  const copy = lines.slice();
  copy[i] = { ...copy[i], translations: { ...copy[i].translations, ...payload.translations } };
  return copy;
}

/** Somebody on stage: only they are subtitled, under this name. */
export interface CaptionSeat {
  wallet: string;
  name?: string | null;
}

export function useStageCaptionFeed(
  spaceId: string | undefined,
  speakers: CaptionSeat[],
  enabled: boolean,
): StageCaptionLine[] {
  const [lines, setLines] = useState<StageCaptionLine[]>([]);
  const lang = useCaptionLanguage();
  const allowedRef = useRef<Map<string, string>>(new Map());
  allowedRef.current = new Map();
  for (const { wallet, name } of speakers) {
    const seat = wallet.toLowerCase();
    allowedRef.current.set(seat, name || allowedRef.current.get(seat) || "");
  }
  const langRef = useRef(lang);
  langRef.current = lang;
  const channelRef = useRef<ReturnType<typeof joinCaptionChannel> | null>(null);

  useEffect(() => {
    if (!spaceId || !enabled) {
      setLines([]);
      return;
    }
    const channel = joinCaptionChannel(spaceId, {
      onCaption: (payload) => {
        const message = readCaption(payload);
        const seatName = message && allowedRef.current.get(message.wallet);
        if (!message || seatName === undefined) return;
        setLines((prev) =>
          foldCaption(prev, {
            id: message.id,
            wallet: message.wallet,
            // An AI line is named after the voice or the sound, not the person who played it.
            name: message.kind === "speech" && seatName ? seatName : message.name,
            text: message.text,
            final: message.final,
            // Sender clocks disagree; stamping on arrival keeps expiry honest.
            at: Date.now(),
          }),
        );
      },
      onTranslation: (payload) => {
        const translation = readCaptionTranslation(payload);
        if (translation) setLines((prev) => foldTranslation(prev, translation));
      },
    });
    channel.read(langRef.current ?? SOURCE_LANGUAGE);
    channelRef.current = channel;

    const sweeper = setInterval(() => {
      const now = Date.now();
      setLines((prev) => {
        const kept = prev.filter((l) => now - l.at < (l.final ? FINAL_TTL_MS : INTERIM_TTL_MS));
        return kept.length === prev.length ? prev : kept;
      });
    }, 1000);

    return () => {
      clearInterval(sweeper);
      channelRef.current = null;
      channel.read(null);
      channel.leave();
      setLines([]);
    };
  }, [spaceId, enabled]);

  // Re-publish the language without resubscribing (which would drop captions
  // for the second it takes to rejoin).
  useEffect(() => {
    channelRef.current?.read(lang ?? SOURCE_LANGUAGE);
  }, [lang]);

  return lines;
}
