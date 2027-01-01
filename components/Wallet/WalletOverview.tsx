import React, { useMemo, useState } from 'react';
import { getDefaultChainId } from '../../libs/defaultChain';
import { AppState, Linking, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CommandSections } from '../../screens/CommandCentreScreen';
import { TAB_BAR_CONTENT_INSET } from '../../navigation/tabBarLayout';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { ethers } from 'ethers';
import Svg, { Path } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import ScreenHeader from '../ScreenHeader';
import GlassModal from '../ui/GlassModal';
import ChromeSurface from '../ui/ChromeSurface';
import Icon, { type IconName } from '../ui/Icon';
import SkeletonBlock from '../Feed/SkeletonBlock';
import { KitButton, PageSection, PageTabs, ScenePane, useFlatPage, usePageTop, useSideGap, useTileGlass } from '../page/PageKit';
import { DeHubRefreshControl } from '../Feed/DeHubRefreshControl';
import { useAuthActions, useProvider, useUser } from '../../context/AuthContext';
import { useBannedAccount } from '../../hooks/useBannedAccount';
import { useWalletBackupStatus } from '../../hooks/useWalletBackupStatus';
import { BannedAccountNotice } from '../common/BannedAccountNotice';
import { HIDDEN_BALANCE, setBalanceHidden, useBalanceHidden } from '../../libs/balancePrivacy';
import { useWalletTokens } from '../../hooks/useWalletTokens';
import { useSubscriptionCredits } from '../../hooks/useSubscriptionCredits';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { dhbBreakdown } from '../../libs/dhb-position';
import { groupWalletTokens, readWalletTokenMetadata, saveWalletToken, WALLET_CHAINS, type WalletGroup, type WalletToken, type TokenMetadata } from '../../libs/wallet-tokens';
import { copyToClipboard } from '../../libs/clipboard.utils';
import { toastError, toastInfo, toastSuccess } from '../../libs/toast';
import { ScreenNames } from '../../navigation/ScreenNames';
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from '../../config/storefront';
import { openWebPurchase } from '../common/WebPurchaseLink';
import { FIELD_TEXT } from '../../theme/inputs';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import CoinCard from './CoinCard';
import TradeSheet from './TradeSheet';
import { COIN_ICONS, SendCoinPicker, SendCoinSheet } from './SendCoinSheets';
import { AppTokenHistorySheet, AppTokenSendSheet } from './AppTokenSheets';
import StorageBillRow from './StorageBillRow';
import RiftTipCreditSheet from '../Tip/RiftTipCreditSheet';
import BuyTokensSheet from './BuyTokensSheet';
import { TOKEN_STORE_AVAILABLE } from '../../libs/token-store';
import { RIFT_TIP_PURCHASES_AVAILABLE, useRiftTipCreditSummary } from '../../hooks/useRiftTipCredits';
import { useAppTokens, useAppTokensEnabled, useAppTokensSettling, useAppTokensUnknown } from '../../hooks/useAppTokens';
import { formatCount } from '../../libs/format-count';
import { tokenLabel, tokenName, tokensWord } from '../../libs/token-label';
import CollectedGrid from '../NftMarket/CollectedGrid';

const plainDollars = (value: number) => value > 0 && value < 0.01 ? '<$0.01' : `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plainAmount = (value: number) => value > 0 && value < 0.01 ? '<0.01' : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** Under one coin keeps three figures: 0.021 ETH is not 0.02. */
const cardAmount = (value: number) => value >= 0.0001 && value < 1 ? String(Number(value.toPrecision(3))) : plainAmount(value);
const networkName = (chainId: number) => WALLET_CHAINS.find(chain => chain.id === chainId)?.name || String(chainId);

function Action({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  // Size lives on a plain View: in light themes the tone pass re-wraps
  // Pressable style functions and drops them, which shrank these tiles to
  // their text.
  const [pressed, setPressed] = useState(false);
  const { pane, frost } = useTileGlass();
  return <View style={[s.action, pane, pressed && { opacity: 0.65 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} style={s.actionPress}>
      {pane ? frost : <ChromeSurface radius={12} />}
      <Icon name={icon} size={20} color="#fff" />
      <Text numberOfLines={1} adjustsFontSizeToFit style={s.actionLabel}>{label}</Text>
    </Pressable>
  </View>;
}
function TokenIcon({ symbol }: { symbol: string }) {
  return COIN_ICONS[symbol] ? <Image source={COIN_ICONS[symbol]} style={s.tokenIcon} /> : <View style={[s.tokenIcon, s.unknownIcon]}><Text style={s.muted}>{symbol.slice(0, 3)}</Text></View>;
}
function AddressQr({ address }: { address: string }) {
  const qr = useMemo(() => {
    const code = qrcode(0, 'M'); code.addData(address); code.make();
    const size = code.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x + 4},${y + 4}h1v1h-1z`;
    return { size: size + 8, path };
  }, [address]);
  return <View style={s.qr}><Svg width={200} height={200} viewBox={`0 0 ${qr.size} ${qr.size}`}><Path fill="#000" d={qr.path} /></Svg></View>;
}

