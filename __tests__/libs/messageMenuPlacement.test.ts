import { messageMenuPlacement } from "../../libs/messageMenuPlacement";
import { measureMessageRow } from "../../components/Chat/measureMessageRow";
import type { View } from "react-native";

describe("message action placement", () => {
  const viewport = { y: 60, height: 660 };

  it("places actions below a high row and above a low one in window coordinates", () => {
    expect(messageMenuPlacement(viewport, { y: 80, height: 50 })).toEqual({ top: 78, maxHeight: 574 });
    expect(messageMenuPlacement(viewport, { y: 620, height: 50 })).toEqual({ bottom: 108, maxHeight: 544 });
  });

  it("stays reachable above the keyboard and inside short panels even for a screen-sized photo", () => {
    for (const height of [96, 186, 316, 425, 780, 1032]) {
      for (const y of [-900, 0, 80, 250, 450, 779]) {
        for (const rowHeight of [0, 44, 210, 1000]) {
          const p = messageMenuPlacement({ y: 80, height }, { y, height: rowHeight });
          const offset = "top" in p && p.top !== undefined ? p.top : p.bottom;
          expect(offset).toBeGreaterThanOrEqual(8);
          expect(p.maxHeight).toBeGreaterThanOrEqual(Math.min(160, height - 16));
          expect(offset + p.maxHeight).toBeLessThanOrEqual(height - 8);
        }
      }
    }
  });

  it("falls back when a native row has no usable frame", () => {
    const fallback = { bottom: 8, maxHeight: 644 };
    expect(messageMenuPlacement(viewport, null)).toEqual(fallback);
    expect(messageMenuPlacement(viewport, { y: NaN, height: 20 })).toEqual(fallback);
    expect(messageMenuPlacement(viewport, { y: 500, height: 0 })).toEqual(fallback);
  });
});

describe("message row measurement", () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it("opens once when Android reports a late or missing measurement", () => {
    const measureInWindow = jest.fn();
    const open = jest.fn();
    measureMessageRow({ current: { measureInWindow } as unknown as View }, open);
    jest.runOnlyPendingTimers();
    measureInWindow.mock.calls[0][0](1, 2, 3, 4);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("uses the first frame and ignores rows unmounted before a callback", () => {
    const measureInWindow = jest.fn();
    const ref = { current: { measureInWindow } as unknown as View | null };
    const open = jest.fn();
    measureMessageRow(ref, open);
    measureInWindow.mock.calls[0][0](0, 140, 360, 68);
    measureMessageRow(ref, open);
    ref.current = null;
    measureInWindow.mock.calls[1][0](0, 167, 360, 73);
    jest.runOnlyPendingTimers();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith({ x: 0, y: 140, width: 360, height: 68 });
  });
});
