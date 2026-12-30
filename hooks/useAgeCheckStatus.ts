import { useQuery } from '@tanstack/react-query';
import { useUser } from '../context/AuthContext';
import { AgeCheckService } from '../services/age-check.service';

/**
 * Where this account stands with the age check, so an ID that is waiting shows
 * as waiting. Quiet when the answer can't be had: the check itself says so.
 */
export function useAgeCheckStatus(enabled: boolean) {
  const user = useUser() as any;
  const wallet = String(user?.walletAddress || user?.address || '').toLowerCase();
  return useQuery({
    queryKey: ['age-check', wallet],
    queryFn: AgeCheckService.status,
    enabled: enabled && !!wallet,
    staleTime: 60_000,
    retry: false,
  });
}
