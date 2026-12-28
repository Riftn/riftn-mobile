import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import CallModalsHost from '../../components/Call/CallModalsHost';

const mockCall = { isCallActive: true, isReconnecting: false, currentCall: { group_id: 'group' } };
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../context/CallContext', () => ({ useCall: () => mockCall }));
jest.mock('react-native', () => ({ AccessibilityInfo: { announceForAccessibility: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({}));
jest.mock('../../components/Call/usePeerIdentity', () => ({}));
jest.mock('../../components/Call/GroupCallModal', () => ({ default: () => null }));
jest.mock('../../components/Call/CallCaptions', () => ({ CallCaptionEngine: () => null }));

it('announces each interruption once and never announces recovery on hangup', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<CallModalsHost />); });
  const update = (reconnecting: boolean, active = true) => {
    mockCall.isReconnecting = reconnecting;
    mockCall.isCallActive = active;
    act(() => { tree.update(<CallModalsHost />); });
  };
  update(true);
  update(true);
  update(false);
  update(true);
  update(false, false);
  expect(jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls).toEqual([['calls.reconnecting'], ['calls.connected'], ['calls.reconnecting']]);
  act(() => { tree.unmount(); });
});
