/**
 * dehub://scroll-tune/... (libs/flingSettle). Kept apart from the settle
 * itself so reading a link never loads the animation runtime.
 * Returns true when the link was this switch.
 */
export function handleScrollTuneLink(url: string | null | undefined): boolean {
  if (!/^dehub:\/\/scroll-tune\//i.test(url ?? '')) return false;
  const probe = /^dehub:\/\/scroll-tune\/props(-dump)?$/i.exec(url ?? '');
  if (probe) {
    try {
      const { startAnimatedPropsProbe, dumpAnimatedPropsProbe } = require('./animatedPropsProbe') as typeof import('./animatedPropsProbe');
      if (probe[1]) dumpAnimatedPropsProbe();
      else startAnimatedPropsProbe();
    } catch {
      /* the probe is optional */
    }
    return true;
  }
  const frost = /^dehub:\/\/scroll-tune\/frost\/(follow|clock)$/i.exec(url ?? '');
  if (frost) {
    try {
      const { setFrostFollow } = require('./frostFollow') as typeof import('./frostFollow');
      setFrostFollow(frost[1].toLowerCase() === 'follow');
    } catch {
      /* tuning is optional */
    }
    return true;
  }
  try {
    const { applyScrollTuneLink } = require('./flingSettle') as typeof import('./flingSettle');
    applyScrollTuneLink(url);
  } catch {
    /* tuning is optional */
  }
  return true;
}
