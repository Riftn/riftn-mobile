import type { PublicOverlay } from "./types";

/** Twin of riftn-web src/lib/live-overlay/built-in.ts. */
type OverlayRead = Pick<PublicOverlay, "widgets" | "controls" | "renderIn"> | undefined | null;

const tipAlertOf = (overlay: OverlayRead) => overlay?.widgets.find((w) => w.enabled && w.kind === "tip_alert");

/**
 * True when this creator's tip alert is a banner the viewer's own player draws.
 * It stands in for the full gift; every other tip alert leaves the gift to play.
 */
export function overlayDrawsTipBanner(overlay: OverlayRead): boolean {
  const alert = tipAlertOf(overlay);
  return !!alert && overlay?.renderIn === "app" && alert.settings?.style === "banner";
}

/**
 * Whether a tip plays its full gift over the player. An alert burned into the
 * video never cancels it: that one is small, arrives seconds later, and nobody
 * here can tell whether it is really in the picture. The sender always sees
 * the gift they paid for, even one under the creator's smallest alert.
 */
export function playsGift(overlay: OverlayRead, amount: number, own = false): boolean {
  if (overlay?.controls?.alertsPaused || overlayDrawsTipBanner(overlay)) return false;
  if (own) return true;
  return amount >= (Number(tipAlertOf(overlay)?.settings?.minAmount) || 0);
}

/** The creator only wants tips shown once they are paid. */
export const showsPaidTipsOnly = (overlay: OverlayRead): boolean => tipAlertOf(overlay)?.settings?.confirmedOnly === true;

/** The creator keeps what tippers write off the screen. */
export const hidesTipMessage = (overlay: OverlayRead): boolean => tipAlertOf(overlay)?.settings?.showMessage === false;
