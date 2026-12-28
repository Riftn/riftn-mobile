import { PermissionsAndroid, Platform } from "react-native";
import createAgoraRtcEngine, {
  AudioScenarioType,
  ChannelProfileType,
  ClientRoleType,
  LocalAudioStreamReason,
  LocalVideoStreamReason,
  type IRtcEngineEventHandler,
} from "react-native-agora";
import { fetchAgoraToken } from "../services/supabase";
import { revokeAudioFocus } from "./audioFocus";
import { revokeAllFeedVideo } from "./feedVideoFocus";
import { groupCallUid } from "./groupCall";
import { createLogger } from "./logger";
import { mixWhenSilent } from "./mixWhenSilent";

/**
 * A guest's camera and microphone on someone's live.
 *
 * The channel, the uid and the token are the website's (costream-rtc.ts
 * there): the host's browser finds a guest by the uid of their wallet and
 * mixes them into the broadcast.
 *
 * The microphone and the camera are switched on their own and never by
 * joining again, so one cannot disturb the other and the last tap wins.
 *
 * Calls, stages and game voice share the engine: this leaves the channel and
 * takes its handler back, and never releases it.
 */
const log = createLogger("GuestLink");

export type DeviceProblem = "microphone" | "camera";

export interface GuestLinkState {
  connected: boolean;
  mic: boolean;
  camera: boolean;
  /** Who else is in the room, and whether their camera is on. */
  people: ReadonlyMap<number, { video: boolean }>;
}

export interface GuestLink {
  setMic: (on: boolean) => Promise<void>;
  setCamera: (on: boolean) => Promise<void>;
  /** The host's mute: nothing is sent, whatever the guest's own button says. */
  setHostMuted: (muted: boolean) => void;
  flip: () => void;
  leave: () => void;
}

/** Same uid rule as the website's costreamUid; the token is refused for any other. */
export const guestUid = groupCallUid;

async function allowed(kind: DeviceProblem): Promise<boolean> {
  // iPhone asks by itself when the engine opens the device.
  if (Platform.OS !== "android") return true;
  const permission = kind === "camera" ? PermissionsAndroid.PERMISSIONS.CAMERA : PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  return (await PermissionsAndroid.request(permission).catch(() => null)) === PermissionsAndroid.RESULTS.GRANTED;
}

