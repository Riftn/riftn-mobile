import { startCallRingtone, stopCallRingtone } from '../../libs/call-ringtone';
import { act, cleanup, renderHook } from '@testing-library/react-native';

jest.mock('../../libs/errorReporter', () => ({ reportError: jest.fn() }));
jest.mock('react-native-css-interop', () => ({ createInteropElement: require('react').createElement }));
const mockInsert = jest.fn(); const mockToken = jest.fn(); const mockUpdate = jest.fn();
const mockCreate = jest.fn();
const mockWalletSession = jest.fn(); const mockPush = jest.fn();
const mockCheck = jest.fn(); const mockCallPing = jest.fn(); const mockSubscription = jest.fn();
let mockWallet = 'alice';
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { walletAddress: mockWallet } }) }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../libs/call-ringback', () => ({ ringbackUri: jest.fn(async () => "file://ring.wav"), playRingback: jest.fn(() => () => undefined) }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn(), error: jest.fn() }) }));
jest.mock('../../libs/api.client', () => ({ apiClient: { post: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('../../libs/wallet-session', () => ({ ensureWalletSession: (...args: unknown[]) => mockWalletSession(...args) }));
jest.mock('expo-audio', () => ({ setAudioModeAsync: jest.fn(async () => undefined) }));
jest.mock('../../libs/audioFocus', () => ({ revokeAudioFocus: jest.fn() }));
jest.mock('../../libs/feedVideoFocus', () => ({ revokeAllFeedVideo: jest.fn() }));
jest.mock('../../libs/call-ringtone', () => ({ startCallRingtone: jest.fn(), stopCallRingtone: jest.fn() }));
jest.mock('../../services/supabase', () => ({
  walletScopedClient: () => jest.requireMock('../../services/supabase').supabase,
  fetchAgoraToken: (...args: unknown[]) => mockToken(...args),
  supabase: {
    from: () => ({
      insert: () => ({ select: () => ({ single: () => mockInsert() }) }),
      update: (data: unknown) => ({ eq: (field: string, id: string) => Object.assign(mockUpdate(data, field, id), {
        eq: (column: string, status: string) => ({
          select: () => ({ maybeSingle: () => mockUpdate(data, field, id, column, status) }),
        }),
      }) }),
      select: () => { const q = { eq: () => q, order: () => q, limit: () => q, single: () => mockCheck(), maybeSingle: () => mockCheck() }; return q; },
    }),
    channel: () => { const c = {
      on: (_type: string, _filter: unknown, handler: (...args: any[]) => any) => { mockCallPing.mockImplementation(handler); return c; },
      subscribe: (handler: (...args: any[]) => any) => { mockSubscription.mockImplementation(handler); return c; },
    }; return c; },
    removeChannel: jest.fn(),
  },
}));
jest.mock('react-native-agora', () => ({
  __esModule: true, default: () => mockCreate(),
  FeatureType: { VideoVirtualBackground: 1 },
  BackgroundSourceType: { BackgroundBlur: 3, BackgroundColor: 1 },
  BackgroundBlurDegree: { BlurDegreeHigh: 3 },
  SegModelType: { SegModelAi: 1 },
  VideoSourceType: { VideoSourceRemote: 9, VideoSourceCamera: 0, VideoSourceCameraPrimary: 0 },
  LocalVideoStreamState: { LocalVideoStreamStateStopped: 0, LocalVideoStreamStateCapturing: 1, LocalVideoStreamStateEncoding: 2, LocalVideoStreamStateFailed: 3 },
  LocalVideoStreamReason: { LocalVideoStreamReasonDeviceNoPermission: 2, LocalVideoStreamReasonScreenCaptureNoPermission: 22 },
  VideoContentHint: { ContentHintDetails: 2 },
  RenderModeType: { RenderModeFit: 1, RenderModeHidden: 2 },
  ChannelProfileType: { ChannelProfileCommunication: 0 }, ClientRoleType: { ClientRoleBroadcaster: 1 },
}));
jest.mock('../../modules/media-bridge', () => ({
  callScreenShareSupported: jest.fn(() => false), prepareCallScreenShare: jest.fn(() => true),
  clearCallScreenShare: jest.fn(), showBroadcastPicker: jest.fn(async () => true),
}));
import * as backgrounds from '../../libs/callBackground';
import { useCall } from '../../hooks/useCall';
import { visualActivity } from '../../libs/visualActivity';
import { AppState } from 'react-native';
import { setAudioModeAsync } from 'expo-audio';

const session = { id: 'call-1', caller_address: 'alice', recipient_address: 'bob', status: 'ringing', call_type: 'audio', created_at: new Date().toISOString() };
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
let handler: {
  onAudioRoutingChanged: (route: number) => void;
  onJoinChannelSuccess: (connection: object, elapsed: number) => void;
  onUserJoined: (...args: unknown[]) => void;
  onUserOffline: (...args: unknown[]) => void;
  onConnectionStateChanged: (connection: object, state: number) => void;
  onLocalVideoStateChanged: (source: number, state: number, reason?: number) => void;
  onFirstLocalVideoFrame: (source: number) => void;
};
let engine: Record<string, jest.Mock>;
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks();
  mockWallet = 'alice'; mockCheck.mockResolvedValue({ data: null });
  mockWalletSession.mockResolvedValue({token:'signed-caller-session'}); mockPush.mockResolvedValue({success:true});
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
  engine = Object.fromEntries(['initialize', 'registerEventHandler', 'unregisterEventHandler', 'setChannelProfile', 'setClientRole', 'enableAudio', 'enableLocalAudio', 'muteLocalAudioStream', 'updateChannelMediaOptions', 'setDefaultAudioRouteToSpeakerphone', 'setEnableSpeakerphone', 'enableVideo', 'enableLocalVideo', 'startPreview', 'stopPreview', 'muteLocalVideoStream', 'joinChannel', 'leaveChannel', 'release', 'switchCamera'].map(name => [name, jest.fn(() => 0)]));
  engine.registerEventHandler.mockImplementation(h => { handler = h; });
  mockCreate.mockReturnValue(engine);
  mockInsert.mockResolvedValue({ data: session, error: null });
  mockToken.mockResolvedValue({ appId: 'token-app', token: 'token', uid: 1 }); mockUpdate.mockResolvedValue({ error: null });
});
afterEach(() => { cleanup(); visualActivity.setCall(false, false); jest.clearAllTimers(); jest.useRealTimers(); });

it('restores a saved background before publishing the camera in a voice call', async () => {
  const saved = jest.spyOn(backgrounds, 'loadCallBackground').mockReturnValue('blur');
  engine.isFeatureAvailableOnDevice = jest.fn(() => true);
  engine.enableVirtualBackground = jest.fn(() => 0);
  try {
    const { result } = renderHook(useCall);
    await act(async () => { await result.current.startCall('bob'); });
    expect(engine.enableVirtualBackground).not.toHaveBeenCalled();
    await act(async () => { await result.current.toggleCamera(); });
    expect(engine.updateChannelMediaOptions).toHaveBeenCalledWith(expect.objectContaining({ publishCameraTrack: true }));
    expect(engine.enableVirtualBackground).toHaveBeenCalledWith(true, { background_source_type: 3, blur_degree: 3 }, { modelType: 1 });
    expect(engine.enableVirtualBackground.mock.invocationCallOrder[0]).toBeLessThan(engine.updateChannelMediaOptions.mock.invocationCallOrder.at(-1)!);
  } finally {
    saved.mockRestore();
  }
});

describe('iOS call presets', () => {
  beforeEach(() => {
    jest.spyOn(backgrounds, 'loadCallBackground').mockReturnValue('none');
    jest.spyOn(backgrounds, 'saveCallBackground').mockImplementation(() => {});
    engine.isFeatureAvailableOnDevice = jest.fn(() => true);
    engine.enableVirtualBackground = jest.fn(() => 0);
  });
  afterEach(() => { jest.restoreAllMocks(); });

  async function startVideo() {
    mockInsert.mockResolvedValue({ data: { ...session, call_type: 'video' }, error: null });
    const { result } = renderHook(useCall);
    await act(async () => { void result.current.startCall('bob', 'video'); await jest.advanceTimersByTimeAsync(0); });
    return result;
  }

  it('waits for preview and retries the latest preset once when the primary camera starts', async () => {
    const result = await startVideo();
    act(() => { result.current.setCallBackground('night'); });
    expect(engine.enableVirtualBackground).not.toHaveBeenCalled();
    engine.enableVirtualBackground.mockReturnValueOnce(-3).mockReturnValueOnce(-3);
    await act(async () => { await jest.advanceTimersByTimeAsync(300); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledWith(true, { background_source_type: 1, color: 0x141830 }, { modelType: 1 });
    expect(result.current.callBackgroundSupported).toBe(true);
    act(() => { result.current.setCallBackground('ocean'); });
    expect(result.current.callBackground).toBe('ocean');
    act(() => { handler.onLocalVideoStateChanged(2, 1); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(2);
    act(() => { handler.onLocalVideoStateChanged(0, 1); handler.onFirstLocalVideoFrame(0); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(3);
    expect(engine.enableVirtualBackground).toHaveBeenLastCalledWith(true, { background_source_type: 1, color: 0x0e5a78 }, { modelType: 1 });
    expect(backgrounds.saveCallBackground).not.toHaveBeenCalledWith('none');
  });

  it('cancels a pending preset when switched off and ignores a late frame after hangup', async () => {
    const result = await startVideo();
    await act(async () => { await jest.advanceTimersByTimeAsync(300); });
    engine.enableVirtualBackground.mockReturnValueOnce(-3);
    act(() => { result.current.setCallBackground('forest'); });
    expect(result.current.callBackgroundSupported).toBe(true);
    act(() => { result.current.setCallBackground('none'); handler.onFirstLocalVideoFrame(0); });
    expect(engine.enableVirtualBackground).toHaveBeenLastCalledWith(false, {}, {});
    await act(async () => { await result.current.endCall(); });
    act(() => { handler.onFirstLocalVideoFrame(0); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(2);
  });

  it('restores a saved scene on the first frame and reapplies it after restarting the camera', async () => {
    jest.mocked(backgrounds.loadCallBackground).mockReturnValue('sunset');
    engine.enableVirtualBackground.mockReturnValueOnce(-3);
    const result = await startVideo();
    await act(async () => { await jest.advanceTimersByTimeAsync(300); });
    act(() => { handler.onFirstLocalVideoFrame(0); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(2);
    expect(engine.enableVirtualBackground).toHaveBeenLastCalledWith(true, { background_source_type: 1, color: 0xc8584f }, { modelType: 1 });
    await act(async () => { await result.current.toggleCamera(); });
    act(() => { result.current.setCallBackground('forest'); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(2);
    await act(async () => { await result.current.toggleCamera(); });
    expect(engine.enableVirtualBackground).toHaveBeenLastCalledWith(true, { background_source_type: 1, color: 0x2f6b45 }, { modelType: 1 });
  });

  it('keeps the picker available after a failed retry on a supported phone', async () => {
    jest.mocked(backgrounds.loadCallBackground).mockReturnValue('night');
    engine.enableVirtualBackground.mockReturnValueOnce(-3).mockReturnValueOnce(-3);
    const result = await startVideo();
    await act(async () => { await jest.advanceTimersByTimeAsync(300); });
    act(() => { handler.onLocalVideoStateChanged(0, 1); handler.onFirstLocalVideoFrame(0); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(2);
    expect(result.current.callBackgroundSupported).toBe(true);
    act(() => { result.current.setCallBackground('ocean'); });
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(3);
    expect(result.current.callBackground).toBe('ocean');
    engine.enableVirtualBackground.mockReturnValueOnce(-3);
    act(() => { result.current.setCallBackground('night'); });
    expect(result.current.callBackground).toBe('ocean');
    expect(backgrounds.saveCallBackground).toHaveBeenLastCalledWith('ocean');
  });

  it.each([false, true])('keeps unsupported devices disabled when the feature probe returns %s', async supported => {
    jest.mocked(backgrounds.loadCallBackground).mockReturnValue('sunset');
    engine.isFeatureAvailableOnDevice.mockReturnValue(supported);
    engine.enableVirtualBackground.mockReturnValue(-4);
    const result = await startVideo();
    await act(async () => { await jest.advanceTimersByTimeAsync(300); });
    act(() => { handler.onLocalVideoStateChanged(0, 1); handler.onFirstLocalVideoFrame(0); });
    expect(result.current.callBackgroundSupported).toBe(false);
    expect(engine.enableVirtualBackground).toHaveBeenCalledTimes(supported ? 1 : 0);
  });
});

it('attaches the caller credential to push delivery', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  expect(engine.initialize).toHaveBeenCalledWith({ appId: 'token-app' });
  expect(mockToken).toHaveBeenCalledWith('dm-call-call-1', 'publisher', 0, 'alice');
  expect(mockWalletSession).toHaveBeenCalledWith('alice', { preferCached: true });
  expect(mockPush).toHaveBeenCalledWith('/push/call-ring', {sessionId:session.id, walletSession:'signed-caller-session'}, {isAuthRequired:true});
});

it('does not send an unsigned push or block audio when the session is unavailable', async () => {
  mockWalletSession.mockResolvedValue(null);
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  expect(mockPush).not.toHaveBeenCalled();
  expect(engine.joinChannel).toHaveBeenCalled();
});

it.each([true, false])('keeps the requested speaker setting %s through an iOS session reset', async wanted => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  expect(result.current.isSpeakerOn).toBe(false);
  if (!wanted) await act(async () => { result.current.toggleSpeaker(); });
  const mode = deferred<void>();
  jest.mocked(setAudioModeAsync).mockReturnValueOnce(mode.promise);
  engine.isSpeakerphoneEnabled = jest.fn(() => !wanted);
  engine.setEnableSpeakerphone.mockClear();
  act(() => {
    result.current.toggleSpeaker();
    // iOS reports the old route before the recording session has settled.
    handler.onAudioRoutingChanged(wanted ? 1 : 3);
  });
  expect(engine.setEnableSpeakerphone).not.toHaveBeenCalled();
  await act(async () => { mode.resolve(); });
  expect(engine.setEnableSpeakerphone).toHaveBeenCalledWith(wanted);
  expect(result.current.isSpeakerOn).toBe(wanted);
  // A real system route change after the switch still updates the button.
  act(() => handler.onAudioRoutingChanged(wanted ? 1 : 3));
  expect(result.current.isSpeakerOn).toBe(!wanted);
});

it.each([0, 2, 5, 10])('lets headset route %i take over during a speaker switch', async route => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  const mode = deferred<void>();
  jest.mocked(setAudioModeAsync).mockReturnValueOnce(mode.promise);
  engine.setEnableSpeakerphone.mockClear();
  act(() => { result.current.toggleSpeaker(); handler.onAudioRoutingChanged(route); });
  await act(async () => { mode.resolve(); });
  expect(engine.setEnableSpeakerphone).not.toHaveBeenCalled();
  expect(result.current.isSpeakerOn).toBe(false);
});

it.each([
  [0, 1], [2, -1], [2, 1], [2, 3], [2, 4], [5, 1], [5, -1], [10, 4],
])('respects headset route %i and unlocks the button on route %i', async (accessory, route) => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  act(() => handler.onAudioRoutingChanged(accessory));
  engine.setEnableSpeakerphone.mockClear();
  engine.setDefaultAudioRouteToSpeakerphone.mockClear();
  act(() => handler.onJoinChannelSuccess({}, 0));
  await act(async () => { result.current.toggleSpeaker(); });
  expect(engine.setEnableSpeakerphone).not.toHaveBeenCalled();
  expect(engine.setDefaultAudioRouteToSpeakerphone).not.toHaveBeenCalled();
  expect(result.current.isSpeakerOn).toBe(false);
  const loud = route === 3 || route === 4;
  engine.isSpeakerphoneEnabled = jest.fn(() => loud);
  act(() => handler.onAudioRoutingChanged(route));
  expect(result.current.isSpeakerOn).toBe(loud);
  await act(async () => { result.current.toggleSpeaker(); });
  expect(engine.setEnableSpeakerphone.mock.calls).toEqual([[!loud]]);
});

it('keeps an earpiece tap when the old iOS loudspeaker event repeats during restore', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  act(() => handler.onAudioRoutingChanged(4));
  engine.setEnableSpeakerphone.mockClear();
  await act(async () => {
    result.current.toggleSpeaker();
    handler.onAudioRoutingChanged(4);
  });
  expect(engine.setEnableSpeakerphone.mock.calls).toEqual([[false]]);
  expect(result.current.isSpeakerOn).toBe(false);
});

it('forgets the iOS loudspeaker after disconnecting to the default earpiece', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  engine.isSpeakerphoneEnabled = jest.fn(() => false);
  act(() => handler.onAudioRoutingChanged(4));
  expect(result.current.isSpeakerOn).toBe(true);
  act(() => handler.onAudioRoutingChanged(-1));
  expect(result.current.isSpeakerOn).toBe(false);
  await act(async () => { result.current.toggleSpeaker(); });
  expect(engine.setEnableSpeakerphone).toHaveBeenLastCalledWith(true);
});

it('shows the actual earpiece route when the SDK refuses a speaker switch', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  engine.isSpeakerphoneEnabled = jest.fn(() => false);
  engine.setEnableSpeakerphone.mockReturnValueOnce(-1);
  await act(async () => { result.current.toggleSpeaker(); });
  expect(result.current.isSpeakerOn).toBe(false);
  expect(engine.setDefaultAudioRouteToSpeakerphone).toHaveBeenLastCalledWith(false);
  await act(async () => { result.current.toggleSpeaker(); });
  expect(engine.setEnableSpeakerphone).toHaveBeenLastCalledWith(true);
  expect(result.current.isSpeakerOn).toBe(true);
});

it('only applies the latest speaker tap when session restores overlap', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  const first = deferred<void>();
  const last = deferred<void>();
  jest.mocked(setAudioModeAsync).mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
  engine.setEnableSpeakerphone.mockClear();
  act(() => { result.current.toggleSpeaker(); result.current.toggleSpeaker(); });
  await act(async () => { first.resolve(); });
  expect(engine.setEnableSpeakerphone).not.toHaveBeenCalled();
  await act(async () => { last.resolve(); });
  expect(engine.setEnableSpeakerphone.mock.calls).toEqual([[false]]);
  expect(result.current.isSpeakerOn).toBe(false);
});

it('does not apply a pending speaker tap after hangup', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  const mode = deferred<void>();
  jest.mocked(setAudioModeAsync).mockReturnValueOnce(mode.promise);
  act(() => result.current.toggleSpeaker());
  await act(async () => { await result.current.endCall(); });
  engine.setEnableSpeakerphone.mockClear();
  await act(async () => { mode.resolve(); });
  expect(engine.setEnableSpeakerphone).not.toHaveBeenCalled();
});

it('keeps the speaker button on the current route when earlier events arrive late', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  engine.isSpeakerphoneEnabled = jest.fn(() => true);
  act(() => { result.current.toggleSpeaker(); });
  expect(result.current.isSpeakerOn).toBe(true);
  act(() => { handler.onAudioRoutingChanged(1); });
  expect(result.current.isSpeakerOn).toBe(true);

  engine.isSpeakerphoneEnabled.mockReturnValue(false);
  await act(async () => { result.current.toggleSpeaker(); });
  expect(engine.setEnableSpeakerphone).toHaveBeenLastCalledWith(false);
  act(() => { handler.onAudioRoutingChanged(3); });
  expect(result.current.isSpeakerOn).toBe(false);

  engine.isSpeakerphoneEnabled.mockReturnValue(true);
  act(() => { handler.onAudioRoutingChanged(3); });
  expect(result.current.isSpeakerOn).toBe(true);
  engine.isSpeakerphoneEnabled.mockReturnValue(false);
  act(() => { handler.onAudioRoutingChanged(5); });
  expect(result.current.isSpeakerOn).toBe(false);
});

it('applies incoming audio choices on answer and resets them for a new call', async () => {
  mockCheck.mockResolvedValueOnce({ data: {
    ...session, caller_address: 'bob', recipient_address: 'alice', created_at: new Date().toISOString(),
  } });
  const { result } = renderHook(useCall);
  await act(async () => { await Promise.resolve(); });
  expect(result.current.isIncoming).toBe(true);
  expect(startCallRingtone).toHaveBeenCalledTimes(1);
  expect(startCallRingtone).toHaveBeenCalledWith(session.id, false);
  expect(jest.mocked(startCallRingtone).mock.invocationCallOrder[0]).toBeLessThan(mockUpdate.mock.invocationCallOrder[0]);
  act(() => { result.current.toggleMute(); result.current.toggleSpeaker(); });
  expect(result.current.isMuted).toBe(true);
  expect(result.current.isSpeakerOn).toBe(true);
  expect(mockCreate).not.toHaveBeenCalled();

  mockUpdate.mockResolvedValue({ data: { id: session.id }, error: null });
  await act(async () => { await result.current.acceptCall(); });
  expect(stopCallRingtone).toHaveBeenCalledTimes(1);
  expect(engine.joinChannel.mock.calls[0][3]).toMatchObject({ publishMicrophoneTrack: false });
  expect(engine.setDefaultAudioRouteToSpeakerphone).toHaveBeenCalledWith(true);
  act(() => { result.current.toggleMute(); });
  expect(engine.updateChannelMediaOptions).toHaveBeenCalledWith({ publishMicrophoneTrack: true });

  await act(async () => { await result.current.endCall(); });
  await act(async () => { await result.current.startCall('bob'); });
  expect(result.current.isMuted).toBe(false);
  expect(result.current.isSpeakerOn).toBe(false);
  expect(engine.joinChannel.mock.calls[1][3]).toMatchObject({ publishMicrophoneTrack: true });
});

it('shares startup, subscription and fallback checks and recovers a ring arriving during the query', async () => {
  const initial = deferred<{ data: null }>();
  mockCheck.mockReturnValueOnce(initial.promise).mockImplementationOnce(async () => ({ data: {
    ...session, caller_address: 'bob', recipient_address: 'alice', created_at: new Date().toISOString(),
  } }));
  const { result } = renderHook(useCall);
  act(() => { mockSubscription('SUBSCRIBED'); jest.advanceTimersByTime(60_000); });
  expect(mockCheck).toHaveBeenCalledTimes(1);
  act(() => { mockCallPing({ payload: { id: 'call-1', status: 'ringing' } }); });
  await act(async () => { initial.resolve({ data: null }); for (let i = 0; i < 5; i++) await Promise.resolve(); });
  expect(mockCheck).toHaveBeenCalledTimes(2);
  expect(result.current.isIncoming).toBe(true);
});

it('skips background query triggers', async () => {
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'background' });
  renderHook(useCall);
  await act(async () => { mockSubscription('SUBSCRIBED'); mockCallPing({ payload: { status: 'ringing' } }); jest.advanceTimersByTime(60_000); });
  expect(mockCheck).not.toHaveBeenCalled();
});

it('ignores a previous wallet query without blocking the new wallet', async () => {
  const alice = deferred<{ data: typeof session }>(); const bob = deferred<{ data: typeof session }>();
  mockCheck.mockReturnValueOnce(alice.promise).mockReturnValueOnce(bob.promise);
  const { result, rerender } = renderHook(useCall);
  mockWallet = 'bob'; rerender({});
  expect(mockCheck).toHaveBeenCalledTimes(2);
  await act(async () => { alice.resolve({ data: { ...session, recipient_address: 'alice', created_at: new Date().toISOString() } }); });
  expect(result.current.currentCall).toBeNull();
  await act(async () => { bob.resolve({ data: { ...session, recipient_address: 'bob', created_at: new Date().toISOString() } }); });
  expect(result.current.isIncoming).toBe(true);
});

it('releases the camera, microphone and engine when the peer leaves, even if one teardown step throws', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  act(() => { handler.onUserJoined({}, 42); });
  engine.stopPreview.mockImplementation(() => { throw new Error('preview already stopped'); });
  await act(async () => { handler.onUserOffline(); await Promise.resolve(); });
  expect(result.current.currentCall).toBeNull(); expect(result.current.remoteUid).toBeNull();
  expect(engine.enableLocalVideo).toHaveBeenCalledWith(false);
  expect(engine.enableLocalAudio).toHaveBeenCalledWith(false);
  expect(engine.leaveChannel).toHaveBeenCalledTimes(1);
  expect(engine.release).toHaveBeenCalledTimes(1);
  expect(mockUpdate).toHaveBeenCalledWith({ status: 'ended' }, 'id', session.id);
});

it('does not create an engine after credentials resolve for an ended call', async () => {
  const token = deferred<{ token: string; uid: number }>(); mockToken.mockReturnValue(token.promise);
  const { result } = renderHook(useCall);
  let starting!: Promise<void>;
  await act(async () => { starting = result.current.startCall('bob'); await Promise.resolve(); });
  await act(async () => { await result.current.endCall(); });
  await act(async () => { token.resolve({ token: 'late', uid: 1 }); await starting; });
  expect(mockCreate).not.toHaveBeenCalled(); expect(result.current.currentCall).toBeNull();
});

it('releases a failed join instead of leaving the call screen connecting', async () => {
  engine.joinChannel.mockReturnValue(-1);
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  expect(result.current.isConnecting).toBe(false);
  expect(result.current.currentCall).toBeNull();
  expect(engine.release).toHaveBeenCalledTimes(1);
  expect(mockUpdate).toHaveBeenCalledWith({ status: 'ended' }, 'id', session.id);
});

it('never starts a delayed camera preview after hangup', async () => {
  mockInsert.mockResolvedValue({ data: { ...session, call_type: 'video' }, error: null });
  const { result } = renderHook(useCall);
  let starting!: Promise<void>;
  await act(async () => { starting = result.current.startCall('bob', 'video'); for (let i = 0; i < 5; i++) await Promise.resolve(); });
  expect(mockCreate).toHaveBeenCalledTimes(1);
  await act(async () => { await result.current.endCall(); });
  await act(async () => { jest.advanceTimersByTime(300); await starting; });
  expect(engine.startPreview).not.toHaveBeenCalled();
  expect(engine.joinChannel).not.toHaveBeenCalled();
  expect(engine.release).toHaveBeenCalledTimes(1);
});

it('keeps the call provider still while the duration advances', async () => {
  let renders = 0;
  const { result } = renderHook(() => { renders++; return useCall(); });
  await act(async () => { await result.current.startCall('bob'); });
  act(() => { handler.onUserJoined({}, 42); });
  const startedAt = result.current.callStartedAt;
  await act(async () => { jest.advanceTimersByTime(1000); });
  const settledRenders = renders;
  await act(async () => { jest.advanceTimersByTime(10_000); });
  expect(renders).toBe(settledRenders);
  expect(result.current.callStartedAt).toBe(startedAt);
  expect(result.current.isCallActive).toBe(true);
});

async function renderIncomingDirectCall() {
  const incoming = { ...session, caller_address: 'bob', recipient_address: 'alice', created_at: new Date().toISOString() };
  mockCheck.mockResolvedValueOnce({ data: incoming });
  const view = renderHook(useCall);
  await act(async () => { await Promise.resolve(); });
  expect(view.result.current.isIncoming).toBe(true);
  return view;
}

it('does not join or end a ring that is already closed or answered elsewhere', async () => {
  const { result } = await renderIncomingDirectCall();
  mockUpdate.mockResolvedValue({ data: null, error: null });
  await act(async () => { await result.current.acceptCall(); });
  expect(mockUpdate).toHaveBeenCalledWith({ status: 'connected' }, 'id', session.id, 'status', 'ringing');
  expect(mockUpdate).not.toHaveBeenCalledWith({ status: 'ended' }, 'id', session.id);
  expect(engine.joinChannel).not.toHaveBeenCalled();
  expect(result.current.currentCall).toBeNull();
});

it('cleans up an answered direct call when the peer never joins', async () => {
  const { result } = await renderIncomingDirectCall();
  mockUpdate.mockResolvedValue({ data: { id: session.id }, error: null });
  await act(async () => { await result.current.acceptCall(); });
  expect(result.current.isConnecting).toBe(true);
  await act(async () => { jest.advanceTimersByTime(30_000); await Promise.resolve(); });
  expect(result.current.currentCall).toBeNull();
  expect(engine.release).toHaveBeenCalled();
});

async function advance(ms: number) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
}

it('lets a late answer finish joining after the ringing deadline', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  expect(result.current.peerReached).toBe(false);
  mockCheck.mockResolvedValue({ data: { status: 'ringing', signaling_data: { delivered_at: 'received' } } });
  await advance(37_500);
  expect(result.current.peerReached).toBe(true);
  mockCheck.mockResolvedValue({ data: { status: 'connected' } });
  await advance(1500);
  await advance(2000);
  expect(result.current.currentCall?.status).toBe('connected');
  expect(result.current.isCallActive).toBe(false);
  act(() => { handler.onUserJoined({}, 42); });
  await advance(30_000);
  expect(result.current.isCallActive).toBe(true);
});

it('keeps an answer received between the last poll and the ringing deadline', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  await advance(39_500);
  mockCheck.mockResolvedValue({ data: { status: 'connected' } });
  await advance(500);
  expect(result.current.currentCall?.status).toBe('connected');
  act(() => { handler.onUserJoined({}, 42); });
  await advance(30_000);
  expect(result.current.isCallActive).toBe(true);
});

