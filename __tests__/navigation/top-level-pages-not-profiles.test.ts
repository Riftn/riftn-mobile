/**
 * Every one-word page the app can open (riftn.com/christmasjackpot, /moderation, ...)
 * must be on the reserved list, or the profile branch claims it first and a
 * shared link opens an empty profile sheet instead of the page.
 */
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({ getStateFromPath: jest.fn() }));
jest.mock('../../libs/deeplink.events', () => ({ emitProfileDeepLink: jest.fn(), emitStageDeepLink: jest.fn() }));

import { DeepLinkPaths } from '../../navigation/linking.config';
import { RESERVED_LINK_SEGMENTS } from '../../libs/reserved-usernames';

describe('top-level pages are never read as usernames', () => {
  it('reserves the game route and leaves the jackpot account reachable', () => {
    expect(RESERVED_LINK_SEGMENTS.has('jackpot')).toBe(false);
    expect(RESERVED_LINK_SEGMENTS.has('christmasjackpot')).toBe(true);
    expect(RESERVED_LINK_SEGMENTS.has('moderation')).toBe(true);
  });

  it('reserves every new one-word page path', () => {
    const oneWord = (Object.values(DeepLinkPaths) as unknown[])
      .filter((p): p is string => typeof p === 'string' && /^[a-z0-9-]+$/i.test(p));
    expect(oneWord).toEqual(expect.arrayContaining(['christmasjackpot', 'moderation']));
    expect(oneWord).not.toContain('jackpot');
    // /debates and /nftmarket opened "This username is free" instead of the page.
    expect(oneWord.filter((page) => !RESERVED_LINK_SEGMENTS.has(page))).toEqual([]);
  });
});
