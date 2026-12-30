import { useTranslation } from 'react-i18next';
import { platforms, signer, type Signer } from './peerIdentityApi';
import type { Choice } from './peerOrder';
import { usePeerOrder } from './usePeerOrder';

import React from 'react';
import { Pressable, View, Text } from 'react-native';
import { useUser } from '../../context/AuthContext';
import { getEoaSigningProvider, getSigningProvider, isExternalSigner } from '../../libs/provider.registry';

export function PeerCheckout({ choice }: Props) {
  const user = useUser();
  const address = user?.walletAddress || user?.address;
  return address ? <Checkout key={address} address={address} choice={choice} wallet={() => isExternalSigner()
    ? signer(getSigningProvider(), address) : signer(getEoaSigningProvider())} /> : null;
}

type Props = { choice?: Choice };
function Checkout({ address, wallet, choice }: Props & { address: string; wallet: () => Promise<Signer> }) {
  const { t } = useTranslation();
  const { order, review, status, ready, busy, error, prepare, confirm, cancel, refresh, sent, done } =
    usePeerOrder(address, wallet, choice);
  const item = order ?? review?.order;
  const phase = status?.phase;
  const deadline = review?.until ?? status?.until;
  const active = phase === 'active' && deadline && deadline > Date.now() + 60000;
  const button = (label: string, action: () => void) => <Pressable disabled={!ready || busy} accessibilityRole="button" onPress={action} className="mt-2 rounded-[10px] bg-white py-3">
    <Text className="text-center font-semibold text-black">{label}</Text>
  </Pressable>;
  const line = (value: string) => <Text selectable className="mt-2 text-sm" style={{ color: '#fff' }}>{value}</Text>;
  if (!item && !choice && !busy && !error) return null;
  return <View className="mt-4 border-t border-white/10 pt-2">
    {busy && line(t('peerBuy.working'))}
    {!!error && line(t(`peerBuy.${error}`))}
    {item && <>
      {line(platforms[item.platform] + ' · ' + (item.cents / 100).toFixed(2) + ' ' + item.currency + ' → ' + (Number(item.net) / 1e6).toFixed(6) + ' USDC')}
      {line(t('peerBuy.fee', { fee: (Number(item.fee) / 1e6).toFixed(6) }))}
      {line('USDC · Base → ' + item.recipient)}
      {!!deadline && line(t('peerBuy.until') + ' ' + new Date(deadline).toLocaleString())}
    </>}
    {order ? <>
      {line(order.tx)}
      {status?.intent && line(status.intent)}
      {phase && line(t(`peerBuy.${phase}`))}
      {status?.received && line(status.received + ' USDC')}
      {!!active && !order.sent && (status?.payee ? <>
        {line(t('peerBuy.payOnce'))}
        {line(status.payee)}
      </> : button(t('peerBuy.reveal'), () => refresh(true)))}
      {!!active && !order.sent && button(t('peerBuy.mark'), sent)}
      {button(t('peerBuy.refresh'), () => refresh())}
      {(phase === 'released' || phase === 'reverted' || phase === 'expiredOrder' || phase === 'closed') &&
        button(t('peerBuy.dismiss'), done)}
    </> : review ? <>
      {line(t('peerBuy.gas') + ' ' + review.cost + ' ETH')}
      {line(review.order.owner)}
      {button(t('peerBuy.place'), confirm)}
      {button(t('peerBuy.cancel'), cancel)}
    </> : choice && <>
      {line(t('peerBuy.share'))}
      {button(t('peerBuy.review'), prepare)}
    </>}
  </View>;
}
