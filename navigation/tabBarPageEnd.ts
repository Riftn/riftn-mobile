import { Platform } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { TAB_BAR_CONTENT_INSET } from "./tabBarLayout";

/**
 * TAB_BAR_CONTENT_INSET for a list that doesn't add the safe area itself. On
 * Android a page runs on behind the phone's own buttons (runsBehindButtons)
 * and the bar stands above them, so the list needs that strip on top.
 */
export const TAB_BAR_PAGE_END = TAB_BAR_CONTENT_INSET
  + (Platform?.OS === "android" ? initialWindowMetrics?.insets.bottom ?? 0 : 0);
