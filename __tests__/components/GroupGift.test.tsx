import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import GroupGiftCard from '../../components/Communities/GroupGiftCard';
import GroupGiftSheet from '../../components/Communities/GroupGiftSheet';
import { chatBodyText } from '../../libs/chat-gif';
import { groupGiftId, groupGiftLine } from '../../libs/group-gift';
import { cancelGroupGift, claimGroupGift, sendGroupGift } from '../../services/group-gifts.service';

const ID = '0b8c1f0e-2f64-4f0e-9c56-3a1a8a3f2b11';
let mockGift: any;
let mockBalance = '5000';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Text: 'Text', TextInput: 'TextInput', View: 'View', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: (s: any) => s, absoluteFill: {} }, useWindowDimensions: () => ({ width: 390 }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: mockGift, isLoading: false }),
  useQueryClient: () => ({ setQueryData: (_: any, next: any) => { mockGift = next; }, invalidateQueries: jest.fn() }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../libs', () => ({ formatCompactNumber: String }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../libs/person-name', () => ({ personName: (p: any) => p.username }));
jest.mock('../../libs/chat-token-pay', () => ({ refusedByServer: (e: any) => e.status >= 400 && e.status < 500 }));
jest.mock('../../config/storefront', () => ({ DIGITAL_PURCHASES_ENABLED: true }));
jest.mock('../../navigation/ScreenNames', () => ({ ScreenNames: { Dpay: 'Dpay' } }));
jest.mock('../../hooks/useAppTokens', () => ({ APP_TOKENS_QUERY_KEY: 'app-tokens-me', useAppTokens: () => ({ data: { balance: mockBalance } }) }));
jest.mock('../../services/app-tokens.service', () => { let n = 0; return { newAppTokenKey: () => `key-${++n}` }; });
jest.mock('../../services/group-gifts.service', () => ({ sendGroupGift: jest.fn(), claimGroupGift: jest.fn(), cancelGroupGift: jest.fn(async () => ({})), readGroupGift: jest.fn() }));
jest.mock('../../components/page/PageKit', () => ({ KitButton: (props: any) => require('react').createElement('KitButton', props), useKitColors: () => ({ activeBg: '#fff' }) }));
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../components/common/TokenAmount', () => ({ CoinAmount: 'CoinAmount' }));
jest.mock('../../components/Tip/GiftPicture', () => 'GiftPicture');
jest.mock('../../components/Tip/TipPages', () => ({ tiles }: any) => tiles(100));
jest.mock('../../components/ui/GlassModal', () => (props: any) => props.children);
jest.mock('../../components/ui/DraggableSheet', () => ({ SheetScrollView: 'ScrollView' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Wallet/BuyTokensSheet', () => 'BuyTokensSheet');

const gift = (extra = {}) => ({ id: ID, communityId: 'room', tier: 'rose', sender: { address: '0xsender' }, amount: '100', share: '20', people: 5, taken: 2, faces: [], mine: false, open: true, endsAt: '', ...extra });
const render = async (node: React.ReactElement) => { let tree!: ReactTestRenderer; await act(async () => { tree = create(node); }); return tree; };
const buttons = (tree: ReactTestRenderer) => tree.root.findAllByType('KitButton' as any);
const press = (tree: ReactTestRenderer) => act(async () => { await buttons(tree)[0].props.onPress(); });
const card = (wallet: string | null = '0xme', canTake = true) => <GroupGiftCard id={ID} communityId="room" walletAddress={wallet} canTake={canTake} />;

beforeEach(() => { jest.clearAllMocks(); mockGift = gift(); mockBalance = '5000'; });

it('shows the words of a gift line without its id', () => {
  const content = groupGiftLine('Gift: 100 Tokens for 5 people', ID);
  expect(chatBodyText({ content, message_type: 'gift' })).toBe('Gift: 100 Tokens for 5 people');
  expect(groupGiftId({ content, message_type: 'gift' })).toBe(ID);
  expect(groupGiftId({ content, message_type: 'text' })).toBeNull();
});

it('takes a share, then has nothing more to take', async () => {
  (claimGroupGift as jest.Mock).mockResolvedValue({ gift: gift({ mine: true, taken: 3 }) });
  const tree = await render(card());
  await press(tree);
  expect(claimGroupGift).toHaveBeenCalledWith('0xme', ID);
  await act(async () => { tree.update(card()); });
  expect(buttons(tree)).toHaveLength(0);
});

it('offers nothing to the sender, to outsiders, or for another group', async () => {
  expect(buttons(await render(card('0xSENDER')))).toHaveLength(0);
  expect(buttons(await render(card('0xme', false)))).toHaveLength(0);
  mockGift = gift({ communityId: 'other' });
  expect((await render(card())).toJSON()).toBeNull();
});

it('sends the gift and posts its line', async () => {
  (sendGroupGift as jest.Mock).mockResolvedValue({ gift: gift() });
  const post = jest.fn(async () => {}); const onClose = jest.fn();
  await press(await render(<GroupGiftSheet communityId="room" walletAddress="0xme" post={post} onClose={onClose} />));
  expect(sendGroupGift).toHaveBeenCalledWith('0xme', expect.objectContaining({ tier: 'rose', amount: '100', people: 5 }));
  expect(post).toHaveBeenCalledWith(expect.stringContaining(`[gift:${ID}]`));
  expect(cancelGroupGift).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});

it('takes the gift back when the chat refuses the line', async () => {
  (sendGroupGift as jest.Mock).mockResolvedValue({ gift: gift() });
  await press(await render(<GroupGiftSheet communityId="room" walletAddress="0xme" post={async () => { throw new Error('muted'); }} onClose={() => {}} />));
  expect(cancelGroupGift).toHaveBeenCalledWith(ID);
});

it('keeps its key while the answer is unknown and changes it after a refusal', async () => {
  (sendGroupGift as jest.Mock).mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce({ status: 409 }).mockRejectedValueOnce(new Error('network'));
  const tree = await render(<GroupGiftSheet communityId="room" walletAddress="0xme" post={async () => {}} onClose={() => {}} />);
  await press(tree); await press(tree); await press(tree);
  const keys = (sendGroupGift as jest.Mock).mock.calls.map(call => call[1].key);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

it('offers tokens when the balance is short', async () => {
  mockBalance = '10';
  const tree = await render(<GroupGiftSheet communityId="room" walletAddress="0xme" post={async () => {}} onClose={() => {}} />);
  expect(buttons(tree)[0].props.label).toBe('jackpotPage.getTokens');
});
