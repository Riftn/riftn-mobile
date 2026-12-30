/** Window coordinates for the row and the visible portion of its chat. */
export type MessageBox = { y: number; height: number };

const EDGE = 8;
const GAP = 8;
const MIN_ACTIONS = 160;

/**
 * Choose a side once, from the real row and viewport alone. The menu's own
 * content (wrapped translations, more reactions, a late author lookup) can
 * scroll within that space, but cannot move the anchor or flip sides.
 */
export function messageMenuPlacement(viewport: MessageBox, row?: MessageBox | null) {
  const room = Math.max(1, viewport.height - 2 * EDGE);
  const fallback = { bottom: EDGE, maxHeight: room };
  if (!row || !Number.isFinite(row.y) || !Number.isFinite(row.height) || row.height <= 0) return fallback;
  const top = row.y - viewport.y;
  const end = top + row.height;
  if (end <= 0 || top >= viewport.height) return fallback;
  const above = top - GAP - EDGE;
  const below = viewport.height - end - GAP - EDGE;
  // A tall attachment can occupy the entire viewport. Leave the quick row
  // and Reply reachable even if the card must overlap part of the attachment.
  const minimum = Math.min(MIN_ACTIONS, room);
  if (above > below) {
    const maxHeight = Math.max(minimum, above);
    return { bottom: viewport.height - EDGE - maxHeight, maxHeight };
  }
  const maxHeight = Math.max(minimum, below);
  return { top: viewport.height - EDGE - maxHeight, maxHeight };
}
