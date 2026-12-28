import { useCallback, useRef } from "react";
import { Platform, type TextInput } from "react-native";

/**
 * A drawer that opens straight onto a field. iOS brings the keyboard with the
 * drawer from `autoFocus` alone. Android brings it the moment the field exists,
 * over the page the drawer has not covered yet, so there the field is focused
 * once the drawer is on its way.
 *
 *   const { field, onRise, autoFocus } = useRiseFocus();
 *   <GlassModal onRise={onRise}> <TextInput ref={field} autoFocus={autoFocus} />
 */
export function useRiseFocus() {
  const field = useRef<TextInput | null>(null);
  const onRise = useCallback(() => {
    if (field.current && !field.current.isFocused()) field.current.focus();
  }, []);
  return { field, onRise, autoFocus: Platform.OS !== "android" };
}
