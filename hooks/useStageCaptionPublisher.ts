/**
 * Live subtitles for a speaker on the phone. Until now only speakers on the
 * website were subtitled, so a stage hosted from the app had nothing to read
 * and nothing to translate.
 *
 * Agora hands over the microphone as raw audio; it goes to speech-to-text and
 * each line goes out on the stage's subtitle channel, the same as on web
 * (riftn-web src/hooks/use-stage-captions.ts). It only runs while the mic is
 * open and somebody else is reading, and closes after a silence.
 */
import { useEffect, useRef, useState } from "react";
import { AudioFrame, IAudioFrameObserver, IRtcEngine, RawAudioFrameOpModeType } from "react-native-agora";
import { supabase } from "../services/supabase";
import { getAuthToken } from "../libs/auth.utils";
import { createLogger } from "../libs/logger";
import { CAPTION_EVENT, CAPTION_TRANSLATION_EVENT, DUB_AUDIO_EVENT, joinCaptionChannel, type CaptionReaders } from "../libs/stage-caption-channel";
import { hasAiConsent } from "../libs/ai-consent";
import { useSendCaptions } from "./useStageCaptions";

const log = createLogger("StageCaptions");

const SAMPLE_RATE = 16000;
/** 64 ms a frame. */
const FRAME_SAMPLES = 1024;
/** Louder than this is somebody talking; room noise sits well below. */
const VOICE_RMS = 0.012;
const SILENCE_CLOSE_MS = 45_000;
/** About a second kept while the socket is shut, so the first word is not lost. */
const PREROLL_FRAMES = 16;
const INTERIM_THROTTLE_MS = 350;
const KEEPALIVE_MS = 8000;
const MAX_FAILURES = 3;

/** Loudness of 16-bit mono audio, 0 to 1. */
export function voiceLevel(pcm: Uint8Array): number {
  const count = pcm.byteLength >> 1;
  if (!count) return 0;
  const view = new DataView(pcm.buffer, pcm.byteOffset, count * 2);
  let sum = 0;
  // Every fourth sample is plenty to tell speech from quiet.
  let read = 0;
  for (let i = 0; i < count; i += 4, read++) {
    const v = view.getInt16(i * 2, true) / 0x8000;
    sum += v * v;
  }
  return Math.sqrt(sum / read);
}

const newLineId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** The parts of a finished line somebody is paying to hear, as the speech service wants them. */
export function linesToSpeak(translations: Record<string, string>, paid: Record<string, string>) {
  return Object.entries(paid)
    .filter(([lang]) => !!translations[lang])
    .map(([lang, token]) => ({ lang, text: translations[lang], token }));
}

/** Folds speech-to-text results into lines: rewritten while spoken, closed at a pause. */
export function createLineBuilder(emit: (id: string, text: string, final: boolean) => void, now: () => number = Date.now) {
  let id = newLineId();
  let settled = "";
  let lastInterim = 0;
  const reset = () => {
    id = newLineId();
    settled = "";
    lastInterim = 0;
  };
  return {
    reset,
    push(msg: any) {
      const text = String(msg?.channel?.alternatives?.[0]?.transcript ?? "").trim();
      // The pause can arrive in a result of its own, after the last words.
      if (!text && !(msg?.speech_final && settled)) return;
      const line = settled && text ? `${settled} ${text}` : settled || text;
      if (msg.is_final) settled = line;
      if (msg.speech_final) {
        emit(id, line, true);
        reset();
        return;
      }
      if (now() - lastInterim < INTERIM_THROTTLE_MS) return;
      lastInterim = now();
      emit(id, line, false);
    },
  };
}

async function authHeaders(wallet: string): Promise<Record<string, string> | null> {
  const token = await getAuthToken();
  return token ? { "x-dehub-token": token, "x-wallet-address": wallet.toLowerCase() } : null;
}

