import React from 'react';
import { act, create } from 'react-test-renderer';

let mockOS = 'android';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Modal: 'Modal', Platform: { get OS() { return mockOS; } } }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaFrameContext: jest.requireActual('react').createContext({ x: 0, y: 0, width: 360, height: 780 }) }));

beforeEach(() => { jest.resetModules(); jest.doMock('react', () => React); jest.useFakeTimers(); });
afterEach(() => jest.useRealTimers());

const open = () => {
  const { prepare } = require('../../libs/jsx/surface');
  const [type, props] = prepare('Modal', { transparent: true, children: React.createElement('Sheet') });
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(React.createElement(type, props)); });
  return tree;
};

it('gives a pop-up the whole window from its first frame on Android', () => {
  mockOS = 'android';
  const tree = open();
  const page = tree.root.findByType('View' as any);
  // The phone's own first height leaves out both system bars.
  expect(page.props.style).toEqual({ flex: 1, minHeight: 780 });
  expect(page.findByType('Sheet' as any)).toBeTruthy();
  // Later the window's own size counts, whatever it has become.
  act(() => { jest.advanceTimersByTime(3000); });
  expect(tree.root.findByType('View' as any).props.style).toEqual({ flex: 1 });
  act(() => tree.unmount());
});

it('leaves an iPhone pop-up as it is', () => {
  mockOS = 'ios';
  const tree = open();
  expect(tree.root.findAllByType('View' as any)).toHaveLength(0);
  expect(tree.root.findByType('Sheet' as any)).toBeTruthy();
  act(() => tree.unmount());
});
