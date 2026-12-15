import { PeerIdentity } from './PeerIdentity';
import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { methods, usePeerEstimate } from './usePeerEstimate';

export default function PeerEstimate() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { state, method, select, amount, changeAmount, check, disabled } = usePeerEstimate();
  return (
    <View className="mx-4 my-3 rounded-2xl border border-white/10 bg-white/5 p-4">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
        <Text className="font-semibold text-white">{open ? '−' : '+'}  {t('peerBuy.title')}</Text>
      </Pressable>
      {open && <>
        <Text className="my-3 text-sm text-zinc-400">{t('peerBuy.note')}</Text>
        <View className="flex-row gap-2">
          {methods.map(name => (
            <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: name === method }}
              className={name === method ? 'flex-1 rounded-xl bg-white py-3' : 'flex-1 rounded-xl bg-white/5 py-3'}
              onPress={() => select(name)}>
              <Text className={name === method ? 'text-center text-black' : 'text-center text-white'}>{name}</Text>
            </Pressable>
          ))}
        </View>
        <View className="my-3 flex-row items-center rounded-xl bg-black/20 px-4 py-3">
          <TextInput className="flex-1 p-0 text-xl text-white" keyboardType="decimal-pad"
            accessibilityLabel={t('peerBuy.amount')} maxLength={9} value={amount} onChangeText={changeAmount} />
          <Text className="text-white">USD</Text>
        </View>
        <Pressable accessibilityRole="button" disabled={disabled} onPress={check}
          className="rounded-xl bg-white py-3" style={{ opacity: disabled ? 0.5 : 1 }}>
          <Text className="text-center font-semibold text-black">{state === 'loading' ? t('peerBuy.loading') : t('peerBuy.check')}</Text>
        </Pressable>
        {typeof state === 'object' ? <>
          <Text className="mt-3 text-lg font-semibold text-white">≈ {state.net} USDC</Text>
          <Text className="text-white">{t('peerBuy.fee', { fee: state.fee })}</Text>
          {state.stake && <Text className="text-white">{t('peerBuy.stake')}</Text>}
        </> : state !== 'idle' && state !== 'loading' && <Text accessibilityLiveRegion="polite" className="mt-2 text-white">{t(`peerBuy.${state}`)}</Text>}
        <PeerIdentity platform={method === 'PayPal' ? 'paypal' : 'venmo'} />
      </>}
    </View>
  );
}
