export {};

const mockLookup = jest.fn();
const mockDisk = new Map<string, string>();
jest.mock('../../libs/radio-browser', () => ({ getStationsByUuid: mockLookup }));
jest.mock('../../libs/storage', () => ({
  storage: {
    getString: (key: string) => mockDisk.get(key),
    set: (key: string, value: string) => mockDisk.set(key, value),
    delete: (key: string) => mockDisk.delete(key),
  },
}));
jest.mock('../../libs/feed-interests', () => ({ saveAccountPrefs: jest.fn() }));
beforeEach(() => { jest.resetModules(); mockDisk.clear(); mockLookup.mockReset(); });
const load = () => jest.requireActual<typeof import('../../libs/radioFavorites')>('../../libs/radioFavorites');

const old = 'dehub.likedStations';
const current = 'dehub.radioFavorites';
const station = (stationuuid: string) => ({ stationuuid, url: 'https://example.invalid/radio' });

it('keeps unresolved ids and retries only those on a later visit', async () => {
  mockDisk.set(old, JSON.stringify(['one', 'two']));
  mockLookup.mockResolvedValueOnce([station('one')]).mockResolvedValueOnce([station('two')]);
  const radio = load();
  await radio.migrateLegacyLikedStations();
  expect(mockDisk.get(old)).toBe(JSON.stringify(['two']));
  await radio.migrateLegacyLikedStations();
  expect(mockLookup).toHaveBeenLastCalledWith(['two']);
  expect(radio.getRadioFavorites().map(s => s.stationuuid)).toEqual(['one', 'two']);
  expect(mockDisk.get(old)).toBeFalsy();
});

it('preserves the original ids when the destination write fails', async () => {
  mockDisk.set(old, '["one"]');
  mockLookup.mockResolvedValueOnce([station('one')]);
  const radio = load();
  const fail = jest.spyOn(mockDisk, 'set').mockImplementationOnce(() => { throw new Error('full'); });
  try { await radio.migrateLegacyLikedStations(); } finally { fail.mockRestore(); }
  expect(mockDisk.get(old)).toBe('["one"]');
});

it('retains a station that cannot fit in a full list', async () => {
  mockDisk.set(old, '["extra"]');
  mockDisk.set(current, JSON.stringify(Array.from({ length: 50 }, (_, i) => station(String(i)))));
  mockLookup.mockResolvedValueOnce([station('extra')]);
  const radio = load();
  await radio.migrateLegacyLikedStations();
  expect(mockDisk.get(old)).toBe('["extra"]');
  expect(radio.getRadioFavorites()).toHaveLength(50);
});

it('does not erase a newer legacy list received during lookup', async () => {
  mockDisk.set(old, '["one"]');
  mockLookup.mockImplementationOnce(async () => {
    mockDisk.set(old, '["one","later"]');
    return [station('one')];
  });
  const radio = load();
  await radio.migrateLegacyLikedStations();
  expect(mockDisk.get(old)).toBe('["later"]');
});
