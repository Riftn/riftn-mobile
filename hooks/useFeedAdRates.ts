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
    queryFn: async ({ signal }) => {
      const response = await fetch('https://riftn.com/ad-rates.json', { headers: { 'Cache-Control': 'no-cache' }, signal });
      if (!response.ok) throw new Error('Rates unavailable');
      return feedRates(await response.json(), managerRates);
    },
    staleTime: 60_000,
    refetchInterval: enabled && focused ? 60_000 : false,
    retry: 1,
  });
}
