import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '../context/AuthContext';
import { fetchDaoTreasury } from '../libs/dao-treasury';
import { contributeToDao } from '../libs/riftn-pay';
import { APP_TOKENS_QUERY_KEY } from './useAppTokens';

export const DAO_TREASURY_QUERY_KEY = ['dao-treasury'] as const;

export function useDaoTreasury() {
  return useQuery({
    queryKey: DAO_TREASURY_QUERY_KEY,
    queryFn: fetchDaoTreasury,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export function useContributeToDao() {
  const queryClient = useQueryClient();
  const user = useUser();
  const wallet = user?.walletAddress || user?.address;
  return useMutation({
    mutationFn: async (amount: number) => {
      if (!wallet) throw new Error('signed out');
      await contributeToDao(wallet, amount);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      void queryClient.invalidateQueries({ queryKey: DAO_TREASURY_QUERY_KEY });
    },
  });
}