// Peer handles payment verification. Never infer settlement from a browser return.
const PEER_BUY = 'https://app.peer.xyz/buy';
const PEER_METHODS = [
  ['Revolut', '/revolut'], ['Wise', '/wise'], ['PayPal', '/paypal'],
  ['Venmo', '/venmo'], ['Cash App', '/cashapp'], ['Zelle', '/zelle'], ['UPI', '/upi'],
] as const;
const BASE_USDC_ADDRESS = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';

export default function WalletOverview({ onBuy, onStake }: { onBuy: () => void; onStake: () => void }) {
  const [riftCreditsOpen, setRiftCreditsOpen] = useState(false);
  const { pane: tile, frost: tileFrost } = useTileGlass();
  const side = useSideGap();
  const pageTop = usePageTop();
  const flat = useFlatPage();
  const riftCredits = useRiftTipCreditSummary(DIGITAL_PURCHASES_ENABLED).data;
  const webCheckoutAllowed = useWebPurchaseLinkAllowed();
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const user = useUser();
  // A banned account only has this page: see it and take its money out, no buying in.
  const { isBanned } = useBannedAccount();
  const { authMethod } = useProvider();
  const walletAddress = ((user as any)?.walletAddress || (user as any)?.address || '') as string;
  const wallet = useWalletTokens();
  const amountsHidden = useBalanceHidden();
  const format = (value: number) => amountsHidden ? HIDDEN_BALANCE : plainAmount(value);
  const dollars = (value: number) => amountsHidden ? HIDDEN_BALANCE : plainDollars(value);
  const { data: credits } = useSubscriptionCredits();
  // The app-token ledger supplies the in-app balance and Send action.
  const appTokensOn = useAppTokensEnabled();
  const settling = useAppTokensSettling();
  const unknown = useAppTokensUnknown();
  const { data: appTokens, refetch: refreshAppTokens } = useAppTokens(appTokensOn || !DIGITAL_PURCHASES_ENABLED);
  // The App Store wallet can show the balance without offering app-token sends.
  const showAppTokens = appTokensOn || (!DIGITAL_PURCHASES_ENABLED && appTokens?.symbol === 'RIFT');
  const appDhb = Number(appTokens?.balance ?? 0);
  const appPosition = appDhb + Number(appTokens?.staked ?? 0);
  const appTokenLabel = tokensWord();
  const [appSend, setAppSend] = useState(false);
  const [appHistory, setAppHistory] = useState(false);
  const [buyTokens, setBuyTokens] = useState(false);
  const [search, setSearch] = useSurfaceDraft('wallet:search', '');
  const [group, setGroup] = useState<WalletGroup | null>(null);
  const [receive, setReceive] = useState(false);
  const [peerOwner, setPeerOwner] = useState<string | null>(null);
  const peerAddress = DIGITAL_PURCHASES_ENABLED && !isBanned && ethers.utils.isAddress(wallet.address) && wallet.address !== ethers.constants.AddressZero ? wallet.address : null;
  const peerOpen = !!peerAddress && peerAddress === peerOwner;
  const peerUsdc = wallet.tokens.find(token => token.chainId === 8453 && token.address.toLowerCase() === BASE_USDC_ADDRESS);
  React.useEffect(() => {
    if (!peerOpen) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void wallet.refresh();
    });
    return () => subscription.remove();
  }, [peerOpen, wallet.refresh]);
  const openPeer = (path: '' | typeof PEER_METHODS[number][1]) => {
    void Linking.openURL(PEER_BUY + path).catch(() => toastInfo(t('wallet.peer.error', { defaultValue: 'Could not open Peer. Try again.' })));
  };
  const [receiveNetwork, setReceiveNetwork] = useState('evm');
  const [send, setSend] = useState<WalletToken | null>(null);
  const [sendPicker, setSendPicker] = useState<{ coins: WalletToken[]; withTokens: boolean } | null>(null);
  const [trade, setTrade] = useState(false);
  const [importing, setImporting] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const groups = useMemo(() => groupWalletTokens(wallet.tokens), [wallet.tokens]);
  const query = search.trim().toLowerCase();
  const visible = groups.filter(item => !(appTokensOn && item.symbol === 'DHB') && `${item.symbol} ${item.name} ${tokenLabel(item.symbol)}`.toLowerCase().includes(query) && (item.amount > 0 || item.unknown || item.tokens.some(token => token.isCustom)));
  const rows = dhbBreakdown(user).rows;
  const staked = rows.reduce((sum, row) => sum + row.staked, 0);
  const usd = wallet.tokens.reduce(
    (sum, token) => (appTokensOn && token.symbol === 'DHB' ? sum : sum + Number(token.balance || 0) * (wallet.prices[token.symbol] || 0)),
    (appTokensOn ? appPosition : staked) * (wallet.prices.DHB || 0),
  );
  const total = settling || unknown || wallet.loading || !wallet.tokens.length || !Object.keys(wallet.prices).length || (wallet.failedChains.length && usd === 0)
    ? '—' : amountsHidden ? HIDDEN_BALANCE : `${wallet.failedChains.length ? '≈ ' : ''}$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const [tab, setTab] = useState<'tokens' | 'nfts' | 'activity'>('tokens');
  const tokensTab = appTokenLabel.charAt(0).toUpperCase() + appTokenLabel.slice(1);
  const receiveAddress = receiveNetwork === 'solana' && wallet.solanaAddress ? wallet.solanaAddress : wallet.address;
  // Everything held on a network. Our own coin moves as in-app Tokens instead.
  const worth = (token: WalletToken) => Number(token.balance) * (wallet.prices[token.symbol] || 0);
  const sendable = wallet.tokens.filter(token => !(appTokensOn && token.symbol === 'DHB')).sort((a, b) => worth(b) - worth(a));

  // One coin to choose from needs no question; a coin on several networks does.
  function openSend(tokens: WalletToken[], withTokens = false) {
    setGroup(null);
    const coins = tokens.filter(token => Number(token.balance) > 0);
    if (withTokens && !coins.length) setAppSend(true);
    else if (!withTokens && coins.length === 1) setSend(coins[0]);
    else if (coins.length) setSendPicker({ coins, withTokens });
    else toastInfo(t('wallet.noTokensToSend'));
  }

  return <View style={s.screen}>
    <ScreenHeader title={t('wallet.title')} icon="wallet" rightContent={isBanned ? <LogOutButton /> : undefined} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingTop: pageTop }]}
      refreshControl={<DeHubRefreshControl refreshing={wallet.refreshing} onRefresh={() => {
        void wallet.refresh();
        if (showAppTokens) void refreshAppTokens();
      }} />}>
      {isBanned && <BannedAccountNotice held={appTokens?.held} />}
      <PageSection>
        <View style={s.balanceRow}>
          {settling
            ? <View style={s.totalRoom}><SkeletonBlock style={s.totalBar} /></View>
            : <Text accessibilityLabel={`${t('wallet.totalWalletValue')} ${total}`} numberOfLines={1} adjustsFontSizeToFit style={s.total}>{total}</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={amountsHidden ? t('wallet.showBalance') : t('wallet.hideBalance')} accessibilityState={{ selected: amountsHidden }} onPress={() => setBalanceHidden(!amountsHidden)} hitSlop={13}><Icon name={amountsHidden ? 'EyeOff' : 'Eye'} size={18} color="#aaa" /></Pressable>
          {!settling && !unknown && !appTokensOn && <Pressable accessibilityRole="button" accessibilityLabel={t('common.moreInfo')} onPress={() => setBreakdown(!breakdown)} hitSlop={10}><Icon name="Info" size={18} color="#aaa" /></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={t('wallet.copyAddress')} onPress={() => setReceive(true)} hitSlop={10} style={s.copyAddress}>
            <Icon name="Copy" size={18} color="#aaa" />
          </Pressable>
        </View>
        {breakdown && !appTokensOn && <View style={s.sectionGap}>
          <Text style={s.muted}>{t('assets.dhbPositionNote')}</Text>
          {rows.map(row => <View key={row.chain} style={s.listRow}><Text style={s.label}>{row.chain}</Text><Text style={s.muted}>{format(row.wallet)} {t('assets.held')} · {format(row.staked)} {t('assets.staked')}</Text></View>)}
        </View>}
      </PageSection>
      {/* On the plain themes a line ends the balance above: the buttons stand clear of it. */}
      <View style={[s.inset, flat ? { paddingTop: 16 } : { gap: 10 }]}>
        <View style={{ paddingHorizontal: side, gap: 10 }}>
        <View style={s.actions}>
          <Action label={t('wallet.receive')} icon="ArrowDownToLine" onPress={() => setReceive(true)} />
          <Action label={t('wallet.send')} icon="Send" onPress={() => openSend(sendable, appTokensOn)} />
          {/* Tokens are bought with the phone's own store (App Store / Google
              Play). Crypto buying and trading stay off in the App
              Store build (config/storefront, guideline 3.1.1). */}
          {!isBanned && appTokensOn && TOKEN_STORE_AVAILABLE && (
            <Action label={t('wallet.buy')} icon="ShoppingCart" onPress={DIGITAL_PURCHASES_ENABLED ? onBuy : () => setBuyTokens(true)} />
          )}
          {!isBanned && !appTokensOn && RIFT_TIP_PURCHASES_AVAILABLE && (
            <Action label={t('tokenStore.title', { defaultValue: 'Buy tokens' })} icon="ShoppingCart" onPress={() => setRiftCreditsOpen(true)} />
          )}
          {!isBanned && !DIGITAL_PURCHASES_ENABLED && !appTokensOn && !RIFT_TIP_PURCHASES_AVAILABLE && webCheckoutAllowed && (
            <Action label={t('wallet.buy')} icon="ShoppingCart" onPress={() => { openWebPurchase('/app/buy'); }} />
          )}
          {!isBanned && DIGITAL_PURCHASES_ENABLED && !(appTokensOn && TOKEN_STORE_AVAILABLE) && (
            <Action label={t('wallet.buy')} icon="ShoppingCart" onPress={onBuy} />
          )}
          {(DIGITAL_PURCHASES_ENABLED || appTokensOn) && <Action label={isBanned ? t('staking.appUnstake') : t('wallet.stake')} icon="Lock" onPress={onStake} />}
          {DIGITAL_PURCHASES_ENABLED && <>
            <Action label={t('wallet.trade')} icon="ChartNoAxesColumn" onPress={() => setTrade(true)} />
          </>}
        </View>
        {DIGITAL_PURCHASES_ENABLED && !!riftCredits && riftCredits.balance > 0 && (
          <View style={s.sectionGap}>
            <Text style={s.label}>{tokensWord()}</Text>
            <Text style={s.muted}>{t('riftTipCredits.balance', { defaultValue: '{{amount}} tokens available', amount: format(riftCredits.balance) })}</Text>
          </View>
        )}
        </View>
        <PageTabs style={{ paddingHorizontal: side }} value={tab} onChange={setTab} tabs={[
          { id: 'tokens', label: tokensTab },
          ...(walletAddress ? [{ id: 'nfts' as const, label: t('collected.walletTitle', { defaultValue: 'NFTs' }) }] : []),
          ...(!isBanned && walletAddress ? [{ id: 'activity' as const, label: t('nav.activity', { defaultValue: 'Activity' }) }] : []),
        ]} />
        <View style={[s.inset, { paddingHorizontal: side }]}>
        {tab === 'tokens' && <>
        {(groups.length > 6 || !!query) && <View style={[s.search, tile]}>
          {tileFrost}
          <Icon name="Search" size={18} color="#999" />
          <TextInput accessibilityLabel={t('wallet.searchTokens')} placeholder={t('wallet.searchTokens')} placeholderTextColor="#999" value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} style={[s.searchInput, FIELD_TEXT]} />
        </View>}
        {wallet.failedChains.length > 0 && <View style={s.notice}>
          <Text style={s.muted}>{t('common.failedToLoad')}: {wallet.failedChains.map(chain => chain.name).join(', ')}</Text>
          <KitButton label={t('common.retry')} variant="quiet" onPress={() => { void wallet.refresh(); }} />
        </View>}
        <View style={s.cards}>
          {(showAppTokens || settling) && (!query || `dhb dehub rift riftn tokens ${appTokenLabel}`.toLowerCase().includes(query)) && <CoinCard
            symbol="DHB" icon={COIN_ICONS.DHB} name={appTokenLabel}
            accessibilityLabel={appTokens ? `${appTokenLabel}, ${format(appDhb)}` : appTokenLabel}
            amount={settling ? <SkeletonBlock style={s.valueBar} /> : appTokens ? format(appDhb) : '—'}
            worth={!appTokens || amountsHidden ? undefined : [
              wallet.prices.DHB ? dollars(appDhb * wallet.prices.DHB) : '',
              Number(appTokens.staked) > 0 ? t('appTokens.stakedBalance', { amount: formatCount(Number(appTokens.staked)), defaultValue: '{{amount}} staked' }) : '',
            ].filter(Boolean).join(' · ')}
            onPress={() => setAppHistory(true)}
          />}
          {/* Where the coins will land, so nothing moves when they come. */}
          {wallet.loading && wallet.tokens.length === 0
            ? [0, 1, 2].map(i => <View key={i} style={s.cardRoom}><SkeletonBlock style={s.cardBar} /></View>)
            : visible.map(item => <CoinCard
              key={item.symbol} symbol={item.symbol} icon={COIN_ICONS[item.symbol]} name={tokenName(item.symbol)}
              accessibilityLabel={`${tokenLabel(item.symbol)}, ${item.unknown ? t('common.failedToLoad') : format(item.amount)}`}
              amount={item.unknown && !(item.amount > 0) ? '—' : `${item.unknown && !amountsHidden ? '≈ ' : ''}${amountsHidden ? HIDDEN_BALANCE : cardAmount(item.amount)}`}
              worth={!item.unknown && wallet.prices[item.symbol] && item.amount > 0 ? dollars(item.amount * wallet.prices[item.symbol]) : undefined}
              onPress={() => setGroup(item)}
            />)}
        </View>
        {!wallet.loading && !visible.length && !wallet.failedChains.length && !showAppTokens && !settling && <Text style={s.empty}>{t(query ? 'common.noResults' : 'wallet.zeroBalance')}</Text>}
        {(!query && (showAppTokens || !!credits?.tokens || !!peerAddress)) && <ScenePane gutter={side}>
        {showAppTokens && <StorageBillRow address={wallet.address} />}
        {!!credits?.tokens && <Pressable style={s.tokenRow} onPress={() => toastInfo(t('credits.untradableTokens'))}>
          <TokenIcon symbol="DHB" /><View style={s.tokenName}><Text style={s.label}>{t('credits.subscriptionTokens')}</Text><Text style={s.muted}>{t('credits.subscriptionTokensOnly')}</Text></View><Text style={s.label}>{format(credits.tokens)}</Text>
        </Pressable>}
        {peerAddress && <Pressable accessibilityRole="button" style={s.tokenRow} onPress={() => setPeerOwner(peerAddress)}>
          <View style={s.rowIcon}><Icon name="Globe" size={18} color="#fff" /></View>
          <Text style={[s.label, { flex: 1 }]}>{t('wallet.peer.title', { defaultValue: 'Buy USDC with Peer' }) + ' · Base'}</Text>
        </Pressable>}
        </ScenePane>}
        <KitButton style={flat ? undefined : s.underPane} label={t('wallet.importCustomToken')} variant="quiet" icon={<Icon name="Plus" size={18} color="#fff" />} onPress={() => setImporting(true)} />
        {isBanned && authMethod === 'local' && <WalletBackup />}
        </>}
        {/* NFTs held on every chain, Polygon included (Requests b4faaa3c). */}
        {tab === 'nfts' && !!walletAddress && <CollectedGrid
          address={walletAddress}
          own
          showSwitch={!isBanned}
          quickRemove={!isBanned}
          horizontalInset={side}
        />}
        </View>
      </View>
      {/* Sections bring their own side space: inside the inset above they sat in twice as far. */}
      {tab === 'activity' && !isBanned && !!walletAddress && <View style={flat ? undefined : s.sections}><CommandSections parts={["activity", "subscriptions"]} /></View>}
    </ScrollView>

    {peerAddress && <GlassModal visible={peerOpen} onClose={() => setPeerOwner(null)} presentation="bottom" scrollable>
      <View style={s.sheet}>
        <Text style={s.title}>{t('wallet.peer.title', { defaultValue: 'Buy USDC with Peer' })}</Text>
        <Text style={s.muted}>{t('wallet.peer.guide', { defaultValue: 'Choose USDC on Base. Check fees, holds and the receiving wallet before paying the seller. Peer may require its app or browser extension.' })}</Text>
        <View style={s.notice}>
          <Text style={s.muted}>{t('wallet.peer.address', { defaultValue: 'Your Riftn address on Base' })}</Text>
          <Text selectable style={s.address}>{peerAddress}</Text>
          <KitButton variant="quiet" label={t('wallet.copyAddress')} onPress={() => { copyToClipboard(peerAddress); toastSuccess(t('wallet.addressCopied')); }} />
        </View>
        <Text style={s.muted}>{t('wallet.peer.transfer', { defaultValue: 'If Peer pays a different wallet you control, send the USDC from there to this address on Base. Verify the full address before sending. Buying USDC does not buy Riftn tokens.' })}</Text>
        <Text style={s.muted}>{t('wallet.peerCardEligibility', { defaultValue: 'Check each Peer offer to see whether you can pay by debit or credit card.' })}</Text>
        <View style={s.actions}>
          {PEER_METHODS.map(([name, path]) => (
            <View key={path} style={{ flexBasis: '46%', flexGrow: 1 }}>
              <KitButton variant="quiet" label={name} onPress={() => openPeer(path)} />
            </View>
          ))}
        </View>
        <KitButton label={t('wallet.peer.more', { defaultValue: 'All payment methods' })} onPress={() => openPeer('')} />
        <Text style={s.label}>{t('wallet.peer.balance', { defaultValue: 'Base USDC balance' })} · {amountsHidden ? HIDDEN_BALANCE : peerUsdc?.balance ?? '—'}</Text>
        <KitButton variant="quiet" label={t('wallet.peer.refresh', { defaultValue: 'Refresh balance' })} onPress={() => { void wallet.refresh(); }} />
        {Number(peerUsdc?.balance) > 0 && <KitButton label={t('wallet.trade')} onPress={() => { setPeerOwner(null); setTrade(true); }} />}
      </View>
    </GlassModal>}
    <GlassModal visible={receive} onClose={() => setReceive(false)} presentation="bottom" scrollable>
      <View style={s.sheet}>
        <Text style={s.title}>{t('wallet.receiveTokens')}</Text>
        {wallet.solanaAddress && <PageTabs style={{ paddingHorizontal: 0 }} value={receiveNetwork} onChange={setReceiveNetwork} tabs={[{ id: 'evm', label: t('wallet.evmAddressLabel') }, { id: 'solana', label: 'Solana' }]} />}
        <Text style={s.muted}>{t(receiveNetwork === 'solana' ? 'wallet.solanaAddressHint' : 'wallet.receiveDescription')}</Text>
        {!!receiveAddress && <AddressQr address={receiveAddress} />}
        <Text selectable style={s.address}>{receiveAddress}</Text>
        <KitButton label={t('wallet.copyAddress')} onPress={() => { void copyToClipboard(receiveAddress); toastSuccess(t('wallet.addressCopied')); }} />
      </View>
    </GlassModal>
    <GlassModal visible={!!group} onClose={() => setGroup(null)} presentation="bottom" scrollable>
      {group && <View style={s.sheet}>
        <Text style={s.title}>{tokenName(group.symbol)} · {format(group.amount)}</Text>
        {group.tokens.map(token => <View key={`${token.chainId}:${token.address}`} style={s.listRow}><Text style={s.label}>{networkName(token.chainId)}</Text><Text style={s.muted}>{token.balance === null ? '—' : format(Number(token.balance))}</Text></View>)}
        <View style={s.actions}>
          <Action label={t('wallet.send')} icon="Send" onPress={() => openSend(group.tokens)} />
          <Action label={t('wallet.receive')} icon="ArrowDownToLine" onPress={() => { setReceiveNetwork(group.tokens.every(token => token.chainId === 101) ? 'solana' : 'evm'); setGroup(null); setReceive(true); }} />
          {DIGITAL_PURCHASES_ENABLED && <Action label={t('wallet.trade')} icon="ArrowLeftRight" onPress={() => { const dhb = group.symbol === 'DHB'; setGroup(null); if (dhb) setTrade(true); else navigation.navigate(ScreenNames.Dex); }} />}
        </View>
      </View>}
    </GlassModal>
    <SendCoinPicker visible={!!sendPicker} onClose={() => setSendPicker(null)} coins={sendPicker?.coins ?? []}
      tokensBalance={sendPicker?.withTokens ? appTokens?.balance ?? '0' : null}
      onPick={token => { setSendPicker(null); setSend(token); }}
      onPickTokens={() => { setSendPicker(null); setAppSend(true); }} />
    {send && <SendCoinSheet key={`${send.chainId}:${send.address}`} coin={send} evmAddress={wallet.address} solanaAddress={wallet.solanaAddress} onClose={() => setSend(null)} onSent={() => { void wallet.refresh(); }} />}
    <TradeSheet visible={trade} onClose={() => setTrade(false)} address={wallet.address} />
    {appTokensOn && <AppTokenSendSheet open={appSend} onClose={() => setAppSend(false)} />}
    {appTokensOn && TOKEN_STORE_AVAILABLE && <BuyTokensSheet open={buyTokens} onClose={() => setBuyTokens(false)} />}
    {RIFT_TIP_PURCHASES_AVAILABLE && riftCreditsOpen && <RiftTipCreditSheet visible onClose={() => setRiftCreditsOpen(false)} />}
    {showAppTokens && <AppTokenHistorySheet
      open={appHistory}
      onClose={() => setAppHistory(false)}
      onSend={appTokensOn ? () => setAppSend(true) : undefined}
    />}
    {importing && <ImportTokenSheet onClose={() => setImporting(false)} onImported={() => { setImporting(false); void wallet.refresh(); }} />}
  </View>;
}

/** The menu is closed to a banned account, so the way out sits on the wallet. */
function LogOutButton() {
  const { t } = useTranslation();
  const { signOut } = useAuthActions();
  const [leaving, setLeaving] = useState(false);
  const leave = async () => {
    if (leaving) return;
    setLeaving(true);
    try { await signOut(); }
    catch (error) { toastError(error, t('settings.logoutFailed')); }
    finally { setLeaving(false); }
  };
  return <Pressable accessibilityRole="button" disabled={leaving} onPress={() => { void leave(); }} hitSlop={8}>
    <View style={[s.logOut, leaving && { opacity: 0.5 }]}>
      <Icon name="LogOut" size={16} color="#fff" />
      <Text style={s.logOutLabel}>{t('sidebar.logOut')}</Text>
    </View>
  </Pressable>;
}

/** The recovery phrase and key, normally in Settings, so the wallet can move elsewhere. */
function WalletBackup() {
  const { t } = useTranslation();
  const backup = useWalletBackupStatus(true);
  const [open, setOpen] = useState(false);
  // Loaded on demand: it brings the wallet encryption with it.
  const BackupWalletModal = open ? require('../Settings/BackupWalletModal').default : null;
  return <>
    <KitButton variant="quiet" label={t('walletBackup.title')} onPress={() => setOpen(true)} />
    {BackupWalletModal && <BackupWalletModal visible onClose={() => setOpen(false)} onBackedUp={backup.markLocal} />}
  </>;
}

function ImportTokenSheet({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const { t } = useTranslation();
  const [chain, setChain] = useState(() => String(getDefaultChainId()));
  const [address, setAddress] = useState('');
  const [token, setToken] = useState<TokenMetadata | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function lookup() {
    setBusy(true); setError('');
    try { setToken(await readWalletTokenMetadata(address.trim(), Number(chain))); }
    catch { setError(t('wallet.cannotReadContract')); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!token || busy) return;
    setBusy(true);
    try { await saveWalletToken(token); toastSuccess(t('wallet.imported', { symbol: tokenLabel(token.symbol) })); onImported(); }
    catch { setError(t('common.somethingWentWrong')); }
    finally { setBusy(false); }
  }
  return <GlassModal visible onClose={onClose} presentation="bottom" scrollable>
    <View style={s.sheet}>
      <Text style={s.title}>{t('wallet.importCustomToken')}</Text>
      <PageTabs style={{ paddingHorizontal: 0 }} value={chain} onChange={id => { setChain(id); setToken(null); setError(''); }} tabs={WALLET_CHAINS.map(item => ({ id: String(item.id), label: item.name }))} />
      <TextInput accessibilityLabel={t('wallet.tokenContractAddress')} placeholder={t('wallet.tokenContractAddress')} placeholderTextColor="#999" value={address} onChangeText={value => { setAddress(value); setToken(null); }} editable={!busy} autoCapitalize="none" autoCorrect={false} style={[s.input, FIELD_TEXT]} />
      {!!error && <Text style={s.error}>{error}</Text>}
      {token && <Text style={s.label}>{token.name} · {tokenLabel(token.symbol)} · {token.decimals} {t('wallet.decimals')}</Text>}
      <KitButton label={busy ? t('wallet.lookingUp') : token ? t('wallet.importToken', { symbol: tokenLabel(token.symbol) }) : t('wallet.lookUpToken')} disabled={busy || !address.trim()} onPress={() => { void (token ? save() : lookup()); }} />
    </View>
  </GlassModal>;
}

const s = StyleSheet.create({
  screen: { flex: 1 }, logOut: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 8 }, logOutLabel: { color: '#fff', fontSize: 13, fontWeight: '600' }, content: { paddingBottom: TAB_BAR_CONTENT_INSET + 16 }, inset: { gap: 16 }, /** The pane above brings the gap itself. */ underPane: { marginTop: -10 },
  copyAddress: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  eyebrow: { color: '#aaa', fontSize: 13, marginBottom: 12 }, balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  total: { flexShrink: 1, color: '#fff', fontSize: 30, lineHeight: 41, height: 41, fontWeight: '700' }, totalRoom: { flexShrink: 1, height: 41, justifyContent: 'center' }, totalBar: { width: 132, height: 26, borderRadius: 6 }, valueBar: { width: 56, height: 15, marginVertical: 3 }, title: { color: '#fff', fontSize: 18, lineHeight: 24, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 6 }, action: { flex: 1, minWidth: 0, minHeight: 72, borderRadius: 12, overflow: 'hidden' }, actionPress: { flex: 1, minHeight: 72, justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  actionLabel: { color: '#fff', fontSize: 12, fontWeight: '500' }, label: { color: '#fff', fontSize: 15, fontWeight: '500' }, muted: { color: '#9b9ba3', fontSize: 12, lineHeight: 18 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  searchInput: { flex: 1, color: '#fff', minHeight: 44, fontSize: 14, paddingVertical: 8 },
  tokenRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10 }, tokenIcon: { width: 32, height: 32, borderRadius: 16 }, unknownIcon: { backgroundColor: '#303034', alignItems: 'center', justifyContent: 'center' },
  tokenName: { flex: 1, gap: 3 }, tokenValue: { alignItems: 'flex-end', maxWidth: '40%', gap: 3 }, empty: { color: '#aaa', textAlign: 'center', paddingVertical: 30 },
  loading: { maxWidth: undefined, paddingHorizontal: 0, paddingVertical: 12, gap: 24 }, notice: { gap: 10, paddingVertical: 8 }, sheet: { padding: 20, gap: 18 }, sections: { marginTop: 12 }, sectionGap: { marginTop: 16, gap: 10 }, listRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingVertical: 8 },
  input: { minHeight: 48, color: '#fff', fontSize: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, paddingHorizontal: 14 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, cardRoom: { flexBasis: '47%', flexGrow: 1, maxWidth: '50%' }, cardBar: { height: 116, borderRadius: 12 }, rowIcon: { width: 32, alignItems: 'center' },
  address: { color: '#fff', textAlign: 'center', fontSize: 13, lineHeight: 20 }, qr: { alignSelf: 'center', backgroundColor: LIGHT_PAGE_FILL, padding: 8, borderRadius: 12 }, error: { color: '#fca5a5', fontSize: 13 },
});
