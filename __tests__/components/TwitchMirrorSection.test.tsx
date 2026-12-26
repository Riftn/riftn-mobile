import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TwitchMirrorSection } from '../../components/Settings/TwitchMirrorSection';
import { twitchMirror } from '../../services/twitch-mirror.service';
import { toastError, toastSuccess } from '../../libs/toast';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: mockWallet }) }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../libs/rtl-rows', () => ({ useRtlRows: () => false }));
jest.mock('../../components/Settings/SettingsAnchor', () => ({ SettingsAnchor: 'View' }));
jest.mock('../../components/Settings/SettingsPrimitives', () => {
  const { createElement: h, Fragment } = jest.requireActual('react');
  const Row = ({ label, description, right }: any) => h(Fragment, null, h('Text', null, label), h('Text', null, description), right);
  return {
    SettingsInfoRow: Row,
    SettingsToggleRow: ({ value, busy, disabled, onValueChange, ...row }: any) =>
      h(Fragment, null, h(Row, row), h('Switch', { testID: 'mirror-switch', value, disabled: busy || disabled, onValueChange })),
    SettingsButton: ({ label, onPress, disabled, busy }: any) =>
      h('TouchableOpacity', { onPress, disabled: disabled || busy }, h('Text', null, label)),
  };
});
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: async () => ({ type: 'success' }) }));
jest.mock('../../services/twitch-mirror.service', () => ({
  twitchMirror: { status: jest.fn(), connect: jest.fn(), enable: jest.fn() },
}));

let mockWallet = 'creator';
afterEach(() => { mockWallet = 'creator'; });
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}><TwitchMirrorSection /></QueryClientProvider>);
}

it('reports a completed browser flow that did not link the account', async () => {
  (twitchMirror.status as jest.Mock).mockResolvedValue({ available: true, connected: false });
  const screen = show();
  await waitFor(() => expect(screen.getByText('twitchMirror.connect')).toBeEnabled());
  fireEvent.press(screen.getByText('twitchMirror.connect'));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith(null, 'twitchMirror.failed'));
  expect(twitchMirror.status).toHaveBeenCalledTimes(2);
});

it('removes stale live status after a failed refresh', async () => {
  (twitchMirror.status as jest.Mock)
    .mockResolvedValueOnce({ available: true, connected: true, live: true, postUrl: '/live' })
    .mockRejectedValueOnce(new Error('offline'));
  const screen = show();
  await screen.findByText('twitchMirror.live');
  fireEvent.press(screen.getByText('twitchMirror.refresh'));
  await screen.findByText('twitchMirror.failed');
  expect(screen.queryByText('twitchMirror.live')).toBeNull();
  expect(screen.queryByText('twitchMirror.open')).toBeNull();
});

it('says so when the account was linked', async () => {
  (twitchMirror.status as jest.Mock)
    .mockResolvedValueOnce({ available: true, connected: false })
    .mockResolvedValue({ available: true, connected: true, login: 'mal', enabled: false });
  const screen = show();
  await waitFor(() => expect(screen.getByText('twitchMirror.connect')).toBeEnabled());
  fireEvent.press(screen.getByText('twitchMirror.connect'));
  await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('twitchMirror.connected'));
  expect(screen.queryByText('twitchMirror.connect')).toBeNull();
});

it('is one switch once a channel is linked', async () => {
  (twitchMirror.status as jest.Mock).mockResolvedValue({ available: true, connected: true, login: 'mal', enabled: false });
  const screen = show();
  const control = await screen.findByTestId('mirror-switch');
  expect(control.props.value).toBe(false);
  await act(async () => control.props.onValueChange(true));
  expect(twitchMirror.enable).toHaveBeenCalledWith(true);
});

it('leaves the row out while Twitch is not set up', async () => {
  (twitchMirror.status as jest.Mock).mockResolvedValue({ available: false, connected: false });
  const screen = show();
  expect(screen.getByText('twitchMirror.title')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('twitchMirror.title')).toBeNull());
  expect(screen.queryByText('twitchMirror.connect')).toBeNull();
});

it('ignores a status response after the signed-in account changes', async () => {
  jest.clearAllMocks();
  let finish!: (value: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve; });
  (twitchMirror.status as jest.Mock)
    .mockResolvedValueOnce({ available: true, connected: false })
    .mockReturnValueOnce(pending)
    .mockResolvedValue({ available: true, connected: true, login: 'other' });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const tree = () => <QueryClientProvider client={client}><TwitchMirrorSection /></QueryClientProvider>;
  const screen = render(tree());
  await waitFor(() => expect(screen.getByText('twitchMirror.connect')).toBeEnabled());
  fireEvent.press(screen.getByText('twitchMirror.connect'));
  await waitFor(() => expect(twitchMirror.status).toHaveBeenCalledTimes(2));
  mockWallet = 'other';
  screen.rerender(tree());
  await screen.findByTestId('mirror-switch');
  await act(async () => finish({ available: true, connected: true }));
  expect(toastSuccess).not.toHaveBeenCalled();
});