export async function joinGuestLink({ roomId, wallet, mic, camera, onChange, onProblem, onLost }: {
  roomId: string;
  wallet: string;
  mic: boolean;
  camera: boolean;
  onChange: (state: GuestLinkState) => void;
  onProblem: (kind: DeviceProblem) => void;
  /** The connection is gone for good. */
  onLost: () => void;
}, cancelled: () => boolean): Promise<GuestLink | null> {
  const channel = `costream-${roomId}`;
  const uid = guestUid(wallet);
  const token = await fetchAgoraToken(channel, "publisher", uid, wallet);
  // One question at a time, or Android drops the second.
  const micOk = !mic || await allowed("microphone");
  const cameraOk = !camera || await allowed("camera");
  if (cancelled()) return null;

  revokeAllFeedVideo();
  revokeAudioFocus();
  const engine = createAgoraRtcEngine();
  const people = new Map<number, { video: boolean }>();
  const wants = { mic: mic && micOk, camera: camera && cameraOk };
  let connected = false;
  let hostMuted = false;
  let left = false;
  const emit = () => { if (!left) onChange({ connected, mic: wants.mic, camera: wants.camera, people: new Map(people) }); };

  // The microphone itself opens on the first tap: opening it while it is off
  // would light the phone's recording dot, or ask for a permission nobody needs.
  let micOpen = false;
  const sendMic = () => {
    if (wants.mic && !micOpen) { micOpen = true; engine.enableLocalAudio(true); }
    engine.muteLocalAudioStream(!wants.mic || hostMuted);
  };
  const sendCamera = () => {
    if (wants.camera) {
      engine.enableLocalVideo(true);
      engine.startPreview();
      engine.muteLocalVideoStream(false);
    } else {
      // Capture stops too, so the phone's camera light goes out.
      engine.muteLocalVideoStream(true);
      engine.stopPreview();
      engine.enableLocalVideo(false);
    }
  };
  const failed = (kind: DeviceProblem) => {
    if (left) return;
    if (kind === "microphone") { wants.mic = false; micOpen = false; sendMic(); } else { wants.camera = false; sendCamera(); }
    emit();
    onProblem(kind);
  };
  const renew = () => {
    fetchAgoraToken(channel, "publisher", uid, wallet)
      .then((next) => { if (!left) engine.renewToken(next.token); })
      .catch((error) => log.warn("Guest token renewal failed", error));
  };

  const handler: IRtcEngineEventHandler = {
    onJoinChannelSuccess: () => { connected = true; emit(); },
    onUserJoined: (_connection, id) => { if (!people.has(id)) people.set(id, { video: false }); emit(); },
    onUserOffline: (_connection, id) => { people.delete(id); emit(); },
    // Stopped (0) and failed (4) are off; starting, decoding and a frozen frame are on.
    onRemoteVideoStateChanged: (_connection, id, state) => { people.set(id, { video: state >= 1 && state <= 3 }); emit(); },
    onLocalAudioStateChanged: (_connection, _state, reason) => {
      if (reason === LocalAudioStreamReason.LocalAudioStreamReasonDeviceNoPermission) failed("microphone");
    },
    onLocalVideoStateChanged: (_source, _state, reason) => {
      if (reason === LocalVideoStreamReason.LocalVideoStreamReasonDeviceNoPermission) failed("camera");
    },
    onTokenPrivilegeWillExpire: renew,
    onRequestToken: renew,
    // Reconnecting (4) is Agora's own business; failed (5) is the end.
    onConnectionStateChanged: (_connection, state) => {
      if (left) return;
      if (state === 5) { onLost(); return; }
      if (state === 3 || state === 4) { connected = state === 3; emit(); }
    },
  };

  const leave = () => {
    if (left) return;
    left = true;
    // Each step on its own: one failure must not leave the camera running.
    for (const step of [
      () => engine.unregisterEventHandler(handler),
      () => engine.muteLocalVideoStream(true),
      () => engine.stopPreview(),
      () => engine.enableLocalVideo(false),
      () => engine.muteLocalAudioStream(true),
      () => engine.enableLocalAudio(false),
      () => engine.leaveChannel(),
    ]) {
      try { step(); } catch (error) { log.warn("Guest leave step failed", error); }
    }
    mixWhenSilent();
  };

  try {
    // Already set up by a call or a stage earlier: that answer is not an error here.
    engine.initialize({ appId: token.appId });
    engine.registerEventHandler(handler);
    engine.setChannelProfile(ChannelProfileType.ChannelProfileCommunication);
    engine.setClientRole(ClientRoleType.ClientRoleBroadcaster);
    engine.setAudioScenario(AudioScenarioType.AudioScenarioDefault);
    engine.enableAudio();
    engine.enableLocalAudio(false);
    engine.enableVideo();
    // The phone is held out in front, not at an ear.
    engine.setDefaultAudioRouteToSpeakerphone(true);
    sendCamera();
    sendMic();
    const joined = engine.joinChannel(token.token, channel, uid, {
      channelProfile: ChannelProfileType.ChannelProfileCommunication,
      clientRoleType: ClientRoleType.ClientRoleBroadcaster,
      publishMicrophoneTrack: true,
      publishCameraTrack: true,
      autoSubscribeAudio: true,
      autoSubscribeVideo: true,
    });
    if (joined < 0) throw new Error(`joinChannel ${joined}`);
  } catch (error) {
    leave();
    throw error;
  }
  emit();
  if (!micOk) onProblem("microphone");
  if (!cameraOk) onProblem("camera");

  // The newest tap wins, also while Android is still asking for permission.
  const set = async (kind: "mic" | "camera", on: boolean) => {
    wants[kind] = on;
    emit();
    const device: DeviceProblem = kind === "mic" ? "microphone" : "camera";
    if (on && !(await allowed(device))) { failed(device); return; }
    if (left || wants[kind] !== on) return;
    if (kind === "mic") sendMic(); else sendCamera();
  };

  return {
    setMic: (on) => set("mic", on),
    setCamera: (on) => set("camera", on),
    setHostMuted(muted) {
      if (left || hostMuted === muted) return;
      hostMuted = muted;
      sendMic();
    },
    flip() { if (!left && wants.camera) engine.switchCamera(); },
    leave,
  };
}
