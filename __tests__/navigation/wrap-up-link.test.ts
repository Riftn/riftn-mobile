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

import linking from '../../navigation/linking.config';
import { ScreenNames } from '../../navigation/ScreenNames';
import { inAppDehubUrl } from '../../libs/in-app-dehub-url';
import { WRAP_YEAR, isWrapUpPage, readWrapUpMessage, wrapUpAppUrl, wrapUpInSeason, wrapUpScript, wrapUpUrl } from '../../libs/year-wrap';

const names = (state: any): string[] => (state?.routes ?? []).flatMap((r: any) => [r.name, ...names(r.state)]);
const stateOf = (path: string) => linking.getStateFromPath!(path, linking.config as any);

describe('wrap up links', () => {
  it('opens the wrap up, not a post by that name', () => {
    expect(names(stateOf('/ada/2026wrapup'))).toContain(ScreenNames.WrapUp);
    expect(names(stateOf(`/0x${'1'.repeat(40)}/2026wrapup`))).toContain(ScreenNames.WrapUp);
    expect(names(stateOf('/ada/my-first-song'))).not.toContain(ScreenNames.WrapUp);
  });

  it('keeps a tapped notification inside the app', () => {
    expect(inAppDehubUrl('https://riftn.com/ada/2026wrapup')).toBe('dehub://ada/2026wrapup');
    expect(inAppDehubUrl('https://example.com/ada/2026wrapup')).toBeNull();
  });

  it('hands the session to the wrap up page and nothing else', () => {
    expect(isWrapUpPage(wrapUpUrl('@ada'))).toBe(true);
    expect(isWrapUpPage(wrapUpAppUrl('0xabc'))).toBe(true);
    expect(wrapUpAppUrl('0xabc')).toBe(`${wrapUpUrl('0xabc')}?from=app`);
    for (const url of ['https://riftn.com/ada', 'http://riftn.com/ada/2026wrapup', 'https://riftn.com.evil.io/ada/2026wrapup', 'https://a@riftn.com/ada/2026wrapup']) {
      expect(isWrapUpPage(url)).toBe(false);
    }
  });

  it('keeps the session out of the web view storage', () => {
    class Store { data: Record<string, string> = {}; getItem(k: string) { return this.data[k] ?? null; } setItem(k: string, v: string) { this.data[k] = v; } removeItem(k: string) { delete this.data[k]; } }
    const localStorage = new Store();
    const run = (origin: string) => {
      const window: any = { localStorage };
      new Function('window', 'location', 'Storage', wrapUpScript({ token: '</script>t', expiresAt: 5, wallet: '0xabc', user: { username: 'ada' } }))(window, { origin }, Store);
      return window;
    };
    expect(run('https://example.com').__riftnYearApp).toBeUndefined();
    expect(localStorage.getItem('dehub_token')).toBeNull();
    expect(run('https://riftn.com').__riftnYearApp).toBe(true);
    expect(localStorage.getItem('dehub_token')).toBe('</script>t');
    expect(localStorage.getItem('dehub_refresh_token')).toBeNull();
    localStorage.setItem('dehub_token', 'new');
    localStorage.setItem('riftn.yearSong', 'off');
    expect(localStorage.getItem('dehub_token')).toBe('new');
    expect(localStorage.data).toEqual({ 'riftn.yearSong': 'off' });
  });

  it('listens only to what the page may ask for', () => {
    const say = (m: object) => readWrapUpMessage(JSON.stringify({ type: 'riftn-year', ...m }));
    expect(say({ do: 'close' })).toEqual({ do: 'close' });
    expect(say({ do: 'open', path: '/app/post/1' })).toEqual({ do: 'open', path: '/app/post/1' });
    expect(say({ do: 'open', path: '//evil.io' })).toBeNull();
    expect(say({ do: 'save', name: 'a.png', picture: 'iVBORw0KGgoAAA' })).toMatchObject({ do: 'save' });
    expect(say({ do: 'save', name: 'a.html', picture: 'PGh0bWw+' })).toBeNull();
    expect(readWrapUpMessage('hello')).toBeNull();
  });

  it('takes a video in pieces, and only an MP4', () => {
    const piece = (m: object) => readWrapUpMessage(JSON.stringify({ type: 'riftn-year', do: 'video', what: 'story', id: '17', part: 0, parts: 3, seconds: 24, data: 'AAAAIGZ0eXBpc29t', ...m }));
    expect(piece({})).toEqual({ do: 'video', what: 'story', id: '17', part: 0, parts: 3, seconds: 24, data: 'AAAAIGZ0eXBpc29t' });
    expect(piece({ part: 1, data: 'AAAA' })).toMatchObject({ part: 1 });
    for (const bad of [{ data: 'PGh0bWw+' }, { id: '../x' }, { what: 'share' }, { part: 3 }, { parts: 900 }, { part: 0.5 }]) expect(piece(bad)).toBeNull();
  });

  it('shows the button until the end of January', () => {
    expect(wrapUpInSeason(Date.UTC(WRAP_YEAR, 11, 25))).toBe(true);
    expect(wrapUpInSeason(Date.UTC(WRAP_YEAR + 1, 1, 2))).toBe(false);
  });
});
