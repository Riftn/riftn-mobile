const mockPrefs: { value: Record<string, unknown>; during?: () => void } = { value: {} };
const mockSave = jest.fn(async (_wallet: string, patch: Record<string, unknown>) => { Object.assign(mockPrefs.value, patch); });
jest.mock('../../libs/feed-interests', () => ({
  readAccountPrefs: async () => { mockPrefs.during?.(); return mockPrefs.value; },
  saveAccountPrefs: (wallet: string, patch: Record<string, unknown>) => mockSave(wallet, patch),
}));
const mockStore = new Map<string, string | boolean>();
jest.mock('../../libs/storage', () => ({ storage: {
  getString: (key: string) => mockStore.get(key), getBoolean: (key: string) => mockStore.get(key), set: (key: string, value: string | boolean) => { mockStore.set(key, value); },
} }));
jest.mock('../../hooks/usePublicChatUnread', () => ({ usePublicChatAccount: () => '' }));

import { pullPublicChatAlerts, savePublicChatAlerts } from '../../hooks/usePublicChatAlertsSync';
import { publicChatAlertsEnabled, publicChatAlertsPerHour, setPublicChatAlertsEnabled } from '../../libs/public-chat-alerts';

beforeEach(() => { mockPrefs.value = {}; mockPrefs.during = undefined; mockStore.clear(); mockSave.mockClear(); });

it('goes quiet on the phone when the account switched it off on the computer', async () => {
  mockPrefs.value = { publicChatAlerts: false, publicChatAlertsPerHour: 3 };
  await pullPublicChatAlerts('0xa');
  expect(publicChatAlertsEnabled()).toBe(false);
  expect(publicChatAlertsPerHour()).toBe(3);
});

it('keeps a phone that was already quiet quiet, then follows the account', async () => {
  setPublicChatAlertsEnabled(false);
  mockPrefs.value = { publicChatAlerts: true };
  await pullPublicChatAlerts('0xa');
  expect(publicChatAlertsEnabled()).toBe(false);
  expect(mockPrefs.value.publicChatAlerts).toBe(false);
  mockPrefs.value = { publicChatAlerts: true };
  await pullPublicChatAlerts('0xa');
  expect(publicChatAlertsEnabled()).toBe(true);
});

it('saves a choice made here and never lets an older answer undo it', async () => {
  mockPrefs.value = { publicChatAlerts: true };
  mockPrefs.during = () => savePublicChatAlerts('0xa', { enabled: false });
  await pullPublicChatAlerts('0xa');
  expect(publicChatAlertsEnabled()).toBe(false);
  expect(mockSave).toHaveBeenCalledWith('0xa', { publicChatAlerts: false });
});
