import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import AddressInputTools from '../common/AddressInputTools';
import { KitButton } from '../page/PageKit';
import { FIELD_TEXT } from '../../theme/inputs';
import { useDexSigner } from '../../hooks/useDexSigner';
import { sanitizeAmountInput } from '../../libs/amount-input';
import { amountUnits, heldUnits, maxSendable, networkFeeCovered, networkFeeSymbol, recipientProblem } from '../../libs/coin-send';
import { getAvatarUrl } from '../../libs/misc';
import { personHandle, personName } from '../../libs/person-name';
import { tokenLabel, tokenName, tokensWord } from '../../libs/token-label';
import { WALLET_CHAINS, type WalletToken } from '../../libs/wallet-tokens';
import { isSolanaChain } from '../../config/solana.constants';
import type { SearchAccountResult } from '../../services/search.service';
import { errorLine } from '../../libs/friendly-error';

/**
 * Send any coin in the wallet to anyone: a Riftn person or a plain address.
 * One transfer, the full amount, no Riftn fee. Mirrors web SendCoin.tsx.
 */

export const COIN_ICONS: Record<string, any> = {
  DHB: require('../../assets/web-icons/dehub-coin.png'),
  ETH: require('../../assets/tokens/ETH.png'),
  BNB: require('../../assets/chains/bnb-icon.png'),
  USDC: require('../../assets/tokens/USDC.png'),
  USDT: require('../../assets/tokens/USDT.png'),
  BTC: require('../../assets/tokens/BTC.png'),
  SOL: require('../../assets/tokens/SOL.png'),
};
const CHAIN_ICONS: Record<number, any> = {
  8453: require('../../assets/chains/base-icon.png'),
  56: require('../../assets/chains/bnb-icon.png'),
  1: require('../../assets/tokens/ETH.png'),
  4663: require('../../assets/chains/robinhood-icon.png'),
  5042: require('../../assets/chains/arc-icon.png'),
  101: require('../../assets/tokens/SOL.png'),
};
const EXPLORERS: Record<number, string> = {
  8453: 'https://basescan.org',
  56: 'https://bscscan.com',
  1: 'https://etherscan.io',
  4663: 'https://robinhoodchain.blockscout.com',
  5042: 'https://explorer.arc.io',
  101: 'https://solscan.io',
};

const fmt = (amount: string) => {
  const value = Number(amount);
  if (value > 0 && value < 0.000001) return '<0.000001';
  return value.toLocaleString('en-US', { maximumFractionDigits: 6 });
};
const chainName = (chainId: number) => WALLET_CHAINS.find(chain => chain.id === chainId)?.name ?? String(chainId);
const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

function CoinLogo({ coin, size = 36 }: { coin: WalletToken; size?: number }) {
  const icon = COIN_ICONS[coin.symbol];
  const round = { width: size, height: size, borderRadius: size / 2 };
  return <View style={{ width: size, height: size }}>
    {icon ? <Image source={icon} style={round} /> : <View style={[round, s.unknown]}><Text style={s.muted}>{coin.symbol.slice(0, 3)}</Text></View>}
    {CHAIN_ICONS[coin.chainId] && CHAIN_ICONS[coin.chainId] !== icon && <Image source={CHAIN_ICONS[coin.chainId]} style={s.chainBadge} />}
  </View>;
}

