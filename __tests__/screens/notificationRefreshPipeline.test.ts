import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
jest.mock('../../services/user.service', () => ({}));
jest.mock('../../libs/custom-notifications', () => ({}));
import { mergeFirstPage } from '../../libs/notifications-cache';
import { errorLine } from '../../libs/friendly-error';

const source = readFileSync(resolve(__dirname, '../../screens/NotificationScreen.tsx'), 'utf8');
const code = source.slice(source.indexOf('  const fetchNotifications = useCallback('), source.indexOf('  // Store fetchNotifications in a ref'));
const compiled = ts.transpileModule(code + '\nfetchNotifications', { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;

function createRefresh(scope: object) {
  return runInNewContext(compiled, { cursorRef: { current: undefined }, errorLine, ...scope });
}

it('starts all sources together, paints the API page first, folds in custom rows, and does not wait on badges', async () => {
  let finishCounts!: (value: unknown) => void;
  const api = jest.fn().mockResolvedValueOnce({ result: [{ id: 'list', createdAt: '2026-01-01' }] })
    .mockImplementationOnce(() => new Promise(resolve => { finishCounts = resolve; }));
  const custom = jest.fn().mockResolvedValue([{ id: 'custom', createdAt: '2026-01-02' }]);
  const scope: any = {
    askFor: (page: number) => ({ page, limit: 15 }),
    useCallback: (fn: unknown) => fn, fetchGenRef: { current: 0 }, listFetchingRef: { current: false }, pageRef: { current: 1 },
    selectedFilterRef: { current: 'likes' }, walletAddressRef: { current: 'viewer' },
    apiTypesForFilter: () => ['like'], getNotifications: api, fetchCustomNotifications: custom,
    log: { error: jest.fn() }, listedUnreadRef: { current: new Map() },
    markAllReadSettled: () => null, applyMarkedAllRead: (_w: unknown, rows: unknown) => rows, takeInflightFirstPage: () => null, mergeFirstPage, customRowsRef: { current: [] }, lastRefreshAtRef: { current: 0 }, refreshKeepsRef: { current: jest.fn() },
    tabFetchedAtRef: { current: new Map() }, rowsFilterRef: { current: 'all' },
  };
  for (const key of ['setLoadError', 'setNotifications', 'setHasMore', 'setCountsSource', 'setRefreshing', 'setLoading', 'setLoadingMore']) scope[key] = jest.fn();
  const awayFromTop = { current: false };
  const pendingLiveRefresh = { current: false };
  const refresh = createRefresh({ ...scope, awayFromTop, pendingLiveRefresh });
  const pending = refresh(true);
  expect(api).toHaveBeenCalledTimes(2);
  expect(custom).toHaveBeenCalledTimes(1);
  await new Promise(resolve => setImmediate(resolve));
  expect(scope.setNotifications).toHaveBeenNthCalledWith(1, [{ id: 'list', createdAt: '2026-01-01' }]);
  expect(scope.setNotifications).toHaveBeenNthCalledWith(2, [{ id: 'custom', createdAt: '2026-01-02' }, { id: 'list', createdAt: '2026-01-01' }]);
  expect(scope.lastRefreshAtRef.current).toBeGreaterThan(0);
  expect(scope.refreshKeepsRef.current).toHaveBeenCalledTimes(1);
  // The rows now on screen are filed under their tab, fresh as of now.
  expect(scope.rowsFilterRef.current).toBe('likes');
  expect(scope.tabFetchedAtRef.current.get('likes')).toBeGreaterThan(0);
  expect(scope.setLoading).toHaveBeenCalledWith(false);
  expect(scope.setCountsSource).not.toHaveBeenCalled();
  finishCounts({ result: [{ id: 'all' }] });
  await pending;
  expect(scope.setCountsSource).toHaveBeenCalledWith([{ id: 'all' }, { id: 'custom', createdAt: '2026-01-02' }]);
  expect(custom).toHaveBeenCalledTimes(1);
});

it('an unfiltered refresh reuses the warm-up fetch instead of asking again', async () => {
  const api = jest.fn();
  const custom = jest.fn();
  const scope: any = {
    askFor: (page: number) => ({ page, limit: 15 }),
    useCallback: (fn: unknown) => fn, fetchGenRef: { current: 0 }, listFetchingRef: { current: false }, pageRef: { current: 1 },
    selectedFilterRef: { current: 'all' }, walletAddressRef: { current: 'viewer' },
    apiTypesForFilter: () => undefined, getNotifications: api, fetchCustomNotifications: custom,
    log: { error: jest.fn() }, listedUnreadRef: { current: new Map() },
    markAllReadSettled: () => null, applyMarkedAllRead: (_w: unknown, rows: unknown) => rows, takeInflightFirstPage: () => Promise.resolve({ api: [{ _id: 'a', createdAt: '2026-01-01' }], custom: [] }),
    mergeFirstPage, customRowsRef: { current: [] }, lastRefreshAtRef: { current: 0 }, refreshKeepsRef: { current: jest.fn() },
    tabFetchedAtRef: { current: new Map() }, rowsFilterRef: { current: 'all' },
  };
  for (const key of ['setLoadError', 'setNotifications', 'setHasMore', 'setCountsSource', 'setRefreshing', 'setLoading', 'setLoadingMore']) scope[key] = jest.fn();
  const awayFromTop = { current: false };
  const pendingLiveRefresh = { current: false };
  const refresh = createRefresh({ ...scope, awayFromTop, pendingLiveRefresh });
  await refresh(true);
  expect(api).not.toHaveBeenCalled();
  expect(custom).not.toHaveBeenCalled();
  expect(scope.setNotifications).toHaveBeenCalledWith([{ _id: 'a', createdAt: '2026-01-01' }]);
  expect(scope.setCountsSource).toHaveBeenCalledWith([{ _id: 'a', createdAt: '2026-01-01' }]);
});

it('keeps loaded pages visible until their refresh is ready and continues pagination at the next page', async () => {
  const newest = { _id: 'new', createdAt: '2026-01-04' };
  const first = { _id: 'first', createdAt: '2026-01-03' };
  const second = { _id: 'second', createdAt: '2026-01-02' };
  const older = { _id: 'older', createdAt: '2026-01-01' };
  let finishSecondPage!: (value: unknown) => void;
  const api = jest.fn().mockResolvedValueOnce({ result: [newest, first], nextCursor: 'after-first' })
    .mockImplementationOnce(() => new Promise(resolve => { finishSecondPage = resolve; }))
    .mockResolvedValueOnce({ result: [] });
  const scope = {
    askFor: (page: number) => ({ page, limit: 2 }),
    useCallback: (fn: unknown) => fn,
    fetchGenRef: { current: 0 }, listFetchingRef: { current: false }, pageRef: { current: 2 },
    selectedFilterRef: { current: 'all' }, walletAddressRef: { current: 'viewer' },
    apiTypesForFilter: () => undefined, getNotifications: api, fetchCustomNotifications: jest.fn().mockResolvedValue([]),
    log: { error: jest.fn() }, listedUnreadRef: { current: new Map() },
    markAllReadSettled: () => null, applyMarkedAllRead: (_w: unknown, rows: unknown) => rows,
    takeInflightFirstPage: () => null, mergeFirstPage, customRowsRef: { current: [] }, lastRefreshAtRef: { current: 0 }, refreshKeepsRef: { current: jest.fn() },
    tabFetchedAtRef: { current: new Map() }, rowsFilterRef: { current: 'all' },
    setLoadError: jest.fn(), setNotifications: jest.fn(), setHasMore: jest.fn(), setCountsSource: jest.fn(),
    setRefreshing: jest.fn(), setLoading: jest.fn(), setLoadingMore: jest.fn(),
  };
  const awayFromTop = { current: false };
  const pendingLiveRefresh = { current: false };
  const refresh = createRefresh({ ...scope, awayFromTop, pendingLiveRefresh });
  const pending = refresh(true);
  await new Promise(resolve => setImmediate(resolve));
  expect(api).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, cursor: 'after-first' }));
  expect(scope.setNotifications).not.toHaveBeenCalled();
  finishSecondPage({ result: [second, older] });
  await pending;
  expect(scope.setNotifications).toHaveBeenCalledTimes(1);
  expect(scope.setNotifications).toHaveBeenCalledWith([newest, first, second, older]);
  expect(scope.setCountsSource).toHaveBeenCalledWith([newest, first]);
  expect(scope.setHasMore).toHaveBeenCalledWith(true);
  await refresh(false);
  expect(api).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3, cursor: undefined }));

  // The reader moved down before a live response arrived.
  awayFromTop.current = true;
  api.mockResolvedValue({ result: [newest, first] });
  await refresh(true, { live: true });
  expect(pendingLiveRefresh.current).toBe(true);
  expect(scope.setNotifications).toHaveBeenCalledTimes(2);
  expect(scope.pageRef.current).toBe(3);

  awayFromTop.current = false;
  api.mockClear();
  await refresh(true, { live: true });
  expect(api).toHaveBeenCalledTimes(1);
  expect(scope.pageRef.current).toBe(1);
  expect(pendingLiveRefresh.current).toBe(false);
  expect(scope.setNotifications).toHaveBeenLastCalledWith([newest, first]);

  // A failed refresh must leave the visible list intact.
  scope.setNotifications.mockClear();
  api.mockRejectedValueOnce(new Error('Refresh failed'));
  await refresh(true);
  expect(scope.setLoadError).toHaveBeenLastCalledWith('Refresh failed');
  expect(scope.setNotifications).not.toHaveBeenCalled();
  expect(scope.setHasMore).toHaveBeenLastCalledWith(false);
});

