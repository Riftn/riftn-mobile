import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Pressable: 'Pressable', StyleSheet: { absoluteFill: {} } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { useShareControls } from '../../components/Call/useShareControls';

it('toggles on a tap, ignores movement and resets when leaving the share', () => {
  let hidden = false;
  function Stage({ scope }: { scope: string | null }) {
    const controls = useShareControls(scope);
    hidden = controls.hidden;
    return controls.target;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Stage scope="one" />); });
  const button = () => tree.root.findByProps({ accessibilityRole: 'button' }).props;
  const touch = (pageX: number) => ({ nativeEvent: { pageX, pageY: 0, touches: [{}] } });
  act(() => {
    button().onTouchStart(touch(0));
    button().onTouchMove(touch(24));
    button().onPress();
  });
  expect(hidden).toBe(false);
  act(() => { button().onPress(); });
  expect(hidden).toBe(true);
  // A layout pass (including rotation) must keep the same share hidden.
  act(() => { tree.update(<Stage scope="one" />); });
  expect(hidden).toBe(true);
  act(() => { button().onPress(); });
  expect(hidden).toBe(false);
  act(() => { button().onPress(); });
  act(() => { tree.update(<Stage scope={null} />); });
  expect(hidden).toBe(false);
  act(() => { tree.update(<Stage scope="two" />); });
  act(() => {
    button().onTouchStart(touch(0));
    button().onLongPress();
    button().onPress();
  });
  expect(hidden).toBe(false);
  act(() => { tree.unmount(); });
});
