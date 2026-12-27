/**
 * Reply and Edit bring the keyboard up once. A second try while the keys were
 * still rising blurred the box, and they went down and came up again.
 */
const mockListeners = new Set<() => void>();
let mockVisible = false;

jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  Keyboard: {
    isVisible: () => mockVisible,
    addListener: (_name: string, run: () => void) => {
      mockListeners.add(run);
      return { remove: () => mockListeners.delete(run) };
    },
  },
}));

import { focusWithKeys } from "../../libs/focusWithKeys";

const makeField = (focused = false) => {
  const field = {
    focused,
    blur: jest.fn(() => { field.focused = false; }),
    focus: jest.fn(() => { field.focused = true; }),
    isFocused: () => field.focused,
  };
  return field;
};

const keysUp = () => {
  mockVisible = true;
  mockListeners.forEach(run => run());
};

beforeEach(() => {
  jest.useFakeTimers();
  (globalThis as any).requestAnimationFrame = (run: () => void) => setTimeout(run, 16);
  mockListeners.clear();
  mockVisible = false;
});
afterEach(() => jest.useRealTimers());

it("leaves the box alone while slow keys are still rising", () => {
  const field = makeField();
  focusWithKeys(() => field as any);
  jest.advanceTimersByTime(1500);
  expect(field.focus).toHaveBeenCalledTimes(1);
  expect(field.blur).not.toHaveBeenCalled();
  keysUp();
  jest.advanceTimersByTime(3000);
  expect(field.focus).toHaveBeenCalledTimes(1);
  expect(mockListeners.size).toBe(0);
});

it("does not bring the keys back after the person closed them", () => {
  const field = makeField();
  focusWithKeys(() => field as any);
  jest.advanceTimersByTime(300);
  keysUp();
  mockVisible = false;
  jest.advanceTimersByTime(3000);
  expect(field.focus).toHaveBeenCalledTimes(1);
});

it("blurs first when the box kept its caret but the keys are down", () => {
  const field = makeField(true);
  focusWithKeys(() => field as any);
  jest.advanceTimersByTime(40);
  expect(field.blur).toHaveBeenCalledTimes(1);
  expect(field.focus).toHaveBeenCalledTimes(1);
});

it("waits for a box that mounts in the same tap", () => {
  const field = makeField();
  let there = false;
  focusWithKeys(() => (there ? (field as any) : null));
  jest.advanceTimersByTime(50);
  there = true;
  jest.advanceTimersByTime(100);
  expect(field.focus).toHaveBeenCalledTimes(1);
});

it("asks once more when the keys never came", () => {
  const field = makeField();
  focusWithKeys(() => field as any);
  jest.advanceTimersByTime(3000);
  expect(field.focus).toHaveBeenCalledTimes(2);
});