it('checks for an answer when local setup consumes the whole ring window', async () => {
  const token = deferred<{ appId: string; token: string; uid: number }>();
  mockToken.mockReturnValueOnce(token.promise);
  const { result } = renderHook(useCall);
  let starting!: Promise<void>;
  await act(async () => { starting = result.current.startCall('bob'); });
  await advance(40_000);
  mockCheck.mockResolvedValue({ data: { status: 'connected' } });
  await act(async () => { token.resolve({ appId: 'app', token: 'token', uid: 1 }); await starting; });
  await advance(1);
  expect(result.current.currentCall?.status).toBe('connected');
});

it('ignores a stale deadline response once the peer has joined', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  await advance(39_500);
  const last = deferred<{ data: { status: string } }>();
  mockCheck.mockReturnValue(last.promise);
  await advance(500);
  act(() => { handler.onUserJoined({}, 42); });
  await act(async () => { last.resolve({ data: { status: 'ended' } }); });
  await advance(1500);
  expect(result.current.isCallActive).toBe(true);
});

it('bounds the final status check and ignores its result after timeout', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  await advance(39_500);
  const last = deferred<{ data: { status: string } }>();
  mockCheck.mockReturnValue(last.promise);
  await advance(500);
  expect(result.current.currentCall?.status).toBe('ringing');
  await advance(1500);
  expect(result.current.callSummary?.outcome).toBe('no_answer');
  await act(async () => { last.resolve({ data: { status: 'connected' } }); });
  expect(result.current.currentCall).toBeNull();
});

