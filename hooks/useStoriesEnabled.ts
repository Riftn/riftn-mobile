import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useUser } from '../context/AuthContext';
import { supabase } from '../services/supabase';
import { withWalletHeader } from '../libs/supabase-wallet-client';
import { toastError } from '../libs/toast';

export function useStoriesEnabled() {
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase();
  const { t } = useTranslation();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['stories-enabled', wallet],
    enabled: !!wallet,
    queryFn: async () => {
      const { data, error } = await withWalletHeader(
        supabase.from('user_display_preferences').select('stories_enabled').eq('wallet_address', wallet!).maybeSingle(),
        wallet!,
      );
      if (error) throw error;
      return data?.stories_enabled !== false;
    },
  });
  const save = useMutation({
    mutationFn: async ({ address, enabled }: { address: string; enabled: boolean }) => {
      const { error } = await withWalletHeader(
        supabase.from('user_display_preferences').upsert(
          { wallet_address: address, stories_enabled: enabled }, { onConflict: 'wallet_address' },
        ),
        address,
      );
      if (error) throw error;
    },
    onSuccess: async (_, { address, enabled }) => {
      const queryKey = ['stories-enabled', address];
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, enabled);
    },
    onError: () => toastError(null, t('settings.storiesSaveFailed', 'Could not save your Stories setting.')),
  });
  // Once the setting could not be read, asking again in the background must not
  // take the Moments off the row and put them back a second later.
  const failedBefore = query.errorUpdateCount > 0;
  return {
    storiesEnabled: wallet && query.isLoading && !failedBefore ? false : query.data ?? true,
    /** The setting has not come back (or been restored) yet, so storiesEnabled is only a guess. */
    storiesSettingLoading: !!wallet && query.isPending && !failedBefore,
    canChange: !!wallet && !query.isLoading && !save.isPending,
    setStoriesEnabled: (enabled: boolean) => {
      if (wallet) save.mutate({ address: wallet, enabled });
    },
  };
}
