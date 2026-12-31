import { createContext, useContext } from "react";

/**
 * Set by a feed card whose media runs edge to edge (the Immersive feed). The
 * media components read it to drop their card inset and corner radius.
 */
export type FeedBleed = {
  /** Where a badge pinned to the top of the media starts. */
  topInset: number;
};

export const FeedBleedContext = createContext<FeedBleed | null>(null);

export const useFeedBleed = () => useContext(FeedBleedContext);

