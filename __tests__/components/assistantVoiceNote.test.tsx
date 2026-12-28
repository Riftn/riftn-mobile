import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import AssistantVoiceNoteButton from '../../components/Assistant/AssistantVoiceNoteButton';
import type { VoiceNoteResult } from '../../hooks/useVoiceRecorder';

jest.mock('../../libs/haptics', () => { const f = jest.fn(async () => {}); return { Haptics: { impactAsync: f, selectionAsync: f, notificationAsync: f, ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Soft: 'soft', Rigid: 'rigid' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' } }, haptic: { tap: jest.fn(), press: jest.fn(), select: jest.fn(), success: jest.fn(), error: jest.fn() }, tapVibrationEnabled: () => true, setTapVibrationEnabled: jest.fn(), subscribeTapVibration: () => () => {} }; });
jest.mock('react-native', () => ({
  Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', Text: 'Text', View: 'View', TouchableOpacity: 'TouchableOpacity',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style },
}));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('expo-haptics', () => ({ impactAsync: async () => {}, ImpactFeedbackStyle: { Light: 'light' } }));
const mockToast = jest.fn();
jest.mock('../../libs/toast', () => ({ toastError: (message: string) => mockToast(message) }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
const mockTranscribe = jest.fn();
const mockDelete = jest.fn(async (_uri: string, _options: { idempotent: boolean }) => {});
const mockStart = jest.fn();
let mockFinish: (take: VoiceNoteResult) => Promise<void>;
jest.mock('expo-file-system/legacy', () => ({
  getInfoAsync: async () => ({ exists: true, size: 200 }),
  deleteAsync: (uri: string, options: { idempotent: boolean }) => mockDelete(uri, options),
}));
jest.mock('../../services/creator-audio.service', () => ({ runCreatorAudio: (...args: unknown[]) => mockTranscribe(...args) }));
jest.mock('../../hooks/useVoiceRecorder', () => ({
  useVoiceRecorder: (handlers: { onRecordingComplete: typeof mockFinish }) => {
    mockFinish = handlers.onRecordingComplete;
    return { isRecording: false, isStopping: false, elapsedMs: 0, startRecording: mockStart, stopRecording: jest.fn(), cancelRecording: jest.fn() };
  },
}));
const take = { uri: 'file:///note.m4a', durationMs: 1800, mimeType: 'audio/m4a' };
beforeEach(() => jest.clearAllMocks());

it('records only after a hold and hands over what was said to send', async () => {
  const onText = jest.fn();
  mockTranscribe.mockResolvedValue({ transcript: 'مرحبا كيف حالك' });
  const view = render(<AssistantVoiceNoteButton walletAddress="alice" onText={onText} />);
  fireEvent(view.getByTestId('assistant-voice-note'), 'pressIn');
  expect(mockStart).not.toHaveBeenCalled();
  fireEvent(view.getByTestId('assistant-voice-note'), 'longPress');
  expect(mockStart).toHaveBeenCalled();
  await act(async () => { await mockFinish(take); });
  expect(mockTranscribe).toHaveBeenCalledWith('', {
    task: 'transcribe', plainDictation: true, media: { uri: take.uri, size: 200, mimeType: take.mimeType, name: 'voice-note.m4a' },
  }, 'alice');
  expect(onText).toHaveBeenCalledWith('مرحبا كيف حالك');
  expect(mockDelete).toHaveBeenCalledWith(take.uri, { idempotent: true });
});

it('sends nothing when no speech was heard', async () => {
  const onText = jest.fn();
  mockTranscribe.mockResolvedValue({ transcript: '   ' });
  render(<AssistantVoiceNoteButton walletAddress="alice" onText={onText} />);
  await act(async () => { await mockFinish(take); });
  expect(onText).not.toHaveBeenCalled();
  expect(mockToast).toHaveBeenCalledWith('assistant.voiceNoteNoSpeech');
});
