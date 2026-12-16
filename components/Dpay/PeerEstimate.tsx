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
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [initial] = useState(() => getLocales()[0]?.currencyCode ?? 'USD');
  const { state, cents, method, select, amount, changeAmount, check, disabled, currency, changeCurrency, rows, expired, message } = usePeerEstimate(initial);
  return (
    <View className="mx-4 my-3 rounded-2xl border border-white/10 bg-white/5 p-4">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
        <Text className="font-semibold text-white">{open ? '−' : '+'}  {t('peerBuy.title')}</Text>
      </Pressable>
      {open && <>
        <Text className="my-3 text-sm text-zinc-400">{t('peerBuy.note')}</Text>
        <View className="mb-3 flex-row items-center rounded-xl bg-black/20 px-4 py-2">
          <TextInput className="flex-1 p-0 text-xl text-white" keyboardType="decimal-pad"
            accessibilityLabel={t('peerBuy.amount', { currency })} maxLength={10} value={amount} onChangeText={changeAmount} />
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: picking }}
            accessibilityLabel={t('peerBuy.currency') + ' ' + currency} className="p-3" onPress={() => setPicking(!picking)}>
            <Text className="text-white">{currency} ▾</Text>
          </Pressable>
        </View>
        {picking && <View className="mb-3 flex-row flex-wrap gap-1">
          {currencies.map(code => <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: currency === code }}
            className="rounded-lg bg-white/10 p-3" onPress={() => { changeCurrency(code); setPicking(false); }}>
            <Text className="text-white">{code}</Text>
          </Pressable>)}
        </View>}
        <Pressable accessibilityRole="button" disabled={disabled} onPress={check}
          className="rounded-xl bg-white py-3" style={{ opacity: disabled ? 0.5 : 1 }}>
          <Text className="text-center font-semibold text-black">{state === 'loading' ? t('peerBuy.loading') : t('peerBuy.check')}</Text>
        </Pressable>
        {message && <Text accessibilityLiveRegion="polite" className="mt-2 text-white">{t(`peerBuy.${message}`)}</Text>}
        {rows.map(({ platform, offer }) => (
          <Pressable key={platform} accessibilityRole="button" accessibilityState={{ selected: method === platform }}
            className={method === platform ? 'mt-2 rounded-xl border border-white p-3' : 'mt-2 rounded-xl border border-white/10 p-3'}
            onPress={() => select(platform)}>
            <View className="flex-row flex-wrap justify-between gap-1">
              <Text className="font-semibold text-white">{platforms[platform]}</Text>
              <Text className="text-white">{offer && !expired ? '≈ ' + offer.net + ' USDC' : t('peerBuy.noRate')}</Text>
            </View>
            {offer && !expired && <Text className="mt-1 text-xs text-zinc-300">
              {t('peerBuy.fee', { fee: offer.fee })} {offer.stake && t('peerBuy.stake')}
            </Text>}
          </Pressable>
        ))}
        {method && <PeerIdentity platform={method} />}
        <PeerCheckout choice={method && !expired && rows.some(row => row.platform === method && row.offer && !row.offer.stake)
         ? { platform: method, cents, currency } : undefined} />
      </>}
    </View>
  );
}
