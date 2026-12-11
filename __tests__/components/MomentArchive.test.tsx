import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Pressable } from 'react-native';
import MomentArchive from '../../components/Profile/MomentArchive';
import { getStory } from '../../services/stories.service';
import { openStoryViewer, closeStoryViewer } from '../../store/stories.store';

const mockItem = { id: 'expired', address: 'owner', type: 'photo', caption: 'Yesterday', createdAt: '2026-08-01', status: 'ready', expired: true };
const mockArchive = { isSuccess: true, data: { pages: [{ items: [mockItem, { ...mockItem, address: 'other' }, { ...mockItem, isMature: true }] }] }, refetch: jest.fn() };
let mockWallet = 'owner';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native', () => ({ Text: 'Text', View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator' }));
jest.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: () => mockArchive,
  useQuery: () => ({ data: { hasItems: mockWallet === 'owner', picked: null, newest: { ...mockItem, mediaUrl: '/newest.jpg' } } }),
  useMutation: (o: any) => ({ isPending: false, mutate: (id: any) => mockSave(id, o) }),
  useQueryClient: () => ({ setQueryData: jest.fn() }),
}));
const mockSave = jest.fn();
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../components/page/PageKit', () => ({ KitButton: (props: any) => require('react').createElement('KitButton', props), useKitColors: () => ({ activeBg: '#fff' }) }));
jest.mock('../../libs/format-count', () => ({ formatCount: (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : String(n)) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: mockWallet }) }));
jest.mock('../../hooks/useKidsModeLock', () => ({ useKidsModeLock: () => false }));
jest.mock('../../config/storefront', () => ({ MATURE_CONTENT_ENABLED: true }));
jest.mock('../../services/stories.service', () => ({
  getStory: jest.fn(),
  getStoryArchive: jest.fn(),
  setArchiveCover: jest.fn(),
  momentStill: (item: any) => item ? (item.type === 'video' ? item.posterUrl : item.mediaUrl || item.posterUrl) || null : null,
}));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../store/stories.store', () => {
  const storiesState = { viewer: null as object | null };
  return { storiesState, openStoryViewer: jest.fn(() => { storiesState.viewer = {}; }), closeStoryViewer: jest.fn() };
});

it('opens an expired personal Moment after confirming ownership and closes it on account switch', async () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<MomentArchive />); });
  act(() => tree.root.findByType(Pressable).props.onPress());
  const buttons = tree.root.findAllByType(Pressable);
  expect(buttons).toHaveLength(2);
  const get = getStory as jest.Mock;
  get.mockResolvedValueOnce({ author: { address: 'other' }, item: mockItem });
  await act(async () => { await buttons[1].props.onPress(); });
  expect(openStoryViewer).not.toHaveBeenCalled();
  get.mockResolvedValueOnce({ author: { address: 'owner' }, item: mockItem });
  await act(async () => { await buttons[1].props.onPress(); });
  expect(openStoryViewer).toHaveBeenCalledWith([expect.objectContaining({ own: true, items: [mockItem] })], 0, true);
  mockWallet = 'second';
  act(() => tree.update(<MomentArchive />));
  expect(closeStoryViewer).toHaveBeenCalledTimes(1);
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
});

it('shows the cover on the bubble, photo tiles with short counts, and picks a cover', () => {
  mockWallet = 'owner';
  const withPhoto = { ...mockItem, id: 'p1', mediaUrl: '/p1.jpg', viewCount: 1234567 };
  mockArchive.data.pages[0].items = [withPhoto as any];
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<MomentArchive />); });
  const imgs = () => tree.root.findAll((n: any) => n.type === 'Image').map((n: any) => n.props.source.uri);
  expect(imgs()).toEqual(['/newest.jpg']);
  act(() => tree.root.findAllByType(Pressable)[0].props.onPress());
  expect(imgs()).toEqual(['/newest.jpg', '/p1.jpg']);
  const texts = tree.root.findAll((n: any) => n.type === 'Text').map((n: any) => [].concat(n.props.children).join(''));
  expect(texts).toContain('1.2M');
  act(() => tree.root.find((n: any) => n.type === 'KitButton').props.onPress());
  act(() => tree.root.findAllByType(Pressable).find((p: any) => p.props.accessibilityState?.selected === false)!.props.onPress());
  expect(mockSave).toHaveBeenCalledWith('p1', expect.anything());
  act(() => tree.unmount());
});
