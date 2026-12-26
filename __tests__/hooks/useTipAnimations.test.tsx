import React from "react";
import { act, create } from "react-test-renderer";
import { useTipAnimations } from "../../hooks/useTipAnimations";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));

it("keeps each live gift once when React repeats an update and drains the queue in order", () => {
  jest.useFakeTimers();
  let gifts!: ReturnType<typeof useTipAnimations>;
  function Player() {
    gifts = useTipAnimations({ maxConcurrent: 2, durationMs: () => 1000 });
    return null;
  }
  let tree!: ReturnType<typeof create>;
  const amounts = () => gifts.items.map(item => item.amount);
  const receive = (amount: number) => act(() => { gifts.enqueueFromGift({ amount }); });
  try {
    act(() => { tree = create(<React.StrictMode><Player /></React.StrictMode>); });
    receive(100);
    act(() => { jest.advanceTimersByTime(100); });
    receive(200);
    receive(300);
    expect(amounts()).toEqual([100, 200]);
    act(() => { jest.advanceTimersByTime(900); });
    expect(amounts()).toEqual([200, 300]);
    act(() => { jest.advanceTimersByTime(1000); });
    expect(amounts()).toEqual([]);
  } finally {
    act(() => { tree?.unmount(); });
    jest.useRealTimers();
  }
});