it('pages Requests by the last wallet-scoped row and rebuilds the loaded window on refresh', async () => {
  const newest = { _id: 'custom-new', createdAt: '2026-01-03' };
  const first = { _id: 'custom-first', createdAt: '2026-01-02' };
  const older = { _id: 'custom-older', createdAt: '2026-01-01' };
  const rows = { current: [] as typeof first[] };
  const features = ['feature_request_reply'];
  const requestPage = jest.fn()
    .mockResolvedValueOnce([first])
    .mockResolvedValueOnce([older])
    .mockResolvedValueOnce([newest])
    .mockResolvedValueOnce([first]);
  const scope = {
    askFor: (page: number) => ({ page, limit: 1 }),
    useCallback: (fn: unknown) => fn,
    fetchGenRef: { current: 0 }, listFetchingRef: { current: false }, pageRef: { current: 1 },
    selectedFilterRef: { current: 'features' }, walletAddressRef: { current: 'original-wallet' },
    FILTER_TYPE_MAP: { features }, notificationsRef: rows, fetchRequestNotificationPage: requestPage,
    apiTypesForFilter: () => undefined, getNotifications: jest.fn(), fetchCustomNotifications: jest.fn(),
    log: { error: jest.fn() }, listedUnreadRef: { current: new Map() },
    markAllReadSettled: () => null, applyMarkedAllRead: (_wallet: unknown, items: unknown) => items,
    takeInflightFirstPage: jest.fn(), customRowsRef: { current: [] }, lastRefreshAtRef: { current: 0 }, refreshKeepsRef: { current: jest.fn() },
    tabFetchedAtRef: { current: new Map() }, rowsFilterRef: { current: 'all' },
    setNotifications: (next: typeof rows.current | ((previous: typeof rows.current) => typeof rows.current)) => {
      rows.current = typeof next === 'function' ? next(rows.current) : next;
    },
    setLoadError: jest.fn(), setHasMore: jest.fn(), setCountsSource: jest.fn(),
    setRefreshing: jest.fn(), setLoading: jest.fn(), setLoadingMore: jest.fn(),
  };
  const awayFromTop = { current: false };
  const pendingLiveRefresh = { current: false };
  const refresh = createRefresh({ ...scope, awayFromTop, pendingLiveRefresh });
  await refresh(true, { skipCounts: true });
  await refresh(false);
  expect(rows.current).toEqual([first, older]);
  await refresh(true, { skipCounts: true });
  expect(rows.current).toEqual([newest, first]);
  expect(requestPage.mock.calls).toEqual([
    ['original-wallet', features, 1, undefined],
    ['original-wallet', features, 1, first],
    ['original-wallet', features, 1, undefined],
    ['original-wallet', features, 1, newest],
  ]);
  expect(scope.getNotifications).not.toHaveBeenCalled();
  expect(scope.fetchCustomNotifications).not.toHaveBeenCalled();
  expect(scope.takeInflightFirstPage).not.toHaveBeenCalled();
});

