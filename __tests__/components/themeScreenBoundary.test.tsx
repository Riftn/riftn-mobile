import React, { useEffect } from 'react';
import { act, create } from 'react-test-renderer';
import { ScreenErrorBoundary, withScreenBoundary } from '../../components/common/ScreenErrorFallback';
import { ScreenNames } from '../../navigation/ScreenNames';
import { Platform } from 'react-native';

let mockTheme = 'system';
let mockLight = false;
const mockVars = { '--color-theme-background': '1 3 5' };
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: mockTheme, isLight: mockLight }), useThemeRootStyle: () => mockVars }));
jest.mock('../../components/ErrorBoundary', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('../../libs/crashRecovery', () => ({ restartApp: jest.fn() }));
jest.mock('../../components/common/SwipeBackBoundary', () => 'SwipeBackBoundary');
jest.mock('../../components/common/MediaSteadyPage', () => 'MediaSteadyPage');
jest.mock('../../components/page/PageKit', () => ({ PageEmpty: ({ title, action }: any) => <>{title}{action}</>, KitButton: 'KitButton' }));
// The shared react-native mock has no View; the boundary wraps screens in one.
(require('react-native') as { View?: unknown }).View ??= 'View';

it.each([
  ['Settings', 2],
  [ScreenNames.Root, 1],
])('refreshes %s content while preserving the tab navigator', (name, expectedMounts) => {
  mockTheme = 'system';
  const mounted = jest.fn();
  function Content() {
    useEffect(() => { mounted(); }, []);
    return null;
  }
  const element = <ScreenErrorBoundary name={name}><Content /></ScreenErrorBoundary>;
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(element); });
  expect(mounted).toHaveBeenCalledTimes(1);
  mockTheme = 'minimal';
  act(() => { tree!.update(<ScreenErrorBoundary name={name}><Content /></ScreenErrorBoundary>); });
  expect(mounted).toHaveBeenCalledTimes(expectedMounts);
  act(() => { tree!.unmount(); });
});

it('remounts screen content when System switches to System Light', () => {
  mockTheme = 'system';
  mockLight = false;
  const mounted = jest.fn();
  function Content() {
    useEffect(() => { mounted(); }, []);
    return null;
  }
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(<ScreenErrorBoundary name="Home"><Content /></ScreenErrorBoundary>); });
  mockLight = true;
  act(() => { tree!.update(<ScreenErrorBoundary name="Home"><Content /></ScreenErrorBoundary>); });
  expect(mounted).toHaveBeenCalledTimes(2);
  act(() => { tree!.unmount(); });
});

it('hands the screen the same style object on every render', () => {
  mockTheme = 'system';
  mockLight = false;
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(<ScreenErrorBoundary name="Home"><></></ScreenErrorBoundary>); });
  const first = tree!.root.findByType('View' as never).props.style;
  act(() => { tree!.update(<ScreenErrorBoundary name="Home"><></></ScreenErrorBoundary>); });
  // A new object here makes the styling library redraw every styled view on the screen.
  expect(tree!.root.findByType('View' as never).props.style).toBe(first);
  act(() => { tree!.unmount(); });
});

it.each([
  [ScreenNames.Notifications, true],
  ['Settings', false],
])('gives %s its own iPhone swipe back only when the stack has none', (name, own) => {
  const navigation: any = { getState: () => ({ type: 'stack', index: 1, routes: [] }), isFocused: () => true, goBack: jest.fn() };
  const page: any = withScreenBoundary({ route: { key: 'k', name }, navigation, options: {}, children: <></> } as any);
  expect(page.props.allowIOS).toBe(own);
  page.props.onBack();
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
});

it('gives a page opened over a video or sign-in its own swipe back on iPhone', () => {
  const os = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const boundary = (under: string): any => {
    const navigation: any = {
      getState: () => ({ type: 'stack', index: 2, routes: [{ key: 'r', name: ScreenNames.Root }, { key: 'u', name: under }, { key: 'k', name: ScreenNames.Leaderboard }] }),
      isFocused: () => true, goBack: jest.fn(),
    };
    return withScreenBoundary({ route: { key: 'k', name: ScreenNames.Leaderboard }, navigation, options: {}, children: <></> } as any);
  };
  expect(boundary(ScreenNames.SignIn).props.allowIOS).toBe(true);
  expect(boundary(ScreenNames.SignIn).props.children.props.overWindow).toBe(true);
  expect(boundary(ScreenNames.Stages).props.allowIOS).toBe(false);
  expect(boundary(ScreenNames.Stages).props.children.props.overWindow).toBe(false);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
});

it('gives a post opened from the notifications its own swipe back on iPhone', () => {
  const os = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const boundary = (params: object): any => {
    const navigation: any = {
      getState: () => ({ type: 'stack', index: 1, routes: [{ key: 'n', name: ScreenNames.Notifications }, { key: 'k', name: ScreenNames.FeedDetail, params }] }),
      isFocused: () => true, goBack: jest.fn(),
    };
    return withScreenBoundary({ route: { key: 'k', name: ScreenNames.FeedDetail, params }, navigation, options: {}, children: <></> } as any);
  };
  expect(boundary({ tokenId: 1, overDrawer: true }).props.allowIOS).toBe(true);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
});
