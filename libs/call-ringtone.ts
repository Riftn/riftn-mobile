import { ringerMode, setSystemRingtone } from "../modules/call-screen";
import { ringbackUri } from "./call-ringback";
import { loadRingtone, readRingtone, ringsLikePhone } from "./ringtone-choice";
import { Vibration } from "react-native";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import * as Notifications from "expo-notifications";

/** Buzz, rest, buzz, long rest: the rhythm people read as a phone ringing. */
const RING_BUZZ = [0, 700, 300, 700, 1400];

let player: AudioPlayer | null = null;
interface Ringing { sessionId: string; video: boolean; native: boolean; stop?: () => void }
let ringing: Ringing | null = null;

// Known before the first call comes in.
void loadRingtone();

/** The call screen is up, so the "Incoming call" notifications in the tray are done with. */
async function clearCallNotifications(): Promise<void> {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(
      shown
        .filter((n) => (n.request?.content?.data as { type?: string } | undefined)?.type === "incoming_call")
        .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)),
    );
  } catch {
    // Nothing to clear; the ring still plays.
  }
}

/** The plain Riftn double ring. */
function ringPlain(ring: Ringing): void {
  void ringbackUri("ringing").then(uri => {
    // A cold cache can finish after the caller hung up or a new call arrived.
    if (ringing !== ring) return;
    if (!player) player = createAudioPlayer({ uri });
    player.loop = true;
    player.volume = 1;
    player.seekTo(0);
    player.play();
  }).catch(() => {
    // The call screen and vibration still work if audio is unavailable.
  });
}

/** The ringtone picked in Settings. Anything that goes wrong hands back to the plain ring. */
async function ringPicked(ring: Ringing): Promise<void> {
  const plain = () => {
    if (ringing !== ring) return;
    ring.stop = undefined;
    ringPlain(ring);
  };
  try {
    const { loopRing, savedRing } = require("./ring-player") as typeof import("./ring-player");
    const sound = await savedRing(readRingtone());
    if (ringing !== ring) return;
    if (sound) ring.stop = loopRing(sound, plain);
    else plain();
  } catch {
    plain();
  }
}

export function startCallRingtone(sessionId: string, video: boolean): void {
  if (ringing) return;
  const picked = !ringsLikePhone();
  const ring: Ringing = { sessionId, video, native: !picked && setSystemRingtone(sessionId, video, true) };
  ringing = ring;
  void clearCallNotifications();
  if (ring.native) return;

  // The app plays a picked ringtone itself, as quietly as the phone is set to.
  const mode = picked ? ringerMode() : "normal";
  if (mode === "silent") return;
  const { pick, own } = readRingtone();
  if (mode === "vibrate" || pick !== "own" || own?.vibrate !== false) {
    try {
      Vibration.vibrate(RING_BUZZ, true);
    } catch {
      // A phone with no motor still gets the sound.
    }
  }
  if (mode === "vibrate") return;
  if (picked) void ringPicked(ring);
  // Installed builds without the native ringtone bridge.
  else ringPlain(ring);
}

export function stopCallRingtone(): void {
  if (!ringing) return;
  const ring = ringing;
  ringing = null;
  if (ring.native) {
    setSystemRingtone(ring.sessionId, ring.video, false);
    return;
  }
  ring.stop?.();
  try { Vibration.cancel(); } catch { /* nothing to stop */ }
  try {
    player?.pause();
    player?.seekTo(0);
  } catch {
    // Already stopped.
  }
}
