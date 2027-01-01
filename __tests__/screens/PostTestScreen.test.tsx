import React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s }, Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android } }));
jest.mock('@react-navigation/native', () => ({ useRoute: () => ({ params: { tokenId: '7' } }) }));
jest.mock('react-i18next', () => {
  const { postTest } = require('../../i18n/locales/en.json');
  const t = (key: string, values: any = {}) => String(postTest[key.replace('postTest.', '')] ?? key).replace(/{{(\w+)}}/g, (_: string, name: string) => values[name]);
  return { useTranslation: () => ({ t }) };
});
const mockGet = jest.fn();
const mockPick = jest.fn();
jest.mock('../../services/postTest.service', () => ({ getPostTest: (...a: unknown[]) => mockGet(...a), pickPostTest: (...a: unknown[]) => mockPick(...a) }));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: true }) }));
jest.mock('../../hooks/useOpenSignIn', () => ({ useOpenSignIn: () => jest.fn() }));
jest.mock('../../components/ScreenHeader', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/LoadErrorState', () => 'LoadErrorState');
jest.mock('../../components/common/PageContentSkeleton', () => 'Skeleton');
jest.mock('../../components/common/SmartImage', () => 'SmartImage');
jest.mock('../../libs/misc', () => ({ getImageUrl: (u: string) => u }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../libs/token-label', () => ({ tokenLabel: () => 'Tokens' }));
jest.mock('../../navigation/tabBarPageEnd', () => ({ TAB_BAR_PAGE_END: 0 }));
jest.mock('../../components/page/PageKit', () => {
  const h = require('react').createElement;
  return {
    PageSection: ({ children }: any) => h('View', null, children),
    PageEmpty: ({ title }: any) => h('Text', null, title),
    KitButton: ({ label, onPress, disabled }: any) => h('Pressable', { onPress, disabled }, h('Text', null, label)),
    PageTabs: () => null,
    useSideGap: () => 16,
  };
});
import PostTestScreen from '../../screens/PostTestScreen';

const version = (n: number, people: number, watched: number) =>
  ({ version: n, people, watched, followers: 0, tokens: 0, plays: people, still: [people, watched, 0], imageUrl: `${n}.jpg` });
const results = (covers: object) => ({
  tokenId: 7, hours: 24, startsAt: '2026-12-30T10:00:00Z', endsAt: '2099-01-01T00:00:00Z', done: true, people: 400, watchedSeconds: 10, marks: [3, 10, 30],
  covers: { versions: [version(0, 200, 60), version(1, 200, 120)], state: 'best', best: 1, surePct: 99, settled: null, ...covers },
  titles: null, day: { parts: [], state: 'few', best: null, surePct: null },
});
const open = () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 }, mutations: { gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><PostTestScreen /></QueryClientProvider>);
};
beforeEach(() => { mockGet.mockReset(); mockPick.mockReset(); });
afterEach(cleanup);

it('names the best version and uses it for everyone', async () => {
  mockGet.mockResolvedValue(results({}));
  mockPick.mockResolvedValue(results({ settled: { version: 1, by: 'creator', at: '' } }));
  const ui = open();
  expect(await ui.findByText('Best')).toBeTruthy();
  fireEvent.press(ui.getByText('Use cover B for everyone'));
  await waitFor(() => expect(mockPick).toHaveBeenCalledWith('7', 'cover', 1));
  expect(await ui.findByText('Everyone sees')).toBeTruthy();
  expect(ui.queryByText('Use cover B for everyone')).toBeNull();
});

it('names no winner and offers nothing until one is picked when there are too few views', async () => {
  mockGet.mockResolvedValue(results({ versions: [version(0, 12, 6), version(1, 9, 8)], state: 'few', best: null, surePct: null }));
  const ui = open();
  expect(await ui.findByText('Not enough views yet')).toBeTruthy();
  expect(ui.queryByText('Best')).toBeNull();
  expect(ui.queryByText(/for everyone/)).toBeNull();
  fireEvent.press(ui.getByText('Cover B'));
  expect(ui.getByText('Use cover B for everyone')).toBeTruthy();
});

it('says so when the post has no test', async () => {
  mockGet.mockRejectedValue(Object.assign(new Error('No test'), { status: 404 }));
  expect(await open().findByText('No test on this post')).toBeTruthy();
});