it('bounds media setup even when every poll returns connected', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  mockCheck.mockResolvedValue({ data: { status: 'connected' } });
  await advance(1500);
  await advance(29_999);
  expect(result.current.currentCall).toBeTruthy();
  await advance(1);
  expect(result.current.currentCall).toBeNull();
});

it('catches a missed hangup during media setup', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  mockCheck.mockResolvedValue({ data: { status: 'connected' } });
  await advance(1500);
  mockCheck.mockResolvedValue({ data: { status: 'ended' } });
  await advance(1500);
  expect(result.current.currentCall).toBeNull();
});

it('still times out an unanswered call at the ringing deadline', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  await advance(39_999);
  expect(result.current.currentCall?.status).toBe('ringing');
  await advance(1);
  expect(result.current.callSummary?.outcome).toBe('no_answer');
});

it('still treats a remote end before acceptance as a decline', async () => {
  const { result } = renderHook(useCall);
  await act(async () => { await result.current.startCall('bob'); });
  mockCheck.mockResolvedValue({ data: { status: 'ended' } });
  await advance(1500);
  expect(result.current.currentCall).toBeNull();
  expect(result.current.callSummary?.outcome).toBe('declined');
});

it('waits for both sides to recover before clearing a call interruption', async () => {
  const { result } = renderHook(() => useCall());
  await act(async () => { await result.current.startCall('bob'); });
  act(() => { handler.onUserJoined({}, 42); });
  const startedAt = result.current.callStartedAt;
  act(() => { handler.onUserOffline({}, 42, 1); });
  expect(result.current.isReconnecting).toBe(true);
  act(() => { handler.onConnectionStateChanged({}, 3); });
  expect(result.current.isReconnecting).toBe(true);
  act(() => { handler.onConnectionStateChanged({}, 4); });
  act(() => { handler.onUserJoined({}, 42); });
  expect(result.current.isReconnecting).toBe(true);
  act(() => { handler.onConnectionStateChanged({}, 3); });
  expect(result.current.isReconnecting).toBe(false);
  expect(result.current.callStartedAt).toBe(startedAt);
});

