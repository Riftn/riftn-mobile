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
 * Whether a widget is drawn in its box on the viewer's player. A gift
 * celebration never is: it is the full gift over the player, live and on a
 * replay, so a box in a corner cannot turn a paid gift into a thumbnail. Only
 * a banner alert is drawn in its place.
 */
export function drawnInItsBox(widget: { kind: string; settings?: Record<string, unknown> | null }): boolean {
  return widget.kind !== "tip_alert" || widget.settings?.style === "banner";
}

/**
 * Whether a tip plays its full gift over the player. This is the gift's only
 * copy: a creator's video never carries it, or it would play again seconds
 * later. A banner in the video does not cancel it. The sender always sees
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

/**
 * Streams that started before this had the full gift drawn into their video,
 * so their recordings already play it. Later ones leave it to the player.
 */
const GIFTS_LEFT_THE_VIDEO = Date.UTC(2026, 11, 26);

/** Whether a replay's player adds this widget: a creator's video already carries the rest. */
export function addedToReplay(overlay: Pick<PublicOverlay, "renderIn">, widget: { kind: string; settings?: Record<string, unknown> | null }, startedAt: number): boolean {
  if (overlay.renderIn === "app") return true;
  return widget.kind === "tip_alert" && widget.settings?.style !== "banner" && startedAt >= GIFTS_LEFT_THE_VIDEO;
}
