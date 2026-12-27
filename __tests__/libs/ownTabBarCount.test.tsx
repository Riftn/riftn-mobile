import React from 'react';
import { act, create } from 'react-test-renderer';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-reanimated', () => ({ makeMutable: (value: number) => ({ value }) }));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined) }));
const { useOwnTabBarCount, useRegisterOwnTabBar } = require('../../libs/tab-bar-presence');

it('a profile kept built out of sight no longer hides the bar of the page under it', () => {
  let count = -1;
  const Page = () => { count = useOwnTabBarCount(); return null; };
  const Bar = ({ onScreen }: { onScreen: boolean }) => { useRegisterOwnTabBar(onScreen); return null; };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<><Page /><Bar onScreen /></>); });
  expect(count).toBe(1);
  act(() => { tree.update(<><Page /><Bar onScreen={false} /></>); });
  expect(count).toBe(0);
  act(() => tree.unmount());
});
