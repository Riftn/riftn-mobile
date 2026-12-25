import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('../../libs/defaultChain', () => ({
  getDefaultChainId: () => 1, loadDefaultChains: jest.fn(), subscribeDefaultChain: jest.fn(),
}));
jest.mock('../../libs/minimalBootGuard', () => ({ claimMinimalLaunch: () => true }));
jest.mock('../../libs/bootReveal', () => ({ bootRevealed: false }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: jest.fn() } }));

import { useAppPrefs } from '../../hooks/useAppPrefs';
import { useDataSaver } from '../../hooks/useDataSaver';

/**
 * At launch the phone's saved settings can arrive after the first drawing and
 * before React has run its effects. They must still reach the screen.
 */
it('hears settings that load between the first drawing and its effects', async () => {
  await AsyncStorage.multiSet([['dehub.theme', 'hacker'], ['dehub_lite_mode', 'on']]);
  const effects: (() => void)[] = [];
  const realEffect = React.useEffect;
  const held = jest.spyOn(React, 'useEffect').mockImplementation((effect, deps) => realEffect(() => {
    let stop: void | (() => void);
    effects.push(() => { stop = effect(); });
    return () => { if (stop) stop(); };
  }, deps));
  let theme = '';
  let saver = '';
  function Theme() { theme = useAppPrefs().theme; return null; }
  function Saver() { saver = useDataSaver().pref; return null; }
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<><Theme /><Saver /></>); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  act(() => { effects.forEach((run) => run()); });
  held.mockRestore();
  expect([theme, saver]).toEqual(['hacker', 'on']);
  act(() => tree.unmount());
});
