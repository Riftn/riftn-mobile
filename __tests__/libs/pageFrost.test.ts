import { pageFrost, pageScroller } from '../../libs/pageFrost';

const mockPlace = jest.fn();
const mockSettle = jest.fn();
const mockAttach = jest.fn();
const mockRemove = jest.fn();
const mockDetach = jest.fn();
const mockMade = jest.fn();
let mockGrab: (() => void) | undefined;
jest.mock('react-native', () => ({
  Animated: {
    Value: class {
      addListener(fn: () => void) { mockGrab = fn; return '1'; }
      removeListener() { mockGrab = undefined; }
    },
    attachNativeEvent: (_view: unknown, event: string) => {
      expect(event).toBe('onScrollBeginDrag');
      return { detach: mockDetach };
    },
  },
}));
jest.mock('../../libs/frostFollow', () => ({
  createFrostFollow: () => {
    mockMade();
    return { attach: mockAttach, place: mockPlace, settle: mockSettle, add: () => ({ place: jest.fn(), remove: mockRemove }) };
  },
}));

type Tree = { tagName: string; parentNode: Tree | null };
const inside = (...names: string[]) => {
  const box: Tree = { tagName: 'RN:View', parentNode: null };
  let at = box;
  for (const tagName of names) {
    at.parentNode = { tagName, parentNode: null };
    at = at.parentNode;
  }
  return box as never;
};
const named = (box: unknown, tagName: string, nth = 0) => {
  let node = (box as Tree).parentNode;
  while (node && (node.tagName !== tagName || nth-- > 0)) node = node.parentNode;
  return node;
};

beforeEach(() => jest.clearAllMocks());
if (!globalThis.requestAnimationFrame) Object.assign(globalThis, { requestAnimationFrame: () => 0, cancelAnimationFrame: () => {} });

it('finds the page scroller and passes by a sideways row', () => {
  const box = inside('RN:View', 'RN:AndroidHorizontalScrollContentView', 'RN:ScrollView', 'RN:View', 'RN:ScrollView', 'RN:RootView');
  expect(pageScroller(box)).toBe(named(box, 'RN:ScrollView', 1));
  expect(pageScroller(inside('RN:View', 'RN:RootView'))).toBeNull();
});

it('passes by a sideways row on iPhone, where only its props tell', () => {
  const box = inside('RN:View', 'RN:View', 'RN:ScrollView', 'RN:View', 'RN:ScrollView', 'RN:RootView');
  Object.assign(named(box, 'RN:ScrollView')!, { __internalInstanceHandle: { memoizedProps: { horizontal: true } } });
  expect(pageScroller(box)).toBe(named(box, 'RN:ScrollView', 1));
});

it('has nothing to follow outside a scroller', () => {
  expect(pageFrost.add(inside('RN:View'), 'picture', jest.fn())).toBeNull();
  expect(mockMade).not.toHaveBeenCalled();
});

it('shares one follow between the panes of a page and lets go with the last', () => {
  const box = inside('RN:View', 'RN:ScrollView');
  const first = pageFrost.add(box, 'a', jest.fn())!;
  const second = pageFrost.add(box, 'b', jest.fn())!;
  expect(mockMade).toHaveBeenCalledTimes(1);
  expect(mockAttach).toHaveBeenCalledWith(named(box, 'RN:ScrollView'));
  expect(mockSettle).toHaveBeenCalledTimes(1);

  mockGrab!();
  expect(mockPlace).toHaveBeenCalledTimes(1);

  first.remove();
  expect(mockDetach).not.toHaveBeenCalled();
  second.remove();
  expect(mockDetach).toHaveBeenCalledTimes(1);
  expect(mockAttach).toHaveBeenLastCalledWith(null);
  expect(mockGrab).toBeUndefined();

  pageFrost.add(box, 'c', jest.fn());
  expect(mockMade).toHaveBeenCalledTimes(2);
});

it('lines the other panes up again when one of them comes, goes or changes size', () => {
  const frames: (() => void)[] = [];
  const ask = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((fn) => frames.push(fn as () => void));
  const cancel = jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
  const draw = () => { frames.splice(0).forEach((fn) => fn()); };
  const box = inside('RN:View', 'RN:ScrollView');
  const first = pageFrost.add(box, 'a', jest.fn())!;
  expect(frames).toHaveLength(0);
  const second = pageFrost.add(box, 'b', jest.fn())!;
  const third = pageFrost.add(box, 'c', jest.fn())!;
  // Once for all of them, however many arrive together.
  expect(frames).toHaveLength(1);
  draw();
  expect(mockPlace).toHaveBeenCalledTimes(1);

  first.place();
  draw();
  expect(mockPlace).toHaveBeenCalledTimes(2);

  second.remove();
  draw();
  expect(mockPlace).toHaveBeenCalledTimes(3);

  first.remove();
  third.remove();
  expect(cancel).toHaveBeenCalled();
  ask.mockRestore();
  cancel.mockRestore();
});
