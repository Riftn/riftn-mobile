import React, { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ScreenErrorBoundary } from '../../components/common/ScreenErrorFallback';
import { setSwitchingTheme } from '../../libs/themeSwitching';

let mockTheme = 'system';
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => ({ theme: mockTheme, themeChoice: mockTheme, isLight: false, pageColors: { background: mockTheme } }),
  useThemeRootStyle: () => null,
}));
jest.mock('../../components/ErrorBoundary', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('../../libs/crashRecovery', () => ({ restartApp: jest.fn() }));
jest.mock('../../components/common/SwipeBackBoundary', () => 'SwipeBackBoundary');
jest.mock('../../components/common/MediaSteadyPage', () => 'MediaSteadyPage');
jest.mock('../../navigation/RouteLoadingShell', () => ({ __esModule: true, default: 'Shell' }));
jest.mock('../../components/Feed/FeedCardSkeleton', () => ({ __esModule: true, default: 'Cards' }));
jest.mock('../../components/page/PageKit', () => ({ PageEmpty: ({ title, action }: any) => <>{title}{action}</>, KitButton: 'KitButton' }));
(require('react-native') as { View?: unknown }).View ??= 'View';

const drawn: string[] = [];
function Page({ name }: { name: string }) {
  drawn.push(`${name}:${mockTheme}`);
  useEffect(() => { drawn.push(`${name} built`); }, [name]);
  return <>{`${name} in ${mockTheme}`}</>;
}

const focus: Record<string, () => void> = {};
const root = { key: 'stack', type: 'stack', index: 1, routes: [{ key: 'root', state: { key: 'tabs' } }, { key: 'top' }] };
const tabs = { key: 'tabs', type: 'tab', index: 0, routes: [{ key: 'home' }, { key: 'dm' }] };
const nav = (state: any, key: string, parent?: any) => ({
  getState: () => state, getParent: () => parent,
  addListener: (_: string, listener: () => void) => { focus[key] = listener; return () => undefined; },
});
const stackNav = nav(root, 'top');
const homeNav = nav(tabs, 'home', stackNav);
const dmNav = nav(tabs, 'dm', stackNav);

const app = (presentation?: string) => (
  <>
    <ScreenErrorBoundary name="Home" routeKey="home" navigation={homeNav as any}><Page name="home" /></ScreenErrorBoundary>
    <ScreenErrorBoundary name="DM" routeKey="dm" navigation={dmNav as any}><Page name="dm" /></ScreenErrorBoundary>
    <ScreenErrorBoundary name="Settings" routeKey="top" navigation={stackNav as any} presentation={presentation}><Page name="settings" /></ScreenErrorBoundary>
  </>
);

let tree: ReactTestRenderer;
function start(presentation?: string) {
  mockTheme = 'system';
  act(() => { tree = create(app(presentation)); });
  drawn.length = 0;
}
function pick(theme: string, presentation?: string) {
  mockTheme = theme;
  act(() => { tree.update(app(presentation)); });
}
const built = () => drawn.filter((line) => line.endsWith('built'));
const shown = () => JSON.stringify(tree.toJSON());

beforeEach(() => { jest.useFakeTimers(); setSwitchingTheme(false); });
afterEach(() => { act(() => { tree.unmount(); }); jest.useRealTimers(); });

it('builds only the page in view with the switch, then the hidden ones, Back first', () => {
  start();
  pick('hazy');
  expect(drawn).toEqual(['settings:hazy', 'settings built']);
  act(() => { jest.advanceTimersByTime(1220); });
  expect(built()).toEqual(['settings built', 'home built']);
  act(() => { jest.advanceTimersByTime(140); });
  expect(built()).toEqual(['settings built', 'home built', 'dm built']);
  expect(shown()).toContain('home in hazy');
  expect(shown()).toContain('dm in hazy');
  expect(shown()).not.toContain('system');
});

it('waits while the loading screen is up', () => {
  start();
  setSwitchingTheme(true);
  pick('hazy');
  act(() => { jest.advanceTimersByTime(3000); });
  expect(built()).toEqual(['settings built']);
  setSwitchingTheme(false);
  act(() => { jest.advanceTimersByTime(1220); });
  expect(built()).toContain('home built');
});

it('builds a page at once when someone goes back to it', () => {
  start();
  pick('hazy');
  act(() => { focus.home(); });
  expect(shown()).toContain('home in hazy');
});

it('never draws a hidden page in a theme that was only passed through', () => {
  start();
  pick('hazy');
  act(() => { jest.advanceTimersByTime(200); });
  pick('osaka');
  act(() => { jest.advanceTimersByTime(1220); });
  act(() => { jest.advanceTimersByTime(140); });
  expect(drawn.filter((line) => line.startsWith('home:'))).toEqual(['home:osaka']);
  expect(shown()).toContain('dm in osaka');
});

it('redraws the page under a sheet with the switch, because it shows', () => {
  start('transparentModal');
  pick('hazy', 'transparentModal');
  expect(built()).toEqual(['home built', 'settings built']);
});

it('holds the hidden pages too when the switch starts every page again', () => {
  start();
  setSwitchingTheme(true);
  mockTheme = 'system-light';
  act(() => { tree.update(<React.Fragment key="light">{app()}</React.Fragment>); });
  expect(built()).toEqual(['settings built']);
  setSwitchingTheme(false);
  act(() => { jest.advanceTimersByTime(1220); });
  act(() => { jest.advanceTimersByTime(140); });
  expect(built()).toEqual(['settings built', 'home built', 'dm built']);
});
