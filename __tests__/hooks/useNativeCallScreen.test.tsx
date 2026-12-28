import { Platform } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';

let mockListener: ((e: any) => void) | null = null;
const mockPending: any[] = [];
const mockCompleteMute = jest.fn();
const mockEmit = jest.fn();
jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  Platform: { OS: 'android' },
  DeviceEventEmitter: { emit: (...args: unknown[]) => mockEmit(...args) },
}));
const mockEnd = jest.fn();
const mockUnlock = jest.fn();
const mockEar = jest.fn();

jest.mock('../../modules/call-screen', () => ({
  completeNativeMute: (id: string, applied: boolean) => mockCompleteMute(id, applied),
  callScreenSupported: () => true,
  setSystemRingtone: () => true,
  systemRingtoneSupported: () => true,
  addCallScreenListener: (fn: (e: any) => void) => { mockListener = fn; return () => { mockListener = null; }; },
  takePendingCallActions: () => Promise.resolve(mockPending.splice(0)),
  endNativeCall: (id: string) => mockEnd(id),
  requestUnlock: () => mockUnlock(),
  setEarScreenOff: (on: boolean) => mockEar(on),
}));
jest.mock('../../services/push/push.service', () => ({ refreshPushRegistration: jest.fn(() => Promise.resolve(true)) }));

import { refreshPushRegistration } from '../../services/push/push.service';
jest.mock('expo-audio', () => ({}));
jest.mock('expo-notifications', () => ({ getPresentedNotificationsAsync: async () => [] }));
jest.mock('../../libs/call-ringback', () => ({}));
import { startCallRingtone, stopCallRingtone } from '../../libs/call-ringtone';
import { saveRingtone } from '../../libs/ringtone-choice';
import { useNativeCallScreen } from '../../hooks/useNativeCallScreen';

function fakeCall(overrides: Record<string, unknown> = {}): any {
  return {
    currentCall: null,
    isIncoming: false,
    isConnecting: false,
    acceptCallById: jest.fn(() => Promise.resolve()),
    declineCallById: jest.fn(() => Promise.resolve()),
    endCall: jest.fn(),
    ...overrides,
  };
}

const flush = () => act(async () => { await Promise.resolve(); });

