import { createContext, useContext } from "react";

/**
 * Feed comment taps on phones open the half-screen (Pill Split) comments
 * sheet right over the feed. The feed slides the tapped post up under the top
 * chrome first, so it stays in view above the sheet, the same picture as a
 * post page with its comments open.
 *
 * Provided per row by the Home feed. A card without it (profiles, search)
 * keeps the full comments drawer.
 */
export interface FeedSplitComments {
  /**
   * Slide this row's top up (or down) to just under the top chrome. Calls
   * `onPlaced` with the window y where the row's bottom will land once the
   * slide ends (undefined when it can't be measured), so the comments sheet
   * can start right under the post instead of leaving the next post showing
   * in the gap between them.
   */
  bringToTop: (onPlaced?: (bottomY: number | undefined) => void) => void;
}

export const FeedSplitCommentsContext = createContext<FeedSplitComments | null>(null);

export const useFeedSplitComments = () => useContext(FeedSplitCommentsContext);
