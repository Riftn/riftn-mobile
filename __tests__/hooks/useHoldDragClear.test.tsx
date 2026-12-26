import { act, renderHook } from "@testing-library/react-native";
import { useHoldDragClear } from "../../hooks/useHoldDragClear";

const mockHandlers: Record<string, (e: unknown, state: unknown) => void> = {};
jest.mock("react-native-gesture-handler", () => {
  const pan: Record<string, unknown> = {};
  for (const name of ["runOnJS", "manualActivation"]) pan[name] = () => pan;
  for (const name of ["onTouchesDown", "onTouchesMove", "onTouchesUp", "onTouchesCancelled"]) {
    pan[name] = (fn: (e: unknown, state: unknown) => void) => { mockHandlers[name] = fn; return pan; };
  }
  return { Gesture: { Pan: () => pan } };
});
jest.mock("../../libs/haptics", () => ({ haptic: { select: jest.fn() } }));

const onClear = jest.fn();
const state = { activate: jest.fn(), fail: jest.fn(), end: jest.fn() };
const at = (y: number) => ({ numberOfTouches: 1, allTouches: [{ x: 50, y, absoluteX: 50, absoluteY: 400 + y }] });
const down = (y: number) => mockHandlers.onTouchesDown(at(y), state);
const move = (y: number) => mockHandlers.onTouchesMove(at(y), state);
const up = (y: number) => mockHandlers.onTouchesUp(at(y), state);
const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
afterEach(() => jest.useRealTimers());

it("clears after a still hold near the top and a drag", () => {
  renderHook(() => useHoldDragClear(300, onClear));
  down(20); wait(400);
  expect(state.activate).toHaveBeenCalled();
  move(30);
  expect(onClear).not.toHaveBeenCalled();
  move(60); move(90);
  expect(onClear).toHaveBeenCalledTimes(1);
});

it("leaves a scroll alone, even a slow one that starts at the top", () => {
  renderHook(() => useHoldDragClear(300, onClear));
  down(20); wait(100);
  move(35); wait(500); move(160); up(160);
  expect(state.fail).toHaveBeenCalled();
  expect(state.activate).not.toHaveBeenCalled();
  expect(onClear).not.toHaveBeenCalled();
});

it("does nothing lower down the chat", () => {
  const { result } = renderHook(() => useHoldDragClear(300, onClear));
  down(200); wait(400);
  expect(result.current.defer(jest.fn())).toBe(false);
  move(280);
  expect(onClear).not.toHaveBeenCalled();
});

it("opens a held line when the finger lifts without a drag", () => {
  const { result } = renderHook(() => useHoldDragClear(300, onClear));
  const open = jest.fn();
  down(20); wait(400);
  expect(result.current.defer(open)).toBe(true);
  expect(open).not.toHaveBeenCalled();
  up(20);
  expect(open).toHaveBeenCalledTimes(1);
  expect(onClear).not.toHaveBeenCalled();
});

it("makes no gesture when there is nothing to clear", () => {
  expect(renderHook(() => useHoldDragClear(300)).result.current.gesture).toBeNull();
});
