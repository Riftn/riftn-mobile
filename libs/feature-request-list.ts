import type { promptSection } from './feature-prompt';

type Section = ReturnType<typeof promptSection>;
type List = {
  isLoading: boolean;
  isRefetching: boolean;
  isError: boolean;
  isLoadingError: boolean;
  refetch: () => unknown;
};

export function featureRequestList(
  section: Section,
  savedOnly: boolean,
  lists: Record<Section | 'saved', List> & {
    requests: List & { isFetchNextPageError: boolean; fetchNextPage: () => unknown };
  },
  storage: { loadState: 'loading' | 'ready' | 'error'; retryLoad: () => void },
  refreshPrivate?: () => unknown,
) {
  const active = savedOnly ? lists.saved : lists[section];
  const paged = !savedOnly && section === 'requests';
  const retryNextPage = paged && lists.requests.isFetchNextPageError
    ? () => { void lists.requests.fetchNextPage(); }
    : undefined;
  return {
    loading: active.isLoading || (savedOnly && storage.loadState === 'loading'),
    refreshing: active.isRefetching,
    showListError: savedOnly ? storage.loadState === 'error' || active.isError
      : section === 'shipped' ? active.isLoadingError : active.isError && !retryNextPage,
    paged,
    retryNextPage,
    onRefresh() {
      if (savedOnly && storage.loadState !== 'ready') return storage.retryLoad();
      void active.refetch();
      if (!savedOnly) void refreshPrivate?.();
    },
  };
}
