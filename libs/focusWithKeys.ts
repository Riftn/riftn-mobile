import { Keyboard, Platform, type TextInput } from "react-native";

const RETRY_MS = [0, 60, 160, 320];

/**
 * Put the caret in a field AND bring the keyboard up, from a tap somewhere
 * else (Reply, Edit). Two things stopped a plain focus() doing that:
 * - Android keeps a field focused after the keys are closed with Back, so
 *   focus() on it is a no-op and the keys stay down until the box is tapped.
 *   A focused field with no keys is blurred first, then focused again.
 * - The box can mount in the same tap (the post page shows its composer only
 *   once asked), so the ref is empty on the first frame. Retry a few frames
 *   until the field is there and the keys are up.
 */
export function focusWithKeys(getField: () => TextInput | null | undefined): void {
  let attempt = 0;
  const run = () => {
    const field = getField();
    if (field) {
      if (Platform.OS === "android" && field.isFocused() && !Keyboard.isVisible()) {
        field.blur();
        requestAnimationFrame(() => getField()?.focus());
      } else {
        field.focus();
      }
    }
    attempt += 1;
    if (attempt < RETRY_MS.length) {
      setTimeout(() => {
        const f = getField();
        if (!f || !f.isFocused() || (Platform.OS === "android" && !Keyboard.isVisible())) run();
      }, RETRY_MS[attempt]);
    }
  };
  requestAnimationFrame(run);
}
