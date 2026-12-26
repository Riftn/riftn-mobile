/**
 * riftn.com/filter/<id> opens the Moment creator with that filter picked;
 * signed out, the filter's web page opens instead.
 */

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: () => ({ path: '', queryParams: {} }),
}));

jest.mock('@react-navigation/native', () => ({
  getStateFromPath: jest.fn(() => ({ routes: [{ name: 'fallback' }] })),
}));

jest.mock('../../libs/deeplink.events', () => ({
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

const mockToken = jest.fn();
jest.mock('../../libs/auth.utils', () => ({ getAuthToken: () => mockToken() }));

const mockFilter = { id: 'a'.repeat(24), name: 'Summer gala' };
const mockGetFilter = jest.fn();
jest.mock('../../services/made-filters.service', () => ({ getFilter: (...args: unknown[]) => mockGetFilter(...args) }));

const mockOpenFilter = jest.fn();
jest.mock('../../store/stories.store', () => ({ openFilterInCreator: (...args: unknown[]) => mockOpenFilter(...args) }));

const mockOpenBrowser = jest.fn().mockResolvedValue(undefined);
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...args: unknown[]) => mockOpenBrowser(...args) }));

import { emitProfileDeepLink } from '../../libs/deeplink.events';
import linkingConfig from '../../navigation/linking.config';

const resolve = (path: string) => (linkingConfig.getStateFromPath as any)(path, {});
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  mockToken.mockReset();
  mockGetFilter.mockReset();
  mockOpenFilter.mockReset();
  mockOpenBrowser.mockClear();
});

describe('filter links', () => {
  it('opens the creator with the filter when signed in', async () => {
    mockToken.mockResolvedValue('token');
    mockGetFilter.mockResolvedValue({ filter: mockFilter });
    const state = resolve(`/filter/${mockFilter.id}`);
    expect(state.routes[0].name).toBeTruthy();
    await flush(); await flush();
    expect(mockGetFilter).toHaveBeenCalledWith(mockFilter.id, true);
    expect(mockOpenFilter).toHaveBeenCalledWith(mockFilter);
    expect(emitProfileDeepLink).not.toHaveBeenCalled();
  });

  it('opens the web page when signed out', async () => {
    mockToken.mockResolvedValue(null);
    resolve(`/app/filter/${'b'.repeat(24)}`);
    await flush(); await flush();
    expect(mockOpenFilter).not.toHaveBeenCalled();
    expect(mockOpenBrowser).toHaveBeenCalledWith(`https://riftn.com/filter/${'b'.repeat(24)}`, expect.anything());
  });
});
