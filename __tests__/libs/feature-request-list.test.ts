import { featureRequestList } from '../../libs/feature-request-list';

it('uses only saved rows for loading, retry and refresh in every section', () => {
  const board = { isLoading: false, isRefetching: false, isError: false, isLoadingError: false, refetch: jest.fn() };
  const saved = { ...board, refetch: jest.fn() };
  const lists = { requests: { ...board, isFetchNextPageError: false, fetchNextPage: jest.fn() }, shipping: board, shipped: board, declined: board, saved };
  const retryLoad = jest.fn();
  const refreshPrivate = jest.fn();
  const view = (loadState: 'loading' | 'ready' | 'error') =>
    featureRequestList('requests', true, lists, { loadState, retryLoad }, refreshPrivate);
  expect(view('loading').loading).toBe(true);
  expect(view('error').showListError).toBe(true);
  view('error').onRefresh();
  expect(retryLoad).toHaveBeenCalledTimes(1);
  expect(saved.refetch).not.toHaveBeenCalled();
  saved.isLoading = true;
  expect(view('ready').loading).toBe(true);
  saved.isLoading = false;
  saved.isError = true;
  saved.isRefetching = true;
  for (const section of ['requests', 'shipping', 'shipped', 'declined'] as const) {
    const list = featureRequestList(section, true, lists, { loadState: 'ready', retryLoad }, refreshPrivate);
    expect(list).toMatchObject({ paged: false, refreshing: true, showListError: true });
    list.onRefresh();
  }
  expect(saved.refetch).toHaveBeenCalledTimes(4);
  expect(board.refetch).not.toHaveBeenCalled();
  expect(refreshPrivate).not.toHaveBeenCalled();
  const normal = featureRequestList('requests', false, lists, { loadState: 'error', retryLoad }, refreshPrivate);
  expect(normal).toMatchObject({ paged: true, loading: false, showListError: false });
  normal.onRefresh();
  expect(board.refetch).toHaveBeenCalledTimes(1);
  expect(refreshPrivate).toHaveBeenCalledTimes(1);
});

it('keeps loaded requests visible when the next page fails and isolates that retry to Requests', () => {
  const board = { isLoading: false, isRefetching: false, isError: false, isLoadingError: false, refetch: jest.fn() };
  const requests = { ...board, isError: true, isFetchNextPageError: true, fetchNextPage: jest.fn() };
  const lists = { requests, shipping: board, shipped: board, declined: board, saved: board };
  const storage = { loadState: 'ready' as const, retryLoad: jest.fn() };
  const view = featureRequestList('requests', false, lists, storage);
  expect(view.showListError).toBe(false);
  view.retryNextPage?.();
  expect(requests.fetchNextPage).toHaveBeenCalledTimes(1);
  expect(board.refetch).not.toHaveBeenCalled();
  expect(featureRequestList('requests', true, lists, storage).retryNextPage).toBeUndefined();
  expect(featureRequestList('shipping', false, lists, storage).retryNextPage).toBeUndefined();

  requests.isFetchNextPageError = false;
  requests.isLoadingError = true;
  const initial = featureRequestList('requests', false, lists, storage);
  expect(initial.showListError).toBe(true);
  expect(initial.retryNextPage).toBeUndefined();
  initial.onRefresh();
  expect(board.refetch).toHaveBeenCalledTimes(1);
});
