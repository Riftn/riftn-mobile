import type React from "react";
import Animated from "react-native-reanimated";
import { FlashList } from "@shopify/flash-list";
import { withPaneScroll } from "./profilePaneScroll";

// Recycling list for tabs of full feed cards: a cell that scrolls off is handed
// the next row, instead of a whole new card mounting mid-fling (as on Home).
// Its own file, so screens that only need the plain pane lists never load it.
const AnimatedFlashList = Animated.createAnimatedComponent(FlashList as unknown as React.ComponentType<any>);
export const PaneAnimatedFlashList = withPaneScroll(AnimatedFlashList as unknown as React.ComponentType<any>, "PaneAnimatedFlashList", true);
