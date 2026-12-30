import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ShareToDmSheet from '../../components/DM/ShareToDmSheet';
import { ScreenNames } from '../../navigation/ScreenNames';

const mockNavigate = jest.fn();
let mockLines = 0;
const mockSendText = jest.fn(() => `line-${++mockLines}`);
const mockSendPhotos = jest.fn(() => `line-${++mockLines}`);
const mockRetry = jest.fn(() => true);
const mockGroupLine = jest.fn(async () => undefined);
const mockCreate = jest.fn(async () => ({ data: { _id: 'a'.repeat(24) } }));
let mockGroups: { id: string; name: string; slug: string }[] = [];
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
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mockGroups.map((g) => ({ community_id: g.id, communities: g })) }) }));
jest.mock('../../services/communities.service', () => ({ getUserCommunities: jest.fn() }));
jest.mock('../../services/dm/bulk-reply', () => ({ sendCommunityLine: (...args: unknown[]) => (mockGroupLine as any)(...args) }));
jest.mock('../../services/livechat.service', () => ({ uploadLiveChatImage: jest.fn(async () => ({ url: 'https://cdn/a.jpg' })) }));
jest.mock('../../libs/api.client', () => ({ apiClient: { post: (...args: unknown[]) => (mockCreate as any)(...args) } }));
jest.mock('../../libs/photo-upload-prep', () => ({ shrinkPickedPhoto: jest.fn(), fileTooBigMessage: () => 'too big' }));
jest.mock('../../libs/dm-e2ee/media', () => ({ DM_PHOTO_BATCH_LIMIT: 10 }));
jest.mock('expo-video-thumbnails', () => ({ getThumbnailAsync: jest.fn() }));
jest.mock('../../components/DM/BulkChatBar', () => ({ BulkTick: 'BulkTick', CHECKED_FILL: {} }));
jest.mock('../../components/DeHubLoader', () => ({ ButtonLoader: 'ButtonLoader' }));
jest.mock('../../components/page/PageKit', () => ({
  KitButton: ({ label, onPress, disabled }: any) => {
    const { TouchableOpacity, Text } = require('react-native');
    return <TouchableOpacity testID="send" onPress={onPress} disabled={disabled}><Text>{label}</Text></TouchableOpacity>;
  },
}));
jest.mock('../../hooks/useChatPrefs', () => ({ useChatPrefs: () => ({ byId: new Map() }) }));
jest.mock('../../libs/community-kinds', () => ({ chatsFromMemberships: () => mockGroups, communityKindOf: () => 'group' }));
jest.mock('../../services/dm/dm.send', () => ({ dmSendQueue: { init: jest.fn(), sendText: (...args: unknown[]) => (mockSendText as any)(...args), sendPhotos: (...args: unknown[]) => (mockSendPhotos as any)(...args), retry: (...args: unknown[]) => (mockRetry as any)(...args), discard: jest.fn(), waitForDelivery: (...args: unknown[]) => (mockDelivery as any)(...args) } }));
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
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, o?: object) => (o ? `${key} ${Object.values(o).join('/')}` : key) }) }));
jest.mock('../../components/common/BadgeArtwork', () => 'BadgeArtwork');
jest.mock('../../components/common/SmartImage', () => 'SmartImage');
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/DraggableSheet', () => ({ SheetScrollView: 'ScrollView' }));
jest.mock('../../components/ui/GlassModal', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../libs', () => ({ getAvatarUrl: () => undefined, toastSuccess: (...args: unknown[]) => mockToastSuccess(...args), toastError: (...args: unknown[]) => mockToastError(...args) }));
jest.mock('../../libs/misc', () => ({ getBadgeUrlFor: () => undefined }));
jest.mock('../../config', () => ({ WEBSITE_LINK: 'https://dehub.io' }));
jest.mock('../../context/DMContext', () => ({ useRetryContacts: () => jest.fn() }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ id: 'me', address: '0xme' }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
const mockUpsert = jest.fn();
const mockContacts = [{ _id: 'conversation' }];
jest.mock('../../store/dm.store', () => ({ useDmContacts: () => mockContacts, dmState: { contactsById: {} }, dmActions: { upsertContacts: (...a: unknown[]) => mockUpsert(...a) } }));
const mockUsersSearch = jest.fn(async (_term: string) => ({ data: { result: [] as unknown[] } }));
jest.mock('../../services/user.service', () => ({ usersSearch: (term: string) => mockUsersSearch(term) }));
jest.mock('../../hooks/useDebounceCallback', () => ({ useDebounceCallback: (fn: unknown) => fn }));
jest.mock('../../libs/strings.util', () => ({ truncateAddress: (a: string) => a }));
jest.mock('../../services/dm/dm.types', () => ({ getOtherParticipant: () => ({ displayName: 'Pat', address: '0xpat' }) }));

afterEach(() => { jest.clearAllMocks(); mockGroups = []; });
beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); jest.spyOn(console, 'error').mockImplementation(() => {}); });

