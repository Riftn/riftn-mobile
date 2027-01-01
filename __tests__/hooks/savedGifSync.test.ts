import { act, renderHook } from '@testing-library/react-native';

const mockRead = jest.fn();
const mockDisk = jest.fn();
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'alice' }) }));
jest.mock('../../services/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockRead() }) }) }) },
}));
jest.mock('../../libs/supabase-wallet-client', () => ({ withWalletHeader: (query: unknown) => query }));
jest.mock('../../libs/storage', () => ({
  storage: { getString: (key: string) => mockDisk(key), set: jest.fn(), delete: jest.fn() },
}));
jest.mock('../../libs/feed-interests', () => ({ saveAccountPrefs: async () => {} }));
jest.mock('../../libs/menuArrangedAt', () => ({
  readProfileMenu: async () => ({ saved: {}, pending: {} }),
}));
jest.mock('../../hooks/useAppPrefs', () => ({ setAppPref: jest.fn() }));
jest.mock('../../libs/menuLayout', () => ({ isMenuLayout: () => false }));
jest.mock('../../libs/navOrder', () => ({ NAV_ORDER_PREF_KEYS: {}, sanitiseNavOrder: jest.fn(), writeNavOrder: jest.fn() }));
jest.mock('../../libs/menuGroupMoves', () => ({ sanitiseMenuGroupMoves: jest.fn(), writeMenuGroupMoves: jest.fn() }));
jest.mock('../../libs/menuGroupOrder', () => ({ sanitiseMenuGroupOrder: jest.fn(), writeMenuGroupOrder: jest.fn() }));
jest.mock('../../libs/menuFavorites', () => ({ sanitiseMenuFavorites: jest.fn(), writeMenuFavorites: jest.fn() }));
jest.mock('../../libs/radioFavorites', () => ({ getRadioFavorites: () => [] }));
jest.mock('../../libs/feedViewMode', () => ({ getFeedViewModes: () => ({}), DEFAULT_FEED_VIEW_MODES: {} }));

import { getSavedGifs, saveSavedGifs, writeSavedGifs } from '../../libs/savedGifs';
import { useNavOrderServerSync } from '../../hooks/useNavOrderServerSync';

const older = 'https://example.invalid/old.gif';
const newer = 'https://example.invalid/new.gif';

it.each([true, false])('keeps a local GIF edit during startup (adding %s)', async adding => {
  writeSavedGifs([older], 'alice');
  let finish!: (value: unknown) => void;
  mockRead.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const view = renderHook(() => useNavOrderServerSync());
  await act(async () => {});
  const changed = adding ? [newer, older] : [];
  saveSavedGifs(changed, 'alice');
  await act(async () => { finish({ data: { preferences: { savedGifs: [older] } } }); });
  expect(getSavedGifs('alice')).toEqual(changed);
  view.unmount();
});

it('applies the account list when untouched', async () => {
  writeSavedGifs([], 'alice');
  mockRead.mockResolvedValueOnce({ data: { preferences: { savedGifs: [older] } } });
  renderHook(() => useNavOrderServerSync());
  await act(async () => {});
  expect(getSavedGifs('alice')).toEqual([older]);
});

it('retries a transient device read before adding another GIF', () => {
  mockDisk.mockImplementationOnce(() => { throw new Error('offline'); }).mockReturnValueOnce(JSON.stringify([older]));
  expect(getSavedGifs('bob')).toEqual([]);
  saveSavedGifs([newer, ...getSavedGifs('bob')], 'bob');
  expect(getSavedGifs('bob')).toEqual([newer, older]);
});
