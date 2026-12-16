import { ArrowLeft, Check } from 'lucide-react-native';
import { DHB_SALES_PAUSED } from '../../libs/dhb-sales';
import { fiatShortcuts } from './buyMethods';
import { BuyIcon, BuyShortcuts } from './BuyShortcuts';
import NearIntentBuy from './NearIntentBuy';
import { PeerCheckout } from './PeerCheckout';
import { PeerIdentity } from './PeerIdentity';
import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { getLocales } from 'expo-localization';
import { useTranslation } from 'react-i18next';
import { currencies, usePeerEstimate } from './usePeerEstimate';
import { platforms } from './peerIdentityApi';

export default function PeerEstimate() {
  const { t } = useTranslation();
  const [crypto, setCrypto] = useState(false);
  const [picking, setPicking] = useState(false);
  const [initial] = useState(() => getLocales()[0]?.currencyCode ?? 'USD');
  const peer = usePeerEstimate(initial);
  const { route, preferred, state, cents, method, select, amount, changeAmount, check, disabled, currency, changeCurrency, rows, expired, message } = peer;
  const chosen = rows.find(row => row.platform === method);
  function back() {
    setCrypto(false);
    setPicking(false);
    peer.close();
  }
  return (
    <View className="mx-4 mb-4">
      {!route && !crypto ? <BuyShortcuts onCrypto={() => setCrypto(true)} onPeer={next => peer.open(next)} /> :
        <View className="mb-3 flex-row items-center justify-between gap-3">
          <Pressable accessibilityRole="button" onPress={back} className="min-h-11 flex-row items-center gap-2">
            <ArrowLeft color="#fff" size={18} />
            <Text className="text-sm font-semibold text-white">{t('peerBuy.back')}</Text>
          </Pressable>
          <Text className="flex-shrink text-base font-semibold text-white">{crypto ? t('peerBuy.near') : t('peerBuy.title')}</Text>
        </View>}
      {crypto && <>
        {DHB_SALES_PAUSED && <Text className="mb-3 text-sm text-zinc-300">{t('peerBuy.paused')}</Text>}
        <NearIntentBuy />
      </>}
      {route && <>
        <Text className="mb-3 text-sm text-zinc-300">{t('peerBuy.funding')}</Text>
        <View className="mb-2 flex-row flex-wrap items-center gap-1">
          <TextInput className="min-w-24 flex-1 rounded-xl bg-white/5 px-3 py-2 text-xl text-white" keyboardType="decimal-pad"
            accessibilityLabel={t('peerBuy.amount', { currency })} maxLength={10} value={amount} onChangeText={changeAmount} />
          <View className="flex-row items-center">
            {fiatShortcuts.map(code => <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: currency === code }}
              className={currency === code ? 'rounded-lg bg-white/15 px-2 py-3' : 'px-2 py-3'}
              onPress={() => { changeCurrency(code); setPicking(false); }}>
              <Text className="text-sm font-semibold text-white">{code}</Text>
            </Pressable>)}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: picking }}
              accessibilityLabel={t('peerBuy.currency') + ' ' + currency} className="min-w-11 items-center py-3" onPress={() => setPicking(!picking)}>
              <Text className="text-white">{fiatShortcuts.some(code => code === currency) ? '…' : currency}</Text>
            </Pressable>
          </View>
        </View>
        {picking && <View className="mb-3 flex-row flex-wrap gap-1">
          {currencies.filter(code => !fiatShortcuts.some(first => first === code)).map(code => <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: currency === code }}
            className="rounded-lg bg-white/10 p-3" onPress={() => { changeCurrency(code); setPicking(false); }}>
            <Text className="text-white">{code}</Text>
          </Pressable>)}
        </View>}
        <Pressable accessibilityRole="button" disabled={disabled} onPress={check}
          className="mb-2 rounded-xl bg-white/10 py-3" style={{ opacity: disabled ? 0.6 : 1 }}>
          <Text className="text-center font-semibold text-white">{state === 'loading' ? t('peerBuy.loading') : t('peerBuy.check')}</Text>
        </Pressable>
        {message && <Text accessibilityLiveRegion="polite" className="my-2 text-white">{t(`peerBuy.${message}`)}</Text>}
        {preferred && !rows.some(row => row.platform === preferred) && <View className="flex-row items-center gap-3 py-2">
          <BuyIcon method={preferred} size={34} />
          <Text className="flex-1 text-white">{platforms[preferred]}</Text>
          {state !== 'loading' && state !== 'idle' && state !== 'error' && <Text className="text-zinc-400">{t('peerBuy.noRate')}</Text>}
        </View>}
        {rows.map(({ platform, offer }) => (
          <Pressable key={platform} accessibilityRole="button" accessibilityState={{ selected: method === platform }}
            className="my-1 min-h-14 flex-row items-center gap-3 rounded-xl p-2"
            style={{ backgroundColor: method === platform ? 'rgba(255,255,255,0.10)' : 'transparent' }} onPress={() => select(platform)}>
            <BuyIcon method={platform} size={36} />
            <View className="flex-1">
              <View className="flex-row flex-wrap justify-between gap-1">
                <Text className="font-semibold text-white">{platforms[platform]}</Text>
                <Text className="text-white">{offer && !expired ? '≈ ' + offer.net + ' USDC' : t('peerBuy.noRate')}</Text>
              </View>
              {offer && !expired && <Text className="mt-1 text-xs text-zinc-300">
                {t('peerBuy.fee', { fee: offer.fee })} {offer.stake && t('peerBuy.stake')}
              </Text>}
            </View>
            {method === platform && <Check size={17} color="#f4d49c" />}
          </Pressable>
        ))}
        {method && chosen && <>
          <Text className="mt-2 text-xs text-zinc-300">{t('peerBuy.note')}</Text>
          <PeerIdentity platform={method} />
        </>}
      </>}
      <PeerCheckout choice={method && !expired && chosen?.offer && !chosen.offer.stake
        ? { platform: method, cents, currency } : undefined} />
    </View>
  );
}
