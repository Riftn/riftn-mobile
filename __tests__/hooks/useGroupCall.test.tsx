import { act, cleanup, renderHook } from '@testing-library/react-native';

jest.mock('../../libs/errorReporter', () => ({ reportError: jest.fn() }));
jest.mock('react-native-css-interop', () => ({ createInteropElement: require('react').createElement }));
const mockInsert = jest.fn(); const mockToken = jest.fn(); const mockUpdate = jest.fn();
const mockCreate = jest.fn();
const mockWalletSession = jest.fn(); const mockPush = jest.fn();
const mockCheck = jest.fn(); const mockTrack = jest.fn();
const mockToastInfo = jest.fn(); const mockToastWarning = jest.fn();
let mockSync: () => void;
let mockPresence: Record<string, unknown[]> = {};
let mockWallet = '0xabcdef0123456789abcdef0123456789abcdef01';
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { walletAddress: mockWallet } }) }));
jest.mock('../../libs/call-ringtone', () => ({ startCallRingtone: jest.fn(), stopCallRingtone: jest.fn() }));
jest.mock('../../libs/call-ringback', () => ({ ringbackUri: jest.fn(async () => "file://ring.wav"), playRingback: jest.fn(() => () => undefined) }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn(), error: jest.fn() }) }));
jest.mock('../../libs/api.client', () => ({ apiClient: { post: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('../../libs/wallet-session', () => ({ ensureWalletSession: (...args: unknown[]) => mockWalletSession(...args) }));
jest.mock('../../libs/toast', () => ({
  toastError: jest.fn(), toastInfo: (...args: unknown[]) => mockToastInfo(...args), toastWarning: (...args: unknown[]) => mockToastWarning(...args),
}));
jest.mock('expo-audio', () => ({ setAudioModeAsync: jest.fn(async () => undefined) }));
jest.mock('../../libs/audioFocus', () => ({ revokeAudioFocus: jest.fn() }));
jest.mock('../../libs/feedVideoFocus', () => ({ revokeAllFeedVideo: jest.fn() }));
jest.mock('../../services/supabase', () => ({
  walletScopedClient: () => jest.requireMock('../../services/supabase').supabase,
  fetchAgoraToken: (...args: unknown[]) => mockToken(...args),
  supabase: {
    from: () => ({
      insert: (rows: unknown) => ({ select: () => mockInsert(rows) }),
      update: (data: unknown) => { const c: any = { eq: () => c, in: (_f: string, ids: string[]) => { mockUpdate(data, ids); return c; }, then: (r: any) => Promise.resolve({ error: null }).then(r) }; return c; },
      select: () => { const q = { eq: () => q, order: () => q, limit: () => q, single: () => mockCheck() }; return q; },
    }),
    channel: () => { const c: any = {
      on: (type: string, _filter: unknown, cb: () => void) => { if (type === 'presence') mockSync = c.sync = cb; return c; },
      subscribe: (handler?: (status: string) => void) => { handler?.('SUBSCRIBED'); c.sync?.(); return c; },
      presenceState: () => mockPresence, track: (...args: unknown[]) => mockTrack(...args), untrack: jest.fn(),
    }; return c; },
    removeChannel: jest.fn(),
  },
}));
jest.mock('react-native-agora', () => ({
  __esModule: true, default: () => mockCreate(),
  VideoSourceType: { VideoSourceRemote: 0, VideoSourceCameraPrimary: 1 },
  RenderModeType: { RenderModeFit: 1, RenderModeHidden: 2 },
  ChannelProfileType: { ChannelProfileCommunication: 0 }, ClientRoleType: { ClientRoleBroadcaster: 1 },
}));
import { useCall } from '../../hooks/useCall';
import { visualActivity } from '../../libs/visualActivity';
import { AppState, Platform } from 'react-native';
import { groupCallUid, GROUP_CALL_MAX_PEOPLE, GROUP_CALL_MAX_CAMERAS } from '../../libs/groupCall';
import { callScreenUid } from '../../libs/callScreenShare';


const GROUP = '11111111-2222-3333-4444-555555555555';
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
let handler: Record<string, (...args: any[]) => void>;
let engine: Record<string, jest.Mock>;
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); mockPresence = {};
  mockCheck.mockResolvedValue({ data: null });
  mockWalletSession.mockResolvedValue({ token: 'signed' }); mockPush.mockResolvedValue({ success: true });
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
  engine = Object.fromEntries(['initialize', 'registerEventHandler', 'unregisterEventHandler', 'setChannelProfile', 'setClientRole', 'enableAudio', 'enableLocalAudio', 'muteLocalAudioStream', 'setDefaultAudioRouteToSpeakerphone', 'setEnableSpeakerphone', 'enableVideo', 'enableLocalVideo', 'startPreview', 'stopPreview', 'muteLocalVideoStream', 'joinChannel', 'updateChannelMediaOptions', 'leaveChannel', 'release', 'switchCamera', 'enableAudioVolumeIndication'].map(name => [name, jest.fn(() => 0)]));
  engine.registerEventHandler.mockImplementation(h => { handler = h; });
  mockCreate.mockReturnValue(engine);
  mockInsert.mockResolvedValue({ data: [{ id: 'ring-1' }, { id: 'ring-2' }], error: null });
  mockToken.mockResolvedValue({ appId: 'token-app', token: 'token', uid: 0 });
});
afterEach(() => { cleanup(); visualActivity.setCall(false, false); jest.clearAllTimers(); jest.useRealTimers(); });

const join = async (result: { current: ReturnType<typeof useCall> }, type: 'audio' | 'video') => {
  await act(async () => { void result.current.joinGroupCall({ id: GROUP, name: 'Friends' }, type); await flush(); });
  // A video call waits for its preview surface before joining.
  if (type === 'video') await act(async () => { jest.advanceTimersByTime(400); await flush(); });
};
/** A wallet of its own for each person, and so a uid of its own. */
const person = (i: number) => `0x${(2 * (i + 10)).toString(16).padStart(8, '0')}${'0'.repeat(32)}`;
const room = (count: number, cam: boolean) => Object.fromEntries(Array.from({ length: count }, (_, i) =>
  [`k${i}`, [{ uid: groupCallUid(person(i)), wallet: person(i), type: cam ? 'video' : 'audio', cam }]]));

it('rings the other members and joins the group room under the wallet uid', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { void result.current.startGroupCall({ id: GROUP, name: 'Friends' }, [mockWallet, '0xB', '0xc'], 'audio'); await flush(); });
  const rows = mockInsert.mock.calls[0][0] as Array<Record<string, string>>;
  expect(rows.map(row => row.recipient_address)).toEqual(['0xb', '0xc']);
  const uid = groupCallUid(mockWallet);
  expect(mockToken).toHaveBeenCalledWith(`group-call-${GROUP}`, 'publisher', uid, mockWallet);
  expect(engine.joinChannel.mock.calls[0][1]).toBe(`group-call-${GROUP}`);
  expect(engine.joinChannel.mock.calls[0][2]).toBe(uid);
  expect(mockTrack).toHaveBeenLastCalledWith({ uid, wallet: mockWallet, type: 'audio', cam: false });
  expect(mockWalletSession).toHaveBeenCalledWith(mockWallet, { preferCached: true });
  expect(mockPush).toHaveBeenCalledTimes(2);
});

