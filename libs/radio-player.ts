/**
 * Radio playback
 * ==============
 * One station at a time, app-wide — the mobile counterpart of web's
 * `use-radio-player`. Module scope rather than a context for the same reason
 * the stage engine is: station cards are rendered in carousels and long lists,
 * every one of them needs to know whether it is the station playing, and two
 * streams talking over each other is never what was wanted.
 *
 * A live stream has no duration and no position, so there is nothing to scrub
 * and nothing to publish but which station, and whether it is playing.
 *
 * Playback deliberately survives leaving the Music feed — RadioMiniPlayer is
 * mounted app-wide and keeps it reachable and stoppable, exactly like web.
 *
 * It also survives leaving the *app*. A station is the one thing on here that
 * is obviously meant to keep going with the phone in a pocket, so tuning in
 * puts the session into background mode and claims the OS lock screen — the
 * station name, country and logo on the lock screen and in the notification
 * shade, with a working pause button. Skip buttons are hidden: a live stream
 * has nowhere to skip to.
 *
 * @module libs/radio-player
 */

import { createAudioPlayer, type AudioPlayer, type AudioStatus } from "expo-audio";
import i18n from "i18next";
import { useEffect, useState } from "react";

import { releaseAudioFocus, requestAudioFocus } from "./audioFocus";
import { configureForBackgroundPlayback } from "./audioSession";
import { claimLockScreen, releaseLockScreen } from "./lockScreen";
import { createLogger } from "./logger";
import { toastError } from "./toast";
import { translateCopy as _translateCopy } from "../i18n/copy";
import { registerStationClick, type RadioStation } from "./radio-browser";
import { stationLogo } from "./radio-logo";
import { apiClient } from "./api.client";
import { getAuthToken } from "./auth.utils";

const log = createLogger("radio-player");

/** This module's identity in the single-owner lock screen slot. */
const LOCK_SCREEN_ID = "radio";

/**
 * What the OS shows for a station. radio-browser's `tags` is a comma-joined
 * string with no spaces, which reads badly on a lock screen, so the country
 * carries the subtitle and the tags only fill in when there is no country.
 */
function stationTrack(station: RadioStation) {
  const subtitle = station.country || station.tags.split(",")[0] || "";
  return {
    title: station.name,
    artist: subtitle || undefined,
    albumTitle: i18n.t("music.radio", { defaultValue: "Radio" }),
    artworkUrl: stationLogo(station) || undefined,
  };
}

export interface RadioPlayerState {
  station: RadioStation | null;
  isPlaying: boolean;
  isLoading: boolean;
  /** 0..1, kept across stations like web's mini player. */
  volume: number;
}

const IDLE: RadioPlayerState = { station: null, isPlaying: false, isLoading: false, volume: 1 };

let state: RadioPlayerState = IDLE;
const subscribers = new Set<(next: RadioPlayerState) => void>();

function publish(patch: Partial<RadioPlayerState>) {
  const next = { ...state, ...patch };
  if (
    next.station === state.station &&
    next.isPlaying === state.isPlaying &&
    next.isLoading === state.isLoading &&
    next.volume === state.volume
  ) {
    return;
  }
  state = next;
  for (const notify of subscribers) notify(state);
}

let player: AudioPlayer | null = null;
/**
 * A stream that never reaches "loaded" is a dead URL — radio-browser's
 * `hidebroken` is a snapshot, not a guarantee. Without this the card sat on a
 * spinner forever.
 */
let loadTimeout: ReturnType<typeof setTimeout> | null = null;
const LOAD_TIMEOUT_MS = 20_000;

let mealSession = "";
let nextBeat = 0;

function resetMeal() {
  mealSession = "";
  nextBeat = 0;
}

async function reportPlayback(session: string) {
  if (!(await getAuthToken()) || session !== mealSession) return;
  await apiClient.post("/live-overlay/pet/radio", { session }, { isAuthRequired: true });
}

function onStatus(status: AudioStatus) {
  if (!state.station) return;
  if (!status.playing || !status.isLoaded || status.isBuffering || status.didJustFinish) {
    resetMeal();
  } else {
    const now = Date.now();
    if (now >= nextBeat) {
      nextBeat = now + 30_000;
      mealSession ||= now.toString(36) + "-" + Math.random().toString(36).slice(2);
      void reportPlayback(mealSession).catch(() => undefined);
    }
  }
  if (status.isLoaded && state.isLoading) {
    clearLoadTimeout();
    publish({ isLoading: false });
  }
  // Unlike a recording, `playing` is the whole truth here: there is no pause
  // that keeps a position, so what the player reports is what the card shows.
  publish({ isPlaying: status.playing });
}

