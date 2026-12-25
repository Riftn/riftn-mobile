import { featureRequestList } from '../../libs/feature-request-list';

it('uses only saved rows for loading, retry and refresh in every section', () => {
  const board = { isLoading: false, isRefetching: false, isError: false, isLoadingError: false, refetch: jest.fn() };
  const saved = { ...board, refetch: jest.fn() };
  const lists = { requests: board, options: board, shipping: board, shipped: board, declined: board, saved };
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
