import { Keyboard, Platform, type TextInput } from "react-native";

/** How often to look again for a box that mounts in the same tap. */
const MOUNT_MS = [60, 160, 320];
/** A slow phone needs well over half a second to bring its keys. */
const KEYS_LATE_MS = 900;

/**
 * Put the caret in a field AND bring the keyboard up, from a tap somewhere
 * else (Reply, Edit). Two things stopped a plain focus() doing that:
 * - Android keeps a field focused after the keys are closed with Back, so
 *   focus() on it is a no-op and the keys stay down until the box is tapped.
 *   A focused field with no keys is blurred first, then focused again.
 * - The box can mount in the same tap (the post page shows its composer only
 *   once asked), so the ref is empty on the first frame. Look again until it
 *   is there.
 *
 * Android says the keys are visible only once they have finished rising. Asking
 * again before that blurs the field and sends them back down, so there is one
 * late second try, and only if the keys never came.
 */
export function focusWithKeys(getField: () => TextInput | null | undefined): void {
  const android = Platform.OS === "android";
  let looks = 0;
  let came = false;

  const ask = (field: TextInput) => {
    if (android && field.isFocused() && !Keyboard.isVisible()) {
      field.blur();
      requestAnimationFrame(() => getField()?.focus());
    } else {
      field.focus();
    }
  };

  const look = () => {
    const field = getField();
    if (!field) {
      if (looks < MOUNT_MS.length) setTimeout(look, MOUNT_MS[looks++]);
      return;
    }
    const shown = Keyboard.addListener("keyboardDidShow", () => { came = true; });
    ask(field);
    setTimeout(() => {
      shown.remove();
      const late = getField();
      if (android && !came && late?.isFocused() && !Keyboard.isVisible()) ask(late);
    }, KEYS_LATE_MS);
  };
  requestAnimationFrame(look);
}
