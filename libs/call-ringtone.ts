import { setSystemRingtone } from "../modules/call-screen";
import { ringbackUri } from "./call-ringback";
import { Vibration } from "react-native";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import * as Notifications from "expo-notifications";

/** Buzz, rest, buzz, long rest: the rhythm people read as a phone ringing. */
const RING_BUZZ = [0, 700, 300, 700, 1400];

let player: AudioPlayer | null = null;
let ringing: { sessionId: string; video: boolean; native: boolean } | null = null;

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

export function startCallRingtone(sessionId: string, video: boolean): void {
  if (ringing) return;
  const ring = { sessionId, video, native: setSystemRingtone(sessionId, video, true) };
  ringing = ring;
  void clearCallNotifications();
  if (ring.native) return;

  // Compatibility for installed builds without the native ringtone bridge.
  try {
    Vibration.vibrate(RING_BUZZ, true);
  } catch {
    // A phone with no motor still gets the sound.
  }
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

export function stopCallRingtone(): void {
  if (!ringing) return;
  const ring = ringing;
  ringing = null;
  if (ring.native) {
    setSystemRingtone(ring.sessionId, ring.video, false);
    return;
  }
  try { Vibration.cancel(); } catch { /* nothing to stop */ }
  try {
    player?.pause();
    player?.seekTo(0);
  } catch {
    // Already stopped.
  }
}
