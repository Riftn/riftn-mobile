import { apiClient } from "../../libs/api.client";
import { useInfiniteQuery } from '@tanstack/react-query';

export interface SavedMessage { conversationId: string; messageId: string }
interface SavedPage { items: SavedMessage[]; next: string | null }

export function useSavedMessages(address: string, open: boolean) {
  return useInfiniteQuery({
    queryKey: ['saved-dm-messages', address.toLowerCase()],
    enabled: open && !!address,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const suffix = pageParam ? `?before=${encodeURIComponent(pageParam)}` : '';
      return apiClient.get<SavedPage>(`/dm/saved-messages${suffix}`, { isAuthRequired: true });
    },
    getNextPageParam: page => page.next ?? undefined,
    staleTime: 0,
  });
}

export async function setSavedMessage(conversationId: string, messageId: string, saved: boolean) {
  const path = `/dm/saved-messages/${encodeURIComponent(conversationId)}/${encodeURIComponent(messageId)}`;
  await apiClient.post(path, { saved }, { isAuthRequired: true });
}
