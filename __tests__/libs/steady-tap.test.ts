import type { GestureResponderEvent } from "react-native";
import { createSteadyTap } from "../../libs/steady-tap";

const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } }) as GestureResponderEvent;

describe("steady tap", () => {
  let clock = 0;
  const make = () => { clock = 10_000; return createSteadyTap(() => clock); };

  it("lets a normal tap through, small wobble included", () => {
    const tap = make();
    tap.touches.onTouchStart(at(100, 100));
    tap.touches.onTouchMove(at(105, 104));
    expect(tap.isSteady()).toBe(true);
    tap.touches.onTouchEnd();
    expect(tap.isSteady()).toBe(true);
  });

  it("ignores a slide that ends inside the row, before or after the finger lifts", () => {
    const tap = make();
    tap.touches.onTouchStart(at(100, 100));
    tap.touches.onTouchMove(at(140, 102));
    tap.touches.onTouchMove(at(100, 100));
    expect(tap.isSteady()).toBe(false);
    tap.touches.onTouchEnd();
    expect(tap.isSteady()).toBe(false);
  });

  it("ignores the touch that stops a moving list, not the next one", () => {
    const tap = make();
    tap.noteScroll();
    clock += 40;
    tap.touches.onTouchStart(at(100, 100));
    tap.touches.onTouchEnd();
    expect(tap.isSteady()).toBe(false);
    clock += 300;
    tap.touches.onTouchStart(at(100, 100));
    expect(tap.isSteady()).toBe(true);
  });

  it("does not hold an old slide against a press that has no touch", () => {
    const tap = make();
    tap.touches.onTouchStart(at(100, 100));
    tap.touches.onTouchMove(at(100, 300));
    tap.touches.onTouchCancel();
    clock += 2_000;
    expect(tap.isSteady()).toBe(true);
  });
});
