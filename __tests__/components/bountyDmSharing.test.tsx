import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ShareToDmSheet from '../../components/DM/ShareToDmSheet';
import { ScreenNames } from '../../navigation/ScreenNames';

const mockNavigate = jest.fn();
const mockSendText = jest.fn(() => 'pending-message');
const mockDelivery = jest.fn(async () => true);
const mockStatus = jest.fn(async () => ({ perMessageFee: 0, freeAccessUsers: [] as string[] }));
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
jest.mock("../../components/ui/LoadErrorState", () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/ui/EmptyArt', () => () => null);
jest.mock('../../components/Premium/PremiumMark', () => ({ PremiumMark: () => null }));
jest.mock('../../components/common/PageContentSkeleton', () => ({ __esModule: true, default: 'PageContentSkeleton' }));
jest.mock('../../context/WebSocketContext', () => ({ useWebSocketApi: () => ({}) }));
jest.mock('../../services/dm/dm.api', () => ({ getDmUserStatus: (...args: unknown[]) => (mockStatus as any)(...args) , roomChatId: (id: string) => `room:${id}` }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: [] }) }));
jest.mock('../../services/communities.service', () => ({ getUserCommunities: jest.fn() }));
jest.mock('../../services/dm/bulk-reply', () => ({ sendCommunityLine: jest.fn() }));
jest.mock('../../hooks/useChatPrefs', () => ({ useChatPrefs: () => ({ byId: new Map() }) }));
jest.mock('../../libs/community-kinds', () => ({ chatsFromMemberships: () => [], communityKindOf: () => 'group' }));
jest.mock('../../services/dm/dm.send', () => ({ dmSendQueue: { init: jest.fn(), sendText: (...args: unknown[]) => (mockSendText as any)(...args), waitForDelivery: (...args: unknown[]) => (mockDelivery as any)(...args) } }));
function mockFlatList({ data, renderItem }: { data: unknown[]; renderItem: (info: { item: unknown; index: number }) => React.ReactNode }) {
  return <>{data.map((item, index) => <React.Fragment key={index}>{renderItem({ item, index })}</React.Fragment>)}</>;
}
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (style: unknown) => style, flatten: (style: unknown) => Array.isArray(style) ? Object.assign({}, ...style) : style, absoluteFillObject: {} },
  AppState: { addEventListener: jest.fn() },
  FlatList: mockFlatList,
}));
jest.mock('@react-navigation/native', () => ({
  NavigationRouteContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/common/BadgeArtwork', () => 'BadgeArtwork');
jest.mock('../../components/common/SmartImage', () => 'SmartImage');
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/DraggableSheet', () => ({ SheetScrollView: 'ScrollView' }));
jest.mock('../../components/ui/GlassModal', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../libs', () => ({ getAvatarUrl: () => undefined, toastSuccess: (...args: unknown[]) => mockToastSuccess(...args), toastError: (...args: unknown[]) => mockToastError(...args) }));
jest.mock('../../libs/misc', () => ({ getBadgeUrlFor: () => undefined }));
jest.mock('../../config', () => ({ WEBSITE_LINK: 'https://dehub.io' }));
jest.mock('../../context/DMContext', () => ({ useRetryContacts: () => jest.fn() }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ id: 'me', address: '0xme' }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../store/dm.store', () => ({ useDmContacts: () => [{ _id: 'conversation' }] }));
const mockUsersSearch = jest.fn(async (_term: string) => ({ data: { result: [] as unknown[] } }));
jest.mock('../../services/user.service', () => ({ usersSearch: (term: string) => mockUsersSearch(term) }));
jest.mock('../../hooks/useDebounceCallback', () => ({ useDebounceCallback: (fn: unknown) => fn }));
jest.mock('../../libs/strings.util', () => ({ truncateAddress: (a: string) => a }));
jest.mock('../../services/dm/dm.types', () => ({ getOtherParticipant: () => ({ displayName: 'Pat', address: '0xpat' }) }));

afterEach(() => jest.clearAllMocks());

it('sends the bounty link directly and waits for delivery without opening chat', async () => {
  const close = jest.fn();
  const view = render(<ShareToDmSheet visible onClose={close} url="https://dehub.io/bounty/14" postTitle="iPad tester" />);
  fireEvent.press(view.getByText('Pat'));
  await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
  expect(close).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(mockSendText).toHaveBeenCalledWith(expect.objectContaining({
    conversationId: 'conversation', content: 'iPad tester\nhttps://dehub.io/bounty/14',
  }));
  expect(mockDelivery).toHaveBeenCalledWith('pending-message');
});

it('keeps the caption when collapsed and includes it when sharing', () => {
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} tokenId={42} />);
  const draft = 'Look at this';
  expect(view.queryByPlaceholderText('dm.addCaption')).toBeNull();
  fireEvent.press(view.getByText('dm.addCaption'));
  fireEvent.changeText(view.getByPlaceholderText('dm.addCaption'), draft);
  fireEvent.press(view.getByText('dm.addCaption'));
  expect(view.queryByPlaceholderText('dm.addCaption')).toBeNull();
  expect(view.getByPlaceholderText('dm.newDrawer.placeholder')).toBeTruthy();
  fireEvent.press(view.getByText(draft));
  expect(view.getByDisplayValue(draft)).toBeTruthy();
  fireEvent.press(view.getByText('dm.addCaption'));
  fireEvent.press(view.getByTestId('share-dm-public-chat'));
  expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.LiveChat, {
    sharedText: draft + '\nhttps://dehub.io/app/post/42',
  });
});

it('sends a post directly and prevents a double tap from sending twice', async () => {
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} tokenId={42} />);
  fireEvent.press(view.getByText('Pat'));
  fireEvent.press(view.getByText('Pat'));
  await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
  expect(mockSendText).toHaveBeenCalledTimes(1);
  expect(mockSendText).toHaveBeenCalledWith(expect.objectContaining({ content: 'https://dehub.io/app/post/42' }));
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('preserves payment confirmation for recipients requiring a fee', async () => {
  mockStatus.mockResolvedValueOnce({ perMessageFee: 5, freeAccessUsers: [] });
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} tokenId={42} />);
  fireEvent.press(view.getByText('Pat'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.Chat, {
    conversationId: 'conversation', sharedText: 'https://dehub.io/app/post/42',
  }));
  expect(mockSendText).not.toHaveBeenCalled();
});

