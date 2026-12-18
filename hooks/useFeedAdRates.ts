import { supabase } from '../services/supabase';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import { NO_BADGE_TIER, POVR_TIERS } from './useAds';
import { feedRates } from '../libs/adPlan';

export const managerRates = [{ ...NO_BADGE_TIER, min: 0 }, ...POVR_TIERS];

export function useFeedAdRates(enabled = true) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: ['advertise', 'feed-rates'],
    enabled: enabled && focused,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('ads-serve?action=rates', { method: 'GET' });
      if (error) throw error;
      return feedRates(data, managerRates);
    },
    // Revalidate the quote when entering Ads Manager, even after a short visit.
    staleTime: 0,
    refetchInterval: enabled && focused ? 60_000 : false,
    retry: 1,
  });
}
