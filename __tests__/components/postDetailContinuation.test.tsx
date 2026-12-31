import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostDetailContinuation from '../../components/Advertising/PostDetailContinuation';
import { createDrawGate } from '../../libs/drawGate';
import { createSectionPlace } from '../../libs/sectionPlace';
import { getUnifiedFeed } from '../../services/feed.unified.service';

// Same stub the other render tests use: the real styling runtime needs a device.
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (options: any) => options.android ?? options.default },
  StyleSheet: { create: (style: unknown) => style, flatten: (style: unknown) => style },
  ActivityIndicator: 'ActivityIndicator', Text: 'Text', TouchableOpacity: 'TouchableOpacity', View: 'View',
}));
jest.mock('../../services/feed.unified.service', () => ({ getUnifiedFeed: jest.fn() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isMinimal: false }) }));
jest.mock('../../theme/sceneText', () => ({ useSceneText: () => undefined }));
jest.mock('../../components/Feed/FeedCardSkeleton', () => () => null);
jest.mock('../../libs/profileFeedOrigin', () => {
  const { createContext } = jest.requireActual('react');
  return { ProfileFeedOriginContext: createContext(null), useProvidedProfileFeed: () => null, profileFeedParams: jest.fn() };
});
jest.mock('../../components/Home/FeedCard', () => {
  const { createElement } = jest.requireActual('react');
  return ({ item }: { item: { tokenId: number } }) => createElement('Text', null, `post ${item.tokenId}`);
});

const feed = jest.mocked(getUnifiedFeed);
const TOTAL = 400;
const page = async ({ page: at = 1, limit = 10 }: any = {}) => {
  const from = (at - 1) * limit;
  const result = Array.from({ length: Math.min(limit, TOTAL - from) }, (_, i) => ({ tokenId: 10_000 + from + i }));
  return { status: true, result, pagination: { page: at, limit, hasMore: from + limit < TOTAL } } as any;
};
const asked = () => feed.mock.calls.map(([params]: any) => `${(params.page - 1) * params.limit}+${params.limit}`);

let client: QueryClient;
const open = () => {
  const gate = createDrawGate();
  const reading = createDrawGate(false);
  const place = createSectionPlace();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  render(
    <QueryClientProvider client={client}>
      <PostDetailContinuation currentPostId="1" loadMoreSignal={1} drawGate={gate} reading={reading} place={place} />
    </QueryClientProvider>,
  );
  return { gate, reading, place };
};
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };

describe('posts under an open post', () => {
  beforeEach(() => { jest.useFakeTimers(); feed.mockReset().mockImplementation(page); });
  afterEach(() => { client.clear(); jest.useRealTimers(); });

  it('asks for one page until the reader starts down the page', async () => {
    open();
    await pass(2_000);
    expect(asked()).toEqual(['0+10']);
    expect(screen.getAllByText(/^post /)).toHaveLength(10);
  });

  it('then asks ahead of them, in growing pages, each starting where the last one stopped', async () => {
    const { gate, reading } = open();
    await pass(2_000);
    act(() => reading.set(true));
    await pass(2_500);
    expect(asked().slice(0, 4)).toEqual(['0+10', '10+10', '20+20', '40+40']);
    act(() => gate.set(false));
    const before = feed.mock.calls.length;
    await pass(3_000);
    expect(feed.mock.calls.length).toBe(before);
  });

  it('asks for a failed page again after a pause, a few times, then leaves it to the reader', async () => {
    const { reading } = open();
    await pass(1_000);
    feed.mockRejectedValue(new Error('offline'));
    act(() => reading.set(true));
    await pass(2_500);
    expect(asked()).toEqual(['0+10', '10+10']);
    await pass(30_000);
    expect(asked().slice(1)).toEqual(Array(5).fill('10+10'));
  });

  it('carries on by itself when the line comes back', async () => {
    const { reading } = open();
    await pass(1_000);
    feed.mockRejectedValueOnce(new Error('offline'));
    act(() => reading.set(true));
    await pass(6_000);
    expect(asked().slice(0, 4)).toEqual(['0+10', '10+10', '10+10', '20+20']);
  });

  it('puts cards far from the reader away, holding their height, and brings them back', async () => {
    const { place } = open();
    await pass(1_000);
    const cards = screen.getAllByText(/^post /).map((card) => card.parent!.parent!);
    cards.forEach((card, i) => fireEvent(card, 'layout', { nativeEvent: { layout: { x: 0, y: i * 600, width: 390, height: 600 } } }));
    act(() => place.set(5_000, 800));
    // 3 screens over the reader is 2,600: the first four end before it.
    expect(screen.queryByText('post 10003')).toBeNull();
    expect(screen.getByText('post 10004')).toBeTruthy();
    expect(cards[0].props.style).toContainEqual({ height: 600 });
    act(() => place.set(0, 800));
    expect(screen.getByText('post 10000')).toBeTruthy();
    expect(cards[0].props.style).toContainEqual({ minHeight: 600 });
  });
});