function clearLoadTimeout() {
  if (loadTimeout !== null) {
    clearTimeout(loadTimeout);
    loadTimeout = null;
  }
}

function ensurePlayer(): AudioPlayer {
  if (player) return player;
  const p = createAudioPlayer(null, { updateInterval: 1000 });
  p.addListener("playbackStatusUpdate", onStatus);
  p.volume = state.volume;
  player = p;
  return p;
}

/** Set the station volume, 0..1. Survives changing station. */
export function setRadioVolume(volume: number) {
  const v = Math.max(0, Math.min(1, volume));
  if (player) {
    try {
      player.volume = v;
    } catch (e) {
      log.warn("Volume change failed", e);
    }
  }
  publish({ volume: v });
}

/** Stop the stream and drop the source. */
export function stopRadio() {
  resetMeal();
  clearLoadTimeout();
  if (player) {
    try {
      player.pause();
      player.replace(null);
    } catch (e) {
      log.warn("Failed to release the station", e);
    }
  }
  releaseLockScreen(LOCK_SCREEN_ID);
  releaseAudioFocus(stopRadio);
  publish({ ...IDLE, volume: state.volume });
}

/** Tune in. Replaces whatever was playing, radio or otherwise. */
export function playRadioStation(station: RadioStation) {
  const url = station.url_resolved || station.url;
  if (!url) {
    toastError(null, _translateCopy("copy.b47c545f76a1", { defaultValue: "That station has no stream to play" }));
    return;
  }

  requestAudioFocus(stopRadio);
  const p = ensurePlayer();
  try {
    p.pause();
  } catch {}

  publish({ station, isPlaying: false, isLoading: true });
  resetMeal();

  clearLoadTimeout();
  loadTimeout = setTimeout(() => {
    loadTimeout = null;
    if (state.station?.stationuuid !== station.stationuuid || !state.isLoading) return;
    toastError(null, _translateCopy("copy.df4c6fc6e1eb", { defaultValue: "{{value1}} is not responding", value1: station.name }));
    stopRadio();
  }, LOAD_TIMEOUT_MS);

  void (async () => {
    try {
      await configureForBackgroundPlayback();
      p.replace({ uri: url });
      p.play();
      // Claimed after play(), not before: the metadata is attached to a source
      // that is actually loading, and a station that fails to start never gets
      // as far as putting a dead notification on the lock screen.
      claimLockScreen(LOCK_SCREEN_ID, p, stationTrack(station));
    } catch (e) {
      log.error("Could not start the station", e);
      toastError(e, _translateCopy("copy.4e9d49565a75", { defaultValue: "That station could not be played" }));
      stopRadio();
    }
  })();

  void registerStationClick(station.stationuuid);
}

/** Play/pause the station that is loaded, or tune into a new one. */
export function toggleRadioStation(station: RadioStation) {
  if (state.station?.stationuuid !== station.stationuuid) {
    playRadioStation(station);
    return;
  }
  if (!player) return;
  // A stream has no position to hold, so pausing and resuming is really
  // stopping and reconnecting — but keeping the station loaded means the card
  // stays lit and one tap brings it back.
  if (state.isPlaying) {
    resetMeal();
    try {
      player.pause();
    } catch (e) {
      log.warn("Pause failed", e);
    }
    publish({ isPlaying: false });
  } else {
    requestAudioFocus(stopRadio);
    try {
      player.play();
      // Re-claimed on resume: something else may have taken the slot while
      // this station sat paused.
      claimLockScreen(LOCK_SCREEN_ID, player, stationTrack(station));
    } catch (e) {
      log.warn("Resume failed", e);
    }
  }
}

/** Subscribe to the shared station. */
export function useRadioPlayer(): RadioPlayerState {
  const [snapshot, setSnapshot] = useState(state);
  useEffect(() => {
    setSnapshot(state);
    subscribers.add(setSnapshot);
    return () => {
      subscribers.delete(setSnapshot);
    };
  }, []);
  return snapshot;
}

/** Every change, outside React (the "Listening on Riftn" reporter). */
export function subscribeRadioState(fn: (next: RadioPlayerState) => void): () => void {
  subscribers.add(fn);
  fn(state);
  return () => {
    subscribers.delete(fn);
  };
}