describe('sharing the phone screen into a call', () => {
  const bridge = jest.requireMock('../../modules/media-bridge');
  const share = async () => {
    engine.startScreenCapture = jest.fn(() => 0); engine.stopScreenCapture = jest.fn(() => 0);
    engine.joinChannelEx = jest.fn(() => 0); engine.leaveChannelEx = jest.fn(() => 0);
    engine.updateChannelMediaOptionsEx = jest.fn(() => 0);
    bridge.callScreenShareSupported.mockReturnValue(true);
    const { result } = renderHook(useCall);
    await act(async () => { await result.current.startCall('bob'); });
    act(() => { handler.onUserJoined({}, 42); });
    await act(async () => { await result.current.toggleScreenShare(); });
    return result;
  };

  it('enters the room only once the phone is really capturing, and stops without leaving it', async () => {
    const result = await share();
    expect(engine.startScreenCapture).toHaveBeenCalledWith(expect.objectContaining({ captureVideo: true, captureAudio: false }));
    expect(engine.joinChannelEx).not.toHaveBeenCalled();
    act(() => { handler.onLocalVideoStateChanged(2, 1, 0); });
    expect(engine.joinChannelEx).toHaveBeenCalledWith('token', expect.objectContaining({ channelId: 'dm-call-call-1' }),
      expect.objectContaining({ publishScreenCaptureVideo: true, publishMicrophoneTrack: false, autoSubscribeAudio: false }));
    expect(result.current.isSharingScreen).toBe(true);

    await act(async () => { await result.current.toggleScreenShare(); });
    expect(engine.stopScreenCapture).toHaveBeenCalled();
    expect(result.current.isSharingScreen).toBe(false);
    expect(engine.leaveChannelEx).not.toHaveBeenCalled();
    expect(result.current.isCallActive).toBe(true);
    await act(async () => { await result.current.endCall(); });
    expect(engine.leaveChannelEx).toHaveBeenCalledTimes(1);
  });

  it('never mistakes the screen for the call: its lost connection does not hang up', async () => {
    const result = await share();
    act(() => { handler.onLocalVideoStateChanged(2, 1, 0); });
    const localUid = engine.joinChannelEx.mock.calls[0][1].localUid;
    await act(async () => { handler.onConnectionStateChanged({ localUid }, 5); handler.onUserOffline({ localUid }, 42, 0); });
    expect(result.current.isCallActive).toBe(true);
    expect(result.current.isSharingScreen).toBe(true);
  });

  it('says nothing when you change your mind in the system dialog', async () => {
    const result = await share();
    act(() => { handler.onLocalVideoStateChanged(2, 3, 22); });
    expect(result.current.isSharingScreen).toBe(false);
    expect(jest.requireMock('../../libs/toast').toastError).not.toHaveBeenCalled();
    expect(engine.joinChannelEx).not.toHaveBeenCalled();
  });
});
