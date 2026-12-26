/**
 * Settings > Privacy > Account security > Cold wallet.
 *
 * Link an outside wallet to move coins to and from it, and, if the person
 * turns it on, to get the account back when its login is lost. The linked
 * wallet never signs anyone in. Same steps and words as the website's
 * ColdWalletSettings.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import PageContentSkeleton from '../common/PageContentSkeleton';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import GlassModal from '../ui/GlassModal';
import Icon, { type IconName } from '../ui/Icon';
import { KitButton } from '../page/PageKit';
import { COIN_ICONS, SendCoinSheet } from '../Wallet/SendCoinSheets';
import { SettingsLinkRow } from './SettingsPrimitives';
import { Qr } from './TwoFactorSettingsRow';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuthActions, useProvider, useUser } from '../../context/AuthContext';
import { copyToClipboard, toastSuccess } from '../../libs';
import { sanitizeAmountInput } from '../../libs/amount-input';
import { amountUnits, heldUnits } from '../../libs/coin-send';
import {
  connectOutsideWallet, forgetOutsideWallet, openOutsideWallet, outsideAddress, readBaseCoins, sendFromOutside, signAsAccount, signOutside,
  type ColdCoin, type OutsideProvider,
  pickOutsideApp, reportOutsideWallet,
} from '../../libs/cold-wallet';
import {
  ColdWalletService, type ColdWalletChallenge, type ColdWalletProof, type ColdWalletStatus, type TwoFactorProof,
} from '../../services/cold-wallet.service';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { FIELD_TEXT } from '../../theme/inputs';

type Step = 'link' | 'home' | 'send' | 'move' | 'unlink' | 'recovery' | 'code' | 'recover' | 'waiting';

const EMPTY: ColdWalletStatus = { wallet: null, linkedAt: null, recovery: { enabled: false, usableFrom: null }, incoming: null, outgoing: null };
/** Opens the pairing inside the wallet app on the same phone. */
const PHONE_WALLETS = [
  { name: 'MetaMask', link: 'https://metamask.app.link/wc?uri=', open: 'metamask://' },
  { name: 'Trust Wallet', link: 'https://link.trustwallet.com/wc?uri=', open: 'trust://' },
  { name: 'SafePal', link: 'https://link.safepal.io/wc?uri=', open: 'safepalwallet://' },
];

export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
/** Six digits come from the authenticator app; anything longer is a backup code. */
const twoFactorFrom = (typed: string): TwoFactorProof => {
  const code = typed.trim();
  if (!code) return {};
  return /^\d{3}\s?\d{3}$/.test(code) ? { twoFactorCode: code.replace(/\s/g, '') } : { twoFactorBackupCode: code };
};
/** On a chain our token goes by its name, so it isn't mistaken for in-app tokens. */
const coinName = (coin: ColdCoin) => (coin.symbol === 'DHB' ? 'RIFT' : coin.symbol);
const coinAmount = (coin: ColdCoin) => (coin.balance === null ? '–' : Number(coin.balance).toLocaleString(undefined, { maximumFractionDigits: 6 }));

