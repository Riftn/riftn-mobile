import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import StoryHighlights from '../../components/Profile/StoryHighlights';
import HighlightEditor from '../../components/Profile/HighlightEditor';
import { openHighlight, saveHighlight } from '../../services/story-highlights.service';
import { openStoryViewer } from '../../store/stories.store';

const mockStory = (id: string, extra = {}) => ({ id, status: 'ready', type: 'photo', audience: 'everyone', mediaUrl: `/${id}.jpg`, createdAt: '2026-12-01', ...extra });
let mockHighlights: any[] = [];
let mockArchive: any[] = [];
let mockMature = false;
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native', () => ({ Text: 'Text', TextInput: 'TextInput', View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator', useWindowDimensions: () => ({ width: 390 }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey, enabled = true }: any) => ({ data: !enabled ? undefined : queryKey[0] === 'story-highlights' ? { highlights: mockHighlights } : { items: mockArchive } }),
  useInfiniteQuery: () => ({ data: { pages: [{ items: mockArchive }] } }),
  useMutation: (o: any) => ({ isPending: false, mutate: async () => { await o.mutationFn(); o.onSuccess(); } }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../components/page/PageKit', () => ({ KitButton: (props: any) => require('react').createElement('KitButton', props), useKitColors: () => ({ activeBg: '#fff' }) }));
jest.mock('../../components/ui/GlassModal', () => (props: any) => props.children);
jest.mock('../../components/ui/DraggableSheet', () => ({ SheetScrollView: 'ScrollView' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: '0xOwner', showMatureContent: mockMature }) }));
jest.mock('../../hooks/useKidsModeLock', () => ({ useKidsModeLock: () => false }));
jest.mock('../../config/storefront', () => ({ MATURE_CONTENT_ENABLED: true }));
jest.mock('../../services/stories.service', () => ({ getStoryArchive: jest.fn(), momentStill: (item: any) => item?.mediaUrl ?? null }));
jest.mock('../../services/story-highlights.service', () => ({ HIGHLIGHT_NAME_MAX: 30, HIGHLIGHT_STORIES_MAX: 100, getHighlights: jest.fn(), openHighlight: jest.fn(), saveHighlight: jest.fn(async () => ({ id: 'h1' })), deleteHighlight: jest.fn() }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../store/stories.store', () => ({ openStoryViewer: jest.fn() }));

const render = async (node: React.ReactElement) => { let tree!: ReactTestRenderer; await act(async () => { tree = create(node); }); return tree; };
const labels = (tree: ReactTestRenderer) => tree.root.findAllByType('Pressable' as any).map(p => p.props.accessibilityLabel);
const press = (tree: ReactTestRenderer, label: string) => act(async () => { await tree.root.findAllByType('Pressable' as any).find(p => p.props.accessibilityLabel === label)!.props.onPress(); });

beforeEach(() => { jest.clearAllMocks(); mockHighlights = []; mockArchive = []; mockMature = false; });

it('plays a circle for a visitor, with nothing to edit and no mature story they turned off', async () => {
  mockHighlights = [{ id: 'h1', title: 'Sea', cover: mockStory('a') }];
  (openHighlight as jest.Mock).mockResolvedValue({ author: { address: '0xother' }, items: [mockStory('a'), mockStory('b', { isMature: true })] });
  const tree = await render(<StoryHighlights address="0xOther" />);
  expect(labels(tree)).toEqual(['Sea']);
  await press(tree, 'Sea');
  expect((openStoryViewer as jest.Mock).mock.calls[0][0][0]).toMatchObject({ own: false, items: [{ id: 'a' }] });
});

it('offers the first circle only when there is a story to put in it', async () => {
  expect((await render(<StoryHighlights address="0xowner" />)).toJSON()).toBeNull();
  mockArchive = [mockStory('a')];
  expect(labels(await render(<StoryHighlights address="0xowner" />))).toEqual(['stories.highlightNewTitle']);
  expect((await render(<StoryHighlights address="0xother" />)).toJSON()).toBeNull();
});

it('saves the chosen stories under a name', async () => {
  mockArchive = [mockStory('a'), mockStory('b'), mockStory('c', { status: 'failed' }), mockStory('d', { isMature: true })];
  const close = jest.fn();
  const tree = await render(<HighlightEditor address="0xowner" highlight={null} canSeeMature={false} onClose={close} />);
  const tiles = tree.root.findAllByType('Pressable' as any);
  expect(tiles).toHaveLength(2);
  const button = () => tree.root.findByType('KitButton' as any).props;
  await act(async () => { tiles[1].props.onPress(); });
  expect(button().disabled).toBe(true);
  await act(async () => { tree.root.findByType('TextInput' as any).props.onChangeText(' Sea '); });
  expect(button().disabled).toBe(false);
  await act(async () => { await button().onPress(); });
  expect(saveHighlight).toHaveBeenCalledWith(null, { title: 'Sea', storyIds: ['b'] });
  expect(close).toHaveBeenCalled();
});
