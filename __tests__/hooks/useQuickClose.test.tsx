import { act, renderHook } from "@testing-library/react-native";
import { useQuickClose } from "../../hooks/useQuickClose";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const start = (onClose: () => void) =>
  renderHook(({ open }: { open: boolean }) => useQuickClose(open, onClose), { initialProps: { open: true } });

it("hides at once and tells the opener once, after the slide", () => {
  const onClose = jest.fn();
  const { result, rerender } = start(onClose);
  act(() => { result.current.close(); result.current.close(); });
  expect(result.current.shown).toBe(false);
  expect(onClose).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(250); });
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender({ open: false });
  rerender({ open: true });
  expect(result.current.shown).toBe(true);
});

it("still tells the opener when it is removed mid slide", () => {
  const onClose = jest.fn();
  const { result, unmount } = start(onClose);
  act(() => result.current.close());
  unmount();
  expect(onClose).toHaveBeenCalledTimes(1);
});
