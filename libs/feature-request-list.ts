import type { promptSection } from './feature-prompt';

type Section = ReturnType<typeof promptSection> | 'options';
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
  lists: Record<Section | 'saved', List>,
  storage: { loadState: 'loading' | 'ready' | 'error'; retryLoad: () => void },
  refreshPrivate?: () => unknown,
) {
  // Options is one short list; Saved only narrows it.
  const active = savedOnly && section !== 'options' ? lists.saved : lists[section];
  return {
    loading: active.isLoading || (savedOnly && storage.loadState === 'loading'),
    refreshing: active.isRefetching,
    showListError: savedOnly ? storage.loadState === 'error' || active.isError
      : section === 'shipped' ? active.isLoadingError : active.isError,
    paged: !savedOnly && section === 'requests',
    onRefresh() {
      if (savedOnly && storage.loadState !== 'ready') return storage.retryLoad();
      void active.refetch();
      if (!savedOnly) void refreshPrivate?.();
    },
  };
}
