import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

/** A live started with one device: the other joins on the creator's tap, and only then. */
type Track = { kind: string; enabled: boolean; readyState: string; stop: jest.Mock };
const mockTrack = (kind: string): Track => ({ kind, enabled: true, readyState: 'live', stop: jest.fn() });
const mockStream = (tracks: Track[]) => ({
  getTracks: () => [...tracks],
  getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
  getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
  addTrack: (t: Track) => { tracks.push(t); },
  removeTrack: (t: Track) => { tracks.splice(tracks.indexOf(t), 1); },
  toURL: () => 'stream://local',
});
const mockOpen = jest.fn(async (c: { video?: unknown; audio?: unknown }) =>
  mockStream([...(c.video ? [mockTrack('video')] : []), ...(c.audio ? [mockTrack('audio')] : [])]));
const mockReplace = jest.fn(async (_track: Track) => true);
const mockPeers: { sent: Track[]; connectionState: string; close: jest.Mock; onconnectionstatechange?: () => void }[] = [];

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Platform: { OS: 'android' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) },
}));
jest.mock('react-native-webrtc', () => ({
  RTCView: 'RTCView',
  mediaDevices: { getUserMedia: (c: object) => mockOpen(c) },
  RTCPeerConnection: function () {
    const pc = {
      sent: [] as Track[], connectionState: 'new', iceGatheringState: 'new', localDescription: { sdp: 'v=0' }, close: jest.fn(),
      addTransceiver: (track: Track) => {
        const index = pc.sent.push(track) - 1;
        return { sender: {
          get track() { return pc.sent[index]; },
          async replaceTrack(next: Track) {
            if (await mockReplace(next)) pc.sent[index] = next;
          },
        } };
      },
      createOffer: async () => ({ sdp: 'v=0' }), setLocalDescription: async () => undefined, setRemoteDescription: async () => undefined,
      addEventListener: (_: string, done: () => void) => { pc.iceGatheringState = 'complete'; done(); }, removeEventListener: () => undefined,
      getStats: async () => new Map(),
    };
    mockPeers.push(pc);
    return pc;
  },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../i18n/copy', () => ({ translateCopy: (key: string) => key }));
jest.mock('../../libs/errorReporter', () => ({ reportError: jest.fn() }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../libs/visualActivity', () => ({ visualActivity: { holdLivePublisher: () => () => undefined } }));
jest.mock('../../libs/liveAudioSession', () => ({ holdLiveAudioSession: () => () => undefined }));
const mockAllowed = jest.fn((_: string[]) => true);
jest.mock('../../libs/permissions.util', () => ({
  runWithPermissions: async (kinds: string[], run: () => Promise<void>) => { if (mockAllowed(kinds)) await run(); },
}));
jest.mock('../../modules/media-bridge', () => ({
  liveBroadcastPublishSupported: () => false, liveBroadcastStatus: () => null, prepareLiveBroadcast: () => null,
  liveBroadcastIngestUrl: () => '', showBroadcastPicker: async () => false, stopLiveBroadcast: () => undefined,
}));
jest.mock('../../libs/live-ingest', () => ({
  whipEndpointFor: () => null, edgeWhipEndpointFor: () => null, rtmpPublishUrlFor: () => null, probeIngestReachable: async () => true,
  fetchTurnServers: async () => [], markIngestUnreachable: async () => undefined, clearIngestUnreachable: async () => undefined,
  hadRecentIngestFailure: async () => false, isNetworkShapedError: () => false, withOpusFec: (sdp: string) => sdp, withLineFloor: (sdp: string) => sdp,
}));

import WebRTCPublisher from '../../components/LiveProducer/WebRTCPublisher';

const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
let tree: ReactTestRenderer;
const refused = jest.fn();
const failed = jest.fn();
const show = async (props: { micMuted: boolean; cameraOff: boolean; active: boolean }, facing: "front" | "back" = "front") => {
  const element = <WebRTCPublisher streamKey="key" facing={facing} onDeviceRefused={refused} onError={failed} {...props} />;
  await act(async () => { if (tree) tree.update(element); else tree = create(element); });
  await wait(50);
};
const connect = async () => {
  const pc = mockPeers.at(-1)!;
  await act(async () => { pc.connectionState = 'connected'; pc.onconnectionstatechange?.(); });
};
const sent = () => mockPeers.at(-1)!.sent.map((t) => `${t.kind}:${t.enabled}`);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPeers.length = 0;
  mockAllowed.mockReturnValue(true);
  global.fetch = jest.fn(async () => ({ ok: true, status: 201, url: 'https://ingest.test', headers: { get: () => '/session' }, text: async () => 'v=0' })) as unknown as typeof fetch;
});
afterEach(async () => {
  await act(async () => { tree.unmount(); });
  tree = undefined as unknown as ReactTestRenderer;
  jest.useRealTimers();
});

it('starts with the microphone alone, then puts the camera on air when it is turned on', async () => {
  await show({ micMuted: false, cameraOff: true, active: false });
  await show({ micMuted: false, cameraOff: true, active: true });
  await connect();
  expect(mockOpen.mock.calls.map(([c]) => [!!c.video, !!c.audio])).toEqual([[false, true]]);
  expect(sent()).toEqual(['audio:true']);

  await show({ micMuted: false, cameraOff: false, active: true });
  await wait(3_500);
  await connect();
  expect(mockOpen.mock.calls.map(([c]) => [!!c.video, !!c.audio])).toEqual([[false, true], [true, false]]);
  expect(mockPeers).toHaveLength(2);
  expect(mockPeers[0].close).toHaveBeenCalled();
  expect(sent()).toEqual(['video:true', 'audio:true']);

  // Off and on again is only a mute from here.
  await show({ micMuted: false, cameraOff: true, active: true });
  expect(sent()).toEqual(['video:false', 'audio:true']);
  await show({ micMuted: false, cameraOff: false, active: true });
  expect(mockPeers).toHaveLength(2);
  expect(failed).not.toHaveBeenCalled();
});

it('adds the microphone to a live that started with the camera alone', async () => {
  await show({ micMuted: true, cameraOff: false, active: false });
  await show({ micMuted: true, cameraOff: false, active: true });
  await connect();
  expect(sent()).toEqual(['video:true']);
  await show({ micMuted: false, cameraOff: false, active: true });
  await wait(3_500);
  await connect();
  expect(sent()).toEqual(['video:true', 'audio:true']);
});

it('carries on when the phone says no', async () => {
  await show({ micMuted: false, cameraOff: true, active: false });
  await show({ micMuted: false, cameraOff: true, active: true });
  await connect();
  mockAllowed.mockReturnValue(false);
  await show({ micMuted: false, cameraOff: false, active: true });
  expect(refused).toHaveBeenCalledWith('camera');
  await show({ micMuted: false, cameraOff: true, active: true });
  await wait(4_000);
  expect(mockPeers).toHaveLength(1);
  expect(mockPeers[0].close).not.toHaveBeenCalled();
  expect(failed).not.toHaveBeenCalled();
});

it.each(['silent failure', 'rejection', 'success'])('keeps the live sender and muted mic through a camera flip: %s', async (outcome) => {
  const props = { micMuted: false, cameraOff: false, active: true };
  await show({ ...props, active: false });
  await show(props);
  await connect();
  const peer = mockPeers[0];
  const [camera, mic] = peer.sent;
  const local = await mockOpen.mock.results[0].value;
  props.micMuted = true;
  await show(props);
  if (outcome === 'silent failure') mockReplace.mockResolvedValueOnce(false);
  if (outcome === 'rejection') mockReplace.mockRejectedValueOnce(new Error('replace failed'));
  await show(props, 'back');
  await wait(400);
  const next = (await mockOpen.mock.results[1].value).getVideoTracks()[0];
  const kept = outcome === 'success' ? next : camera;
  const released = outcome === 'success' ? camera : next;
  expect(mockOpen.mock.calls[1][0]).toMatchObject({ video: { facingMode: 'environment' }, audio: false });
  expect(mockReplace).toHaveBeenCalledWith(next);
  expect(peer.sent[0]).toBe(kept);
  expect(local.getVideoTracks()).toEqual([kept]);
  expect(kept.stop).not.toHaveBeenCalled();
  expect(released.stop).toHaveBeenCalledTimes(1);
  expect(peer.sent[1]).toBe(mic);
  expect(mic.enabled).toBe(false);
  expect(mic.stop).not.toHaveBeenCalled();
  expect(mockPeers).toHaveLength(1);
  expect(peer.close).not.toHaveBeenCalled();
  expect(failed).not.toHaveBeenCalled();
});

it('switches the preview before going live without starting a peer or opening a mic', async () => {
  const props = { micMuted: true, cameraOff: false, active: false };
  await show(props);
  const local = await mockOpen.mock.results[0].value;
  const first = local.getVideoTracks()[0];
  await show(props, 'back');
  await wait(400);
  expect(mockPeers).toHaveLength(0);
  expect(mockOpen.mock.calls[1][0]).toMatchObject({ video: { facingMode: 'environment' }, audio: false });
  expect(local.getVideoTracks()).toHaveLength(1);
  expect(local.getVideoTracks()[0]).not.toBe(first);
  expect(first.stop).toHaveBeenCalledTimes(1);
  expect(local.getAudioTracks()).toHaveLength(0);
});
