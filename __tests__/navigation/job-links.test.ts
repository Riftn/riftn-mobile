/** riftn.com/careers/<company>/<job> opens that job, and the app shares the same address. */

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

jest.mock('../../libs/deeplink.events', () => ({
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

import { getStateFromPath as defaultGetStateFromPath } from '@react-navigation/native';
import linkingConfig, { ShareLinks } from '../../navigation/linking.config';

const fallback = defaultGetStateFromPath as jest.Mock;


/** Run the config's resolver the way React Navigation does. */
const resolve = (path: string) => (linkingConfig.getStateFromPath as any)(path, {});

describe('job links', () => {
  it('opens the shared address on the job screen', () => {
    expect(ShareLinks.job('harbourcoffee', 'head-barista')).toBe('https://riftn.com/careers/harbourcoffee/head-barista');
    resolve('/careers/harbourcoffee/head-barista');
    expect(fallback).toHaveBeenCalledWith('/app/careers/harbourcoffee/head-barista', expect.anything());
    const screens = JSON.stringify(linkingConfig.config);
    expect(screens).toContain('app/careers/:slug/:job');
  });
});
