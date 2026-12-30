import { AppState, Platform } from "react-native";
import { scheduleOnUI } from "react-native-worklets";

type Frame = (timestamp: number) => void;
type Held = { frame: Frame; handle: number | null };
type FrameScope = {
  requestAnimationFrame: (frame: Frame) => number;
  cancelAnimationFrame: (handle: number) => void;
  __restFrames?: (rest: boolean) => void;
};

/**
 * Lets the animation thread rest: frames asked for meanwhile wait, and run once
 * it wakes. Frames that waited get handles below zero, so they never mix with
 * the ones the thread gives out itself.
 */
export function holdFrames(scope: FrameScope): void {
  "worklet";
  if (scope.__restFrames) return;
  const request = scope.requestAnimationFrame;
  const cancel = scope.cancelAnimationFrame;
  let resting = false;
  let lastHandle = 0;
  const held = new Map<number, Held>();

  scope.requestAnimationFrame = (frame) => {
    if (!resting) return request(frame);
    lastHandle -= 1;
    held.set(lastHandle, { frame, handle: null });
    return lastHandle;
  };
  scope.cancelAnimationFrame = (handle) => {
    if (handle >= 0) { cancel(handle); return; }
    const waiting = held.get(handle);
    if (!waiting) return;
    held.delete(handle);
    if (waiting.handle !== null) cancel(waiting.handle);
  };
  scope.__restFrames = (rest) => {
    if (rest === resting) return;
    resting = rest;
    if (rest) return;
    held.forEach((waiting, handle) => {
      if (waiting.handle !== null) return;
      waiting.handle = request((timestamp) => {
        held.delete(handle);
        waiting.frame(timestamp);
      });
    });
  };
}

/**
 * On Android the animation thread never hears that the app left the screen, so
 * every looping animation went on 60 times a second in the background, until
 * the system closed the app for using too much power.
 */
export function restAnimationsInBackground(): void {
  if (Platform.OS !== "android") return;
  const set = (rest: boolean) => scheduleOnUI((next: boolean) => {
    "worklet";
    const scope = globalThis as unknown as FrameScope;
    holdFrames(scope);
    scope.__restFrames?.(next);
  }, rest);
  AppState.addEventListener("change", (state) => {
    if (state === "background") set(true);
    else if (state === "active") set(false);
  });
}