it('stays up while others remain and ends when the last one leaves', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { void result.current.startGroupCall({ id: GROUP, name: 'Friends' }, [mockWallet, '0xb', '0xc'], 'audio'); await flush(); });
  act(() => { handler.onUserJoined({}, 7); handler.onUserJoined({}, 9); });
  expect(result.current.isCallActive).toBe(true);
  expect(result.current.groupParticipants.map(p => p.uid)).toEqual([7, 9]);
  act(() => { handler.onUserOffline({}, 7); });
  expect(result.current.currentCall).not.toBeNull();
  await act(async () => { handler.onUserOffline({}, 9); await flush(); });
  expect(result.current.currentCall).toBeNull();
  expect(result.current.callSummary).toMatchObject({ outcome: 'ended', groupName: 'Friends' });
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('shows a screen shared from a computer on its own, never as a person, and drops it when it stops', async () => {
  const sharer = '0x00000000000000000000000000000000000000b7';
  mockPresence = { k: [{ uid: groupCallUid(sharer), wallet: sharer, type: 'audio', cam: false }] };
  engine.updateChannelMediaOptions = jest.fn(() => 0); engine.muteRemoteVideoStream = jest.fn(() => 0);
  const { result } = renderHook(useCall);
  await join(result, 'audio');
  act(() => { handler.onUserJoined({}, groupCallUid(sharer)); });
  const screenUid = callScreenUid(sharer);
  act(() => { handler.onUserJoined({}, screenUid); });
  // A voice call turns receiving video on for it, with the camera still off.
  expect(engine.enableVideo).toHaveBeenCalled();
  expect(engine.updateChannelMediaOptions).toHaveBeenCalledWith({ autoSubscribeVideo: true, publishCameraTrack: false });
  act(() => { handler.onRemoteVideoStateChanged({}, screenUid, 2); });
  expect(result.current.groupParticipants.map(p => p.uid)).toEqual([groupCallUid(sharer)]);
  expect(result.current.groupScreen).toEqual({ uid: screenUid, wallet: sharer });
  expect(result.current.groupScreenCanvas.uid).toBe(screenUid);
  // The screen leaving is not the last person leaving.
  act(() => { handler.onUserOffline({}, screenUid); });
  expect(result.current.groupScreen).toBeNull();
  expect(result.current.currentCall).not.toBeNull();
});

