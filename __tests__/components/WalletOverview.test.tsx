import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Image: 'Image', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 } }));
jest.mock('../../screens/CommandCentreScreen', () => ({ CommandSections: () => null }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('../../components/NftMarket/CollectedGrid', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../../theme/sceneText', () => ({ useSceneText: () => undefined }));
jest.mock('../../components/Wallet/CoinCard', () => ({ __esModule: true, default: ({ name, amount, ...props }: any) => {
  const h = require('react').createElement;
  return h('Pressable', props, h('Text', null, name), typeof amount === 'string' ? h('Text', null, amount) : amount);
} }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/ChromeSurface', () => 'ChromeSurface');
jest.mock('../../components/Feed/SkeletonBlock', () => 'SkeletonBlock');
jest.mock('../../components/ui/GlassModal', () => ({ visible, children }: any) => visible ? children : null);
jest.mock('../../components/common/PageContentSkeleton', () => 'PageContentSkeleton');
jest.mock('../../components/page/PageKit', () => ({
  ScenePane: ({ children }: any) => children,
  PageSection: ({ children }: any) => children,
  KitButton: ({ label, onPress }: any) => require('react').createElement('Pressable', { accessibilityLabel: label, onPress }),
  PageTabs: () => null,
  useTileGlass: () => ({ frost: null }),
  useSideGap: () => 16, useFlatPage: () => true, usePageTop: (open = 0) => open,
}));
jest.mock('../../components/page/tileGlass', () => ({ SceneLine: ({ children }: any) => children }));
jest.mock('../../components/Feed/DeHubRefreshControl', () => ({ DeHubRefreshControl: 'RefreshControl' }));
const mockAccount = { ownBadgeBalance: 100, balanceData: [], isBanned: false };
const mockSignOut = jest.fn(async () => {});
jest.mock('../../context/AuthContext', () => ({ useUser: () => mockAccount, useProvider: () => ({ authMethod: 'local' }), useAuthActions: () => ({ signOut: mockSignOut }) }));
jest.mock('../../hooks/useWalletBackupStatus', () => ({ useWalletBackupStatus: () => ({ markLocal: jest.fn() }) }));
jest.mock('../../components/common/BannedAccountNotice', () => ({ BannedAccountNotice: 'BannedAccountNotice' }));
jest.mock('../../hooks/useSubscriptionCredits', () => ({ useSubscriptionCredits: () => ({ data: null }) }));
jest.mock('../../hooks/useSurfaceDraft', () => ({ useSurfaceDraft: (_key: string, initial: string) => require('react').useState(initial) }));
jest.mock('../../libs/clipboard.utils', () => ({ copyToClipboard: jest.fn() }));
jest.mock('../../libs/toast', () => ({ toastInfo: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../components/Wallet/TradeSheet', () => 'TradeSheet');
jest.mock('../../components/Wallet/StorageBillRow', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/Wallet/SendCoinSheets', () => ({ COIN_ICONS: {}, SendCoinPicker: 'SendCoinPicker', SendCoinSheet: 'SendCoinSheet' }));
jest.mock('../../components/Wallet/AppTokenSheets', () => ({ AppTokenSendSheet: 'AppTokenSendSheet', AppTokenHistorySheet: 'AppTokenHistorySheet' }));
const mockAppTokens = { enabled: false, settling: false, unknown: false, symbol: undefined as string | undefined };

jest.mock('../../hooks/useAppTokens', () => ({
  useAppTokensEnabled: () => mockAppTokens.enabled,
  useAppTokensSettling: () => mockAppTokens.settling,
  useAppTokensUnknown: () => mockAppTokens.unknown,
  useAppTokens: () => ({
    data: mockAppTokens.enabled || mockAppTokens.symbol
      ? { symbol: mockAppTokens.symbol ?? 'DHB', balance: '1500', entries: [] }
      : undefined,
  }),
}));
jest.mock('../../components/common/AddressInputTools', () => 'AddressInputTools');
jest.mock('../../config/web3.constants', () => ({ NETWORK_URLS: {} }));
jest.mock('../../config/solana.constants', () => ({ SOLANA_MAINNET_CHAIN_ID: 101, SOLANA_SPL_TOKENS: [], getSolanaRpcUrl: () => '' }));
const mockStorefront = { DIGITAL_PURCHASES_ENABLED: true };
// A getter: the factory runs when WalletOverview is imported, before this
// file's own variables exist.
jest.mock('../../config/storefront', () => ({ get DIGITAL_PURCHASES_ENABLED() { return mockStorefront.DIGITAL_PURCHASES_ENABLED; }, useWebPurchaseLinkAllowed: () => false }));
jest.mock('../../components/Wallet/BuyTokensSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('../../libs/token-store', () => ({ TOKEN_STORE_AVAILABLE: false }));
const mockRefresh = jest.fn();
const mockWallet = { address: '0x1111111111111111111111111111111111111111', solanaAddress: null, prices: {} as Record<string, number>, tokens: [] as any[], loading: false, refreshing: false, failedChains: [] as Array<{ id: number; name: string }>, refresh: mockRefresh };
jest.mock('../../hooks/useWalletTokens', () => ({ useWalletTokens: () => mockWallet }));
jest.mock('../../hooks/useRiftTipCredits', () => ({
  RIFT_TIP_PURCHASES_AVAILABLE: false,
  useRiftTipCreditSummary: () => ({}),
}));
jest.mock('../../components/Tip/RiftTipCreditSheet', () => 'RiftTipCreditSheet');
import WalletOverview from '../../components/Wallet/WalletOverview';
import { ScreenNames } from '../../navigation/ScreenNames';

const press = (tree: ReactTestRenderer, label: string) => act(() => tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === label)[0].props.onPress());
afterEach(() => { jest.clearAllMocks(); mockAccount.isBanned = false; mockAppTokens.enabled = false; mockAppTokens.symbol = undefined; mockAppTokens.unknown = false; mockWallet.failedChains = []; mockWallet.tokens = []; mockWallet.prices = {}; mockStorefront.DIGITAL_PURCHASES_ENABLED = true; });

it('offers no buying, staking, bridging or trading in the App Store build', () => {
  mockStorefront.DIGITAL_PURCHASES_ENABLED = false; let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  const labels = tree.root.findAll(node => node.type === 'Pressable').map(node => node.props.accessibilityLabel);
  for (const hidden of ['wallet.buy', 'wallet.stake', 'nav.bridge', 'wallet.trade']) expect(labels).not.toContain(hidden);
  expect(labels).toEqual(expect.arrayContaining(['wallet.send', 'wallet.receive']));
  act(() => tree.unmount());
});

it('offers no Bridge while tokens are one in-app balance', () => {
  mockAppTokens.enabled = true; let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  const labels = tree.root.findAll(node => node.type === 'Pressable').map(node => node.props.accessibilityLabel);
  expect(labels).not.toContain('nav.bridge');
  expect(labels).toEqual(expect.arrayContaining(['wallet.send', 'wallet.receive']));
  act(() => tree.unmount());
});

it('opens the wallet actions immediately even when balances have not loaded', () => {
  const buy = jest.fn(); const stake = jest.fn(); let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={buy} onStake={stake} />); });
  press(tree, 'wallet.buy'); expect(buy).toHaveBeenCalledTimes(1);
  press(tree, 'wallet.stake'); expect(stake).toHaveBeenCalledTimes(1);
  press(tree, 'wallet.trade'); expect(tree.root.findByType('TradeSheet' as any).props.visible).toBe(true);
  press(tree, 'wallet.receive'); expect(tree.root.findAllByType('Svg' as any)).toHaveLength(1);
  expect(tree.root.findAll(node => node.type === 'Text' && node.props.children === mockWallet.address)).toHaveLength(1);
  act(() => tree.unmount());
});

it('opens RIFT history without offering an app-token transfer on iOS', () => {
  mockStorefront.DIGITAL_PURCHASES_ENABLED = false;
  mockAppTokens.symbol = 'RIFT';
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  press(tree, 'Tokens, 1,500');
  const history = tree.root.findByType('AppTokenHistorySheet' as any);
  expect(history.props.open).toBe(true);
  expect(history.props.onSend).toBeUndefined();
  expect(tree.root.findAllByType('AppTokenSendSheet' as any)).toHaveLength(0);
  act(() => tree.unmount());
});

it('offers retry for failed networks without hiding the action buttons', () => {
  mockWallet.failedChains = [{ id: 1, name: 'Ethereum' }]; let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  press(tree, 'common.retry'); expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === 'wallet.send')).toHaveLength(1);
  act(() => tree.unmount());
});

it('goes straight to Tokens when that is all there is to send', () => {
  mockAppTokens.enabled = true; let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  expect(tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === 'Tokens, 1,500')).toHaveLength(1);
  press(tree, 'wallet.send');
  expect(tree.root.findByType('AppTokenSendSheet' as any).props.open).toBe(true);
  expect(tree.root.findByType('SendCoinPicker' as any).props.visible).toBe(false);
  act(() => tree.unmount());
});

it('offers every coin held, Solana included, but never the on-chain copy of our own', () => {
  mockAppTokens.enabled = true; let tree!: ReactTestRenderer;
  const held = (symbol: string, chainId: number, balance: string) => ({ address: `${symbol}${chainId}`, symbol, name: symbol, decimals: 6, chainId, balance });
  const sol = held('SOL', 101, '2'); const usdc = held('USDC', 8453, '50');
  mockWallet.tokens = [held('DHB', 8453, '900'), usdc, held('USDT', 56, '0'), sol];
  mockWallet.prices = { SOL: 200, USDC: 1 };
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  press(tree, 'wallet.send');
  const picker = () => tree.root.findByType('SendCoinPicker' as any).props;
  expect(picker()).toMatchObject({ visible: true, tokensBalance: '1500', coins: [sol, usdc] });
  act(() => picker().onPick(sol));
  expect(picker().visible).toBe(false);
  expect(tree.root.findByType('SendCoinSheet' as any).props.coin).toBe(sol);
  act(() => tree.unmount());
});

it('hides legacy holdings while showing the app balance', () => {
  mockAppTokens.enabled = true;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  expect(tree.root.findAll(node => node.type === 'Text' && node.props.children === 'wallet.legacyDhb')).toHaveLength(0);
  expect(tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === 'Tokens, 1,500')).toHaveLength(1);
  act(() => tree.unmount());
});

it('draws a placeholder, never the old holdings or a zero, until the balance is known', () => {
  mockAppTokens.settling = true;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  const numbers = () => tree.root.findAll(node => node.type === 'Text' && /^[\d,.]+$/.test(String(node.props.children)));
  expect(numbers()).toHaveLength(0);
  expect(tree.root.findAllByType('SkeletonBlock' as any).length).toBeGreaterThan(0);
  mockAppTokens.settling = false; mockAppTokens.enabled = true;
  act(() => { tree.update(<WalletOverview onBuy={jest.fn()} onStake={() => undefined} />); });
  expect(numbers().length).toBeGreaterThan(0);
  act(() => tree.unmount());
});

it('shows a dash, never a zero, when the balance could not be read', () => {
  mockAppTokens.unknown = true; let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  expect(tree.root.findAll((node) => node.props.children === '—').length).toBeGreaterThan(0);
  act(() => tree.unmount());
});

it('gives a banned account its money and the way out, but nothing to buy', () => {
  mockAccount.isBanned = true; mockAppTokens.enabled = true; let tree!: ReactTestRenderer;
  act(() => { tree = create(<WalletOverview onBuy={jest.fn()} onStake={jest.fn()} />); });
  const labels = tree.root.findAll(node => node.type === 'Pressable').map(node => node.props.accessibilityLabel);
  for (const hidden of ['wallet.buy', 'wallet.stake', 'nav.bridge']) expect(labels).not.toContain(hidden);
  expect(labels).toEqual(expect.arrayContaining(['wallet.send', 'wallet.receive', 'staking.appUnstake']));
  expect(tree.root.findAllByType('BannedAccountNotice' as any)).toHaveLength(1);
  const logOut = tree.root.findByType('ScreenHeader' as any).props.rightContent;
  let button!: ReactTestRenderer;
  act(() => { button = create(logOut); });
  act(() => button.root.findByType('Pressable' as any).props.onPress());
  expect(mockSignOut).toHaveBeenCalledTimes(1);
  act(() => { button.unmount(); tree.unmount(); });
});
