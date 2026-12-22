import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TwitchMirrorSection } from '../../components/Settings/TwitchMirrorSection';
import { twitchMirror } from '../../services/twitch-mirror.service';
import { toastError } from '../../libs/toast';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'creator' }) }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../components/ui/CustomSwitch', () => 'Switch');
jest.mock('../../components/Settings/SettingsPrimitives', () => ({ SettingsSection: 'View' }));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: async () => ({ type: 'success' }) }));
jest.mock('../../services/twitch-mirror.service', () => ({
  twitchMirror: { status: jest.fn(), connect: jest.fn() },
}));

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