export function useStageCaptionPublisher({ spaceId, speaking, wallet, name, getEngine }: {
  spaceId: string | null;
  /** In the room as host or speaker with the microphone open. */
  speaking: boolean;
  wallet: string | null;
  name: string;
  getEngine: () => IRtcEngine;
}) {
  const sendCaptions = useSendCaptions();
  const [watched, setWatched] = useState(false);
  const linkRef = useRef<ReturnType<typeof joinCaptionChannel> | null>(null);
  const readersRef = useRef<CaptionReaders>({ languages: [], others: 0, paid: {} });
  const nameRef = useRef(name);
  nameRef.current = name;
  const getEngineRef = useRef(getEngine);
  getEngineRef.current = getEngine;

  const listening = !!spaceId && !!wallet && speaking && sendCaptions && hasAiConsent();
  useEffect(() => {
    if (!listening || !spaceId) return;
    const link = joinCaptionChannel(spaceId, {
      onReaders: (readers) => {
        readersRef.current = readers;
        setWatched(readers.others > 0);
      },
    });
    linkRef.current = link;
    return () => {
      linkRef.current = null;
      setWatched(false);
      link.leave();
    };
  }, [listening, spaceId]);

  const active = listening && watched;
  useEffect(() => {
    if (!active || !spaceId || !wallet) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let connecting = false;
    let failures = 0;
    let englishOnly = false;
    let lastVoice = 0;
    let previous = "";
    let keepalive: ReturnType<typeof setInterval> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const preroll: Uint8Array[] = [];
    let audio: ReturnType<typeof supabase.channel> | null = null;

    // Without this, a listener paying to hear the room in their language heard
    // nothing whenever the speaker was on a phone.
    const speak = async (id: string, translations: Record<string, string>) => {
      const items = linesToSpeak(translations, readersRef.current.paid);
      if (!items.length) return;
      try {
        const headers = await authHeaders(wallet);
        if (!headers || disposed) return;
        const { data, error } = await supabase.functions.invoke("dub-line", { body: { spaceId, lineId: id, items }, headers });
        if (error || !data?.audio || disposed) return;
        if (!audio) audio = supabase.channel(`stage-captions:${spaceId}:audio`).subscribe();
        // One message a language: several clips together could be too big to send.
        for (const [lang, clip] of Object.entries(data.audio as Record<string, string>)) {
          void audio.send({ type: "broadcast", event: DUB_AUDIO_EVENT, payload: { id, lang, audio: clip } }).catch(() => {});
        }
      } catch {
        // That sentence is read instead of heard.
      }
    };

    const translate = async (id: string, text: string) => {
      const languages = readersRef.current.languages;
      const context = previous;
      previous = text;
      if (!languages.length) return;
      try {
        const headers = await authHeaders(wallet);
        if (!headers || disposed) return;
        const { data, error } = await supabase.functions.invoke("translate-caption", {
          body: { spaceId, lineId: id, text, context, languages },
          headers,
        });
        if (error || !data?.translations) return;
        linkRef.current?.send(CAPTION_TRANSLATION_EVENT, { id, translations: data.translations });
        void speak(id, data.translations);
      } catch {
        // Readers keep the line as it was spoken.
      }
    };

    const lines = createLineBuilder((id, text, final) => {
      linkRef.current?.send(CAPTION_EVENT, {
        id, wallet: wallet.toLowerCase(), name: nameRef.current, text: text.slice(0, 500), final, kind: "speech", at: Date.now(),
      });
      if (final) void translate(id, text);
    });

    const close = () => {
      if (keepalive) clearInterval(keepalive);
      keepalive = null;
      lines.reset();
      const old = socket;
      socket = null;
      if (!old) return;
      try {
        if (old.readyState === WebSocket.OPEN) old.send(JSON.stringify({ type: "CloseStream" }));
        old.close();
      } catch {
        // Already gone.
      }
    };

    const connect = async () => {
      if (disposed || socket || connecting || retry || failures >= MAX_FAILURES) return;
      connecting = true;
      try {
        const headers = await authHeaders(wallet);
        if (!headers || disposed) return;
        const { data, error } = await supabase.functions.invoke("stage-caption-token", { body: { spaceId }, headers });
        if (disposed) return;
        if (error || !data?.token) {
          failures += 1;
          log.warn("Could not get a subtitles pass:", error);
          return;
        }
        const params: Record<string, string> = {
          model: "nova-3", language: "multi", encoding: "linear16", sample_rate: String(SAMPLE_RATE), channels: "1",
          interim_results: "true", smart_format: "true", punctuate: "true", endpointing: "300",
          ...data.params,
          ...(englishOnly ? { language: "en" } : {}),
        };
        const query = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
        const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${query}`, [data.scheme ?? "token", data.token]);
        const openedAt = Date.now();
        socket = ws;
        ws.onopen = () => {
          if (disposed || socket !== ws) {
            ws.close();
            return;
          }
          for (const frame of preroll.splice(0)) ws.send(frame);
          keepalive = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "KeepAlive" }));
          }, KEEPALIVE_MS);
        };
        ws.onmessage = (event) => {
          if (typeof event.data !== "string") return;
          try {
            const msg = JSON.parse(event.data);
            if (msg?.type !== "Results") return;
            failures = 0;
            lines.push(msg);
          } catch {
            // Not a result.
          }
        };
        ws.onclose = (event) => {
          if (socket !== ws) return;
          if (keepalive) clearInterval(keepalive);
          keepalive = null;
          socket = null;
          if (disposed || Date.now() - openedAt > 3000) return;
          // Refused at once: most likely no multilingual access, so try English.
          failures += 1;
          englishOnly = true;
          log.warn("Subtitles connection refused:", event.code, event.reason);
          retry = setTimeout(() => { retry = null; void connect(); }, 1000 * failures);
        };
      } catch (err) {
        failures += 1;
        log.warn("Subtitles could not start:", err);
      } finally {
        connecting = false;
      }
    };

    const observer: IAudioFrameObserver = {
      onRecordAudioFrame: (_channel: string, frame: AudioFrame) => {
        const pcm = frame.buffer;
        if (disposed || !pcm?.byteLength) return;
        const talking = voiceLevel(pcm) > VOICE_RMS;
        if (talking) lastVoice = Date.now();
        if (socket?.readyState === WebSocket.OPEN) {
          socket.send(pcm);
          return;
        }
        preroll.push(pcm);
        if (preroll.length > PREROLL_FRAMES) preroll.shift();
        if (talking) void connect();
      },
    };
    const media = (() => {
      try {
        const engine = getEngineRef.current();
        engine.setRecordingAudioFrameParameters(SAMPLE_RATE, 1, RawAudioFrameOpModeType.RawAudioFrameOpModeReadOnly, FRAME_SAMPLES);
        const m = engine.getMediaEngine();
        const code = m.registerAudioFrameObserver(observer);
        if (code < 0) log.warn("No microphone audio for subtitles. Error code:", code);
        return m;
      } catch (err) {
        // The room itself must never suffer for its subtitles.
        log.warn("No microphone audio for subtitles:", err);
        return null;
      }
    })();
    const quiet = setInterval(() => {
      if (socket && lastVoice && Date.now() - lastVoice > SILENCE_CLOSE_MS) close();
    }, 5000);

    return () => {
      disposed = true;
      clearInterval(quiet);
      if (retry) clearTimeout(retry);
      try {
        media?.unregisterAudioFrameObserver(observer);
      } catch {
        // The engine is already down.
      }
      if (audio) void supabase.removeChannel(audio);
      close();
    };
  }, [active, spaceId, wallet]);
}
