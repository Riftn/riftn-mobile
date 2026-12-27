import React, { useEffect } from 'react';
import { act, create } from 'react-test-renderer';
import { ScreenErrorBoundary, withScreenBoundary } from '../../components/common/ScreenErrorFallback';
import { ScreenNames } from '../../navigation/ScreenNames';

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
