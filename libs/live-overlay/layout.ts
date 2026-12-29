import type { OverlayRect, OverlayWidget } from "./types";

/**
 * Where a widget lands on screen. The twin of dehubweb src/lib/live-overlay/layout.ts.
 *
 * Widgets are placed against the PICTURE, not the player. A live video is
 * drawn `contain`, so a landscape stream on a portrait phone sits in a band with
 * black above and below; a widget laid out at the top of the frame belongs at
 * the top of that band, not under the status bar.
 */

export interface PictureRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The area a `videoW`×`videoH` frame paints into, before clipping. */
export function containedPicture(boxW: number, boxH: number, videoW: number, videoH: number, cover = false): PictureRect {
  'worklet';
  if (!(boxW > 0) || !(boxH > 0)) return { left: 0, top: 0, width: 0, height: 0 };
  // Before the first frame there is no intrinsic size; the box is the best
  // guess, and the layer redraws the moment the player reports one.
  if (!(videoW > 0) || !(videoH > 0)) return { left: 0, top: 0, width: boxW, height: boxH };

  const scale = (cover ? Math.max : Math.min)(boxW / videoW, boxH / videoH);
  const width = videoW * scale;
  const height = videoH * scale;
  return { left: (boxW - width) / 2, top: (boxH - height) / 2, width, height };
}

/** A portrait picture uses the widget's portrait layout. Square counts as landscape. */
export function isPortraitPicture(videoW: number, videoH: number): boolean {
  return videoW > 0 && videoH > 0 && videoH > videoW;
}

export function rectFor(widget: OverlayWidget, portrait: boolean): OverlayRect {
  return portrait ? widget.portrait ?? widget.landscape : widget.landscape;
}

/** Pixel box for a widget inside the picture. */
export function placeWidget(rect: OverlayRect, picture: PictureRect): PictureRect {
  return {
    left: picture.left + rect.x * picture.width,
    top: picture.top + rect.y * picture.height,
    width: rect.w * picture.width,
    height: rect.h * picture.height,
  };
}

/** Draw order: by z, then by position in the list so ties are stable. */
export function drawOrder(widgets: OverlayWidget[]): OverlayWidget[] {
  return widgets
    .map((widget, index) => ({ widget, index }))
    .sort((a, b) => (a.widget.z ?? 0) - (b.widget.z ?? 0) || a.index - b.index)
    .map(({ widget }) => widget);
}

/** A long thin goal bar (size XS) draws as one line of text over a hairline of a track. */
export const isSlimGoal = (width: number, height: number) => height > 0 && width / height >= 9;

/** Store only the usual frame fractions so manual sizing and existing layouts still work. */
export function tipGoalSizes(widget: OverlayWidget | null, portrait: boolean) {
  if (!widget || widget.kind !== "goal_bar" || widget.settings?.metric === "followers") return [];

  const rect = rectFor(widget, portrait);
  // Text and track scale with height. Leave room for the title and both amounts.
  const dimensions = portrait
    ? [[0.56, 0.034], [0.76, 0.075], [0.84, 0.09], [0.92, 0.105], [1, 0.12]]
    : [[0.42, 0.07], [0.6, 0.2], [0.72, 0.24], [0.84, 0.28], [0.96, 0.32]];

  return dimensions.map(([w, h], index) => ({
    label: ["XS", "S", "M", "L", "XL"][index],
    selected: rect.w === w && rect.h === h,
    rect: {
      w,
      h,
      x: Math.max(0, Math.min(1 - w, rect.x + (rect.w - w) / 2)),
      y: Math.max(0, Math.min(1 - h, rect.y + (rect.h - h) / 2)),
    },
  }));
}