const ZED = { username: 'zed', displayName: 'Zed', address: '0xZED' };
const PHOTO = (n: string) => ({ uri: `file:///${n}.jpg`, name: `${n}.jpg`, kind: 'image' as const, mimeType: 'image/jpeg', size: 9 });
const open = (props: object) => {
  const close = jest.fn();
  return { close, view: render(<ShareToDmSheet visible onClose={close} {...(props as { tokenId: number })} />) };
};

it('a tap only picks, another tap lets go, and Send waits for a pick', () => {
  const { view } = open({ tokenId: 42 });
  const row = () => view.getByTestId('share-row-person:0xpat').props.accessibilityState.selected;
  expect(view.getByTestId('send').props.disabled).toBe(true);
  fireEvent.press(view.getByText('Pat'));
  expect(row()).toBe(true);
  expect(view.getByTestId('send').props.disabled).toBe(false);
  fireEvent.press(view.getByText('Pat'));
  expect(row()).toBe(false);
  expect(view.getByTestId('send').props.disabled).toBe(true);
  expect(mockSendText).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('one press sends to a chat, a group and someone new, then closes', async () => {
  mockGroups = [{ id: 'g1', name: 'Builders', slug: 'builders' }];
  mockUsersSearch.mockResolvedValue({ data: { result: [{ username: 'pat', displayName: 'Pat', address: '0xpat' }, ZED] } });
  const { view, close } = open({ url: 'https://dehub.io/bounty/14', postTitle: 'iPad tester' });
  fireEvent.press(view.getByText('Pat'));
  fireEvent.press(view.getByText('Builders'));
  fireEvent.changeText(view.getByPlaceholderText('dm.newDrawer.placeholder'), 'zed');
  await waitFor(() => expect(view.getByText('Zed')).toBeTruthy());
  fireEvent.press(view.getByText('Zed'));
  // Still there, still picked, once the search is cleared.
  fireEvent.changeText(view.getByPlaceholderText('dm.newDrawer.placeholder'), '');
  expect(view.getByTestId('share-row-person:0xzed').props.accessibilityState.selected).toBe(true);
  expect(view.getByText('chatBulk.sendAll 3')).toBeTruthy();
  fireEvent.press(view.getByTestId('send'));
  fireEvent.press(view.getByTestId('send'));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  const words = 'iPad tester\nhttps://dehub.io/bounty/14';
  expect((mockSendText.mock.calls as any[]).map(([line]) => [line.conversationId, line.content]).sort()).toEqual([['a'.repeat(24), words], ['conversation', words]]);
  expect(mockGroupLine).toHaveBeenCalledTimes(1);
  expect(mockGroupLine).toHaveBeenCalledWith('g1', expect.anything(), words, undefined);
  // The new chat knows who is in it, or its messages could not be encrypted.
  expect(mockUpsert.mock.calls[0][0][0].participants[0].participant.address).toBe('0xzed');
  expect(mockToastSuccess).toHaveBeenCalledWith('chatBulk.sent 3');
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('keeps whoever it did not reach picked, and sends again only to them', async () => {
  mockGroups = [{ id: 'g1', name: 'Builders', slug: 'builders' }];
  mockDelivery.mockResolvedValueOnce(false);
  const { view, close } = open({ tokenId: 42 });
  fireEvent.press(view.getByText('Pat'));
  fireEvent.press(view.getByText('Builders'));
  fireEvent.press(view.getByTestId('send'));
  await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('chatBulk.partSent 1/2'));
  expect(close).not.toHaveBeenCalled();
  expect(view.getByTestId('share-row-group:g1').props.accessibilityState.selected).toBe(false);
  await waitFor(() => expect(view.getByTestId('send').props.disabled).toBe(false));
  fireEvent.press(view.getByTestId('send'));
  await waitFor(() => expect(close).toHaveBeenCalled());
  // The same bubble goes again, not a second one.
  expect(mockRetry).toHaveBeenCalledWith(expect.stringMatching(/^line-/));
  expect(mockSendText).toHaveBeenCalledTimes(1);
  expect(mockGroupLine).toHaveBeenCalledTimes(1);
  expect(mockToastSuccess).toHaveBeenCalledWith('tip.sentTo Pat');
});

it('opens the chat to pay when the only one picked charges per message', async () => {
  mockStatus.mockResolvedValueOnce({ perMessageFee: 5, freeAccessUsers: [] });
  const { view } = open({ tokenId: 42 });
  fireEvent.press(view.getByText('Pat'));
  fireEvent.press(view.getByTestId('send'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.Chat, {
    conversationId: 'conversation', sharedText: 'https://dehub.io/app/post/42',
  }));
  expect(mockSendText).not.toHaveBeenCalled();
});

it('sends directly when the creator grants free access', async () => {
  mockStatus.mockResolvedValueOnce({ perMessageFee: 5, freeAccessUsers: ['0xME'] });
  const { view } = open({ tokenId: 42 });
  fireEvent.press(view.getByText('Pat'));
  fireEvent.press(view.getByTestId('send'));
  await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('does not pick someone who takes no messages', async () => {
  mockUsersSearch.mockResolvedValue({ data: { result: [{ ...ZED, dmSettings: { disables: ['NEW_DM'] } }] } });
  const { view } = open({ tokenId: 42 });
  fireEvent.changeText(view.getByPlaceholderText('dm.newDrawer.placeholder'), 'zed');
  await waitFor(() => expect(view.getByText('Zed')).toBeTruthy());
  fireEvent.press(view.getByText('Zed'));
  expect(mockToastError).toHaveBeenCalledWith('dm.newDrawer.dmsOff');
  expect(view.getByTestId('send').props.disabled).toBe(true);
});

it('keeps the caption when collapsed and takes it along to Public chat', () => {
  const { view } = open({ tokenId: 42 });
  const draft = 'Look at this';
  expect(view.queryByPlaceholderText('dm.addCaption')).toBeNull();
  fireEvent.press(view.getByText('dm.addCaption'));
  fireEvent.changeText(view.getByPlaceholderText('dm.addCaption'), draft);
  fireEvent.press(view.getByText('dm.addCaption'));
  expect(view.queryByPlaceholderText('dm.addCaption')).toBeNull();
  fireEvent.press(view.getByText(draft));
  expect(view.getByDisplayValue(draft)).toBeTruthy();
  fireEvent.press(view.getByTestId('share-dm-public-chat'));
  expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.LiveChat, {
    sharedText: draft + '\nhttps://dehub.io/app/post/42',
  });
});

it('sends photos from another app from the sheet; a new post and Public chat still open, but rest once someone is picked', async () => {
  const pick = jest.fn();
  const sending = jest.fn();
  const { view, close } = open({ incoming: { id: '1', text: 'hey', files: [PHOTO('a'), PHOTO('b')] }, onPick: pick, onSending: sending });
  expect(view.getByText('shareIn.title')).toBeTruthy();
  expect(view.queryByText('dm.addCaption')).toBeNull();
  fireEvent.press(view.getByTestId('share-in-new-post'));
  fireEvent.press(view.getByTestId('share-dm-public-chat'));
  expect(pick.mock.calls.map(([p]) => p)).toEqual([{ to: 'post' }, { to: 'public' }]);
  fireEvent.press(view.getByText('Pat'));
  expect(view.getByTestId('share-in-new-post').props.disabled).toBe(true);
  expect(view.getByTestId('share-dm-public-chat').props.disabled).toBe(true);
  fireEvent.press(view.getByTestId('send'));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(sending).toHaveBeenCalled();
  expect(mockSendPhotos).toHaveBeenCalledTimes(1);
  expect(mockSendPhotos).toHaveBeenCalledWith(expect.objectContaining({ caption: 'hey', files: [
    { uri: 'file:///a.jpg', mimeType: 'image/jpeg' }, { uri: 'file:///b.jpg', mimeType: 'image/jpeg' },
  ] }));
  expect(pick).toHaveBeenCalledTimes(2);
});

it('offers no new post for a document', () => {
  const { view } = open({ incoming: { id: '2', files: [{ uri: 'file:///a.pdf', name: 'a.pdf', kind: 'file', mimeType: 'application/pdf' }] }, onPick: jest.fn() });
  expect(view.queryByTestId('share-in-new-post')).toBeNull();
  expect(view.getByText('a.pdf')).toBeTruthy();
});
