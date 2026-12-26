import { useSyncExternalStore } from "react";
import { Dimensions, type ScaledSize } from "react-native";

/**
 * The window as the upright pages see it.
 *
 * On a phone only full screen media turns sideways, and the pages waiting
 * underneath never show that way round. Reading the live window made every
 * mounted feed and short lay itself out twice per turn, which held up the
 * turn itself for seconds. So a phone's own turn is ignored here; a resize
 * (split screen, a fold, a tablet) still comes through.
 */
const near = (a: number, b: number) => Math.abs(a - b) <= b * 0.15;

/** `next` is `held` lying on its side, on a phone. */
export const isPhoneTurn = (held: { width: number; height: number }, next: { width: number; height: number }) =>
  next.height < 600 && next.width > next.height && held.height > held.width
  && near(next.width, held.height) && near(next.height, held.width);

let held: ScaledSize | undefined;

const read = () => {
  const now = Dimensions.get("window");
  if (!held) held = now;
  const same = now.width === held.width && now.height === held.height && now.scale === held.scale && now.fontScale === held.fontScale;
  if (!same && !isPhoneTurn(held, now)) held = now;
  return held;
};

const subscribe = (changed: () => void) => {
  const sub = Dimensions.addEventListener("change", changed);
  return () => sub.remove();
};

export const useUprightWindow = (): ScaledSize => useSyncExternalStore(subscribe, read, read);