/** A line for the person, whichever wallet or server said no. */
export function useProblemText() {
  const { t } = useTranslation();
  return (error: any): string => {
    const server: Record<string, string> = {
      BAD_WALLET: t('coldWallet.badWallet', 'That is not a wallet address.'),
      OWN_WALLET: t('coldWallet.ownWallet', 'This is already your account wallet. Use a different one.'),
      NO_ACCOUNT: t('coldWallet.noAccount', 'No account with that username.'),
      SAME_ACCOUNT: t('coldWallet.sameAccount', 'You are already signed in to that account.'),
      CHALLENGE_EXPIRED: t('coldWallet.expired', 'This request expired. Start again.'),
      INVALID_SIGNATURE: t('coldWallet.badSignature', 'That signature is not from this wallet. Sign the exact message and try again.'),
      WALLET_TAKEN: t('coldWallet.taken', 'That wallet is already linked to a Riftn account.'),
      WALLET_COOLING: t('linkedWallets.cooling', 'That wallet was linked to another profile less than 30 days ago.'),
      ALREADY_LINKED: t('linkedWallets.already', 'That wallet is already linked here.'),
      HAS_ACCOUNT: t('linkedWallets.refusedAccount', 'That wallet has its own Riftn account, so its tokens already count there. You can send them to this account in the app.'),
      ALREADY_COPIED: t('linkedWallets.refusedCopied', 'The tokens in that wallet are already in Riftn, so they can’t count again.'),
      NOT_ALLOWED: t('linkedWallets.refusedWallet', 'That wallet can’t be linked.'),
      NO_TOKENS: t('linkedWallets.noTokens', 'There are no Riftn tokens in that wallet, so it has nothing to add.'),
      TOO_MANY: t('linkedWallets.tooMany', 'You can link up to 3 wallets.'),
      CANT_READ: t('linkedWallets.cantRead', 'We couldn’t check that wallet. Try again in a minute.'),
      RECOVERY_REFUSED: t('coldWallet.refused', 'That wallet and code don’t match a recovery set up for this account.'),
      RECOVERY_TOO_NEW: t('coldWallet.tooNew', 'Recovery was turned on less than 7 days ago, so it can’t be used yet.'),
      RECOVERY_OPEN: t('coldWallet.alreadyOpen', 'A recovery is already running.'),
      RECOVERY_EXPIRED: t('coldWallet.recoveryExpired', 'This recovery expired. Start again.'),
      RECOVERY_CLOSED: t('coldWallet.closed', 'This recovery was stopped.'),
      NO_RECOVERY: t('coldWallet.closed', 'This recovery was stopped.'),
      NOT_EMPTY: t('coldWallet.notEmpty', 'The recovered account replaces the one you are signed in to. Sign up with a new login first, then recover from there.'),
      ACCOUNT_GONE: t('coldWallet.gone', 'That account can’t be recovered.'),
      ACCOUNT_BANNED: t('coldWallet.gone', 'That account can’t be recovered.'),
      TWO_FACTOR_REQUIRED: t('coldWallet.needsCode', 'Enter the code from your authenticator app, or a backup code.'),
    };
    if (server[error?.code]) return server[error.code];
    if (error?.message === 'other-wallet') return t('coldWallet.otherWallet', 'That is a different wallet. Switch to the linked one in your wallet app and try again.');
    if (error?.code === 4001 || error?.code === 5000 || /reject|denied|declin|cancel/i.test(String(error?.message ?? ''))) {
      return t('coldWallet.declined', 'Cancelled in your wallet. Nothing changed.');
    }
    return t('coldWallet.failed', 'That didn’t work. Nothing changed. Try again.');
  };
}

/** Red that stays readable on a pale sheet. */
const useRed = () => ({ color: useAppTheme().isLight ? 'hsla(0,74%,36%,1)' : '#fca5a5' });

export const Body = ({ children }: { children: React.ReactNode }) => <Text style={s.body}>{children}</Text>;
export const Small = ({ children }: { children: React.ReactNode }) => <Text style={s.muted}>{children}</Text>;
export const Problem = ({ children }: { children: string }) => {
  const red = useRed();
  return children ? <Text accessibilityRole="alert" style={[s.error, red]}>{children}</Text> : null;
};
export const Quiet = ({ label, onPress, disabled, danger }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) => {
  const red = useRed();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={s.quiet}><Text style={[s.link, danger && red]}>{label}</Text></Pressable>;
};
function Field(props: React.ComponentProps<typeof TextInput>) {
  return <TextInput accessibilityLabel={props.placeholder} placeholderTextColor="#999" autoCapitalize="none" autoCorrect={false} spellCheck={false} {...props} style={[s.input, FIELD_TEXT]} />;
}

function Choice({ icon, title, detail, onPress }: { icon: IconName; title: string; detail: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>
      <View style={s.box}>
        <Icon name={icon} size={20} color="#fff" />
        <View style={s.grow}><Text style={s.label}>{title}</Text><Text style={s.muted}>{detail}</Text></View>
        <Icon name="ChevronRight" size={16} color="#9b9ba3" />
      </View>
    </Pressable>
  );
}

