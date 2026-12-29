jest.mock('../../config/storefront', () => ({ DIGITAL_PURCHASES_ENABLED: true, iosWebPurchaseLinkAllowed: () => false }));

/**
 * What a one-segment link means.
 *
 * `dehub.io/mal.eth` has to open a profile, and `dehub.io/favicon.ico` must
 * not. This is the mobile half of a rule dehubweb learned expensively: its edge
 * worker made the same "does the first segment contain a dot?" judgement in
 * four places, drifted, and a verified ENS handle stopped resolving.
 *
 * Two consumers decide it here — getStateFromPath, which actually opens the
 * sheet, and parseDeepLink, which reports what a URL is — so both are pinned.
 */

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
  closeProfileSheetForLink: jest.fn(),
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
  profileOpensInPlace: jest.fn(() => true),
}));

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));

import { openBrowserAsync } from 'expo-web-browser';
import { takeShareLink } from '../../libs/shared-in';
import { getStateFromPath as defaultGetStateFromPath } from '@react-navigation/native';
import { closeProfileSheetForLink, emitProfileDeepLink, emitStageDeepLink } from '../../libs/deeplink.events';
import linkingConfig, { ShareLinks, parseDeepLink } from '../../navigation/linking.config';
import * as Linking from 'expo-linking';
import { clearSignInPageOpened, markSignInPageOpened, takeHeldCallback } from '../../libs/oauth-cold-start';

const emitProfile = emitProfileDeepLink as jest.Mock;
const fallback = defaultGetStateFromPath as jest.Mock;

/** Run the config's resolver the way React Navigation does. */
const resolve = (path: string) => (linkingConfig.getStateFromPath as any)(path, {});

