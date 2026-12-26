/**
 * A stray percent sign in a link: the address leads nowhere, a word after the
 * `?` is left out, and neither stops the app.
 */
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: jest.fn(),
}));

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn(), openBrowserAsync: jest.fn() }));

jest.mock('@react-navigation/native', () => ({
  getStateFromPath: jest.requireActual('@react-navigation/core').getStateFromPath,
}));

jest.mock('../../libs/deeplink.events', () => ({
  closeProfileSheetForLink: jest.fn(),
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

import linkingConfig from '../../navigation/linking.config';
import { readableLink } from '../../navigation/linkParams';
import { emitProfileDeepLink, emitStageDeepLink } from '../../libs/deeplink.events';

const state = (path: string) => (linkingConfig.getStateFromPath as any)(path, linkingConfig.config);

/** The innermost screen a link opens. */
const opened = (path: string) => {
  let route = state(path).routes[0];
  while (route.state) route = route.state.routes[route.state.index ?? route.state.routes.length - 1];
  return { name: route.name, params: route.params };
};

describe('a link that cannot be read', () => {
  it.each(['/100%', '/stage/%E0%A4%A', '/app/communities/%', '/app/communities/%?msg=m1', '/mal/%zz', '/app/book/%', '/app/post/%'])('%s leads nowhere', (path) => {
    expect(state(path)).toBeUndefined();
    expect(emitProfileDeepLink).not.toHaveBeenCalled();
    expect(emitStageDeepLink).not.toHaveBeenCalled();
  });

  it('opens the page and drops only the word that is broken', () => {
    expect(opened('/app/post/123?c=9&utm_campaign=100%').params).toEqual({ tokenId: '123', c: '9' });
    expect(opened('/app/messages?conversation=abc123&msg=m1&x=%E0%A4%A')).toEqual({ name: 'Chat', params: { conversationId: 'abc123' } });
  });

  it('is answered at once, however long it is', () => {
    const started = Date.now();
    opened(`/app/post/123?x=${'%E0%A4'.repeat(2000)}`);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('opens a book by its address, percent sign or not', () => {
    expect(opened('/app/book/100%25-real').params).toEqual({ slug: '100%-real' });
    expect(opened('/app/book/caf%C3%A9/3').params).toEqual({ slug: 'café', no: 3 });
  });
});

describe('readableLink', () => {
  it('leaves a good link exactly as it was', () => {
    for (const link of ['/app/post/1?c=2#x', 'auth-callback#access_token=a%2Bb&refresh_token=c', '/caf%C3%A9?q=50%25']) {
      expect(readableLink(link)).toBe(link);
    }
  });

  it('keeps the end of the link only when it reads', () => {
    expect(readableLink('/a?q=%#b')).toBe('/a#b');
    expect(readableLink('/a?q=1#%')).toBe('/a?q=1');
  });
});
