/**
 * Plays a stage's translated lines one after another, through the room's own
 * audio engine. A separate audio player would take the phone's audio session
 * away from the room on iPhone. Nothing played here is sent to the room.
 */
import * as FileSystem from "expo-file-system/legacy";
import { MediaPlayerState, type IMediaPlayer, type IMediaPlayerSourceObserver, type IRtcEngine } from "react-native-agora";

/** Everyone else's volume while a line is read out: lowered, not muted. */
export const DUCKED_VOLUME = 15;
export const FULL_VOLUME = 100;
/** Past this much waiting speech the oldest lines are skipped; subtitles still show them. */
export const MAX_WAITING_MS = 15_000;
/** This many lines in a row that would not play means the listener is hearing nothing. */
const MAX_FAILURES = 2;

interface Clip { audio: string; ms: number }

/** Play length of a base64 MP3 at the service's fixed 32 kbps (4 bytes a millisecond). */
export const clipLength = (base64: string) => (base64.length * 3) / 4 / 4;

/** A little faster when behind. Past 1.25 a voice stops sounding like its owner. */
export const speedFor = (waitingMs: number) => (waitingMs < 2000 ? 100 : waitingMs < 4000 ? 110 : 125);

export function createDubPlayer(getEngine: () => IRtcEngine, onBroken: () => void) {
  const waiting: Clip[] = [];
  let player: IMediaPlayer | null = null;
  let current: { speed: number; playing: boolean; timer: ReturnType<typeof setTimeout> } | null = null;
  let busy = false;
  let stopped = false;
  let failures = 0;
  let fileNumber = 0;

  const waitingMs = () => waiting.reduce((total, clip) => total + clip.ms, 0);

  const setRoomVolume = (volume: number) => {
    try {
      getEngine().adjustPlaybackSignalVolume(volume);
    } catch {
      // The room is already gone.
    }
  };

  const finish = (played: boolean) => {
    if (current) clearTimeout(current.timer);
    current = null;
    busy = false;
    if (stopped) return;
    failures = played ? 0 : failures + 1;
    if (failures >= MAX_FAILURES) {
      onBroken();
      return;
    }
    void next();
  };

  const observer: IMediaPlayerSourceObserver = {
    onPlayerSourceStateChanged: (state) => {
      if (!current) return;
      if (state === MediaPlayerState.PlayerStateOpenCompleted && !current.playing) {
        current.playing = true;
        player?.setPlaybackSpeed(current.speed);
        if ((player?.play() ?? -1) < 0) finish(false);
      } else if (
        // Only once this line has started: the end of the line before can be reported twice.
        current.playing &&
        (state === MediaPlayerState.PlayerStatePlaybackCompleted || state === MediaPlayerState.PlayerStatePlaybackAllLoopsCompleted)
      ) {
        finish(true);
      } else if (state === MediaPlayerState.PlayerStateFailed) {
        finish(false);
      }
    },
  };

  async function next() {
    if (stopped || busy) return;
    const clip = waiting.shift();
    if (!clip) {
      setRoomVolume(FULL_VOLUME);
      return;
    }
    busy = true;
    // Two files in turn, so the one being written is never the one just played.
    fileNumber = 1 - fileNumber;
    const uri = `${FileSystem.cacheDirectory}stage_dub_${fileNumber}.mp3`;
    let opened = false;
    try {
      await FileSystem.writeAsStringAsync(uri, clip.audio, { encoding: FileSystem.EncodingType.Base64 });
      if (stopped) return;
      if (!player) {
        player = getEngine().createMediaPlayer();
        player.registerPlayerSourceObserver(observer);
      }
      setRoomVolume(DUCKED_VOLUME);
      current = {
        speed: speedFor(waitingMs()),
        playing: false,
        // A player that never reports the end must not hold every line behind it.
        timer: setTimeout(() => finish(false), clip.ms + 6000),
      };
      player.stop();
      opened = player.open(uri.startsWith("file://") ? decodeURIComponent(uri.slice(7)) : uri, 0) >= 0;
    } catch {
      opened = false;
    }
    if (!opened) finish(false);
  }

  return {
    add(audio: string) {
      if (stopped || !audio) return;
      waiting.push({ audio, ms: clipLength(audio) });
      while (waiting.length > 1 && waitingMs() > MAX_WAITING_MS) waiting.shift();
      void next();
    },
    stop() {
      if (stopped) return;
      stopped = true;
      waiting.length = 0;
      if (current) clearTimeout(current.timer);
      current = null;
      setRoomVolume(FULL_VOLUME);
      if (!player) return;
      try {
        player.unregisterPlayerSourceObserver(observer);
        player.stop();
        getEngine().destroyMediaPlayer(player);
      } catch {
        // The engine is already down.
      }
      player = null;
    },
  };
}
