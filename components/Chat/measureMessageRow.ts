import type { RefObject } from "react";
import type { View } from "react-native";

export type MessageLayout = { x: number; y: number; width: number; height: number };

/** Android can omit a measure callback. Open unanchored in that case, once,
 * and ignore a late answer or a row that recycled while we were waiting. */
export function measureMessageRow(ref: RefObject<View | null>, open: (layout: MessageLayout) => void) {
  const node = ref.current;
  if (!node) return;
  let settled = false;
  const finish = (x = 0, y = 0, width = 0, height = 0) => {
    if (settled) return;
    settled = true;
    clearTimeout(fallback);
    if (ref.current === node) open({ x, y, width, height });
  };
  const fallback = setTimeout(finish, 100);
  node.measureInWindow(finish);
}