it('stops the phones when nobody answers and leaves the room open', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { void result.current.startGroupCall({ id: GROUP, name: 'Friends' }, [mockWallet, '0xb', '0xc'], 'video'); await flush(); });
  await act(async () => { jest.advanceTimersByTime(400); await flush(); });
  await act(async () => { jest.advanceTimersByTime(45_000); await flush(); });
  expect(result.current.currentCall?.status).toBe('connected');
  expect(result.current.isCallActive).toBe(true);
  expect(mockUpdate).toHaveBeenCalledWith({ status: 'ended' }, ['ring-1', 'ring-2']);
});

it('keeps an opened video room up when its guest leaves', async () => {
  const { result } = renderHook(useCall);
  await join(result, 'video');
  act(() => { handler.onJoinChannelSuccess({}, 0); handler.onUserJoined({}, 7); });
  await act(async () => { handler.onUserOffline({}, 7, 0); await flush(); });
  expect(result.current.currentCall).not.toBeNull();
});

it('joins without ringing anyone and keeps the room open while you wait', async () => {
  const { result } = renderHook(useCall);
  await join(result, 'video');
  const uid = groupCallUid(mockWallet);
  expect(mockToken).toHaveBeenCalledWith(`group-call-${GROUP}`, 'publisher', uid, mockWallet);
  expect(engine.joinChannel).toHaveBeenCalledWith('token', `group-call-${GROUP}`, uid, expect.objectContaining({ publishCameraTrack: true }));
  expect(result.current.isCallActive).toBe(false);
  act(() => { handler.onJoinChannelSuccess({}, 0); });
  expect(result.current.isCallActive).toBe(true);
  expect(result.current.isRinging).toBe(false);
  expect(result.current.currentCall?.status).toBe('connected');
  expect(mockInsert).not.toHaveBeenCalled();
  expect(mockTrack).toHaveBeenLastCalledWith({ uid: groupCallUid(mockWallet), wallet: mockWallet, type: 'video', cam: true });
  await act(async () => { jest.advanceTimersByTime(120_000); await flush(); });
  expect(result.current.currentCall).not.toBeNull();
});

it('does not open media when the room token is refused', async () => {
  mockToken.mockRejectedValueOnce(new Error('Access denied'));
  const { result } = renderHook(useCall);
  await join(result, 'video');
  expect(mockCreate).not.toHaveBeenCalled();
  expect(result.current.currentCall).toBeNull();
});

it('releases the engine when a video room join fails', async () => {
  engine.joinChannel.mockReturnValueOnce(-1);
  const { result } = renderHook(useCall);
  await join(result, 'video');
  expect(engine.release).toHaveBeenCalledTimes(1);
  expect(mockTrack).not.toHaveBeenCalled();
  expect(result.current.currentCall).toBeNull();
});

