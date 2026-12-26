import { useRef, useState } from 'react';

/** Rows of a post list still to be drawn when it asks for the next page. */
const ROWS_AHEAD = 8;

/**
 * Asks for the next page while there are still rows to draw.
 *
 * A FlatList says "end reached" only once its last row is drawn, two or three
 * screens before the end however far ahead `onEndReachedThreshold` is set. One
 * hard flick covers more than that, so the list stopped dead and waited.
 *
 * Call the answer from `renderItem` with the row's index, and keep
 * `onEndReached`: it covers a list too short to have rows ahead.
 */
export function useAskAhead(rows: number, ask: () => unknown, ahead = ROWS_AHEAD) {
  const latest = useRef({ rows, ask, ahead });
  latest.current = { rows, ask, ahead };
  const [drawn] = useState(() => {
    let waiting = false;
    return (index: number) => {
      const near = () => index >= latest.current.rows - latest.current.ahead;
      if (waiting || !near()) return;
      waiting = true;
      // Not while the list is being drawn: asking can redraw it.
      setTimeout(() => {
        waiting = false;
        if (near()) latest.current.ask();
      }, 0);
    };
  });
  return drawn;
}
