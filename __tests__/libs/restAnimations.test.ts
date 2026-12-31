import { AppState, Platform } from "react-native";
import { holdFrames, restAnimationsInBackground } from "../../libs/restAnimations";

jest.mock("react-native-worklets", () => ({ scheduleOnUI: jest.fn() }));

type Frame = (timestamp: number) => void;

function thread() {
  let next = 0;
  let queue = new Map<number, Frame>();
  const scope: Parameters<typeof holdFrames>[0] = {
    requestAnimationFrame: (frame) => { queue.set(next, frame); return next++; },
    cancelAnimationFrame: (handle) => { queue.delete(handle); },
  };
  holdFrames(scope);
  const tick = (timestamp: number) => {
    const now = queue;
    queue = new Map();
    now.forEach((frame) => frame(timestamp));
  };
  return { scope, tick, waiting: () => queue.size };
}

it("stops a looping animation while resting and carries on after", () => {
  const { scope, tick, waiting } = thread();
  const drawn: number[] = [];
  const loop = (at: number) => { drawn.push(at); scope.requestAnimationFrame(loop); };
  scope.requestAnimationFrame(loop);
  tick(1);
  scope.__restFrames!(true);
  tick(2);
  expect(waiting()).toBe(0);
  tick(3);
  expect(drawn).toEqual([1, 2]);
  scope.__restFrames!(false);
  expect(waiting()).toBe(1);
  tick(4);
  tick(5);
  expect(drawn).toEqual([1, 2, 4, 5]);
});

it("cancels a frame that waited, before and after waking", () => {
  const { scope, tick } = thread();
  const frame = jest.fn();
  scope.__restFrames!(true);
  const first = scope.requestAnimationFrame(frame);
  const second = scope.requestAnimationFrame(frame);
  scope.cancelAnimationFrame(first);
  scope.__restFrames!(false);
  scope.cancelAnimationFrame(second);
  tick(1);
  expect(frame).not.toHaveBeenCalled();
});

it("listens on Android only", () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  const os = Platform.OS;
  Platform.OS = "ios";
  restAnimationsInBackground();
  expect(listen).not.toHaveBeenCalled();
  Platform.OS = "android";
  restAnimationsInBackground();
  expect(listen).toHaveBeenCalledWith("change", expect.any(Function));
  Platform.OS = os;
  listen.mockRestore();
});
