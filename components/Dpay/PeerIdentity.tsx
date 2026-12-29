import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/AuthContext';
import { getEoaSigningProvider, getSigningProvider, isExternalSigner } from '../../libs/provider.registry';
import { signer, type Platform } from './peerIdentityApi';
import { useIdentity } from './useIdentity';

export function PeerIdentity({ platform }: { platform: Platform }) {
  const user = useUser();
  const address = user?.walletAddress || user?.address;
  return address ? <Status key={address + platform} address={address} platform={platform} /> : null;
}

function Status({ address, platform }: { address: string; platform: Platform }) {
  const { t } = useTranslation();
  const { status, run, cancel } = useIdentity(platform, async () => isExternalSigner()
    ? signer(getSigningProvider(), address) : signer(getEoaSigningProvider()));
  return <View className="mt-4 border-t border-white/10 pt-3">
    <Text className="text-sm text-zinc-400">{t('peerBuy.mobile')}</Text>
    {status !== 'idle' && <Text accessibilityLiveRegion="polite" className="mt-2 text-white">{t(`peerBuy.${status}`)}</Text>}
    <Pressable accessibilityRole="button" className="mt-2 rounded-xl border border-white/20 p-3"
      onPress={status === 'working' ? cancel : () => void run()}>
      <Text className="text-center text-white">{status === 'working' ? t('peerBuy.cancel') : t('peerBuy.status')}</Text>
    </Pressable>
  </View>;
}
