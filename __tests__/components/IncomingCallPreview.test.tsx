import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import CallModalsHost from '../../components/Call/CallModalsHost';

const mockLocked = jest.fn(() => false);
jest.mock('../../modules/call-screen', () => ({ needsOpaqueCallScreen: () => mockLocked() }));

const mockCall = {
  currentCall: { id: 'one', call_type: 'video', group_id: '', group_name: '' },
  isIncoming: true, peerAddress: 'alice', acceptCall: jest.fn(), rejectCall: jest.fn(),
};
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable',
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../context/CallContext', () => ({ useCall: () => mockCall }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 40, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}) }));
jest.mock('../../components/Call/usePeerIdentity', () => ({ usePeerIdentity: () => ({ name: 'Alice' }) }));
jest.mock('../../components/Call/CallChrome', () => ({}));
jest.mock('../../components/Call/CallCaptions', () => ({ CallCaptionEngine: () => null }));
jest.mock('../../components/Call/GroupCallModal', () => ({ default: () => null }));
jest.mock('../../components/Call/IncomingCallModal', () => ({ default: jest.fn(() => null) }));
jest.mock('../../components/Call/VideoCallModal', () => ({ default: jest.fn(() => null) }));
jest.mock('../../components/common/Avatar', () => () => null);
jest.mock('../../components/DM/MessageSurface', () => () => null);
jest.mock('../../components/ui/Icon', () => () => null);

it('keeps the opaque incoming screen when the app is shown over the lock screen', () => {
  mockLocked.mockReturnValue(true);
  try {
    const view = render(<CallModalsHost />);
    expect(require('../../components/Call/IncomingCallModal').default).toHaveBeenCalled();
    expect(view.queryByLabelText('calls.accept')).toBeNull();
    expect(mockCall.acceptCall).not.toHaveBeenCalled();
  } finally {
    mockLocked.mockReturnValue(false);
    jest.clearAllMocks();
  }
});

it('previews each incoming call, expands without answering and uses the existing actions', () => {
  const view = render(<CallModalsHost />);
  const incoming = require('../../components/Call/IncomingCallModal').default;
  expect(incoming).not.toHaveBeenCalled();
  fireEvent.press(view.getByLabelText(/Alice.*calls.incomingVideo/));
  expect(incoming).toHaveBeenCalled();
  expect(mockCall.acceptCall).not.toHaveBeenCalled();
  expect(mockCall.rejectCall).not.toHaveBeenCalled();

  mockCall.currentCall = { id: 'two', call_type: 'audio', group_id: 'g', group_name: 'Team' };
  view.rerender(<CallModalsHost />);
  expect(view.getByLabelText(/Team.*calls.groupVoiceCall/)).toBeTruthy();
  fireEvent.press(view.getByLabelText('calls.decline'));
  expect(mockCall.rejectCall).toHaveBeenCalledTimes(1);

  mockCall.currentCall = { id: 'three', call_type: 'video', group_id: '', group_name: '' };
  view.rerender(<CallModalsHost />);
  fireEvent.press(view.getByLabelText('calls.accept'));
  expect(mockCall.acceptCall).toHaveBeenCalledTimes(1);
  mockCall.isIncoming = false;
  view.rerender(<CallModalsHost />);
  expect(view.queryByLabelText('calls.accept')).toBeNull();
  expect(require('../../components/Call/VideoCallModal').default).toHaveBeenCalled();
});