/** Which coin to send: Tokens first, then everything else held, one row per network. */
export function SendCoinPicker({ visible, onClose, coins, tokensBalance, onPick, onPickTokens }: {
  visible: boolean;
  onClose: () => void;
  coins: WalletToken[];
  /** Balance of in-app Tokens, or null to leave that row out. */
  tokensBalance: string | null;
  onPick: (coin: WalletToken) => void;
  onPickTokens: () => void;
}) {
  const { t } = useTranslation();
  return <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable>
    <View style={s.sheet}>
      <Text accessibilityRole="header" style={s.title}>{t('wallet.sendChoose', 'What do you want to send?')}</Text>
      <View>
        {tokensBalance !== null && <Pressable accessibilityRole="button" accessibilityLabel={`${tokensWord()}, ${fmt(tokensBalance)}`} onPress={onPickTokens} style={s.row}>
          <Image source={COIN_ICONS.DHB} style={s.coin} />
          <Text style={[s.label, s.grow]}>{tokensWord()}</Text>
          <Text style={s.label}>{fmt(tokensBalance)}</Text>
        </Pressable>}
        {coins.map((coin, index) => <Pressable key={`${coin.chainId}:${coin.address}:${index}`} accessibilityRole="button" accessibilityLabel={`${tokenLabel(coin.symbol)}, ${chainName(coin.chainId)}, ${fmt(coin.balance ?? '0')}`} onPress={() => onPick(coin)} style={s.row}>
          <CoinLogo coin={coin} />
          <View style={s.grow}><Text numberOfLines={1} style={s.label}>{tokenName(coin.symbol)}</Text><Text numberOfLines={1} style={s.muted}>{chainName(coin.chainId)}</Text></View>
          <Text style={s.label}>{fmt(coin.balance ?? '0')}</Text>
        </Pressable>)}
      </View>
    </View>
  </GlassModal>;
}

interface Recipient { address: string; name?: string; handle?: string; avatar?: string }
type Outcome = 'waiting' | 'done' | 'unknown' | 'failed';

function Face({ uri }: { uri?: string }) {
  return uri && uri !== 'default-avatar'
    ? <Image source={{ uri }} style={s.face} />
    : <View style={[s.face, s.unknown]}><Icon name="User" size={16} color="#aaa" /></View>;
}

