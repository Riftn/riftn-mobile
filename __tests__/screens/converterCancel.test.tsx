import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { apiClient } from '../../libs/api.client';
import { toastError } from '../../libs';
import ConverterScreen from '../../screens/ConverterScreen';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'Spinner',
  TextInput: 'TextInput', StyleSheet: {},
  FlatList: ({ data, renderItem }: any) => data.map((item: any) =>
    require('react').createElement('Tile', { key: item.jobId }, renderItem({ item }))),
}));
jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null }));
jest.mock('expo-clipboard', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('../../config/env', () => ({}));
jest.mock('../../libs/auth.utils', () => ({}));
jest.mock('../../libs/api.client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../libs', () => ({ toastError: jest.fn(), toastSuccess: jest.fn(), toastInfo: jest.fn() }));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: true }) }));
jest.mock('../../hooks/useSurfaceDraft', () => ({ useSurfaceDraft: () => ['', { complete: jest.fn() }] }));
jest.mock('../../navigation/ScreenNames', () => ({ ScreenNames: {} }));
jest.mock('../../components/FeedbackLink', () => 'FeedbackLink');
jest.mock('../../components/common/SmartImage', () => 'SmartImage');
jest.mock('../../components/ScreenHeader', () => 'Header');
jest.mock('../../components/page/PageKit', () => ({ PageSection: 'Section', PageTabs: 'Tabs' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/GlassModal', () => () => null);
jest.mock('../../components/auth/SignInGate', () => ({ SignInPrompt: 'Prompt' }));
jest.mock('../../components/Converter/PodcastImportSection', () => 'Podcast');

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;
const job = { jobId: 'a/b', state: 'waiting', canCancel: true };
let screen: ReactTestRenderer;
const buttons = () => screen.root.findAllByProps({ accessibilityRole: 'button' });
const output = () => JSON.stringify(screen.toJSON());

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  get.mockResolvedValue({ imports: [job] });
});
afterEach(() => {
  act(() => screen.unmount());
  jest.useRealTimers();
});

it('cancels only eligible imports once and ignores an older poll arriving last', async () => {
  get.mockResolvedValueOnce({ imports: [
    job, { jobId: 2, state: 'waiting' }, { ...job, jobId: 3, state: 'completed' },
    { ...job, jobId: 4, canCancel: false },
  ] });
  await act(async () => { screen = create(<ConverterScreen />); });
  expect(buttons()).toHaveLength(1);
  let finishPoll!: () => void;
  get.mockReturnValueOnce(new Promise(resolve => {
    finishPoll = () => resolve({ imports: [job] });
  }));
  act(() => { jest.advanceTimersByTime(5000); });
  get.mockResolvedValueOnce({ imports: [{ ...job, state: 'cancelled' }] });
  const press = buttons()[0].props.onPress;
  await act(async () => { press(); press(); });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/youtube_import/a%2Fb/cancel', undefined);
  await act(async () => { finishPoll(); });
  expect(output()).toContain('cards.statusCancelled');
  expect(output()).not.toContain('converter.detailWaiting');
  expect(buttons()).toHaveLength(0);
});

it('keeps the last known state after a missed refresh and respects completion on retry', async () => {
  await act(async () => { screen = create(<ConverterScreen />); });
  get.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { buttons()[0].props.onPress(); });
  expect(output()).toContain('converter.statusQueued');
  post.mockRejectedValueOnce(new Error('already published'));
  get.mockResolvedValueOnce({ imports: [{ ...job, state: 'completed' }] });
  await act(async () => { buttons()[0].props.onPress(); });
  expect(toastError).toHaveBeenCalled();
  expect(output()).toContain('converter.statusImported');
  expect(output()).not.toContain('cards.statusCancelled');
});

it('finds an accepted retry after a missed refresh and lets it be cancelled', async () => {
  const failed = { jobId: 1, state: 'failed', mediaKind: 'audio', url: 'https://example.org/clip' };
  get.mockResolvedValueOnce({ imports: [failed] })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ imports: [failed] })
    .mockResolvedValueOnce({ imports: [job] })
    .mockResolvedValueOnce({ imports: [{ ...job, state: 'cancelled' }] });
  post.mockResolvedValueOnce({ queued: true, jobId: job.jobId });
  await act(async () => { screen = create(<ConverterScreen />); });
  const retry = screen.root.findByProps({ children: 'converter.tryAgain' });
  await act(async () => { retry.parent!.props.onPress(); });
  expect(post).toHaveBeenCalledWith('/youtube_import', expect.objectContaining({
    url: failed.url, mediaKind: 'audio', ownershipConfirmed: true,
  }));
  for (let i = 0; i < 2; i++) {
    await act(async () => { jest.advanceTimersByTime(5000); });
  }
  expect(output()).not.toContain('converter.statusFailed');
  await act(async () => { buttons()[0].props.onPress(); });
  expect(output()).toContain('cards.statusCancelled');
  await act(async () => { jest.advanceTimersByTime(10000); });
  expect(get).toHaveBeenCalledTimes(5);
  expect(toastError).not.toHaveBeenCalled();
});
