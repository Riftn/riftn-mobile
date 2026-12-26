jest.mock('../../libs/defaultChain', () => ({
  getDefaultChainId: () => 1, loadDefaultChains: jest.fn(), subscribeDefaultChain: jest.fn(),
}));
const mockClaim = jest.fn(() => true);
jest.mock('../../libs/minimalBootGuard', () => ({ claimMinimalLaunch: () => mockClaim() }));
jest.mock('../../libs/bootReveal', () => ({ bootRevealed: true }));

async function launch(stored: string | null) {
  jest.resetModules();
  // Read after the reset: the preferences below get this same copy.
  const loaded = require('@react-native-async-storage/async-storage');
  const AsyncStorage = loaded.default ?? loaded;
  await AsyncStorage.clear();
  if (stored) await AsyncStorage.setItem('dehub.theme', stored);
  const prefs = require('../../hooks/useAppPrefs') as typeof import('../../hooks/useAppPrefs');
  prefs.getAppPrefs();
  await new Promise(resolve => setTimeout(resolve, 0));
  return prefs;
}

beforeEach(() => mockClaim.mockReturnValue(true));

it.each([
  [null, 'winter', true],
  ['system', 'system', false],
  ['hazy', 'hazy', false],
  ['winter', 'winter', false],
])('saved %s opens in %s', async (stored, theme, isDefault) => {
  const prefs = await launch(stored);
  expect(prefs.getAppPrefs().theme).toBe(theme);
  expect(prefs.isDefaultTheme()).toBe(isDefault);
});

it('turning it off is a pick', async () => {
  const prefs = await launch(null);
  prefs.setAppPref('theme', 'system');
  expect(prefs.getAppPrefs().theme).toBe('system');
  expect(prefs.isDefaultTheme()).toBe(false);
});

it('falls back to System on a phone where Winter never came up', async () => {
  mockClaim.mockReturnValue(false);
  const prefs = await launch(null);
  expect(prefs.getAppPrefs().theme).toBe('system');
  expect(prefs.isDefaultTheme()).toBe(false);
  const loaded = require('@react-native-async-storage/async-storage');
  expect(await (loaded.default ?? loaded).getItem('dehub.winterNotice')).toBe('1');
});
