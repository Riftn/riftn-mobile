import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', TouchableOpacity: 'TouchableOpacity',
  ActivityIndicator: 'ActivityIndicator', ScrollView: 'ScrollView',
  Keyboard: { dismiss: jest.fn() },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockRoute: { params?: { code?: string } } = {};
jest.mock('@react-navigation/native', () => ({ useRoute: () => mockRoute }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/DeHubLoader', () => ({ ButtonLoader: 'ButtonLoader' }));
jest.mock('../../components/page/PageKit', () => ({
  usePageTop: (open = 0) => open,
  ScenePane: ({ children }: any) => children,
  KitButton: ({ label, ...rest }: any) => jest.requireActual('react').createElement('TouchableOpacity', rest, jest.requireActual('react').createElement('Text', null, label)),
}));
jest.mock('../../components/ui/StatusNote', () => 'StatusNote');
jest.mock('../../components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../../components/TV/NowOnTvCard', () => 'NowOnTvCard');
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ skin: null, isMinimal: false }) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../libs', () => ({ apiClient: { get: jest.fn(), post: jest.fn() }, toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn() }) }));

const mockLookup = jest.fn();
jest.mock('../../services/tvPairing.service', () => ({
  ...jest.requireActual('../../services/tvPairing.service'),
  lookupPairing: (code: string) => mockLookup(code),
  resolvePairing: jest.fn(),
}));

import SignInTvScreen from '../../screens/SignInTvScreen';
import { resolvePairing } from '../../services/tvPairing.service';

beforeEach(() => { mockLookup.mockReset(); mockRoute.params = undefined; });

it('keeps the same TV on screen after a refusal loses its response', async () => {
  mockRoute.params = { code: 'abcd1234' };
  mockLookup.mockResolvedValue({ deviceName: 'Xbox', expiresAt: '' });
  const answer = resolvePairing as jest.Mock;
  answer.mockResolvedValueOnce('error').mockResolvedValueOnce(true);
  const view = render(<SignInTvScreen />);
  await view.findByText('Xbox');
  await act(async () => { fireEvent.press(view.getByText('tv.pairDeny')); });
  expect(view.getByText('Xbox')).toBeTruthy();
  expect(view.getByText('tv.pairCheckTv')).toBeTruthy();
  expect(answer).toHaveBeenCalledTimes(1);
  await act(async () => { fireEvent.press(view.getByText('tv.pairDeny')); });
  expect(answer).toHaveBeenNthCalledWith(2, 'ABCD-1234', false);
  expect(view.queryByText('tv.pairCheckTv')).toBeNull();
  expect(view.queryByText('Xbox')).toBeNull();
});

it('looks up the code the TV link brought along', async () => {
  mockRoute.params = { code: 'abcd1234' };
  mockLookup.mockResolvedValue({ deviceName: 'Living room TV', expiresAt: '' });
  const view = render(<SignInTvScreen />);
  await waitFor(() => expect(view.getByText('Living room TV')).toBeTruthy());
  expect(mockLookup).toHaveBeenCalledWith('ABCD-1234');
});

// Offline, a good code used to read "no television is waiting on that code",
// and the only way to try again was to retype it.
it.each(['error', 'rate-limit'])('offers a retry after %s and names the device once it succeeds', async (failure) => {
  mockLookup.mockResolvedValueOnce(failure).mockResolvedValueOnce({ deviceName: 'Living room TV', expiresAt: '' });
  const view = render(<SignInTvScreen />);
  fireEvent.changeText(view.UNSAFE_getByType('TextInput' as any), 'ABCD1234');

  await waitFor(() => expect(view.getByText('common.retry')).toBeTruthy());
  expect(view.getByText(failure === 'rate-limit' ? 'tv.pairWaitToRetry' : 'common.somethingWentWrong')).toBeTruthy();
  expect(view.queryByText(failure === 'rate-limit' ? 'common.somethingWentWrong' : 'tv.pairWaitToRetry')).toBeNull();
  expect(view.UNSAFE_getByType('TextInput' as any).props.value).toBe('ABCD-1234');
  expect(view.queryByText('tv.pairNotFound')).toBeNull();

  await act(async () => { fireEvent.press(view.getByText('common.retry')); });
  await waitFor(() => expect(view.getByText('Living room TV')).toBeTruthy());
  expect(mockLookup).toHaveBeenCalledTimes(2);
  expect(mockLookup).toHaveBeenLastCalledWith('ABCD-1234');
});

it('still says not found for a wrong code, with no retry', async () => {
  mockLookup.mockResolvedValue(null);
  const view = render(<SignInTvScreen />);
  fireEvent.changeText(view.UNSAFE_getByType('TextInput' as any), 'ABCD1234');

  await waitFor(() => expect(view.getByText('tv.pairNotFound')).toBeTruthy());
  expect(view.queryByText('common.retry')).toBeNull();
});

it('clears the error as soon as the code is edited', async () => {
  mockLookup.mockResolvedValue('error');
  const view = render(<SignInTvScreen />);
  const input = view.UNSAFE_getByType('TextInput' as any);
  fireEvent.changeText(input, 'ABCD1234');
  await waitFor(() => expect(view.getByText('common.retry')).toBeTruthy());

  fireEvent.changeText(input, 'ABCD123');
  expect(view.queryByText('common.retry')).toBeNull();
  expect(view.queryByText('common.somethingWentWrong')).toBeNull();
});

it('drops an unfinished lookup when a code is edited', async () => {
  let finish!: (value: { deviceName: string }) => void;
  mockLookup.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const view = render(<SignInTvScreen />);
  const input = view.UNSAFE_getByType('TextInput' as any);
  fireEvent.changeText(input, 'abcd1234');
  await waitFor(() => expect(view.getByText('setProfile.checking')).toBeTruthy());
  fireEvent.changeText(input, 'abcd123');
  await act(async () => { finish({ deviceName: 'Old TV' }); });
  expect(view.queryByText('setProfile.checking')).toBeNull();
  expect(view.queryByText('Old TV')).toBeNull();
});

it('looks up the new Xbox code instead of confirming the previous TV', async () => {
  mockRoute.params = { code: 'abcd1234' };
  mockLookup.mockResolvedValueOnce({ deviceName: 'Old TV' }).mockResolvedValueOnce({ deviceName: 'Riftn TV (Xbox)' });
  const view = render(<SignInTvScreen />);
  await waitFor(() => expect(view.getByText('Old TV')).toBeTruthy());
  mockRoute.params = { code: 'wxyz-5678' };
  view.rerender(<SignInTvScreen />);
  await waitFor(() => expect(view.getByText('Riftn TV (Xbox)')).toBeTruthy());
  expect(view.queryByText('Old TV')).toBeNull();
  expect(mockLookup).toHaveBeenLastCalledWith('WXYZ-5678');
});
