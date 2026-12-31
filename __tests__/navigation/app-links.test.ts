/**
 * What a dehub.io/app link builds, run through React Navigation's real matcher.
 *
 * Two things are pinned. A link that starts the app has Home underneath the
 * page it opens, so the back arrow shows and Android back goes Home instead of
 * closing the app. And an /app link is never dropped: it lands on a screen, or
 * on Home, or opens the web page in the in-app browser.
 */

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: jest.fn(),
}));

jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
  openBrowserAsync: jest.fn().mockResolvedValue({ type: 'opened' }),
}));

jest.mock('@react-navigation/native', () => {
  const core = jest.requireActual('@react-navigation/core');
  return { getStateFromPath: jest.fn(core.getStateFromPath) };
});

const mockStorefront = { digital: true, us: false };
jest.mock('../../config/storefront', () => ({
  get DIGITAL_PURCHASES_ENABLED() { return mockStorefront.digital; },
  iosWebPurchaseLinkAllowed: () => mockStorefront.us,
}));

jest.mock('../../libs/deeplink.events', () => ({
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

import { getActionFromState } from '@react-navigation/core';
import { TabRouter } from '@react-navigation/routers';
import { emitProfileDeepLink } from '../../libs/deeplink.events';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';
const { default: linkingConfig } = jest.requireActual<typeof import('../../navigation/linking.config')>('../../navigation/linking.config');

const openBrowser = WebBrowser.openBrowserAsync as jest.Mock;
const openURL = Linking.openURL as jest.Mock;

/** Run the config's resolver the way React Navigation does. */
const resolve = (path: string) =>
  (linkingConfig.getStateFromPath as any)(path, linkingConfig.config);

/** The App stack's route names, bottom to top. */
const appStack = (state: any) => state.routes[0].state.routes.map((r: any) => r.name);

/** The route a link opens. */
const target = (state: any) => {
  const app = state.routes[0].state;
  return app.routes[app.index ?? app.routes.length - 1];
};

/** Let the deferred browser open run. */
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  openBrowser.mockClear();
  openURL.mockClear();
});

describe('a link to Explore while the app is open', () => {
  it('turns to the Explore tab and leaves the feed on Home as it was', () => {
    const state = resolve('/app/explore');
    expect(target(state).state.routes.map((r: any) => r.name)).toEqual(['Explore']);
    const root = (getActionFromState(state, linkingConfig.config as any) as any).payload.params;
    expect(root).toMatchObject({ screen: 'Root', params: { screen: 'Explore' } });
    expect(root.params.state).toBeUndefined();
  });

  it('goes back to Home, also when the link started the app', () => {
    const router = TabRouter({});
    const options = { routeNames: ['Home', 'Explore'], routeParamList: {}, routeGetIdList: {} };
    const started = router.getRehydratedState(target(resolve('/app/explore')).state, options);
    expect(started.routes[started.index].name).toBe('Explore');
    const back = router.getStateForAction(started, { type: 'GO_BACK' } as any, options) as any;
    expect(back.routes[back.index].name).toBe('Home');
  });
});

describe('a link that starts the app', () => {
  it.each(['/assistant', '/app/assistant'])('opens %s in the Assistant tab with its action', (path) => {
    const root = target(resolve(`${path}?action=example`));
    expect(root.name).toBe('Root');
    expect(root.state.routes).toEqual([
      expect.objectContaining({ name: 'AIChat', params: { action: 'example' } }),
    ]);
  });

  it.each(['christmasjackpot', '/christmasjackpot', '/app/christmasjackpot?ref=invite', '/app/jackpot'])('opens %s on Christmas Jackpot', (path) => {
    (emitProfileDeepLink as jest.Mock).mockClear();
    expect(appStack(resolve(path))).toEqual(['Root', 'Jackpot']);
    expect(emitProfileDeepLink).not.toHaveBeenCalled();
    expect(openBrowser).not.toHaveBeenCalled();
  });

  it.each(['jackpot', '/jackpot', '/@jackpot'])('opens %s on the existing account', (path) => {
    (emitProfileDeepLink as jest.Mock).mockClear();
    resolve(path);
    expect(emitProfileDeepLink).toHaveBeenCalledWith('jackpot');
  });

  it.each(['/compare', '/app/compare'])('opens %s as a native comparison with its filters', (path) => {
    const state = resolve(`${path}?platform=kick&q=live&view=lacks`);
    expect(appStack(state)).toEqual(['Root', 'Compare']);
    expect(target(state).params).toEqual({ platform: 'kick', q: 'live', view: 'lacks' });
    expect(openBrowser).not.toHaveBeenCalled();
  });
  it.each(['/feedback', '/app/feedback'])('opens %s with the tool context and Home underneath', (path) => {
    const state = resolve(`${path}?source=converter`);
    expect(appStack(state)).toEqual(['Root', 'Feedback']);
    expect(target(state).params).toEqual({ source: 'converter' });
  });
  it('puts Home under the page it opens', () => {
    const state = resolve('/app/post/123');
    expect(appStack(state)).toEqual(['Root', 'PostResolver']);
    expect(target(state).params).toEqual({ tokenId: '123' });
  });

  it('does the same for a bare top-level route', () => {
    expect(appStack(resolve('/depin'))).toEqual(['Root', 'DePin']);
  });

  it('opens the arcade for the retired prize draws link', () => {
    for (const path of ['/raffle', '/app/raffle']) {
      expect(appStack(resolve(path))).toEqual(['Root', 'Arcade']);
    }
  });

  it('does not stack a second Home under a link into Home itself', () => {
    expect(appStack(resolve('/app/messages'))).toEqual(['Root']);
  });

  it('still pushes onto the open stack when the app is already running', () => {
    const action: any = getActionFromState(resolve('/app/post/123'), linkingConfig.config as any);
    expect(action.payload.name).toBe('App');
    expect(action.payload.params).toMatchObject({ screen: 'PostResolver', initial: false });
  });
});

describe('/app routes', () => {
  it.each(['wallet', 'buy', 'stake'])('opens the native %s surface from both web URL forms', (page) => {
    for (const path of [`/${page}`, `/app/${page}`]) {
      const route = target(resolve(path));
      expect(route.name).toBe('Dpay');
      expect(route.params).toEqual({ initialTab: page });
    }
  });
  it('pins a shared feature request, whichever name the id comes under', () => {
    expect(target(resolve('/app/features?feature=abc')).params).toEqual({ requestId: 'abc' });
    expect(target(resolve('/features?request=abc&comments=1&comment=c9')).params).toEqual({
      requestId: 'abc',
      comments: '1',
      commentId: 'c9',
    });
    expect(target(resolve('/app/features')).name).toBe('FeatureRequests');
  });

  it('opens the Build board from /build and every older address', () => {
    for (const path of ['/build', '/app/build', '/features', '/requests', '/app/requests']) {
      expect(target(resolve(path)).name).toBe('FeatureRequests');
    }
    expect(target(resolve('/build?feature=abc&comment=c9')).params).toEqual({ requestId: 'abc', commentId: 'c9' });
    expect(target(resolve('/build?tab=shipped')).params).toEqual({ tab: 'shipped' });
  });

  it('opens a request shared from web as /app/post/<request id> on the board', () => {
    const shared = target(resolve('/app/post/9cea24f0-db7e-498f-ad41-829bff08840e?ref=TJT66CWG'));
    expect(shared.name).toBe('FeatureRequests');
    expect(shared.params).toMatchObject({ requestId: '9cea24f0-db7e-498f-ad41-829bff08840e' });
    expect(target(resolve('/app/post/42')).name).not.toBe('FeatureRequests');
  });

  it('opens riftn.com/<handle>/<title> as that creator\'s post', () => {
    const post = target(resolve('/moggel/Bottomless-Abyss?ref=x'));
    expect(post.params).toMatchObject({ tokenId: 'bottomless-abyss', by: 'moggel', ref: 'x' });
    expect(target(resolve('/@moggel/bottomless-abyss')).params).toMatchObject({ by: 'moggel' });
    expect(target(resolve('/app/post/42')).params?.by).toBeUndefined();
    const { handlePostLink } = jest.requireActual<typeof import('../../navigation/linking.config')>('../../navigation/linking.config');
    expect(handlePostLink(['docs', 'terms-of-service'])).toBeNull();
    expect(handlePostLink(['moggel', 'live'])).toBeNull();
    expect(handlePostLink(['moggel', '123'])).toBeNull();
  });

  it('opens governance, one proposal at its comment, and SuperPowers', () => {
    expect(target(resolve('/app/governance')).name).toBe('Governance');
    const proposal = target(resolve('/app/governance/p1?comment=c2'));
    expect(proposal.name).toBe('GovernanceProposal');
    expect(proposal.params).toEqual({ proposalId: 'p1', commentId: 'c2' });
    expect(target(resolve('/app/superpowers')).name).toBe('SuperPowers');
  });

  it('opens a proposal from the numbered link web shares, with or without /app', () => {
    expect(target(resolve('/app/governance/1')).params).toEqual({ proposalId: '1' });
    expect(target(resolve('/governance/1')).name).toBe('GovernanceProposal');
    expect(target(resolve('/governance/1?comment=c2')).params).toEqual({ proposalId: '1', commentId: 'c2' });
    expect(target(resolve('/governance')).name).toBe('Governance');
  });

  it('folds /app/usernames, /app/accounts and /app/packs onto their bare routes', () => {
    const usernames = target(resolve('/app/usernames?handle=mal'));
    expect(usernames.name).toBe('Usernames');
    expect(usernames.params).toEqual({ handle: 'mal' });
    expect(target(resolve('/app/accounts')).name).toBe('Accounts');
    expect(target(resolve('/app/packs')).name).toBe('Packs');
    expect(target(resolve('/app/packs/neon')).params).toEqual({ slug: 'neon' });
  });

  it.each([['arcade', 'Arcade'], ['arcade/okey', 'Okey'], ['arcade/poker', 'Poker'], ['stages', 'Stages'], ['cinema', 'Cinema']])('opens /app/%s on the same screen as the bare address', async (path, screen) => {
    expect(appStack(resolve(`/app/${path}`)).at(-1)).toBe(screen);
    expect(appStack(resolve(`/${path}`)).at(-1)).toBe(screen);
    await flush();
    expect(openBrowser).not.toHaveBeenCalled();
  });

  it.each([
    ['music', 'Music'], ['glossary', 'Glossary'], ['guide', 'Guide'], ['stats', 'Stats'], ['top-100', 'Top100'], ['tv', 'TV'],
    ['editor', 'MediaEditor'], ['files', 'MyFiles'], ['work', 'Work'], ['bookmarks', 'SavedPosts'], ['settings', 'AccountSettings'],
    ['events', 'Events'], ['careers', 'Careers'], ['jobs', 'Careers'],
  ])('opens %s in the app, with or without /app, never the website', async (path, screen) => {
    openBrowser.mockClear();
    expect(appStack(resolve(`/app/${path}`))).toEqual(['Root', screen]);
    expect(appStack(resolve(`/${path}`))).toEqual(['Root', screen]);
    await flush();
    expect(openBrowser).not.toHaveBeenCalled();
  });

  it('keeps one event, one company and binary metal on their own screens', () => {
    expect(target(resolve('/app/events/7')).params).toEqual({ eventNumber: '7' });
    expect(target(resolve('/careers/riftn')).params).toMatchObject({ slug: 'riftn' });
    expect(target(resolve('/music/binary-metal')).name).toBe('BinaryMetal');
  });

  it('opens images on Home and a search over it', () => {
    expect(target(resolve('/app/images')).state.routes[0].params).toEqual({ feedTab: 'feed-images' });
    expect(target(resolve('/app/search?q=cat'))).toMatchObject({ name: 'Search', params: { q: 'cat' } });
  });

  it('sends the developer page to the Apps store rather than the player', () => {
    expect(target(resolve('/apps/dev')).name).toBe('Apps');
  });
});

describe('an /app link with no screen', () => {
  it('opens the web page in the in-app browser, never through the OS', async () => {
    expect(resolve('/app/unmapped-page?tab=send')).toBeUndefined();
    await flush();
    expect(openBrowser).toHaveBeenCalledWith('https://riftn.com/app/unmapped-page?tab=send', expect.anything());
    expect(openURL).not.toHaveBeenCalled();
  });

  it('also catches the /app forms that are rewritten before matching', async () => {
    expect(resolve('/app/work/unmapped')).toBeUndefined();
    await flush();
    expect(openBrowser).toHaveBeenCalledWith('https://riftn.com/app/work/unmapped', expect.anything());
  });

  it('opens the planner and preserves the price, tier and budget on campaign links', () => {
    expect(target(resolve('/advertise')).name).toBe('Advertise');
    const campaign = target(resolve('/ads?budget=123&audience=Ghost%20Lobster&cpm=180'));
    expect(campaign.name).toBe('Ads');
    expect(campaign.params).toMatchObject({ budget: '123', audience: 'Ghost Lobster', cpm: '180' });
  });

  it('never opens a checkout page in the App Store build: Safari on the US store, Home elsewhere', async () => {
    mockStorefront.digital = false;
    try {
      openBrowser.mockClear();
      openURL.mockClear();
      mockStorefront.us = false;
      expect(resolve('/app/ads')).toBeDefined();
      expect(target(resolve('/advertise')).name).toBe('Root');
      await flush();
      expect(openBrowser).not.toHaveBeenCalled();
      expect(openURL).not.toHaveBeenCalled();

      mockStorefront.us = true;
      expect(resolve('/app/ads')).toBeDefined();
      await flush();
      expect(openBrowser).not.toHaveBeenCalled();
      expect(openURL).toHaveBeenCalledWith('https://riftn.com/app/ads');

      // Any other web-only page follows the same rule: the in-app browser
      // never opens, since a page there can lead to a checkout.
      openURL.mockClear();
      expect(resolve('/app/unmapped-page')).toBeDefined();
      await flush();
      expect(openBrowser).not.toHaveBeenCalled();
      expect(openURL).toHaveBeenCalledWith('https://riftn.com/app/unmapped-page');
    } finally {
      mockStorefront.digital = true;
      mockStorefront.us = false;
    }
  });

  it.each([false, true])('resolves Super Powers natively on iOS (US storefront: %s)', async (us) => {
    mockStorefront.digital = false;
    mockStorefront.us = us;
    try {
      openBrowser.mockClear();
      openURL.mockClear();
      expect(target(resolve('/app/superpowers')).name).toBe('SuperPowers');
      await flush();
      expect(openBrowser).not.toHaveBeenCalled();
      expect(openURL).not.toHaveBeenCalled();
    } finally {
      mockStorefront.digital = true;
      mockStorefront.us = false;
    }
  });

  it('lands App Store wallet, buy, stake and plan links on a screen the navigator gates', async () => {
    mockStorefront.digital = false;
    try {
      openBrowser.mockClear();
      openURL.mockClear();
      // DpayScreen opens these on the wallet overview; the rest are wrapped
      // in storefrontRoute (navigation/AppNavigator).
      expect(target(resolve('/app/wallet')).name).toBe('Dpay');
      expect(target(resolve('/buy')).params).toEqual({ initialTab: 'buy' });
      expect(target(resolve('/stake')).params).toEqual({ initialTab: 'stake' });
      expect(target(resolve('/premium')).name).toBe('Premium');
      expect(target(resolve('/pricing')).name).toBe('Pricing');
      expect(target(resolve('/launchpad')).name).toBe('Launchpad');
      expect(target(resolve('/depin')).name).toBe('DePin');
      // No screen for these, and the web pages sell: Home, never the in-app browser.
      expect(appStack(resolve('/app/earnings'))).toEqual(['Root']);
      expect(appStack(resolve('/app/assistant'))).toEqual(['Root']);
      await flush();
      expect(openBrowser).not.toHaveBeenCalled();
      expect(openURL).not.toHaveBeenCalled();
    } finally {
      mockStorefront.digital = true;
    }
  });

  it('does not reopen a link that comes straight back', async () => {
    resolve('/app/unmapped-again');
    resolve('/app/unmapped-again');
    await flush();
    expect(openBrowser).toHaveBeenCalledTimes(1);
  });

  it('takes a bare /app to Home', async () => {
    expect(appStack(resolve('/app'))).toEqual(['Root']);
    await flush();
    expect(openBrowser).not.toHaveBeenCalled();
  });

  it('leaves links outside /app alone', async () => {
    expect(resolve('/nothing/here/at/all')).toBeUndefined();
    expect(resolve('/auth-callback#access_token=abc')).toBeUndefined();
    await flush();
    expect(openBrowser).not.toHaveBeenCalled();
  });
});
