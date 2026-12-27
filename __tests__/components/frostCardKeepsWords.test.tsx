import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
let mockFrost: unknown = null;
jest.mock('../../libs/backdropFrost', () => ({
  frostClock: { value: 0 }, readFrostClock: () => () => undefined, FROST_FADE_MS: 900,
  frostJustCame: () => true, useBackdropFrost: () => mockFrost,
}));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image', Platform: { OS: 'android' },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  StyleSheet: { absoluteFill: {}, create: (s: unknown) => s, flatten: (s: unknown) => Object.assign({}, ...[s].flat(9)) },
}));
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual('react');
  return {
    __esModule: true, default: { View: 'AnimatedView', Image: 'AnimatedImage' },
    measure: () => null, useAnimatedRef: () => mockReact.useRef(null), useAnimatedStyle: () => ({}),
    useSharedValue: (value: unknown) => mockReact.useRef({ value }).current, withTiming: (value: unknown) => value,
  };
});
jest.mock('../../libs/pageFrost', () => ({ pageFrost: { subscribe: () => () => undefined } }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ skin: { card: { backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12 } } }) }));
jest.mock('../../theme/sceneText', () => ({ useSceneText: () => undefined }));

import { FrostCard } from '../../components/theme/CardFrost';

it('keeps what is on the card when the blurred picture arrives', () => {
  const mounted = jest.fn();
  const Words = () => { React.useEffect(() => { mounted(); }, []); return <Text>words</Text>; };
  const card = () => <FrostCard style={{ backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12 }}><Words /></FrostCard>;
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => { tree = TestRenderer.create(card()); });
  mockFrost = { uri: 'data:image/png;base64,1', width: 390, height: 844 };
  act(() => { tree.update(card()); });
  expect(tree.root.findAllByType(Text)).toHaveLength(1);
  expect(mounted).toHaveBeenCalledTimes(1);
});

// A fade that runs on a covered (frozen) page is lost: Home behind the sign-in page kept its glass at zero.
it('never fades the glass itself, only the tint over it, and drops the tint without waiting for the fade', () => {
  jest.useFakeTimers();
  mockFrost = { uri: 'data:image/png;base64,1', width: 390, height: 844 };
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => { tree = TestRenderer.create(<FrostCard style={{ backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12 }} />); });
  const tint = () => tree.root.findAllByProps({ testID: 'frost-tint' });
  expect(tint()).toHaveLength(1);
  expect(tint()[0].findAllByType('AnimatedImage' as never)).toHaveLength(0);
  act(() => { jest.advanceTimersByTime(400); });
  expect(tint()).toHaveLength(0);
  expect(tree.root.findAllByType('AnimatedImage' as never)).toHaveLength(1);
  jest.useRealTimers();
});

it('puts the new copy of a moving scene whole under the old one', () => {
  mockFrost = { uri: 'new', was: 'old', width: 390, height: 844 };
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => { tree = TestRenderer.create(<FrostCard style={{ backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12 }} />); });
  expect(tree.root.findAllByType('AnimatedImage' as never).map((image) => image.props.source.uri)).toEqual(['new', 'old']);
});
