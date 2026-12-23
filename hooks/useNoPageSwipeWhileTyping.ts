import { useEffect } from "react";
import { Keyboard, Platform } from "react-native";
import { useNavigation } from "@react-navigation/native";

/**
 * On iPhone a sideways drag anywhere on a page goes back. With the keyboard up,
 * the drag that lowers it is rarely straight down, and it threw the writer out
 * of the page mid-sentence. While the keyboard shows, only the screen's very
 * edge goes back.
 */
export function useNoPageSwipeWhileTyping() {
  const navigation = useNavigation<any>();
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const set = (fullScreenGestureEnabled: boolean) => navigation.setOptions({ fullScreenGestureEnabled });
    const shown = Keyboard.addListener("keyboardWillShow", () => set(false));
    // Only once it is all the way down: the drag that lowers it is still going.
    const hidden = Keyboard.addListener("keyboardDidHide", () => set(true));
    return () => { shown.remove(); hidden.remove(); };
  }, [navigation]);
}
