/** The comments drawer keeps one sheet: the paperclip's choices are a row in it, and its glass is never a bare near black. */
import React from 'react';
import { act, create } from 'react-test-renderer';

let mockFrost: { uri: string; width: number; height: number } | null = null;
let mockSkin: object | null = null;
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('nativewind/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image', Pressable: 'Pressable',
  Platform: { OS: 'android', select: (o: { android?: unknown; default?: unknown }) => o.android ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  StyleSheet: { absoluteFill: { position: 'absolute' }, create: (s: unknown) => s, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat()) : s) },
}));
jest.mock('react-native-reanimated', () => {
  const anim = { duration: () => anim };
  return {
    __esModule: true,
    default: { View: 'AnimatedView', Image: 'AnimatedImage' },
    FadeIn: anim, FadeOut: anim,
    measure: jest.fn(), withTiming: (v: unknown) => v,
    useAnimatedRef: () => ({ current: null }), useAnimatedStyle: () => ({}), useSharedValue: (value: unknown) => ({ value }),
  };
});
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ skin: mockSkin }) }));
jest.mock('../../theme/sceneText', () => ({ useSceneText: () => null }));
jest.mock('../../components/page/openPage', () => ({ OnPaneContext: require('react').createContext(false) }));
jest.mock('../../libs/pageFrost', () => ({ pageFrost: {} }));
jest.mock('../../libs/frostFollow', () => ({ useFrostFollowSwitch: () => false }));
jest.mock('../../libs/backdropFrost', () => ({
  useBackdropFrost: () => mockFrost, scaleAlpha: (c: string) => c, frostClock: { value: 0 }, frostJustCame: () => false, readFrostClock: () => undefined,
}));

import AttachRow from '../../components/Comments/AttachRow';
import { SheetFrost } from '../../components/theme/CardFrost';

const draw = (node: React.ReactElement) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(node); });
  return tree;
};

it('closes the row, then runs what was picked', () => {
  const calls: string[] = [];
  const tree = draw(<AttachRow onDone={() => calls.push('done')} options={[{ key: 'gif', icon: 'Film', label: 'GIF', onPress: () => calls.push('gif') }]} />);
  tree.root.findByProps({ accessibilityLabel: 'GIF' }).props.onPress();
  expect(calls).toEqual(['done', 'gif']);
});

const scene = { pillTint: 'rgba(1,2,3,.3)', page: '#16110C', card: { backgroundColor: 'rgba(90,110,50,0.45)' } };

it("wears the theme's colour while the scene has no picture", () => {
  mockSkin = scene; mockFrost = null;
  expect(JSON.stringify(draw(<SheetFrost />).toJSON())).toContain('rgba(90,110,50,0.45)');
  expect(draw(<SheetFrost tintsItself />).toJSON()).toBeNull();
  mockSkin = null;
  expect(draw(<SheetFrost />).toJSON()).toBeNull();
});
