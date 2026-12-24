import { Platform } from "react-native";

const mockAsk = jest.fn();
jest.mock("react-native", () => ({
  Platform: { OS: "ios" },
  PermissionsAndroid: {
    PERMISSIONS: { CAMERA: "camera", RECORD_AUDIO: "microphone" },
    RESULTS: { GRANTED: "granted" },
    request: (...args: unknown[]) => mockAsk(...args),
  },
}));
const mockCreate = jest.fn();
const mockToken = jest.fn();
jest.mock("react-native-agora", () => ({
  __esModule: true, default: () => mockCreate(),
  AudioScenarioType: { AudioScenarioDefault: 0 },
  ChannelProfileType: { ChannelProfileCommunication: 0 },
  ClientRoleType: { ClientRoleBroadcaster: 1 },
  LocalAudioStreamReason: { LocalAudioStreamReasonDeviceNoPermission: 2 },
  LocalVideoStreamReason: { LocalVideoStreamReasonDeviceNoPermission: 2 },
}));
jest.mock("../../services/supabase", () => ({ fetchAgoraToken: (...args: unknown[]) => mockToken(...args), supabase: {} }));
jest.mock("../../libs/logger", () => ({ createLogger: () => ({ warn: jest.fn() }) }));
jest.mock("../../libs/mixWhenSilent", () => ({ mixWhenSilent: jest.fn() }));

import { guestUid, joinGuestLink, type GuestLinkState } from "../../libs/guest-link";
import { endGuestLinkForCall, holdGuestLink } from "../../libs/guest-room";

const wallet = "0xabcdef0123456789abcdef0123456789abcdef01";
let engine: Record<string, jest.Mock>;
let order: string[];
let states: GuestLinkState[];
let onProblem: jest.Mock;
let onLost: jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  order = [];
  states = [];
  onProblem = jest.fn();
  onLost = jest.fn();
  engine = new Proxy({} as Record<string, jest.Mock>, {
    get(target, name: string) {
      if (name === "then") return undefined;
      target[name] ??= jest.fn((...args: unknown[]) => { order.push(`${name}(${args.filter((a) => typeof a !== "object").join(",")})`); return 0; });
      return target[name];
    },
  });
  mockCreate.mockReturnValue(engine);
  mockToken.mockResolvedValue({ appId: "app", token: "token", uid: 1 });
});

const join = (over: { mic?: boolean; camera?: boolean } = {}, cancelled = () => false) => joinGuestLink({
  roomId: "room", wallet, mic: true, camera: true, ...over,
  onChange: (state) => states.push(state), onProblem, onLost,
}, cancelled);
const handler = () => engine.registerEventHandler.mock.calls[0][0];

it("joins the website's channel with the seat's own uid", async () => {
  await join();
  expect(mockToken).toHaveBeenCalledWith("costream-room", "publisher", guestUid(wallet), wallet);
  expect(engine.joinChannel).toHaveBeenCalledWith("token", "costream-room", guestUid(wallet),
    expect.objectContaining({ publishMicrophoneTrack: true, publishCameraTrack: true }));
});

it("switches the microphone without touching the camera, and back", async () => {
  const link = (await join())!;
  order = [];
  await link.setMic(false);
  await link.setMic(true);
  expect(order).toEqual(["muteLocalAudioStream(true)", "muteLocalAudioStream(false)"]);
  expect(engine.joinChannel).toHaveBeenCalledTimes(1);
});

it("really stops the camera, and starts it again, without touching the microphone", async () => {
  const link = (await join())!;
  order = [];
  await link.setCamera(false);
  expect(order).toEqual(["muteLocalVideoStream(true)", "stopPreview()", "enableLocalVideo(false)"]);
  order = [];
  await link.setCamera(true);
  expect(order).toEqual(["enableLocalVideo(true)", "startPreview()", "muteLocalVideoStream(false)"]);
});

it("ends where the last of several quick taps left it, also while Android asks", async () => {
  Platform.OS = "android";
  const answers: ((value: string) => void)[] = [];
  mockAsk.mockImplementation(() => new Promise((resolve) => { answers.push(resolve); }));
  try {
    const link = (await join({ mic: false, camera: false }))!;
    order = [];
    const on = link.setCamera(true);
    const off = link.setCamera(false);
    await Promise.resolve();
    answers.forEach((answer) => answer("granted"));
    await Promise.all([on, off]);
    expect(order).toEqual(["muteLocalVideoStream(true)", "stopPreview()", "enableLocalVideo(false)"]);
    expect(states.at(-1)!.camera).toBe(false);
  } finally {
    Platform.OS = "ios";
  }
});

it("keeps the host's mute over the guest's own button, and hands the choice back after", async () => {
  const link = (await join())!;
  link.setHostMuted(true);
  await link.setMic(false);
  await link.setMic(true);
  expect(engine.muteLocalAudioStream).toHaveBeenLastCalledWith(true);
  link.setHostMuted(false);
  expect(engine.muteLocalAudioStream).toHaveBeenLastCalledWith(false);
});

it("shows a refused camera as off and says so, with the microphone still on", async () => {
  await join();
  handler().onLocalVideoStateChanged(1, 3, 2);
  expect(onProblem).toHaveBeenCalledWith("camera");
  expect(states.at(-1)).toMatchObject({ camera: false, mic: true });
});

it("follows the others as they come, stop their camera and go", async () => {
  await join();
  const seen = () => states.at(-1)!.people.get(7);
  handler().onUserJoined({}, 7);
  expect(seen()).toEqual({ video: false });
  handler().onRemoteVideoStateChanged({}, 7, 2);
  expect(seen()).toEqual({ video: true });
  handler().onRemoteVideoStateChanged({}, 7, 0);
  expect(seen()).toEqual({ video: false });
  handler().onUserOffline({}, 7);
  expect(seen()).toBeUndefined();
});

it("rides out a dropped connection and only gives up when the engine does", async () => {
  await join();
  handler().onConnectionStateChanged({}, 4);
  expect(states.at(-1)!.connected).toBe(false);
  expect(onLost).not.toHaveBeenCalled();
  handler().onConnectionStateChanged({}, 5);
  expect(onLost).toHaveBeenCalledTimes(1);
});

it("leaves completely, never releasing the engine calls and stages share", async () => {
  const link = (await join())!;
  engine.stopPreview.mockImplementation(() => { throw new Error("gone"); });
  link.leave();
  link.leave();
  expect(engine.leaveChannel).toHaveBeenCalledTimes(1);
  expect(engine.unregisterEventHandler).toHaveBeenCalledWith(handler());
  expect(engine.release).not.toHaveBeenCalled();
});

it("never opens the camera when the guest left while the pass was on its way", async () => {
  expect(await join({}, () => true)).toBeNull();
  expect(mockCreate).not.toHaveBeenCalled();
});

it("gets off the engine when a call is answered, once", () => {
  const stop = jest.fn();
  holdGuestLink(stop);
  endGuestLinkForCall();
  endGuestLinkForCall();
  expect(stop).toHaveBeenCalledTimes(1);
});

it("leaves the microphone closed until the guest turns it on", async () => {
  const link = (await join({ mic: false, camera: false }))!;
  expect(order).toContain("enableLocalAudio(false)");
  expect(order).not.toContain("enableLocalAudio(true)");
  expect(order).not.toContain("enableLocalVideo(true)");
  order = [];
  await link.setMic(true);
  await link.setMic(false);
  await link.setMic(true);
  expect(order).toEqual(["enableLocalAudio(true)", "muteLocalAudioStream(false)", "muteLocalAudioStream(true)", "muteLocalAudioStream(false)"]);
});