function CoinList({ address, onPick }: { address: string; onPick?: (coin: ColdCoin) => void }) {
  const { t } = useTranslation();
  const { data: coins, isError, refetch } = useQuery({
    queryKey: ['cold-wallet', 'coins', address], queryFn: () => readBaseCoins(address), enabled: !!address, staleTime: 30_000,
  });
  if (isError) return <Quiet label={t('coldWallet.coinsFailed', 'Couldn’t load the coins. Try again')} onPress={() => { void refetch(); }} />;
  if (!coins) return <PageContentSkeleton section round count={2} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />;
  return (
    <View>
      {coins.map(coin => {
        const off = !!onPick && (coin.paused || !(Number(coin.balance) > 0));
        return (
          <Pressable key={coin.address} accessibilityRole={onPick ? 'button' : undefined} accessibilityLabel={`${coinName(coin)}, ${coinAmount(coin)}`} disabled={!onPick || off} onPress={() => onPick?.(coin)}>
            <View style={[s.coinRow, off && s.off]}>
              {COIN_ICONS[coin.symbol] ? <Image source={COIN_ICONS[coin.symbol]} style={[s.coin, coin.isNative && s.cutOut]} /> : <View style={[s.coin, s.unknown]} />}
              <View style={s.grow}>
                <Text style={s.label}>{coinName(coin)}</Text>
                <Text style={s.muted}>{coin.paused ? t('coldWallet.paused', 'Can’t be moved right now') : t('coldWallet.onBase', 'On Base')}</Text>
              </View>
              <Text style={s.label}>{coinAmount(coin)}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Reaches the outside wallet by link or QR code and hands it back. */
function WalletPicker({ onProvider, onOffline }: {
  /** Throws to show why it can't be used; the choices come back. */
  onProvider: (provider: OutsideProvider, address: string) => Promise<void>;
  onOffline?: () => void;
}) {
  const { t } = useTranslation();
  const problem = useProblemText();
  const [stage, setStage] = useState<'pick' | 'pair' | 'approve'>('pick');
  const [uri, setUri] = useState('');
  const [error, setError] = useState('');
  const attempt = useRef(0);
  useEffect(() => () => { attempt.current += 1; }, []);

  const pair = async () => {
    const mine = ++attempt.current;
    setError(''); setUri(''); setStage('pair');
    pickOutsideApp(null);
    let reached = 'connecting';
    try {
      const provider = await connectOutsideWallet(next => { if (mine === attempt.current) setUri(next); });
      reached = 'reading the address';
      const address = await outsideAddress(provider);
      if (mine !== attempt.current) return;
      setStage('approve');
      reached = 'signing';
      await onProvider(provider, address);
    } catch (err) {
      if (mine !== attempt.current) return;
      reportOutsideWallet(reached, err);
      setError(problem(err));
      setStage('pick');
    }
  };

  if (stage === 'approve') {
    return (
      <View style={s.loading} accessibilityLiveRegion="polite">
        <ActivityIndicator color="#9b9ba3" />
        <Text style={[s.body, s.center]}>{t('coldWallet.approve', 'Open your wallet and approve the request')}</Text>
        <KitButton variant="quiet" label={t('profileOptions.openWallet', 'Open wallet')} onPress={openOutsideWallet} />
        <Quiet label={t('coldWallet.back', 'Back')} onPress={() => { attempt.current += 1; setStage('pick'); }} />
      </View>
    );
  }
  if (stage === 'pair') {
    return (
      <View style={s.stack}>
        <Text style={[s.body, s.center]}>{t('coldWallet.openApp', 'Open it in your wallet app, or scan the code from another phone.')}</Text>
        {uri ? (
          <>
            <View style={s.pair}>
              {PHONE_WALLETS.map(app => (
                <Pressable key={app.name} accessibilityRole="link" style={s.grow} onPress={() => { pickOutsideApp(app.open); void Linking.openURL(`${app.link}${encodeURIComponent(uri)}`).catch(() => {}); }}>
                  <View style={s.appButton}><Text numberOfLines={1} style={s.small}>{app.name}</Text></View>
                </Pressable>
              ))}
            </View>
            <Qr value={uri} />
          </>
        ) : <View style={s.qrSeat}><ActivityIndicator color="#9b9ba3" /></View>}
        <KitButton variant="quiet" disabled={!uri} label={t('coldWallet.copyLink', 'Copy link')} onPress={() => { copyToClipboard(uri); toastSuccess(t('coldWallet.linkCopied', 'Link copied')); }} />
        <Quiet label={t('coldWallet.back', 'Back')} onPress={() => { attempt.current += 1; setStage('pick'); }} />
      </View>
    );
  }
  return (
    <View style={s.choices}>
      <Choice icon="Wallet" title={t('coldWallet.phone', 'Wallet app or hardware wallet')} detail={t('coldWallet.phoneDetail', 'Connect with a QR code or link')} onPress={() => { void pair(); }} />
      {onOffline && <Choice icon="PenLine" title={t('coldWallet.offline', 'Wallet that stays offline')} detail={t('coldWallet.offlineDetail', 'Sign a message there and paste it here')} onPress={onOffline} />}
      <Problem>{error}</Problem>
    </View>
  );
}

/** Gets the outside wallet to sign the server's message, online or carried over. */
export function OutsideWalletProof({ purpose, username, onProof }: {
  purpose: 'link' | 'recover' | 'count';
  username?: string;
  /** Throws when the server refuses; the reason is shown here. */
  onProof: (proof: ColdWalletProof) => Promise<void>;
}) {
  const { t } = useTranslation();
  const problem = useProblemText();
  const [offline, setOffline] = useState(false);
  const [address, setAddress] = useState('');
  const [request, setRequest] = useState<ColdWalletChallenge | null>(null);
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!offline) {
    return (
      <WalletPicker
        onOffline={() => setOffline(true)}
        onProvider={async (provider, wallet) => {
          const ask = await ColdWalletService.challenge({ purpose, wallet, username });
          await onProof({ challengeId: ask.challengeId, signature: await signOutside(provider, wallet, ask.message) });
        }}
      />
    );
  }
  const next = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (!request) setRequest(await ColdWalletService.challenge({ purpose, wallet: address.trim(), username }));
      else await onProof({ challengeId: request.challengeId, signature: signature.trim() });
    } catch (err) { setError(problem(err)); } finally { setBusy(false); }
  };
  return (
    <View style={s.stack}>
      {request ? (
        <>
          <Body>{t('coldWallet.signSteps', '1. Copy this message. 2. Sign it in your wallet with “Sign message”. 3. Paste the signature below.')}</Body>
          <ScrollView nestedScrollEnabled style={s.message}><Text selectable style={s.mono}>{request.message}</Text></ScrollView>
          <KitButton variant="quiet" label={t('coldWallet.copyMessage', 'Copy message')} onPress={() => { copyToClipboard(request.message); toastSuccess(t('coldWallet.messageCopied', 'Message copied')); }} />
          <Field value={signature} onChangeText={setSignature} placeholder={t('coldWallet.signature', 'Signature (starts with 0x)')} />
        </>
      ) : <Field value={address} onChangeText={setAddress} placeholder={t('coldWallet.address', 'Cold wallet address (0x…)')} />}
      <Problem>{error}</Problem>
      <KitButton label={t('coldWallet.continue', 'Continue')} disabled={busy || (request ? !signature.trim() : !/^0x[0-9a-f]{40}$/i.test(address.trim()))} onPress={() => { void next(); }} />
      <Quiet label={t('coldWallet.back', 'Back')} disabled={busy} onPress={() => { setOffline(false); setRequest(null); setSignature(''); setError(''); }} />
    </View>
  );
}

export default function ColdWalletRow() {
  const { t } = useTranslation();
  const problem = useProblemText();
  const queryClient = useQueryClient();
  const user = useUser();
  const { refreshUser } = useAuthActions();
  const { provider } = useProvider();
  const account = String(user?.address || user?.walletAddress || '').toLowerCase();
  const key = ['cold-wallet', account];
  const { data, isError, refetch } = useQuery({ queryKey: key, queryFn: ColdWalletService.status, enabled: !!account, staleTime: 30_000 });
  const now = { ...EMPTY, ...data, recovery: data?.recovery ?? EMPTY.recovery };

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('home');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [twoFactor, setTwoFactor] = useState('');
  const [askTwoFactor, setAskTwoFactor] = useState(false);
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState(false);
  const [username, setUsername] = useState('');
  const [named, setNamed] = useState(false);
  const [moving, setMoving] = useState<ColdCoin | null>(null);
  const [amount, setAmount] = useState('');
  const [sendCoin, setSendCoin] = useState<ColdCoin | null>(null);

  const go = (next: Step) => {
    setStep(next); setError(''); setTwoFactor(''); setAskTwoFactor(false); setSaved(false);
    setMoving(null); setAmount(''); setNamed(false);
    if (next !== 'code' && next !== 'recover') setCode('');
  };
  const show = () => {
    if (isError) { void refetch(); return; }
    if (!data) return;
    go(now.outgoing ? 'waiting' : now.wallet ? 'home' : 'link');
    setOpen(true);
  };
  // The code can't be shown again, so a stray swipe must not lose it.
  const held = busy || (step === 'code' && !saved);
  const close = () => { if (!held) { setOpen(false); void forgetOutsideWallet(); } };

  const keep = (next: ColdWalletStatus) => queryClient.setQueryData(key, next);
  const act = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await work(); } catch (err: any) {
      if (err?.code === 'TWO_FACTOR_REQUIRED') setAskTwoFactor(true);
      setError(problem(err));
    } finally { setBusy(false); }
  };

  const turnOnRecovery = () => act(async () => {
    const ask = await ColdWalletService.challenge({ purpose: 'recovery-setup' });
    const { code: fresh, ...next } = await ColdWalletService.enableRecovery({
      challengeId: ask.challengeId, signature: await signAsAccount(ask.message, account, provider), ...twoFactorFrom(twoFactor),
    });
    keep(next); go('code'); setCode(fresh);
  });
  const stop = () => act(async () => {
    keep(await ColdWalletService.cancelRecovery());
    toastSuccess(t('coldWallet.stopped', 'Recovery stopped'));
    setOpen(false);
  });

  const wallet = now.wallet ?? '';
  const missingCode = askTwoFactor && !twoFactor.trim();
  const twoFactorField = askTwoFactor ? <Field value={twoFactor} onChangeText={setTwoFactor} placeholder={t('coldWallet.twoFactor', 'Authenticator or backup code')} /> : null;
  const stepBack = step === 'send' || step === 'move' || step === 'unlink' || step === 'recovery' ? () => go('home')
    : step === 'recover' ? () => go(now.wallet ? 'home' : 'link') : undefined;
  const back = (next: Step) => <Quiet label={t('coldWallet.back', 'Back')} disabled={busy} onPress={() => go(next)} />;
  const title = step === 'send' ? t('coldWallet.sendTitle', 'Send to cold wallet')
    : step === 'move' ? t('coldWallet.moveTitle', 'Move to Riftn')
    : step === 'unlink' ? t('coldWallet.unlinkTitle', 'Unlink this wallet?')
    : step === 'recovery' ? t('coldWallet.recoveryTitle', 'Account recovery')
    : step === 'code' ? t('coldWallet.codeTitle', 'Save your recovery code')
    : step === 'recover' || step === 'waiting' ? t('coldWallet.recoverTitle', 'Get an old account back')
    : t('coldWallet.title', 'Cold wallet');

  let body: React.ReactNode;
  if (step === 'link') {
    body = (
      <>
        <Body>{t('coldWallet.linkIntro', 'Link a wallet you keep somewhere else, such as Ledger, SafePal or MetaMask. You’ll sign a message to show it’s yours. It’s free and moves no coins.')}</Body>
        <OutsideWalletProof purpose="link" onProof={async proof => {
          keep(await ColdWalletService.link(proof));
          toastSuccess(t('coldWallet.linked', 'Cold wallet linked'));
          go('home');
        }} />
        <Small>{t('coldWallet.neverSignsIn', 'It can never sign in to your account.')}</Small>
        <Quiet label={t('coldWallet.recoverTitle', 'Get an old account back')} onPress={() => go('recover')} />
      </>
    );
  } else if (step === 'home') {
    body = (
      <>
        <Pressable accessibilityRole="button" accessibilityLabel={t('coldWallet.copyAddress', 'Copy address')} onPress={() => { copyToClipboard(wallet); toastSuccess(t('coldWallet.addressCopied', 'Address copied')); }}>
          <View style={s.box}><Text style={[s.mono, s.grow]}>{wallet}</Text><Icon name="Copy" size={16} color="#9b9ba3" /></View>
        </Pressable>
        <CoinList address={wallet} />
        <View style={s.pair}>
          <KitButton variant="quiet" style={s.grow} label={t('coldWallet.sendTo', 'Send to it')} onPress={() => go('send')} />
          <KitButton variant="quiet" style={s.grow} label={t('coldWallet.moveTitle', 'Move to Riftn')} onPress={() => go('move')} />
        </View>
        <View style={s.recovery}>
          <View style={s.grow}>
            <Text style={s.label}>{t('coldWallet.recoveryTitle', 'Account recovery')}</Text>
            <Text style={s.muted}>{now.recovery.enabled ? t('coldWallet.recoveryOn', 'On. Needs this wallet and your saved code') : t('coldWallet.recoveryOff', 'Off')}</Text>
          </View>
          <KitButton variant="quiet" label={now.recovery.enabled ? t('coldWallet.manage', 'Manage') : t('coldWallet.setUp', 'Set up')} onPress={() => go('recovery')} />
        </View>
        <Quiet danger label={t('coldWallet.unlink')} onPress={() => go('unlink')} />
      </>
    );
  } else if (step === 'send') {
    body = (
      <>
        <Body>{t('coldWallet.sendIntro', 'Pick a coin from your Riftn wallet. It goes to {{address}} on Base.', { address: shortAddress(wallet) })}</Body>
        <CoinList address={account} onPick={coin => { setOpen(false); setTimeout(() => setSendCoin(coin), 300); }} />
        <Small>{t('coldWallet.inApp', 'Tokens in your Riftn balance are kept in the app and can’t be sent to an outside wallet.')}</Small>
        {back('home')}
      </>
    );
  } else if (step === 'move') {
    const units = moving ? amountUnits(amount, moving.decimals) : null;
    body = !moving ? (
      <>
        <Body>{t('coldWallet.moveIntro', 'Pick a coin in your cold wallet to move to your Riftn wallet.')}</Body>
        <CoinList address={wallet} onPick={setMoving} />
        {back('home')}
      </>
    ) : (
      <>
        <Field value={amount} onChangeText={value => setAmount(sanitizeAmountInput(value, moving.decimals))} keyboardType="decimal-pad" placeholder={t('coldWallet.amount', 'Amount in {{coin}}', { coin: coinName(moving) })} />
        <Small>{t('coldWallet.available', '{{amount}} {{coin}} available. Your cold wallet pays a small network fee in ETH.', { amount: coinAmount(moving), coin: coinName(moving) })}</Small>
        {units !== null && units <= heldUnits(moving) && (
          <WalletPicker onProvider={async (provider, from) => {
            if (from !== wallet) throw new Error('other-wallet');
            await sendFromOutside(provider, from, account, moving, amount);
            toastSuccess(t('coldWallet.moved', 'Sent. It arrives in your Riftn wallet in a minute or so'));
            void queryClient.invalidateQueries({ queryKey: ['cold-wallet', 'coins'] });
            go('home');
          }} />
        )}
        <Small>{t('coldWallet.moveOffline', 'Wallet always offline? Send from it to your Riftn address on Base instead.')}</Small>
        {back('home')}
      </>
    );
  } else if (step === 'unlink') {
    body = (
      <>
        <Body>{t('coldWallet.unlinkBody', 'Coins in it stay in it. Account recovery turns off and your saved code stops working.')}</Body>
        <Problem>{error}</Problem>
        <Danger label={t('coldWallet.unlink')} busy={busy} onPress={() => { void act(async () => { keep(await ColdWalletService.unlink()); setOpen(false); }); }} />
        {back('home')}
      </>
    );
  } else if (step === 'recovery') {
    const from = now.recovery.usableFrom;
    body = (
      <>
        <Body>{t('coldWallet.recoveryIntro', 'If you lose your login, your cold wallet and a saved code can move this account to a new one.')}</Body>
        {[
          t('coldWallet.rule1', 'Both are needed. The wallet or the code alone does nothing.'),
          t('coldWallet.rule2', 'It takes 7 days. We alert you every day and you can stop it from any device.'),
          t('coldWallet.rule3', 'Coins at your old Riftn address don’t move. Back up that wallet too.'),
        ].map(rule => <View key={rule} style={s.rule}><Text style={s.body}>•</Text><Text style={[s.body, s.grow]}>{rule}</Text></View>)}
        {now.recovery.enabled && !!from && new Date(from).getTime() > Date.now() && <Small>{t('coldWallet.usableFrom', 'Your code can be used from {{date}}.', { date: day(from) })}</Small>}
        {twoFactorField}
        <Problem>{error}</Problem>
        <KitButton fit disabled={busy || missingCode} label={now.recovery.enabled ? t('coldWallet.newCode', 'Make a new code') : t('coldWallet.turnOn', 'Turn on and get my code')} onPress={() => { void turnOnRecovery(); }} />
        {now.recovery.enabled && <KitButton variant="quiet" disabled={busy} label={t('coldWallet.turnOff', 'Turn off recovery')} onPress={() => { void act(async () => { keep(await ColdWalletService.disableRecovery()); go('home'); }); }} />}
        {back('home')}
      </>
    );
  } else if (step === 'code') {
    body = (
      <>
        <Body>{t('coldWallet.codeBody', 'We only show this once. Keep it somewhere safe, away from the wallet. We’ll never ask you for it in a message.')}</Body>
        <View style={[s.box, s.codeBox]}><Text selectable numberOfLines={1} adjustsFontSizeToFit style={s.code}>{code}</Text></View>
        <KitButton variant="quiet" label={t('coldWallet.copyCode', 'Copy code')} onPress={() => { copyToClipboard(code); toastSuccess(t('coldWallet.codeCopied', 'Code copied')); }} />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: saved }} onPress={() => setSaved(value => !value)} style={s.saved}>
          <Icon name={saved ? 'CircleCheck' : 'Circle'} size={20} color="#fff" />
          <Text style={s.label}>{t('coldWallet.codeSaved', 'I’ve saved this code')}</Text>
        </Pressable>
        <KitButton disabled={!saved} label={t('common.done')} onPress={() => go('home')} />
      </>
    );
  } else if (step === 'recover') {
    body = !named ? (
      <>
        <Body>{t('coldWallet.recoverIntro', 'Lost the login to another account? If you turned on recovery there, you can move it to this login.')}</Body>
        <View style={s.warning}>
          <Icon name="TriangleAlert" size={16} color="#fbbf24" />
          <Text style={[s.body, s.grow]}>{t('coldWallet.replaces', 'It replaces the account you’re signed in to now, so use a brand-new one.')}</Text>
        </View>
        <Field value={username} onChangeText={setUsername} placeholder={t('coldWallet.oldUsername', 'Old @username')} />
        <Field value={code} onChangeText={setCode} placeholder={t('coldWallet.savedCode', 'Saved recovery code')} />
        <Field value={twoFactor} onChangeText={setTwoFactor} placeholder={t('coldWallet.twoFactorOptional', 'Two-step backup code, if it had one')} />
        <KitButton disabled={!username.trim() || !code.trim()} label={t('coldWallet.continue', 'Continue')} onPress={() => setNamed(true)} />
        {back(now.wallet ? 'home' : 'link')}
      </>
    ) : (
      <>
        <Body>{t('coldWallet.recoverSign', 'Now sign with the cold wallet that was linked to @{{username}}.', { username: username.trim().replace(/^@/, '') })}</Body>
        {twoFactorField}
        <OutsideWalletProof purpose="recover" username={username.trim()} onProof={async proof => {
          try {
            keep(await ColdWalletService.startRecovery({ ...proof, code: code.trim(), ...twoFactorFrom(twoFactor) }));
          } catch (err: any) {
            if (err?.code === 'TWO_FACTOR_REQUIRED') setAskTwoFactor(true);
            throw err;
          }
          go('waiting');
        }} />
        <Quiet label={t('coldWallet.changeDetails', 'Change the details')} onPress={() => setNamed(false)} />
      </>
    );
  } else {
    const mine = now.outgoing;
    body = mine ? (
      <>
        <Text style={s.label}>@{mine.username}</Text>
        <Body>{mine.ready
          ? t('coldWallet.readyBody', 'The wait is over. Finish by {{date}} to move the account to this login.', { date: day(mine.expiresAt) })
          : t('coldWallet.waitingBody', 'You can finish on {{date}}. Until then the account is alerted every day and can stop this.', { date: day(mine.readyAt) })}</Body>
        {twoFactorField}
        <Problem>{error}</Problem>
        {mine.ready && <KitButton disabled={busy || missingCode} label={t('coldWallet.finish', 'Get my account back')} onPress={() => { void act(async () => {
          await ColdWalletService.finishRecovery(twoFactorFrom(twoFactor));
          setOpen(false);
          // Everything on screen belongs to the account that was just replaced.
          await refreshUser();
          await queryClient.invalidateQueries();
        }); }} />}
        <KitButton variant="quiet" disabled={busy} label={t('coldWallet.giveUp', 'Cancel this recovery')} onPress={() => { void stop(); }} />
      </>
    ) : <Body>{t('coldWallet.closed', 'This recovery was stopped.')}</Body>;
  }

  return (
    <>
      {now.incoming && (
        <View accessibilityRole="alert" style={s.alert}>
          <Text style={s.label}>{t('coldWallet.incomingTitle', 'Someone is recovering your account')}</Text>
          <Text style={s.body}>{t('coldWallet.incomingBody', 'If this isn’t you, stop it now. Otherwise your account can move to a new login on {{date}}.', { date: day(now.incoming.readyAt) })}</Text>
          <Danger label={t('coldWallet.stop', 'Stop it')} busy={busy} onPress={() => { void stop(); }} />
          {!open && <Problem>{error}</Problem>}
        </View>
      )}
      <SettingsLinkRow
        icon="Vault"
        label={t('coldWallet.title', 'Cold wallet')}
        description={isError ? t('coldWallet.loadFailed', 'Couldn’t load this. Try again.')
          : now.outgoing ? t('coldWallet.rowWaiting', 'Getting @{{username}} back', { username: now.outgoing.username ?? '' })
          : now.wallet ? shortAddress(now.wallet)
          : t('coldWallet.rowDesc', 'Link an outside wallet to move coins to and from it, and to get your account back if you lose your login.')}
        onPress={show}
      />
      <GlassModal visible={open} onClose={close} onBack={stepBack} presentation="bottom" maxHeight="92%" scrollable dismissible={!held}>
        <View style={s.sheet}>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
          {body}
        </View>
      </GlassModal>
      {sendCoin && !!wallet && (
        <SendCoinSheet
          coin={sendCoin}
          evmAddress={account}
          solanaAddress={null}
          sendTo={{ address: wallet, name: t('coldWallet.title', 'Cold wallet') }}
          onClose={() => setSendCoin(null)}
          onSent={() => { void queryClient.invalidateQueries({ queryKey: ['cold-wallet', 'coins'] }); }}
        />
      )}
    </>
  );
}

