/**
 * dehub://scroll-tune/... (libs/flingSettle). Kept apart from the settle
 * itself so reading a link never loads the animation runtime.
 * Returns true when the link was this switch.
 */
export function handleScrollTuneLink(url: string | null | undefined): boolean {
  if (!/^dehub:\/\/scroll-tune\//i.test(url ?? '')) return false;
  try {
    const { applyScrollTuneLink } = require('./flingSettle') as typeof import('./flingSettle');
    applyScrollTuneLink(url);
  } catch {
    /* tuning is optional */
  }
  return true;
}
