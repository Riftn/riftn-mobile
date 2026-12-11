import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../services/supabase';
import { getAccountSummaries } from '../services/user.service';
import { fetchBuilderRows, rankBuilders, periodStart, type BuilderPeriod, type BuilderRequestRow, type BuilderCommentRow } from '../libs/top-builders';

function useTopBuilderRows(since: number, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ["feature-top-builders", "activity", since],
    queryFn: async () => {
      // Older database deployments still serve the board during rollout.
      let legacy = false;
      const [requests, commentRows]: [BuilderRequestRow[], BuilderCommentRow[]] = await Promise.all([
        fetchBuilderRows<BuilderRequestRow>(async (limit, afterId) => {
          if (!legacy) {
            const activity = supabase.rpc('builder_request_activity', {
              p_since: since ? new Date(since).toISOString() : null,
            }).order('id').limit(limit);
            const result = await (afterId === null ? activity : activity.gt('id', afterId));
            if (result.error?.code !== 'PGRST202') return result;
            legacy = true;
          }
          const query = supabase
            .from("feature_requests")
            .select("id,author_wallet_address,status,vote_count,created_at,updated_at")
            .order("id")
            .limit(limit);
          return afterId === null ? query : query.gt("id", afterId);
        }),
        fetchBuilderRows((limit, afterId) => {
          const query = supabase
            .from("feature_request_comments")
            .select("id,wallet_address,feature_request_id,created_at")
            .order("id")
            .limit(limit);
          return afterId === null ? query : query.gt("id", afterId);
        }),
      ]);
      const profiles = await getAccountSummaries([
        ...requests.map(row => row.author_wallet_address),
        ...commentRows.map(row => row.wallet_address),
      ]).catch(() => []);
      return { requests, comments: commentRows, profiles };
    },
    staleTime: 5 * 60_000,
  });
}

export function useTopBuilders(period: BuilderPeriod, enabled = true) {
  const since = periodStart(period);
  const q = useTopBuilderRows(since, enabled);
  const builders = useMemo(
    () => (q.data ? rankBuilders(q.data.requests, q.data.comments, since, q.data.profiles) : []),
    [q.data, since],
  );
  return { builders, isLoading: q.isLoading, refetch: q.refetch };
}


/** Match the Build board's wallet order, including its existing tie breakers. */
export function useMuseumBuilder(address?: string | null) {
  const { builders } = useTopBuilders('all', !!address);
  const index = builders.findIndex(builder => builder.wallet === address?.toLowerCase());
  return index >= 0 ? { rank: index + 1, builder: builders[index] } : null;
}
