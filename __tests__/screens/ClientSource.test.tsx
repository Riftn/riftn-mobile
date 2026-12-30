import React from 'react';
import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { ClientSource } from '../../screens/ClientSource';
import PageSafeArea from '../../components/common/PageSafeArea';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' }, Modal: 'Modal', View: 'View', ScrollView: 'ScrollView',
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
const mockInsets = { top: 47, bottom: 34, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets, SafeAreaView: 'SafeAreaView',
}));
jest.mock('../../components/common/WindowEdges', () => ({ FramedPage: jest.requireActual('react').createContext(false) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../screens/BuildActivity', () => ({ BuildActivity: 'BuildActivity' }));
jest.mock('../../components/ScreenHeader', () => 'Header');
jest.mock('../../components/Books/BookParts', () => ({ HeaderButton: 'HeaderButton' }));
jest.mock('../../components/common/PageContentSkeleton', () => 'Skeleton');
jest.mock('../../components/ui/ThemeSurface', () => 'Surface');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/LoadErrorState', () => 'ErrorState');
jest.mock('../../components/page/PageKit', () => ({
  useKitColors: () => ({}), useGutter: () => 16, PageTabs: 'Tabs', PageEmpty: 'Empty', KitButton: 'Button',
}));
const mockTree = { client: 'Xbox', path: [] as { type: string; name: string }[], view: {} as { rows?: never[] } };
jest.mock('../../screens/useClientTree', () => ({ clients: ['Xbox'], useClientTree: () => mockTree }));

afterEach(() => {
  jest.restoreAllMocks();
  Object.assign(mockInsets, { top: 47, bottom: 34, left: 0, right: 0 });
  mockTree.path = [];
  mockTree.view = {};
});

it('uses one live parent inset on iOS from the directory skeleton through the settled viewer', () => {
  const page = <ClientSource close={jest.fn()} />;
  const screen = render(page);
  const frame = () => screen.UNSAFE_getByType('Header' as any).parent!;
  const checkFrame = () => {
    expect(screen.UNSAFE_queryAllByType(PageSafeArea)).toHaveLength(0);
    expect(screen.UNSAFE_queryAllByType('SafeAreaView' as any)).toHaveLength(0);
    expect(frame().props.style).toEqual({
      flex: 1, paddingTop: mockInsets.top, paddingBottom: mockInsets.bottom,
      paddingLeft: mockInsets.left, paddingRight: mockInsets.right,
    });
  };
  checkFrame();
  const skeleton = () => screen.UNSAFE_getByType('Skeleton' as any).props;
  expect(skeleton()).toMatchObject({ shape: 'controls', count: 6, section: false, style: { paddingHorizontal: 4, paddingVertical: 12 } });
  mockTree.view = { rows: [] };
  screen.rerender(React.cloneElement(page));
  checkFrame();
  expect(screen.UNSAFE_getByType('Empty' as any).props.icon).toBe('files');
  mockTree.view = {};
  mockTree.path = [{ type: 'file', name: 'Player.cs' }];
  Object.assign(mockInsets, { top: 0, bottom: 21, left: 44, right: 44 });
  screen.rerender(React.cloneElement(page));
  checkFrame();
  expect(skeleton()).toMatchObject({ shape: 'article', count: 2, section: false });
});

it.each(['android', 'web'] as const)('leaves %s on the existing modal wrapper', os => {
  jest.replaceProperty(Platform, 'OS', os);
  const screen = render(<ClientSource close={jest.fn()} />);
  expect(screen.UNSAFE_getByType(PageSafeArea).props.above).toBe(true);
});
