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
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => undefined }));
jest.mock('expo-clipboard', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('../../config/env', () => ({}));
jest.mock('../../config/storefront', () => ({ DIGITAL_PURCHASES_ENABLED: true }));
jest.mock('../../libs/auth.utils', () => ({}));
jest.mock('../../libs/api.client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../libs', () => ({ toastError: jest.fn(), toastSuccess: jest.fn(), toastInfo: jest.fn() }));
let mockAccount = 'first';
jest.mock('../../context/AuthContext', () => ({
  useAuthState: () => ({ isSignedIn: true }),
  useUser: () => ({ address: mockAccount }),
}));
jest.mock('../../hooks/useSurfaceDraft', () => ({ useSurfaceDraft: () => ['', { complete: jest.fn() }] }));
jest.mock('../../navigation/ScreenNames', () => ({ ScreenNames: {} }));
jest.mock('../../components/FeedbackLink', () => 'FeedbackLink');
jest.mock('../../components/common/SmartImage', () => 'SmartImage');
jest.mock('../../components/ScreenHeader', () => 'Header');
jest.mock('../../components/page/PageKit', () => ({ PageSection: 'Section', PageTabs: 'Tabs' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Converter/BringTabs', () => ({ BringTabs: 'Tabs' }));
jest.mock('../../components/ui/SheetTitle', () => 'SheetTitle');
jest.mock('../../components/Settings/SettingsPrimitives', () => ({ SettingsToggleRow: 'SettingsToggleRow' }));
jest.mock('../../components/ui/StatusNote', () => 'StatusNote');
jest.mock('../../components/ui/GlassModal', () => () => null);
jest.mock('../../components/auth/SignInGate', () => ({ SignInPrompt: 'Prompt' }));
jest.mock('../../components/common/MintChainSheet', () => () => null);
jest.mock('../../components/Collect/EditionOptions', () => () => null);
jest.mock('../../hooks/useConverterMint', () => ({ canMint: () => true,
  markForMint: jest.fn(), wantsMint: () => false, useConverterMint: () => ({ ask: null }),
}));
jest.mock('../../libs/defaultChain', () => ({ getDefaultChainId: () => 8453 }));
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
  mockAccount = 'first';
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

const failed = { jobId: 1, state: 'failed', url: 'https://example.invalid/a', failedReason: 'Old error' };
const retry = () => screen.root.findByProps({ children: 'converter.tryAgain' }).parent!.props;

it('keeps the previous error separate while a delayed retry advances and completes', async () => {
  get.mockResolvedValue({ imports: [failed] });
  post.mockResolvedValue({ queued: true, jobId: 2 });
  await act(async () => { screen = create(<ConverterScreen />); });
  await act(async () => { retry().onPress(); });
  expect(output()).not.toContain('converter.tryAgain');
  expect(output()).toContain('converter.previousAttempt');
  for (const [state, label] of [['waiting', 'statusQueued'], ['active', 'statusDownloading'], ['completed', 'statusImported']]) {
    get.mockResolvedValue({ imports: [{ ...failed, jobId: '2', state, failedReason: undefined }, failed] });
    await act(async () => { jest.advanceTimersByTime(5000); });
    expect(output()).toContain('converter.' + label);
    expect(output()).toContain('Old error');
  }
  act(() => { screen.root.findAllByProps({ accessibilityLabel: 'converter.dismiss' })[1].props.onPress(); });
  expect(output()).not.toContain('Old error');
  expect(output()).toContain('converter.statusImported');
});

it('locks same-frame taps and ignores acceptance after an account switch', async () => {
  get.mockResolvedValue({ imports: [failed] });
  let finish!: () => void;
  post.mockReturnValue(new Promise(resolve => { finish = () => resolve({ jobId: 2 }); }));
  await act(async () => { screen = create(<ConverterScreen />); });
  const press = retry().onPress;
  act(() => { press(); press(); });
  expect(post).toHaveBeenCalledTimes(1);
  expect(retry().disabled).toBe(true);
  mockAccount = 'second';
  get.mockResolvedValue({ imports: [] });
  await act(async () => { screen.update(<ConverterScreen />); });
  await act(async () => { finish(); });
  expect(output()).not.toContain('Old error');
  expect(get).toHaveBeenCalledTimes(2);
});

it('leaves a rejected retry actionable and shows the error', async () => {
  get.mockResolvedValue({ imports: [failed] });
  post.mockRejectedValue(new Error('Rejected'));
  await act(async () => { screen = create(<ConverterScreen />); });
  await act(async () => { retry().onPress(); });
  expect(toastError).toHaveBeenCalled();
  expect(retry().disabled).toBeFalsy();
});

it('discards a late history response even when both accounts are signed in', async () => {
  let finish!: () => void;
  get.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve({ imports: [failed] }); }));
  await act(async () => { screen = create(<ConverterScreen />); });
  mockAccount = 'second';
  get.mockResolvedValue({ imports: [{ jobId: 1, title: 'Second account', state: 'completed' }] });
  await act(async () => { screen.update(<ConverterScreen />); });
  await act(async () => { finish(); });
  expect(output()).toContain('Second account');
  expect(output()).not.toContain('Old error');
  expect(toastError).not.toHaveBeenCalled();
});

it('keeps a genuine new failure actionable even for the same URL', async () => {
  get.mockResolvedValueOnce({ imports: [failed] })
    .mockResolvedValueOnce({ imports: [{ ...failed, jobId: 2, failedReason: 'New error' }, failed] });
  post.mockResolvedValue({ queued: true, jobId: 2 });
  await act(async () => { screen = create(<ConverterScreen />); });
  await act(async () => { retry().onPress(); });
  expect(toastError).toHaveBeenCalledWith('New error');
  expect(output()).toContain('New error');
  expect(retry().disabled).toBeFalsy();
});