describe('useNativeCallScreen', () => {
  beforeEach(() => { mockEnd.mockClear(); mockUnlock.mockClear(); });

  it('turns the screen off at the ear only in a voice call that is not on speaker', () => {
    const voice = { currentCall: { id: 's1', call_type: 'audio' }, isCallActive: true, isSpeakerOn: false };
    const { rerender, unmount } = renderHook(({ call }: { call: any }) => useNativeCallScreen(call), { initialProps: { call: fakeCall({ ...voice, isCallActive: false, isIncoming: true }) } });
    expect(mockEar).not.toHaveBeenCalled();
    rerender({ call: fakeCall(voice) });
    expect(mockEar.mock.calls).toEqual([[true]]);
    rerender({ call: fakeCall({ ...voice, isSpeakerOn: true }) });
    expect(mockEar.mock.calls).toEqual([[true], [false]]);
    rerender({ call: fakeCall({ ...voice, currentCall: { id: 's2', call_type: 'video' } }) });
    expect(mockEar).toHaveBeenCalledTimes(2);
    rerender({ call: fakeCall(voice) });
    unmount();
    expect(mockEar.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it('answers and declines from the phone call screen', async () => {
    const call = fakeCall();
    renderHook(() => useNativeCallScreen(call));
    await flush();
    act(() => mockListener?.({ action: 'answer', sessionId: 's1', callType: 'audio' }));
    expect(call.acceptCallById).toHaveBeenCalledWith('s1');
    act(() => mockListener?.({ action: 'decline', sessionId: 's2' }));
    expect(call.declineCallById).toHaveBeenCalledWith('s2');
  });

  it('acknowledges the requested mute state only when the matching call applies it', async () => {
    const setNativeMute = jest.fn((session: string) => session === 'current');
    renderHook(() => useNativeCallScreen(fakeCall({ setNativeMute })));
    await flush();
    for (const [id, sessionId, muted] of [['1', 'current', 'true'], ['2', 'current', 'false'], ['3', 'stale', 'true']]) {
      act(() => mockListener?.({ action: 'mute', requestId: id, sessionId, muted }));
    }
    expect(setNativeMute.mock.calls).toEqual([['current', true], ['current', false], ['stale', true]]);
    expect(mockCompleteMute.mock.calls).toEqual([['1', true], ['2', true], ['3', false]]);
  });

  it('requests a verified ring check on cold and warm incoming launches without answering', async () => {
    mockPending.push({ action: 'incoming', sessionId: 'early' });
    const call = fakeCall();
    renderHook(() => useNativeCallScreen(call));
    await flush();
    expect(mockEmit).toHaveBeenCalledWith('riftn-call-ring');
    act(() => mockListener?.({ action: 'incoming', sessionId: 'warm' }));
    expect(mockEmit).toHaveBeenCalledTimes(2);
    expect(call.acceptCallById).not.toHaveBeenCalled();
    expect(mockUnlock).not.toHaveBeenCalled();
  });

  it('refreshes registration when a VoIP token arrived before JS was listening', async () => {
    mockPending.push({ action: 'token' });
    renderHook(() => useNativeCallScreen(fakeCall()));
    await flush();
    expect(refreshPushRegistration).toHaveBeenCalledTimes(1);
  });

  it('takes actions made before the app was listening', async () => {
    mockPending.push({ action: 'answer', sessionId: 'early' });
    const call = fakeCall();
    renderHook(() => useNativeCallScreen(call));
    await flush();
    expect(call.acceptCallById).toHaveBeenCalledWith('early');
  });

  it('stops the phone ring when the app rings, and ends it when the call finishes', async () => {
    const ringing = fakeCall({ currentCall: { id: 'c1', status: 'ringing' }, isIncoming: true });
    const { rerender } = renderHook(({ call }: { call: any }) => useNativeCallScreen(call), { initialProps: { call: ringing } });
    expect(mockEnd).toHaveBeenCalledWith('c1');
    mockEnd.mockClear();
    rerender({ call: fakeCall() });
    expect(mockEnd).toHaveBeenCalledWith('c1');
  });

  it('keeps CallKit if the choice changes between ring start and the first screen effect', async () => {
    const os = Platform.OS;
    Platform.OS = 'ios';
    try {
      startCallRingtone('pushed', false);
      await saveRingtone({ pick: 'aurora' });
      const call = fakeCall({ currentCall: { id: 'pushed', status: 'ringing' }, isIncoming: true });
      renderHook(() => useNativeCallScreen(call));
      expect(mockEnd).not.toHaveBeenCalled();
    } finally {
      stopCallRingtone();
      await saveRingtone({});
      Platform.OS = os;
    }
  });

  it('keeps CallKit ringing on iOS until the session ends', () => {
    const os = Platform.OS;
    Platform.OS = 'ios';
    try {
      const ringing = fakeCall({ currentCall: { id: 'ios-call', status: 'ringing' }, isIncoming: true });
      const { rerender } = renderHook(({ call }: { call: any }) => useNativeCallScreen(call), { initialProps: { call: ringing } });
      expect(mockEnd).not.toHaveBeenCalled();
      rerender({ call: fakeCall() });
      expect(mockEnd).toHaveBeenCalledWith('ios-call');
    } finally {
      Platform.OS = os;
    }
  });

  it('keeps the phone call screen while a call answered there connects', async () => {
    const connecting = fakeCall({ currentCall: { id: 'c2', status: 'connected' }, isConnecting: true });
    renderHook(() => useNativeCallScreen(connecting));
    expect(mockEnd).not.toHaveBeenCalled();
    expect(mockUnlock).toHaveBeenCalled();
  });
});