it('joins a video room with the camera off when Android refuses the camera', async () => {
  const native = jest.requireMock('react-native') as Record<string, unknown>;
  const before = native.PermissionsAndroid; const os = Platform.OS;
  native.PermissionsAndroid = {
    PERMISSIONS: { RECORD_AUDIO: 'mic', CAMERA: 'camera' }, RESULTS: { GRANTED: 'granted' },
    requestMultiple: jest.fn(async () => ({ mic: 'granted', camera: 'denied' })),
  };
  Platform.OS = 'android';
  try {
    const { result } = renderHook(useCall);
    await join(result, 'video');
    expect(result.current.currentCall).not.toBeNull();
    expect(result.current.isCameraOff).toBe(true);
    expect(engine.startPreview).not.toHaveBeenCalled();
    expect(engine.joinChannel.mock.calls[0][3]).toMatchObject({ publishCameraTrack: false, publishMicrophoneTrack: true, autoSubscribeVideo: true });
    expect(mockToastInfo).toHaveBeenCalledTimes(1);
  } finally { native.PermissionsAndroid = before; Platform.OS = os; }
});

it('keeps a reconnecting room and releases it on terminal failure', async () => {
  const { result } = renderHook(useCall);
  await join(result, 'video');
  act(() => handler.onJoinChannelSuccess({}, 0));
  act(() => handler.onConnectionStateChanged({}, 4));
  expect(result.current.isReconnecting).toBe(true);
  act(() => handler.onConnectionStateChanged({}, 3));
  expect(result.current.isReconnecting).toBe(false);
  await act(async () => { handler.onConnectionStateChanged({}, 5); await flush(); });
  expect(engine.leaveChannel).toHaveBeenCalledTimes(1);
  expect(engine.release).toHaveBeenCalledTimes(1);
  expect(result.current.currentCall).toBeNull();
});

it('refuses a full room before any call screen opens', async () => {
  mockPresence = room(GROUP_CALL_MAX_PEOPLE, false);
  const { result } = renderHook(useCall);
  await join(result, 'audio');
  expect(result.current.currentCall).toBeNull();
  expect(engine.joinChannel).not.toHaveBeenCalled();
  expect(mockToastWarning).toHaveBeenCalledTimes(1);
});

it('joins without capture until a camera slot opens and the member taps Camera', async () => {
  mockPresence = room(GROUP_CALL_MAX_CAMERAS, true);
  engine.startPreview.mockImplementation(() => { throw new Error('Camera unavailable'); });
  const { result } = renderHook(useCall);
  await join(result, 'video');
  expect(result.current.isCameraOff).toBe(true);
  expect(engine.startPreview).not.toHaveBeenCalled();
  expect(engine.enableLocalVideo).not.toHaveBeenCalledWith(true);
  expect(engine.joinChannel.mock.calls[0][3]).toMatchObject({ publishCameraTrack: false, autoSubscribeVideo: true });
  act(() => handler.onJoinChannelSuccess({}, 0));
  expect(result.current.isCallActive).toBe(true);
  expect(result.current.groupCamerasFull).toBe(true);
  expect(mockTrack).toHaveBeenLastCalledWith({ uid: groupCallUid(mockWallet), wallet: mockWallet, type: 'video', cam: false });
  act(() => { result.current.toggleCamera(); });
  expect(result.current.isCameraOff).toBe(true);
  // Once on joining, once for the refused tap.
  expect(mockToastInfo).toHaveBeenCalledTimes(2);

  mockPresence = {};
  act(() => mockSync());
  expect(engine.startPreview).not.toHaveBeenCalled();
  engine.startPreview.mockReturnValue(0);
  engine.updateChannelMediaOptions.mockReturnValueOnce(-1);
  await act(async () => { await result.current.toggleCamera(); });
  expect(engine.enableLocalVideo).toHaveBeenLastCalledWith(false);
  expect(result.current.isCallActive).toBe(true);
  expect(result.current.isCameraOff).toBe(true);
  expect(mockTrack).toHaveBeenLastCalledWith(expect.objectContaining({ cam: false }));
  await act(async () => { await result.current.toggleCamera(); });
  expect(engine.updateChannelMediaOptions).toHaveBeenCalledWith(expect.objectContaining({ publishCameraTrack: true }));
  expect(result.current.isCameraOff).toBe(false);
  expect(mockTrack).toHaveBeenLastCalledWith(expect.objectContaining({ cam: true }));
});
