import { useState } from "react";
import { renderHook } from "@testing-library/react-native";
import { useOnOpen } from "../../hooks/useOnOpen";

/** A drawer's list, and what it says the first time it is drawn. */
function useList(visible: boolean) {
  const [loading, setLoading] = useState(false);
  useOnOpen(visible, () => setLoading(true));
  return !visible ? "closed" : loading ? "waiting" : "nothing here";
}

it("opens on the waiting rows, never on 'nothing here'", () => {
  const hook = renderHook(({ visible }: { visible: boolean }) => useList(visible), { initialProps: { visible: true } });
  expect(hook.result.current).toBe("waiting");
});

it("waits again on the next open, and leaves a closed drawer alone", () => {
  const reset = jest.fn();
  const hook = renderHook(({ visible }: { visible: boolean }) => useOnOpen(visible, reset), { initialProps: { visible: false } });
  expect(reset).not.toHaveBeenCalled();
  hook.rerender({ visible: true });
  hook.rerender({ visible: true });
  expect(reset).toHaveBeenCalledTimes(1);
  hook.rerender({ visible: false });
  expect(reset).toHaveBeenCalledTimes(1);
  hook.rerender({ visible: true });
  expect(reset).toHaveBeenCalledTimes(2);
});