export function Danger({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  const red = useRed();
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress}>
      <View style={[s.danger, busy && s.off]}><Text style={[s.link, red]}>{label}</Text></View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  sheet: { padding: 20, gap: 16 }, stack: { gap: 14 }, choices: { gap: 8 }, grow: { flex: 1, minWidth: 0 },
  title: { color: '#fff', fontSize: 20, fontWeight: '600' }, body: { color: '#d4d4d8', fontSize: 14, lineHeight: 21 },
  label: { color: '#fff', fontSize: 15, fontWeight: '500' }, small: { color: '#fff', fontSize: 12, fontWeight: '500' },
  muted: { color: '#9b9ba3', fontSize: 12, lineHeight: 18 }, center: { textAlign: 'center' },
  link: { color: '#fff', fontSize: 14, fontWeight: '600' }, error: { fontSize: 13, lineHeight: 19 },
  quiet: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  mono: { color: '#fff', fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  message: { maxHeight: 160, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' },
  input: { minHeight: 48, color: '#fff', fontSize: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 12, paddingHorizontal: 14 },
  loading: { minHeight: 104, alignItems: 'center', justifyContent: 'center', gap: 12 }, qrSeat: { height: 200, alignItems: 'center', justifyContent: 'center' },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }, coin: { width: 32, height: 32, borderRadius: 16 }, unknown: { backgroundColor: '#303034' }, off: { opacity: 0.45 },
  pair: { flexDirection: 'row', gap: 8 }, appButton: { height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' },
  // The ETH mark is see-through, so it needs white behind it on dark themes.
  cutOut: { backgroundColor: LIGHT_PAGE_FILL },
  recovery: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.15)' },
  rule: { flexDirection: 'row', gap: 8 }, codeBox: { justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 20, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' }, code: { color: '#fff', fontFamily: 'monospace', fontSize: 16, fontWeight: '600' },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  warning: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(251,191,36,0.4)', backgroundColor: 'rgba(251,191,36,0.1)' },
  alert: { gap: 8, marginHorizontal: 16, marginVertical: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(248,113,113,0.4)', backgroundColor: 'rgba(239,68,68,0.12)' },
  danger: { height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(248,113,113,0.4)', backgroundColor: 'rgba(239,68,68,0.18)' },
});
