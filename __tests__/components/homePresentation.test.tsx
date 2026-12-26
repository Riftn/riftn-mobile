import { act, create } from 'react-test-renderer';
import React from 'react';
import { useCinematicPhone } from '../../hooks/useCinematicPhone';
import { effectiveTheme, getThemeColors, isAppThemeName } from '../../theme/colors';
import { getFeedViewModes, useFeedViewMode, writeFeedViewModes } from '../../libs/feedViewMode';
import { storage } from '../../libs/storage';

let mockTheme = 'system';
let mockDimensions = { width: 390, height: 844 };
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({ useWindowDimensions: () => mockDimensions, Dimensions: { get: () => mockDimensions, addEventListener: () => ({ remove() {} }) } }));
jest.mock('../../libs/storage', () => ({ storage: { getString: jest.fn(), set: jest.fn() } }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: mockTheme, skin: null }) }));

it('keeps System boxed and preserves the phone layout only in Immersive, including rotation', () => {
  let cinematic = false;
  function Probe() { cinematic = useCinematicPhone(); return null; }
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(<Probe />); });
  expect(cinematic).toBe(false);
  mockTheme = 'immersive';
  act(() => tree!.update(<Probe />));
  expect(cinematic).toBe(true);
  mockDimensions = { width: 844, height: 390 };
  act(() => tree!.update(<Probe />));
  expect(cinematic).toBe(true);
  mockTheme = 'system';
  act(() => tree!.update(<Probe />));
  expect(cinematic).toBe(false);
  expect(isAppThemeName('immersive')).toBe(true);
  expect(effectiveTheme('immersive')).toBe('immersive');
  expect(getThemeColors('immersive')).not.toBe(getThemeColors('system'));
  act(() => tree!.unmount());
});

it('keeps the saved feed view on native Immersive even at desktop window widths', () => {
  const original = getFeedViewModes();
  writeFeedViewModes({ home: 'grid', videos: 'grid' });
  const writes = jest.mocked(storage.set).mock.calls.length;
  const states: [boolean, string][] = [];
  function Probe() {
    states.push([useCinematicPhone(), useFeedViewMode('home')]);
    return null;
  }
  mockTheme = 'immersive';
  mockDimensions = { width: 390, height: 844 };
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(<Probe />); });
  expect(states.at(-1)).toEqual([true, 'grid']);
  mockDimensions = { width: 1024, height: 390 };
  act(() => tree!.update(<Probe />));
  expect(states.at(-1)).toEqual([true, 'grid']);
  mockDimensions = { width: 1366, height: 1024 };
  act(() => tree!.update(<Probe />));
  expect(states.at(-1)).toEqual([false, 'grid']);
  expect(storage.set).toHaveBeenCalledTimes(writes);
  act(() => tree!.unmount());
  writeFeedViewModes(original);
  mockTheme = 'system';
  mockDimensions = { width: 390, height: 844 };
});