it('reconciles an API page again when custom rows land after mark all', async () => {
  let finishCustom!: (rows: unknown[]) => void;
  let marked = false;
  const old = { _id: 'old', read: false, createdAt: '2026-01-01' };
  const incoming = { ...old, _id: 'custom_new', createdAt: '2026-01-02' };
  const scope: any = {
    askFor: (page: number) => ({ page, limit: 15 }), useCallback: (fn: unknown) => fn, fetchGenRef: { current: 0 },
    listFetchingRef: { current: false }, pageRef: { current: 1 },
    selectedFilterRef: { current: 'all' }, walletAddressRef: { current: 'viewer' },
    apiTypesForFilter: () => undefined, getNotifications: async () => ({ result: [old] }),
    fetchCustomNotifications: () => new Promise(resolve => { finishCustom = resolve; }),
    log: { error: jest.fn() }, listedUnreadRef: { current: new Map() },
    markAllReadSettled: () => null, takeInflightFirstPage: () => null, mergeFirstPage,
    applyMarkedAllRead: (_: string, rows: typeof old[]) => rows.map(n => marked && n._id === 'old' ? { ...n, read: true } : n),
    customRowsRef: { current: [] }, lastRefreshAtRef: { current: 0 }, refreshKeepsRef: { current: jest.fn() },
    tabFetchedAtRef: { current: new Map() }, rowsFilterRef: { current: 'all' },
    awayFromTop: { current: false }, pendingLiveRefresh: { current: false },
  };
  for (const key of ['setLoadError', 'setNotifications', 'setHasMore', 'setCountsSource', 'setRefreshing', 'setLoading', 'setLoadingMore']) scope[key] = jest.fn();
  const pending = createRefresh(scope)(true);
  await new Promise(resolve => setImmediate(resolve));
  expect(scope.setNotifications).toHaveBeenCalledWith([old]);
  marked = true;
  finishCustom([incoming]);
  await pending;
  for (const update of [scope.setNotifications, scope.setCountsSource]) {
    expect(update).toHaveBeenLastCalledWith([incoming, { ...old, read: true }]);
  }
});

it('refreshes All when a mounted notification drawer regains focus', () => {
  const start = source.indexOf('  useFocusEffect(', source.indexOf('  const hasFetchedRef ='));
  const focus = source.slice(start, source.indexOf('  const isFirstFilterRender', start));
  let selected = 'likes';
  const refresh = jest.fn(() => selected);
  const onFocus = runInNewContext(focus, {
    useCallback: (fn: unknown) => fn, useFocusEffect: (fn: unknown) => fn,
    hasFetchedRef: { current: true }, fetchNotificationsRef: { current: refresh },
    setSelectedFilter: (filter: string) => { selected = filter; },
  });
  const blur = onFocus();
  expect(refresh).toHaveLastReturnedWith('likes');
  blur();
  expect(refresh).toHaveBeenCalledTimes(1);
  onFocus();
  expect(refresh).toHaveLastReturnedWith('all');
});
