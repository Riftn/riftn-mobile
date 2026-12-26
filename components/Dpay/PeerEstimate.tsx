import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ArrowLeft, Check, RefreshCw } from 'lucide-react-native';
import { getLocales } from 'expo-localization';
import { useTranslation } from 'react-i18next';
import { DHB_SALES_PAUSED } from '../../libs/dhb-sales';
import { TOKEN_STORE, TOKEN_STORE_AVAILABLE } from '../../libs/token-store';
import { useAppTokens } from '../../hooks/useAppTokens';
import { useTokenStorePurchase } from '../Wallet/BuyTokensSheet';
import { BuyTokensDial } from '../Wallet/BuyTokensDial';
import { BuyIcon, BuyShortcuts, useBuyMethodName } from './BuyShortcuts';
import type { BuyMethod } from './buyMethods';
import NearIntentBuy from './NearIntentBuy';
import { PackCurrency } from './PackCurrency';
import { PeerCheckout } from './PeerCheckout';
import { platforms } from './peerIdentityApi';
import { formatPay, type PackPrice } from './packRates';
import { usePackRates } from './usePackRates';
import { KitButton } from '../page/PageKit';

const packs = [1000, 5000, 10000, 25000, 50000, 100000];
const gold = '#f4d49c';
// The way to pay used last, so Buy goes straight back to it while the app is open.
let lastMethod: BuyMethod | null = null;

