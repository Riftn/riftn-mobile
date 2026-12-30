import { createFrostFollow } from '../../libs/frostFollow';
import { __resetScrollActivityForTests, setFeedScrolling } from '../../libs/scrollActivity';

type Shift = { setValue(next: number): void; __getValue(): number };
const mockAttachEvent = jest.fn();
jest.mock('react-native', () => {
  class Value {
    value = 0;
    constructor(value: number) { this.value = value; }
    setValue(next: number) { this.value = next; }
    __getValue() { return this.value; }
  }
  return {
    Platform: { OS: 'android' },
    Animated: {
      Value,
      add: (a: Value, b: Value | number) => ({
        __attach: () => {},
        __detach: () => {},
        __getValue: () => a.__getValue() + (typeof b === 'number' ? b : b.__getValue()),
      }),
      attachNativeEvent: (...args: unknown[]) => mockAttachEvent(...args),
    },
  };
});

type Built = { props: any; attached: boolean; view: unknown; native: boolean };
const mockBuilt: Built[] = [];
jest.mock('react-native/Libraries/Animated/nodes/AnimatedProps', () => ({
  __esModule: true,
  default: class {
    self: Built;
    constructor(props: any) { this.self = { props, attached: false, view: null, native: false }; mockBuilt.push(this.self); }
    __attach() { this.self.attached = true; }
    __makeNative() { this.self.native = true; }
    __detach() { this.self.attached = false; }
    setNativeView(view: unknown) { this.self.view = view; }
  },
}));

/** A list 90 below the top of the page, and rows laid out in it. */
const page = { listTop: 90, scrolled: 0 };
const list = {
  measure: (done: (...n: number[]) => void) => done(0, 0, 390, 700, 0, page.listTop),
  measureLayout: jest.fn(),
};
const rowAt = (spot: { y: number; width?: number }) => ({
  measure: (done: (...n: number[]) => void) => done(0, 0, spot.width ?? 366, 300, 12, page.listTop + spot.y - page.scrolled),
  measureLayout: jest.fn((_list: unknown, done: (...n: number[]) => void) => done(12, spot.y, spot.width ?? 366, 300)),
});
const shiftOf = (built: Built): number => (built.props.style.transform[0].translateY as Shift).__getValue();

const detach = jest.fn();
beforeEach(() => {
  mockBuilt.length = 0;
  page.listTop = 90;
  page.scrolled = 0;
  detach.mockClear();
  mockAttachEvent.mockReset().mockReturnValue({ detach });
  __resetScrollActivityForTests();
});

/** The value the list's scroll event drives. */
const scrolledValue = () => mockAttachEvent.mock.calls[0][2][0].nativeEvent.contentOffset.y as Shift;

it('lines a row up with the page and carries it with the scroll offset', () => {
  const follow = createFrostFollow();
  follow.attach(list as never);
  follow.add(rowAt({ y: 500 }) as never, 'picture', jest.fn());
  expect(mockBuilt[0]).toMatchObject({ attached: true, view: 'picture', native: true });
  expect(shiftOf(mockBuilt[0])).toBe(-590);
  scrolledValue().setValue(200);
  // On screen the row is now at 90 + 500 - 200.
  expect(shiftOf(mockBuilt[0])).toBe(-390);
});

it('places rows that were there before the list', () => {
  const follow = createFrostFollow();
  follow.add(rowAt({ y: 40 }) as never, 'picture', jest.fn());
  follow.attach(list as never);
  expect(shiftOf(mockBuilt[0])).toBe(-130);
});

it('starts from where the list already stands', () => {
  page.scrolled = 1200;
  const follow = createFrostFollow();
  follow.add(rowAt({ y: 1500 }) as never, 'picture', jest.fn());
  follow.attach(list as never);
  expect(shiftOf(mockBuilt[0])).toBe(-(90 + 1500 - 1200));
});

it('moves a row to its new place when the list lays out again', () => {
  const spot = { y: 500 };
  const follow = createFrostFollow();
  follow.attach(list as never);
  follow.add(rowAt(spot) as never, 'picture', jest.fn());
  spot.y = 740;
  page.listTop = 100;
  follow.place();
  expect(shiftOf(mockBuilt[0])).toBe(-840);
});

it('keeps the last place while the page is hidden', () => {
  const spot: { y: number; width?: number } = { y: 500 };
  const follow = createFrostFollow();
  follow.attach(list as never);
  follow.add(rowAt(spot) as never, 'picture', jest.fn());
  spot.width = 0;
  spot.y = 0;
  follow.place();
  expect(shiftOf(mockBuilt[0])).toBe(-590);
});

it('reads the list back only once it is at rest', () => {
  const settled = jest.fn();
  const follow = createFrostFollow();
  follow.attach(list as never);
  follow.add(rowAt({ y: 500 }) as never, 'picture', settled);
  page.scrolled = 64;
  setFeedScrolling(true);
  follow.settle();
  expect(settled).not.toHaveBeenCalled();
  setFeedScrolling(false);
  follow.settle();
  expect(settled).toHaveBeenCalledTimes(1);
  expect(shiftOf(mockBuilt[0])).toBe(-(90 + 500 - 64));
});

it('lets go of the list and its rows', () => {
  const follow = createFrostFollow();
  follow.attach(list as never);
  const row = follow.add(rowAt({ y: 500 }) as never, 'picture', jest.fn());
  row.remove();
  expect(mockBuilt[0].attached).toBe(false);
  follow.attach(null);
  expect(detach).toHaveBeenCalledTimes(1);
});
