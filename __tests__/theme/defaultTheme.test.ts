jest.mock('../../libs/defaultChain', () => ({
  getDefaultChainId: () => 1, loadDefaultChains: jest.fn(), subscribeDefaultChain: jest.fn(),
}));
const mockClaim = jest.fn(() => true);
jest.mock('../../libs/minimalBootGuard', () => ({ claimMinimalLaunch: () => mockClaim() }));
jest.mock('../../libs/bootReveal', () => ({ bootRevealed: true }));

async function launch(stored: string | null, blocked = false) {
  jest.resetModules();
  // Read after the reset: the preferences below get this same copy.
  const loaded = require('@react-native-async-storage/async-storage');
  const AsyncStorage = loaded.default ?? loaded;
  await AsyncStorage.clear();
  if (blocked) AsyncStorage.multiGet.mockRejectedValueOnce(new Error('Storage disabled'));
  if (stored) await AsyncStorage.setItem('dehub.theme', stored);
  const prefs = require('../../hooks/useAppPrefs') as typeof import('../../hooks/useAppPrefs');
  prefs.getAppPrefs();
  await new Promise(resolve => setTimeout(resolve, 0));
  return prefs;
}

beforeEach(() => { mockClaim.mockClear().mockReturnValue(true); });

it.each([
  [null, 'system', true],
  ['system', 'system', false],
  ['hazy', 'hazy', false],
  ['winter', 'winter', false],
  ['christmas', 'winter', false],
  ['invalid', 'system', false],
])('saved %s opens in %s', async (stored, theme, isDefault) => {
  const prefs = await launch(stored);
  expect(prefs.getAppPrefs().theme).toBe(theme);
  expect(prefs.isDefaultTheme()).toBe(isDefault);
  expect(mockClaim).toHaveBeenCalledTimes(theme === 'system' ? 0 : 1);
});

it('choosing Legacy explicitly is a pick', async () => {
  const prefs = await launch(null);
  prefs.setAppPref('theme', 'system');
  expect(prefs.getAppPrefs().theme).toBe('system');
  expect(prefs.isDefaultTheme()).toBe(false);
});

it('falls back to System when explicit Winter never came up', async () => {
  mockClaim.mockReturnValue(false);
  const prefs = await launch('winter');
  expect(prefs.getAppPrefs().theme).toBe('system');
  expect(prefs.isDefaultTheme()).toBe(false);
  const loaded = require('@react-native-async-storage/async-storage');
  expect(await (loaded.default ?? loaded).getItem('dehub.winterNotice')).toBeNull();
});

it('keeps Legacy without claiming a themed launch when storage fails', async () => {
  const prefs = await launch(null, true);
  expect(prefs.getAppPrefs().theme).toBe('system');
  expect(mockClaim).not.toHaveBeenCalled();
});