export default function PeerEstimate({ appTokens, onCredited, atLeast, onBack }: {
  appTokens: boolean;
  onCredited?: () => void;
  atLeast?: number;
  /** Set when the pack was picked before this opened: it starts on the ways to pay, and back leaves. */
  onBack?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [tokens, setTokens] = useState(() => (atLeast ? packs.find(pack => pack >= atLeast) ?? packs[packs.length - 1] : 10000));
  const [crypto, setCrypto] = useState(false);
  const [choosing, setChoosing] = useState(!!onBack);
  const name = useBuyMethodName();
  const [initial] = useState(() => getLocales()[0]?.currencyCode ?? 'USD');
  const rates = usePackRates(initial, tokens);
  const { chosen, currency, other, showOther, state } = rates;
  const selected = chosen?.pay && state === 'ready' ? chosen : undefined;
  const price = (amount: number) => formatPay(amount, currency, i18n.language);
  const { data: balance } = useAppTokens(appTokens);
  const store = useTokenStorePurchase(appTokens && TOKEN_STORE_AVAILABLE, onCredited);
  const product = store.forSale.find(pack => Number(pack.tokens) === tokens);
  const storeName = TOKEN_STORE === 'apple' ? 'App Store' : 'Google Play';
  const paying = crypto || rates.active;
  function pick(next: BuyMethod) {
    lastMethod = next;
    setChoosing(true);
    if (next === 'crypto') setCrypto(true);
    else rates.open(next);
  }
  function method({ platform, pay, proof, deposit }: PackPrice) {
    const picked = platform === selected?.platform;
    return <Pressable key={platform} accessibilityRole="button" accessibilityState={{ selected: picked, disabled: !pay }}
      disabled={!pay} onPress={() => rates.select(platform)} className="min-h-16 flex-row items-center gap-3 rounded-2xl p-3"
      style={({ pressed }) => ({ backgroundColor: picked ? '#f4d49c12' : pressed ? '#ffffff10' : 'transparent',
        borderWidth: 1, borderColor: picked ? '#f4d49c80' : 'transparent', opacity: pay ? 1 : 0.72 })}>
      <BuyIcon method={platform} size={38} />
      <View className="flex-1">
        <Text className="text-base font-semibold" style={{ color: '#fff' }}>{platforms[platform]}</Text>
        <Text className="mt-1 text-xs text-zinc-300">{!pay ? t('packPay.noOffer') :
          deposit ? t('packPay.deposit') : proof ? t('packPay.proof') : t('packPay.auto')}</Text>
      </View>
      {!!pay && <>
        <Text style={{ fontWeight: '600', color: '#fff', fontVariant: ['tabular-nums'] }}>{price(pay)}</Text>
        <View style={{ width: 19, height: 19, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
          borderColor: picked ? gold : '#71717a', backgroundColor: picked ? gold : 'transparent' }}>
          {picked && <Check color="#171717" size={14} />}
        </View>
      </>}
    </Pressable>;
  }
  if (!choosing && !paying) return <View className="mx-4 mb-4">
    <BuyTokensDial packs={packs} value={tokens} onChange={setTokens} price={`$${tokens / 1000}`}
      owned={balance && Number(balance.balance) + Number(balance.staked || 0)} balance={balance && Number(balance.balance)}
      payLabel={lastMethod ? name(lastMethod) : t('tokenPacks.payWays')} busy={!!store.busy}
      onPayWith={() => setChoosing(true)} onBuy={() => lastMethod ? pick(lastMethod) : setChoosing(true)} />
    <PeerCheckout />
  </View>;
  return <View className="mx-4 mb-4 gap-3">
    {!paying ? <>
      <BuyShortcuts onCrypto={() => pick('crypto')} onPeer={pick} onBack={onBack ?? (() => setChoosing(false))} />
      <View className="flex-row items-center justify-between gap-3">
        <Text className="font-semibold" style={{ color: '#fff' }}>{t('tokenPacks.total')}</Text>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '600', fontVariant: ['tabular-nums'] }}>${(tokens / 1000).toFixed(2)}</Text>
      </View>
    </> :
      <View className="flex-row items-center justify-between gap-3">
        <Pressable accessibilityRole="button" onPress={() => { setCrypto(false); rates.close(); }} className="min-h-11 flex-row items-center gap-2">
          <ArrowLeft color="#fff" size={18} />
          <Text className="font-semibold" style={{ color: '#fff' }}>{t('tokenPacks.payWith')}</Text>
        </Pressable>
        <Text className="flex-shrink font-semibold" style={{ color: '#fff' }}>{crypto ? t('peerBuy.near') :
          t('packPay.pack', { amount: tokens.toLocaleString() })}</Text>
      </View>}
    {crypto && <>
      {DHB_SALES_PAUSED && <Text className="text-sm text-zinc-300">{t('peerBuy.paused')}</Text>}
      <NearIntentBuy active initialDhbAmount={tokens} />
    </>}
    {rates.active && <>
      <PackCurrency rates={rates} />
      {rates.search === null && <>
        <View className="flex-row items-center justify-between gap-3 py-2">
          <View className="flex-1" accessibilityLiveRegion="polite">
            <Text className="mb-1 text-sm text-zinc-300">{t('packPay.estimate')}</Text>
            {selected?.pay ? <Text style={{ fontSize: 32, fontWeight: '600', color: '#fff', fontVariant: ['tabular-nums'] }}>{price(selected.pay)}</Text> :
              <Text className="font-semibold" style={{ color: '#fff' }}>{state === 'loading' ? t('peerBuy.loading') :
                state === 'error' ? t('peerBuy.error') : state === 'expired' ? t('peerBuy.expired') :
                state === 'empty' ? t('packPay.empty') : t('packPay.pick')}</Text>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('packPay.refresh')} className="size-12 items-center justify-center rounded-full bg-white/5"
            disabled={state === 'loading'} onPress={rates.refresh}>
            {state === 'loading' ? <ActivityIndicator color={gold} /> : <RefreshCw size={19} color="#e4e4e7" />}
          </Pressable>
        </View>
        {(state === 'ready' || state === 'empty') && <View className="gap-1">
          {rates.visible.map(method)}
          {!!other.length && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showOther }}
            className="min-h-11 flex-row items-center justify-between" onPress={() => rates.setShowOther(!showOther)}>
            <Text className="text-zinc-300">{t('packPay.other', { total: other.length })}</Text>
            <Text className="text-xl" style={{ color: '#fff' }}>{showOther ? '−' : '+'}</Text>
          </Pressable>}
          {showOther && other.map(method)}
        </View>}
        <Text className="text-sm text-zinc-300">{t('packPay.storePrice')}</Text>
      </>}
    </>}
    {!crypto && rates.search === null && appTokens && TOKEN_STORE_AVAILABLE && <>
      {!store.loading && product && <Text className="text-sm text-zinc-300">
        {t('tokenStore.cardEligibility', { defaultValue: 'Check your store’s payment settings to see if your debit or credit card is accepted.' })}
      </Text>}
      {store.loading ? <ActivityIndicator color={gold} /> : product ?
        // The house primary key (solid white with ink on dark, solid ink with
        // white on light), not a pale gold wash the light tone pass washed out.
        <KitButton disabled={!!store.busy} onPress={() => store.buy(product)}
          style={{ alignSelf: 'stretch' }}
          label={store.busy ? t('peerBuy.loading') : [t('packPay.store', { name: storeName }), store.prices.data?.[product.productId]].filter(Boolean).join('  ')} /> : <Text className="text-zinc-300">{t('packPay.noOffer')}</Text>}
      {!product && !store.loading && <Pressable accessibilityRole="button" className="min-h-11 items-center justify-center"
        onPress={() => { void store.catalogue.refetch(); if (store.catalogue.data?.packs.length) void store.prices.refetch(); }}>
        <Text className="font-semibold" style={{ color: '#fff' }}>{t('common.retry')}</Text>
      </Pressable>}
      {!!store.message && <Text accessibilityLiveRegion="polite" style={{ color: '#fff' }}>{store.message}</Text>}
    </>}
    <PeerCheckout />
  </View>;
}
