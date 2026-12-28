/** Links to pages that moved open their page at once, not a page that sends them on. */

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: (url: string) => {
    const withoutScheme = String(url).replace(/^https?:\/\/[^/]+/i, '');
    const [pathname, search = ''] = withoutScheme.split('?');
    const queryParams: Record<string, string> = {};
    for (const pair of search.split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      queryParams[decodeURIComponent(k)] = decodeURIComponent(v);
    }
    return { path: pathname.replace(/^\/+/, ''), queryParams };
  },
}));

jest.mock('@react-navigation/native', () => ({
  getStateFromPath: jest.fn(() => ({ routes: [{ name: 'fallback' }] })),
}));

// The shop that sells accounts and names is not in the App Store build.
jest.mock('../../config/storefront', () => ({ ...jest.requireActual('../../config/storefront'), DIGITAL_PURCHASES_ENABLED: true }));

jest.mock('../../libs/deeplink.events', () => ({
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

import { getStateFromPath as defaultGetStateFromPath } from '@react-navigation/native';
import linkingConfig from '../../navigation/linking.config';

const fallback = defaultGetStateFromPath as jest.Mock;


/** Run the config's resolver the way React Navigation does. */
const resolve = (path: string) => (linkingConfig.getStateFromPath as any)(path, {});

describe('links to pages that moved', () => {
  beforeEach(() => fallback.mockClear());

  it.each([
    ['/nfts', '/app/fractions?tab=nfts'],
    ['/app/nfts', '/app/fractions?tab=nfts'],
    ['/nfts?tab=browse', '/app/fractions?tab=nfts'],
    ['/nfts?tab=rankings', '/app/fractions?tab=nfts&view=rankings'],
    ['/nfts?chain=8453&contract=0xabc&token=7', '/app/fractions?chain=8453&contract=0xabc&token=7&tab=nfts'],
    ['/activity', '/app/fractions?tab=activity&scope=all'],
    ['/radio', '/music'],
    ['/link?code=ABCD', '/link?code=ABCD'],
    ['/app/affiliate', '/app/affiliate'],
    ['/upload', '/upload'],
    ['/command-centre', '/app/earnings?initialTab=compare'],
    ['/app/fractions?tab=accounts', '/accounts'],
    ['/fractions?tab=usernames&sub=mine', '/usernames?tab=mine'],
    ['/fractions?tab=drops', '/app/fractions?tab=drops'],
  ])('%s opens %s', (from, to) => {
    resolve(from);
    expect(fallback.mock.calls[0][0]).toBe(to);
  });

  it.each([['/live', 'live'], ['/app/live', 'live'], ['/audio', 'feed-audio'], ['/shorts', 'short']])('%s opens Home on that feed', (from, feedTab) => {
    expect(JSON.stringify(resolve(from))).toContain(`"feedTab":"${feedTab}"`);
  });
});