export function SendCoinSheet({ coin, evmAddress, solanaAddress, sendTo, onClose, onSent }: {
  coin: WalletToken;
  evmAddress: string;
  solanaAddress: string | null;
  /** Already chosen, such as the person's own cold wallet. */
  sendTo?: { address: string; name: string };
  onClose: () => void;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const connectedSigner = useDexSigner();
  const [to, setTo] = useState('');
  const [people, setPeople] = useState<SearchAccountResult[]>([]);
  const [looking, setLooking] = useState(false);
  const [recipient, setRecipient] = useState<Recipient | null>(sendTo ?? null);
  const [recipientError, setRecipientError] = useState('');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState<'details' | 'review' | 'sent'>('details');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ hash?: string; outcome: Outcome } | null>(null);
  const [builtInWallet, setBuiltInWallet] = useState(true);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  const solana = isSolanaChain(coin.chainId);
  const own = solana ? solanaAddress : evmAddress;
  const symbol = tokenLabel(coin.symbol);
  const typed = to.trim();
  // A pasted address is taken as it is; anything else is a person to look up.
  const looksLikeAddress = /^0x/i.test(typed) || (solana && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(typed));

  useEffect(() => {
    mounted.current = true;
    void import('../../services/coin-send.service')
      .then(service => service.isBuiltInWallet(evmAddress))
      .then(value => { if (mounted.current) setBuiltInWallet(value); });
    return () => { mounted.current = false; };
  }, [evmAddress]);

  useEffect(() => {
    setPeople([]);
    const query = typed.replace(/^@/, '');
    if (recipient || looksLikeAddress || query.length < 2) { setLooking(false); return; }
    let cancelled = false;
    setLooking(true);
    const timer = setTimeout(async () => {
      try {
        const { searchAccounts } = await import('../../services/search.service');
        const found = await searchAccounts(query, { limit: 5 });
        if (!cancelled) setPeople(found.items.filter(person => person.address).slice(0, 5));
      } catch {
        if (!cancelled) setPeople([]);
      } finally {
        if (!cancelled) setLooking(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [typed, looksLikeAddress, recipient]);

  const cantReceive = t('wallet.sendCantReceive', 'This address can’t receive coins. Check it again.');
  const problemText = (address: string) => {
    const problem = recipientProblem(address, coin, own);
    return problem === 'invalid' ? t('wallet.invalidAddress')
      : problem === 'self' ? t('wallet.sendSelf', 'This is your own wallet.')
      : problem === 'coin' ? cantReceive : '';
  };

  const pickPerson = async (person: SearchAccountResult) => {
    const name = personName(person);
    const picked = { name, handle: personHandle(person) || undefined, avatar: getAvatarUrl(person.avatarImageUrl) };
    setRecipientError('');
    if (!solana) {
      const problem = problemText(person.address);
      if (problem) setRecipientError(problem);
      else setRecipient({ ...picked, address: person.address });
      return;
    }
    // SOL cannot go to an 0x address: it needs the Solana wallet they added.
    setLooking(true);
    try {
      const { getAccount } = await import('../../services/user.service');
      const address = ((await getAccount(person.address)) as any)?.result?.solanaAddress as string | undefined;
      if (!mounted.current) return;
      const problem = address ? problemText(address)
        : t('wallet.sendNoSolana', { name, defaultValue: '{{name}} has no Solana address on Riftn. Paste their Solana address instead.' });
      if (problem) setRecipientError(problem);
      else setRecipient({ ...picked, address: address! });
    } catch {
      if (mounted.current) setRecipientError(t('common.somethingWentWrong'));
    } finally {
      if (mounted.current) setLooking(false);
    }
  };

  const target: Recipient | null = recipient ?? (looksLikeAddress && !problemText(typed) ? { address: typed } : null);
  const units = amountUnits(amount, coin.decimals);
  const tooMuch = units !== null && units > heldUnits(coin);
  const ready = !!target && units !== null && !tooMuch;
  const covered = networkFeeCovered(coin.chainId, builtInWallet);
  const feeSymbol = networkFeeSymbol(coin.chainId);
  const needsFee = (fee: string) => t('wallet.sendNeedsFee', { symbol: fee, defaultValue: 'Keep a little {{symbol}} for the network fee.' });
  const heading = step === 'review' ? t('appTokens.reviewTransfer', 'Review transfer')
    : step === 'sent' && sent?.outcome === 'done' ? t('appTokens.transferComplete', 'Transfer complete')
    : t('wallet.sendToken', { symbol });

  const fillMax = async () => {
    try {
      const max = await maxSendable(coin, builtInWallet);
      if (mounted.current) setAmount(max);
    } catch {
      if (mounted.current) setError(t('common.somethingWentWrong'));
    }
  };

  const settle = (outcome: Outcome, hash?: string) => {
    if (mounted.current) setSent({ outcome, hash });
    onSent();
  };

  const send = async () => {
    if (!target || !units || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError('');
    try {
      const { sendCoin } = await import('../../services/coin-send.service');
      const { hash, landed } = await sendCoin({ coin, from: own ?? '', to: target.address, units, connectedSigner });
      // From here the coins are on their way: nothing below may offer a retry.
      setSent({ outcome: 'waiting', hash });
      setStep('sent');
      void landed.then(ok => settle(ok === null ? 'unknown' : ok ? 'done' : 'failed', hash));
    } catch (err: any) {
      if (err?.code === 'TRANSACTION_CONFIRMATION_PENDING') {
        setStep('sent');
        settle('unknown');
      } else if (err?.problem) {
        setError(err.problem === 'insufficient' ? t('wallet.insufficientBalance', { symbol })
          : err.problem === 'needsSolForFee' ? needsFee('SOL')
          : err.problem === 'tooSmall' ? t('wallet.sendSolMinimum', 'Solana needs every wallet to hold at least 0.00089 SOL. Send all of it, or change the amount.')
          : cantReceive);
      } else if (!covered && /SELF_FUNDED_GAS_INSUFFICIENT|insufficient funds/i.test(String(err?.message))) {
        setError(needsFee(feeSymbol));
      } else {
        setError(errorLine(err, t('wallet.transactionFailed')));
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const close = () => { if (!inFlight.current) onClose(); };
  const fact = (label: string, value: string) => <View style={s.fact}><Text style={s.factLabel}>{label}</Text><Text style={s.factValue}>{value}</Text></View>;
  const addressError = recipientError || (looksLikeAddress && typed.length >= 32 ? problemText(typed) : '');

  return <GlassModal visible onClose={close} presentation="bottom" scrollable dismissible={!sending}>
    <View style={s.sheet}>
      <Text accessibilityRole="header" style={s.title}>{heading}</Text>

      {step === 'details' && <>
        <View style={s.held}>
          <CoinLogo coin={coin} />
          <View style={s.grow}><Text numberOfLines={1} style={s.label}>{tokenName(coin.symbol)}</Text><Text style={s.muted}>{chainName(coin.chainId)}</Text></View>
          <Text style={s.label}>{fmt(coin.balance ?? '0')}</Text>
        </View>

        <View style={s.field}>
          <Text style={s.fieldLabel}>{t('appTokens.to')}</Text>
          {recipient ? <View style={s.held}>
            <Face uri={recipient.avatar} />
            <View style={s.grow}><Text numberOfLines={1} style={s.label}>{recipient.name}</Text>{!!recipient.handle && <Text numberOfLines={1} style={s.muted}>{recipient.handle}</Text>}</View>
            <Pressable accessibilityRole="button" onPress={() => { setRecipient(null); setTo(''); }} hitSlop={12}><Text style={s.link}>{t('common.edit')}</Text></Pressable>
          </View> : <>
            <TextInput accessibilityLabel={t('appTokens.to')} placeholder={t('wallet.sendTo', '@username or wallet address')} placeholderTextColor="#999" value={to} onChangeText={value => { setRecipientError(''); setTo(value); }} autoCapitalize="none" autoCorrect={false} spellCheck={false} style={[s.input, FIELD_TEXT]} />
            {!typed && <AddressInputTools onValue={setTo} scan />}
          </>}
          {looking && <Text style={s.muted}>{t('appTokens.looking')}</Text>}
          {!recipient && people.map(person => <Pressable key={person.address} accessibilityRole="button" accessibilityLabel={personName(person)} onPress={() => { Keyboard.dismiss(); void pickPerson(person); }} style={s.person}>
            <Face uri={getAvatarUrl(person.avatarImageUrl)} />
            <View style={s.grow}><Text numberOfLines={1} style={s.label}>{personName(person)}</Text>{!!personHandle(person) && <Text numberOfLines={1} style={s.muted}>{personHandle(person)}</Text>}</View>
          </Pressable>)}
          {!!addressError && <Text accessibilityRole="alert" style={s.error}>{addressError}</Text>}
        </View>

        <View style={s.field}>
          <View style={s.between}>
            <Text style={s.fieldLabel}>{t('wallet.amount')}</Text>
            <Pressable accessibilityRole="button" onPress={() => { void fillMax(); }} hitSlop={12}><Text style={s.link}>{t('staking.max', 'Max')}</Text></Pressable>
          </View>
          <TextInput accessibilityLabel={t('wallet.amount')} placeholder="0" placeholderTextColor="#999" value={amount} onChangeText={value => { setError(''); setAmount(sanitizeAmountInput(value, coin.decimals)); }} keyboardType="decimal-pad" style={[s.input, FIELD_TEXT]} />
          {tooMuch && <Text accessibilityRole="alert" style={s.error}>{t('wallet.insufficientBalance', { symbol })}</Text>}
          {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        </View>
        <KitButton label={t('appTokens.reviewTransfer', 'Review transfer')} disabled={!ready} onPress={() => { Keyboard.dismiss(); setError(''); setStep('review'); }} />
      </>}

      {step === 'review' && target && <>
        <View style={s.hero}>
          <CoinLogo coin={coin} size={40} />
          <Text style={s.amount}>{amount} {symbol}</Text>
        </View>
        <View>
          <View style={s.fact}>
            <Text style={s.factLabel}>{t('appTokens.to')}</Text>
            <View style={s.grow}>
              {!!target.name && <Text numberOfLines={1} style={s.factValue}>{target.name}{target.handle && target.handle !== target.name ? ` · ${target.handle}` : ''}</Text>}
              {/* A bare address is shown whole: this is the last look before it cannot be undone. */}
              <Text style={s.addressText}>{target.name ? shortAddress(target.address) : target.address}</Text>
            </View>
          </View>
          {fact(t('wallet.sendNetwork', 'Network'), chainName(coin.chainId))}
          {fact(t('wallet.sendRiftnFee', 'Riftn fee'), t('wallet.sendNoFee', 'None'))}
          {fact(t('wallet.sendNetworkFee', 'Network fee'), covered ? t('wallet.sendFeeCovered', 'Covered by Riftn') : t('wallet.sendFeeOwn', { symbol: feeSymbol, defaultValue: 'Paid from your {{symbol}}' }))}
        </View>
        <Text style={s.muted}>{t('wallet.sendFinal', 'Check the details. A sent coin can’t be taken back.')}</Text>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <KitButton label={sending ? t('wallet.sending') : t('wallet.send')} disabled={sending} onPress={() => { void send(); }} />
        <KitButton variant="quiet" label={t('common.edit')} disabled={sending} onPress={() => setStep('details')} />
      </>}

      {step === 'sent' && sent && <>
        <View style={s.hero}>
          <View style={s.outcome}>
            {sent.outcome === 'waiting' ? <ActivityIndicator color="#fff" />
              : sent.outcome === 'done' ? <Icon name="Check" size={32} color="#34d399" />
              : <CoinLogo coin={coin} />}
          </View>
          <Text style={s.amount}>{amount} {symbol}</Text>
          <Text style={[s.muted, s.center]}>{target?.name || target?.address}</Text>
          <View accessibilityLiveRegion="polite">
            {sent.outcome === 'waiting' && <Text style={[s.muted, s.center]}>{t('wallet.sending')}</Text>}
            {sent.outcome === 'unknown' && <Text style={[s.muted, s.center]}>{t('wallet.sendConfirming', 'Sent. The network is still confirming it, so don’t send it again yet.')}</Text>}
            {sent.outcome === 'failed' && <Text style={[s.error, s.center]}>{t('wallet.transactionFailed')}</Text>}
          </View>
          {!!sent.hash && !!EXPLORERS[coin.chainId] && <Pressable accessibilityRole="link" hitSlop={12} onPress={() => { void Linking.openURL(`${EXPLORERS[coin.chainId]}/tx/${sent.hash}`).catch(() => {}); }}>
            <Text style={s.link}>{t('wallet.view')}{' ↗\uFE0E'}</Text>
          </Pressable>}
        </View>
        <KitButton label={t('common.done')} onPress={onClose} />
      </>}
    </View>
  </GlassModal>;
}

const s = StyleSheet.create({
  sheet: { padding: 20, gap: 18 }, title: { color: '#fff', fontSize: 18, fontWeight: '700' }, grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10 }, coin: { width: 36, height: 36, borderRadius: 18 },
  chainBadge: { position: 'absolute', right: -4, bottom: -2, width: 16, height: 16, borderRadius: 5 }, unknown: { backgroundColor: '#303034', alignItems: 'center', justifyContent: 'center' },
  label: { color: '#fff', fontSize: 15, fontWeight: '500' }, muted: { color: '#9b9ba3', fontSize: 12, lineHeight: 18 }, center: { textAlign: 'center' },
  held: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' },
  field: { gap: 8 }, fieldLabel: { color: '#9b9ba3', fontSize: 14 }, between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  input: { minHeight: 48, color: '#fff', fontSize: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, paddingHorizontal: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 6 }, face: { width: 32, height: 32, borderRadius: 16 },
  link: { color: '#fff', fontSize: 14, fontWeight: '600' }, error: { color: '#fca5a5', fontSize: 13 },
  hero: { alignItems: 'center', gap: 10, paddingVertical: 8 }, amount: { color: '#fff', fontSize: 26, fontWeight: '700', textAlign: 'center' },
  outcome: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
  factLabel: { color: '#9b9ba3', fontSize: 14 }, factValue: { color: '#fff', fontSize: 14, fontWeight: '500', textAlign: 'right', flexShrink: 1 },
  addressText: { color: '#d4d4d8', fontSize: 12, lineHeight: 18, textAlign: 'right' },
});