describe('getStateFromPath — one-segment paths', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens a profile for a plain username', () => {
    resolve('/mal');
    expect(emitProfile).toHaveBeenCalledWith('mal');
  });

  it('opens a profile for a verified ENS handle', () => {
    // The whole point of the change: dehub.io/mal.eth is a profile URL web
    // already serves, and the handle goes to account_info exactly as a
    // username would.
    resolve('/mal.eth');
    expect(emitProfile).toHaveBeenCalledWith('mal.eth');
  });

  it('decodes a percent-encoded ENS handle before looking it up', () => {
    // ENS names may be non-ASCII. account_info re-encodes what it is given, so
    // handing it an already-encoded string would look up the literal %d9%85….
    resolve('/%D9%85%D8%B1%D8%AD%D8%A8%D8%A7.eth');
    expect(emitProfile).toHaveBeenCalledWith('مرحبا.eth');
  });

  it('never opens a profile for a file', () => {
    for (const asset of ['/favicon.ico', '/robots.txt', '/apple-app-site-association.json']) {
      resolve(asset);
    }
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('never opens a profile for a product path', () => {
    for (const route of ['/arcade', '/usernames', '/builder', '/cinema', '/stages']) {
      resolve(route);
    }
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('never opens a profile for a product path typed in mixed case', () => {
    resolve('/Arcade');
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('still ignores an OAuth callback rather than reading it as a profile', () => {
    // Already consumed by signInWithGoogle(); resolving it would reset
    // navigation out from under an in-progress sign-in.
    expect(resolve('/auth-callback#access_token=abc')).toBeUndefined();
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('opens sign-in for a sign-in page that came back to a fresh launch', async () => {
    const url = 'dehub://auth-callback#access_token=abc&refresh_token=cold';
    await markSignInPageOpened();
    (Linking.getInitialURL as jest.Mock).mockResolvedValueOnce(url);
    await expect((linkingConfig as any).getInitialURL()).resolves.toBe(url);
    const state = resolve('auth-callback#access_token=abc&refresh_token=cold');
    expect(state.routes[0].state.routes.map((r: any) => r.name)).toEqual(['Root', 'SignIn']);
    expect(takeHeldCallback()).toBe(url);
    // Taken: the same link arriving again is the in-flight case.
    expect(resolve('auth-callback#access_token=abc&refresh_token=cold')).toBeUndefined();
  });

  it('does not open sign-in for a callback link no sign-in here asked for', async () => {
    const url = 'dehub://auth-callback#access_token=abc&refresh_token=planted';
    await clearSignInPageOpened();
    (Linking.getInitialURL as jest.Mock).mockResolvedValueOnce(url);
    await (linkingConfig as any).getInitialURL();
    expect(resolve('auth-callback#access_token=abc&refresh_token=planted')).toBeUndefined();
    expect(takeHeldCallback()).toBeNull();
  });

  it('rewrites the bare /fractions onto the /app route', () => {
    resolve('/fractions');
    expect(emitProfile).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalledWith('/app/fractions', expect.anything());
  });

  it('rewrites the bare /agents onto the /app route', () => {
    resolve('/agents');
    expect(emitProfile).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalledWith('/app/agents', expect.anything());
    expect(parseDeepLink('https://dehub.io/agents')).toEqual({ type: 'agents', params: {} });
  });

  it('routes /connect and its two guides to the Connect AI screens', () => {
    for (const path of ['/connect', '/connect/chatgpt', '/connect/claude']) resolve(path);
    expect(emitProfile).not.toHaveBeenCalled();
    const screens = (linkingConfig.config as any).screens.App.screens;
    expect(screens.Connect).toBe('connect');
    expect(screens.ConnectChatGPT).toBe('connect/chatgpt');
    expect(screens.ConnectClaude).toBe('connect/claude');
  });

  it('opens an app asking for the account, or for a payment, on its own screen', () => {
    resolve('/connect/chatgpt?authorization=abc');
    expect(fallback).toHaveBeenLastCalledWith('/connect/approve?authorization=abc', expect.anything());
    resolve('/connect/chatgpt?payment=xyz');
    expect(fallback).toHaveBeenLastCalledWith('/connect/approve?payment=xyz', expect.anything());
    expect((linkingConfig.config as any).screens.App.screens.ConnectApproval).toBe('connect/approve');
  });

  it('opens the sign-in address of an assistant in the browser, never as a post or a profile', async () => {
    expect(resolve('/mcp/oauth/authorize?client_id=abc&state=x%2Fy')).toBeUndefined();
    await new Promise((done) => setTimeout(done, 0));
    expect(openBrowserAsync).toHaveBeenLastCalledWith('https://riftn.com/mcp/oauth/authorize?client_id=abc&state=x%2Fy', expect.anything());
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('rewrites the legacy /work/:uuid/edit onto the /bounty edit route', () => {
    resolve('/work/3fa85f64-5717-4562-b3fc-2c963f66afa6/edit');
    expect(fallback).toHaveBeenCalledWith(
      '/bounty/3fa85f64-5717-4562-b3fc-2c963f66afa6/edit',
      expect.anything(),
    );
  });

  it('drops the /app prefix from the bounty pages', () => {
    resolve('/app/work/history');
    expect(fallback).toHaveBeenCalledWith('/work/history', expect.anything());
  });

  it('leaves multi-segment paths to the route table', () => {
    resolve('/app/post/123');
    expect(emitProfile).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalled();
  });

  // The shapes the Android intent filter and the web's AASA claim for the
  // app. A claimed link that resolves to nothing opens the app on nothing,
  // which is worse than the browser it replaced.
  it('opens a profile for the @ form web also serves', () => {
    resolve('/@mal');
    resolve('/%40mal.eth');
    expect(emitProfile).toHaveBeenNthCalledWith(1, 'mal');
    expect(emitProfile).toHaveBeenNthCalledWith(2, 'mal.eth');
  });

  it('never opens a profile for an @ in front of a product path', () => {
    resolve('/@arcade');
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('opens the post for every form of the short /posts URL', () => {
    resolve('/posts/42');
    expect(fallback).toHaveBeenLastCalledWith('/app/post/42', expect.anything());
    resolve('/posts/42/b');
    expect(fallback).toHaveBeenLastCalledWith('/app/post/42', expect.anything());
    resolve('/posts/42/b/55');
    expect(fallback).toHaveBeenLastCalledWith('/app/post/42?c=55', expect.anything());
    expect(emitProfile).not.toHaveBeenCalled();
  });

  it('routes /bounty/:n to the bounty and /bounty/:n/edit to the edit form', () => {
    const screens = (linkingConfig.config as any).screens.App.screens;
    expect(screens.WorkJobDetail.path).toBe('bounty/:jobId');
    expect(screens.WorkEdit.path).toBe('bounty/:jobKey/edit');
  });
});

describe('shared desktop destinations', () => {
  it.each([
    ['/messages', '/app/messages'],
    ['/chat', '/app/messages'],
    ['/app/chat', '/app/messages'],
    ['/communities/music', '/app/communities/music'],
    ['/posts/42/b/7', '/app/post/42?c=7'],
    ['/governance', '/app/governance'],
  ])('opens %s without treating a destination as a profile', (url, expected) => {
    jest.clearAllMocks();
    resolve(url);
    expect(fallback).toHaveBeenCalledWith(expected, {});
    expect(emitProfile).not.toHaveBeenCalled();
  });
});

describe('Share to Riftn links', () => {
  it('opens the picker over Home, or the page with the button when there is nothing to share', async () => {
    expect(resolve('/share?url=https%3A%2F%2Fa.b%2Fc&title=Page')).toMatchObject({ routes: [{ name: 'App' }] });
    expect(takeShareLink()?.text).toBe('Page\nhttps://a.b/c');
    resolve('/share');
    expect(takeShareLink()).toBeNull();
    await new Promise((done) => setTimeout(done, 0));
    expect(openBrowserAsync).toHaveBeenLastCalledWith('https://riftn.com/share', expect.anything());
  });
});

describe('shared media', () => {
  it('keeps the exact moment, reply mode and station', () => {
    const media = (path: string) => resolve(path).routes[0].state.routes[0].state.routes[0].params.sharedMedia;
    const id = 'a'.repeat(24);
    expect(media('/app/moment/' + id + '?reply=1')).toEqual({ kind: 'moment', id, reply: true });
    const station = '01234567-89ab-cdef-0123-456789abcdef';
    expect(media('/app/music?station=' + station)).toEqual({ kind: 'station', id: station });
  });
  it('carries quote times into recordings', () => {
    resolve('/stages/12?t=41');
    expect(emitStageDeepLink).toHaveBeenCalledWith({ shortId: 12, startSeconds: 41 });
  });
});

describe('parseDeepLink', () => {
  it('reports a .eth handle as a profile', () => {
    expect(parseDeepLink('https://dehub.io/mal.eth')).toEqual({
      type: 'profile',
      params: { username: 'mal.eth' },
    });
  });

  it('reports a plain username as a profile', () => {
    expect(parseDeepLink('https://dehub.io/mal')).toEqual({
      type: 'profile',
      params: { username: 'mal' },
    });
  });

  it('does not report a product path as a profile', () => {
    // This branch excluded 'app' and nothing else, so /usernames came back as
    // the user @usernames.
    expect(parseDeepLink('https://dehub.io/usernames')?.type).not.toBe('profile');
    expect(parseDeepLink('https://dehub.io/builder')?.type).not.toBe('profile');
  });

  it('does not report a file as a profile', () => {
    expect(parseDeepLink('https://dehub.io/favicon.ico')?.type).not.toBe('profile');
  });

  // Web answers every /app section at the bare path too and canonicalises onto
  // it, so a store share link is handed out as dehub.io/stores/<id> now. Both
  // spellings have to mean the same thing here or the shared link stops opening
  // the app.
  it('reads a section with or without the /app prefix', () => {
    const bare = parseDeepLink('https://dehub.io/stores/abc123');
    expect(bare).toEqual(parseDeepLink('https://dehub.io/app/stores/abc123'));
    expect(bare).toEqual({ type: 'store', params: { storeId: 'abc123' } });
    expect(parseDeepLink('https://riftn.com/stores')).toEqual({ type: 'stores', params: {} });
    expect(parseDeepLink('https://riftn.com/communities/riftn')).toEqual(
      parseDeepLink('https://riftn.com/app/communities/riftn'),
    );
    expect(parseDeepLink('https://riftn.com/stores/abc123?listing=def456')).toEqual({
      type: 'listing', params: { storeId: 'abc123', listing: 'def456' },
    });

    expect(parseDeepLink('https://dehub.io/post/42')).toEqual({
      type: 'post',
      params: { tokenId: '42' },
    });
    expect(parseDeepLink('https://dehub.io/notifications')?.type).toBe('notifications');
    expect(parseDeepLink('https://dehub.io/communities/dehub')).toEqual({
      type: 'community',
      params: { slug: 'dehub' },
    });
  });

  it('shares one short address per shop and per item, and still opens the old ones', () => {
    const shop = { id: '9d16ede8-d57c-4df1-9d5c-0441faff7ab8', name: 'Shades & Co' };
    const item = { id: 'a1b2c3d4-0000-4000-8000-000000000001', title: 'Black Hoodie', store_id: shop.id, stores: shop };
    expect(ShareLinks.store(shop)).toBe('https://riftn.com/stores/shades-co-9d16ed');
    expect(ShareLinks.listing(item)).toBe('https://riftn.com/stores/shades-co/black-hoodie-a1b2c3');
    expect(parseDeepLink(ShareLinks.listing(item))).toEqual({
      type: 'listing',
      params: { storeId: 'shades-co', listing: 'black-hoodie-a1b2c3' },
    });
    expect(parseDeepLink('https://riftn.com/stores/shop?listing=item')).toEqual(parseDeepLink('https://riftn.com/app/stores/shop?listing=item'));
  });

  it('reads the fraction market at /app/fractions and the bare /fractions', () => {
    expect(parseDeepLink('https://dehub.io/app/fractions')).toEqual({ type: 'fractions', params: {} });
    expect(parseDeepLink('https://dehub.io/fractions')).toEqual({ type: 'fractions', params: {} });
    expect(ShareLinks.fractions()).toBe('https://riftn.com/app/fractions');
  });

  it('still reads the top-level routes that are not /app children', () => {
    // The prefix rule must not swallow these: /arcade is its own URL on the
    // web, not the twin of /app/arcade.
    expect(parseDeepLink('https://dehub.io/arcade')?.type).toBe('arcade');
    expect(parseDeepLink('https://dehub.io/arcade/kings-gambit')).toEqual({
      type: 'arcadeGame',
      params: { slug: 'kings-gambit' },
    });
    expect(parseDeepLink('https://dehub.io/arcade/kings-gambit/online')).toEqual({
      type: 'arcadeChessOnline',
      params: {},
    });
    expect(parseDeepLink('https://dehub.io/mal')?.type).toBe('profile');
  });

  it('reads the short post, bounty and @ profile URLs', () => {
    expect(parseDeepLink('https://dehub.io/posts/42/b/55')).toEqual({
      type: 'post',
      params: { tokenId: '42', c: '55' },
    });
    expect(parseDeepLink('https://dehub.io/bounty/7')).toEqual({
      type: 'bounty',
      params: { jobId: '7' },
    });
    expect(parseDeepLink('https://dehub.io/@mal')).toEqual({
      type: 'profile',
      params: { username: 'mal' },
    });
  });
});

describe('ShareLinks', () => {
  it('shares the canonical broadcast slug with a stable fallback', () => {
    expect(ShareLinks.stream(42, 'chill-mix')).toBe('https://riftn.com/app/post/chill-mix');
    expect(ShareLinks.stream(42, '../bad')).toBe(ShareLinks.post(42));
    expect(ShareLinks.stream(42, 'soundtrack-5-untitled-test-mp3')).toBe('https://riftn.com/posts/42');
    expect(ShareLinks.stream(42)).toBe(ShareLinks.post(42));
  });
  it('offers the ENS URL alongside the username one, never instead of it', () => {
    // Two URLs for one profile. The username is what the account is called; a
    // .eth name is a claim on something that can be sold or expire.
    expect(ShareLinks.profile('mal')).toBe('https://riftn.com/@mal');
    expect(ShareLinks.profile('@mal')).toBe('https://riftn.com/@mal');
    expect(ShareLinks.ensProfile('sub.mal.eth')).toBe('https://riftn.com/@sub.mal.eth');
    expect(ShareLinks.ensProfile('mal.eth')).toBe('https://riftn.com/mal.eth');
  });
});

describe('links that arrive while the app is open', () => {
  beforeEach(() => jest.clearAllMocks());

  it('close an open profile before the linked page opens', () => {
    const listener = jest.fn();
    const unsubscribe = (linkingConfig.subscribe as any)(listener);
    const calls = (Linking.addEventListener as jest.Mock).mock.calls;
    const onUrl = calls[calls.length - 1][1];
    onUrl({ url: 'dehub://app/messages' });
    expect(closeProfileSheetForLink).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('dehub://app/messages');
    unsubscribe();
  });
});

describe('a profile link', () => {
  beforeEach(() => jest.clearAllMocks());

  it('leaves the open page alone when the app is running, and starts from Home otherwise', () => {
    const states: unknown[] = [];
    const unsubscribe = (linkingConfig.subscribe as any)((url: string) => {
      states.push(resolve(url.replace('https://riftn.com', '')));
    });
    const calls = (Linking.addEventListener as jest.Mock).mock.calls;
    calls[calls.length - 1][1]({ url: 'https://riftn.com/arnoud' });
    expect(emitProfile).toHaveBeenCalledWith('arnoud');
    expect(states).toEqual([undefined]);
    expect(resolve('/arnoud')).toBeTruthy();
    unsubscribe();
  });
});

describe('public chat message links', () => {
  it.each([
    ['/app/messages?chat=public&room=topic-a&msg=m1', '/app/public-chat?roomId=topic-a'],
    ['/chat?chatMessage=m2', '/app/public-chat?roomId=global'],
  ])('opens %s in the linked public room', (path, expected) => {
    fallback.mockClear();
    resolve(path);
    expect(fallback).toHaveBeenCalledWith(expected, {});
  });
});

it('shares marketplace destinations under the verified app prefix', () => {
  expect(ShareLinks.usernameListing('@usdc')).toBe('https://riftn.com/app/usernames?handle=usdc');
  expect(ShareLinks.accountListing('elonmuskk')).toBe('https://riftn.com/app/accounts?handle=elonmuskk');
});