it('sends directly when the creator grants free access', async () => {
  mockStatus.mockResolvedValueOnce({ perMessageFee: 5, freeAccessUsers: ['0xME'] });
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} tokenId={42} />);
  fireEvent.press(view.getByText('Pat'));
  await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('shows failure instead of success when delivery is not confirmed', async () => {
  mockDelivery.mockResolvedValueOnce(false);
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} tokenId={42} />);
  fireEvent.press(view.getByText('Pat'));
  await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('dm.failedToSend'));
  expect(mockToastSuccess).not.toHaveBeenCalled();
});

it('finds people outside the inbox and opens a new chat with the post ready to send', async () => {
  mockUsersSearch.mockResolvedValue({ data: { result: [
    { username: 'pat', displayName: 'Pat', address: '0xpat' },
    { username: 'zed', displayName: 'Zed', address: '0xZED' },
  ] } });
  const close = jest.fn();
  const view = render(<ShareToDmSheet visible onClose={close} tokenId={42} />);
  // Pat already has a chat; Zed has never been messaged.
  fireEvent.changeText(view.getByPlaceholderText('dm.newDrawer.placeholder'), 'pat');
  await waitFor(() => expect(view.getByText('Zed')).toBeTruthy());
  expect(mockUsersSearch).toHaveBeenCalledWith('pat');
  expect(view.getAllByText('Pat')).toHaveLength(1);
  fireEvent.press(view.getByText('Zed'));
  expect(close).toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.Chat, expect.objectContaining({
    targetAddress: '0xzed', sharedText: 'https://dehub.io/app/post/42',
  }));
  expect(mockSendText).not.toHaveBeenCalled();
});

it('offers Public chat first and opens it with the link typed in', () => {
  const close = jest.fn();
  const view = render(<ShareToDmSheet visible onClose={close} url="https://dehub.io/bounty/14" postTitle="iPad tester" />);
  fireEvent.press(view.getByTestId('share-dm-public-chat'));
  expect(close).toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.LiveChat, { sharedText: 'iPad tester\nhttps://dehub.io/bounty/14' });
  expect(mockSendText).not.toHaveBeenCalled();
});

beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); });

it('only picks a place for something shared from another app', () => {
  const pick = jest.fn();
  const share = { id: '1', files: [{ uri: 'file:///a.jpg', name: 'a.jpg', kind: 'image' as const, mimeType: 'image/jpeg' }] };
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} incoming={share} onPick={pick} />);
  expect(view.getByText('shareIn.title')).toBeTruthy();
  expect(view.queryByText('dm.addCaption')).toBeNull();
  fireEvent.press(view.getByTestId('share-in-new-post'));
  fireEvent.press(view.getByTestId('share-dm-public-chat'));
  fireEvent.press(view.getByText('Pat'));
  expect(pick.mock.calls.map(([p]) => p)).toEqual([{ to: 'post' }, { to: 'public' }, { to: 'chat', conversationId: 'conversation' }]);
  expect(mockSendText).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('offers no new post for a document', () => {
  const share = { id: '2', files: [{ uri: 'file:///a.pdf', name: 'a.pdf', kind: 'file' as const, mimeType: 'application/pdf' }] };
  const view = render(<ShareToDmSheet visible onClose={jest.fn()} incoming={share} onPick={jest.fn()} />);
  expect(view.queryByTestId('share-in-new-post')).toBeNull();
  expect(view.getByText('a.pdf')).toBeTruthy();
});
