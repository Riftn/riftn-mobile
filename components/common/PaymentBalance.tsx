import { formatNumber } from '../../libs/numbers.util';
import { TokenWord } from "./TokenAmount";
import React from 'react';
import { Text, View, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAppTokens, useAppTokensEnabled } from '../../hooks/useAppTokens';
import { DHB_TOKEN_ADDRESSES } from '../../config/web3.constants';
import { readWithTimeout } from '../../libs/dex-read-timeout';
import { ppvTokenLabel } from '../../libs/token-label';

export function PaymentBalance({ wallet, chainId, network }: {
  wallet: string; chainId: number; network: string;
}) {
  const { t } = useTranslation();
  const enabled = useAppTokensEnabled();
  const { data: credits, isLoading: creditsLoading } = useAppTokens(enabled);
  const balance = useQuery({
    queryKey: ['payment-wallet-balance', wallet.toLowerCase(), chainId],
    enabled: !!wallet,
    staleTime: 0,
    retry: 1,
    queryFn: async () => {
      const { ethers } = await import('ethers');
      const { evmProvider } = await import('../../libs/dex-evm-swap');
      const token = new ethers.Contract(DHB_TOKEN_ADDRESSES[chainId], [
        'function balanceOf(address) view returns (uint256)',
      ], evmProvider(chainId));
      const amount = await readWithTimeout(token.balanceOf(wallet) as Promise<import('ethers').BigNumber>, 'Token balance');
      return ethers.utils.formatUnits(amount, 18);
    },
  });
  return (
    <View className="my-2 gap-1">
      <Text className="text-white text-xs">{t('mintChain.paidFromWalletPlain')} · {network}</Text>
      {balance.isError ? (
        <Pressable accessibilityRole="button" onPress={() => { void balance.refetch(); }}>
          <Text className="text-white text-xs underline">{t('nearBuy.balanceUnknown')} · {t('common.retry')}</Text>
        </Pressable>
      ) : (
        <Text className="text-white text-xs">{balance.data == null ? '…' : formatNumber(Number(balance.data), 2)} <TokenWord symbol={'DHB'} /></Text>
      )}
      {enabled && (credits || creditsLoading) && <Text className="text-zinc-300 text-xs">{t('appTokens.rowHint')} · {credits ? formatNumber(Number(credits.balance), 2) : '…'} <TokenWord symbol={'DHB'} /></Text>}
    </View>
  );
}
