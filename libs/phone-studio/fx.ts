/**
 * Dressed widgets, scenes and effects in the video a phone sends out: the same
 * engine viewers' players and OBS use, painted onto the studio's overlay.
 *
 * The overlay reaches the encoder as a picture, as often as the phone can
 * afford (./pace.ts). What never stops moving is held still here, so an overlay
 * nothing is happening on costs nothing; alerts, scenes and effects move when
 * the phone keeps up, and fade in when it does not. Each picture is described
 * by a key as it is drawn, so one that has not changed is never sent again.
 *
 * Only load this through `optionalSkia` (libs/skia).
 */
import { ClipOp, Skia, type SkCanvas, type SkPicture } from "@shopify/react-native-skia";
import { PictureStore, loadOverlayFonts, phoneHost, prefersReduced } from "../../components/LiveOverlay/fx/host";
import { placeWidget, rectFor } from "../live-overlay/layout";
import { newWidget } from "../live-overlay/registry";
import { FX_KIND } from "../live-overlay/fx/kinds";
import type { Translate } from "../live-overlay/fx/kit";
import { hash } from "../live-overlay/fx/pen";
import { KING_ID, Stage, bleedOf, type StageOverlay } from "../live-overlay/fx/stage";
import { drawOrder } from "../live-overlay/layout";
import type { OverlayWidget } from "../live-overlay/types";
import { SkiaPen } from "../live-overlay/skia-pen";
import type { PlacedDrawing } from "./widgets";

const seen = new WeakMap<object, number>();
let nextSeen = 1;

/** A pen that remembers, in one number, everything it was asked to draw. */
class KeyPen extends SkiaPen {
  key = 17;

  constructor(canvas: SkCanvas) {
    super(canvas);
  }

  private note(...parts: Array<number | string>) {
    for (const p of parts) this.key = (Math.imul(this.key, 31) + (typeof p === "number" ? Math.round(p * 4) : hash(p))) | 0;
  }
  private ink(style: unknown) {
    this.note(typeof style === "string" ? style : "gradient", this.globalAlpha * 60, this.shadowBlur);
  }
  translate(x: number, y: number) { this.note(1, x, y); super.translate(x, y); }
  rotate(a: number) { this.note(2, a * 60); super.rotate(a); }
  scale(x: number, y: number) { this.note(3, x * 200, y * 200); super.scale(x, y); }
  moveTo(x: number, y: number) { this.note(4, x, y); super.moveTo(x, y); }
  lineTo(x: number, y: number) { this.note(5, x, y); super.lineTo(x, y); }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.note(6, cx, cy, x, y); super.quadraticCurveTo(cx, cy, x, y); }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false) { this.note(7, x, y, r, a0 * 40, a1 * 40); super.arc(x, y, r, a0, a1, ccw); }
  rect(x: number, y: number, w: number, h: number) { this.note(8, x, y, w, h); super.rect(x, y, w, h); }
  fill() { this.ink(this.fillStyle); super.fill(); }
  stroke() { this.ink(this.strokeStyle); this.note(this.lineWidth); super.stroke(); }
  fillRect(x: number, y: number, w: number, h: number) { this.note(9, x, y, w, h); this.ink(this.fillStyle); super.fillRect(x, y, w, h); }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number) { this.note(10, x0, y0, x1, y1); return super.createLinearGradient(x0, y0, x1, y1); }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) { this.note(11, x0, y0, r0, x1, y1, r1); return super.createRadialGradient(x0, y0, r0, x1, y1, r1); }
  fillText(text: string, x: number, y: number) { this.note(text, this.font, x, y); this.ink(this.fillStyle); super.fillText(text, x, y); }
  drawImage(image: unknown, ...n: number[]) {
    let id = seen.get(image as object);
    if (!id) seen.set(image as object, (id = nextSeen++));
    this.note(12, id, ...n);
    super.drawImage(image, n[0], n[1], n[2], n[3]);
  }
}

export interface FxPicture {
  picture: SkPicture;
  key: string;
}

export class PhoneStage {
  readonly stage: Stage;
  /** Whether things may move. Off until the phone has shown it can keep up. */
  moves = false;
  private pictures = new PictureStore(() => !this.moves || prefersReduced());
  private widgets: OverlayWidget[] = [];

  constructor(t: Translate) {
    this.stage = new Stage(phoneHost({ t, pictures: this.pictures, reduced: () => !this.moves || prefersReduced(), still: () => true }));
  }

  setOverlay(overlay: StageOverlay) {
    this.widgets = drawOrder(overlay.widgets.filter((w) => w.enabled && w.kind !== FX_KIND));
    this.stage.setOverlay(overlay);
    loadOverlayFonts(this.stage.fonts, this.stage.ownFonts);
  }

  /** The poll is every viewer's own to touch, and their players draw the chat box. */
  private mine(w: OverlayWidget) {
    return w.kind !== "poll" && w.kind !== "chat_box" && this.stage.draws(w) && !this.stage.hidden(w);
  }

  /** Whether the plain painter should leave this widget alone. */
  takes = (w: OverlayWidget) => this.stage.draws(w) || this.stage.hidden(w);

  /** The whole overlay, plain widgets included, in the order the creator chose. */
  draw(plain: PlacedDrawing[], paintPlain: (canvas: SkCanvas, d: PlacedDrawing, w: number, h: number) => void, w: number, h: number): FxPicture {
    const now = performance.now();
    const portrait = h > w;
    const frame = { left: 0, top: 0, width: w, height: h };
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, w, h));
    const pen = new KeyPen(canvas);
    const guard = (paint: () => void) => {
      const depth = canvas.save();
      try {
        paint();
      } catch {
        // One widget failing to draw must not cost the others.
      }
      canvas.restoreToCount(depth);
    };
    guard(() => this.stage.paintBack(pen, w, h, now));
    const all = this.stage.needsKing ? [...this.widgets, { ...newWidget("points_board", []), id: KING_ID }] : this.widgets;
    for (const widget of all) {
      if (widget.id !== KING_ID && !this.mine(widget)) {
        const d = plain.find((p) => p.id === widget.id);
        if (d) guard(() => paintPlain(canvas, d, w, h));
        continue;
      }
      const at = placeWidget(rectFor(widget, portrait), frame);
      const box = { x: at.left, y: at.top, w: at.width, h: at.height };
      const bleed = widget.kind === "frame" ? 0 : bleedOf(box.w, box.h);
      guard(() => {
        canvas.clipRect(Skia.XYWHRect(box.x - bleed, box.y - bleed, box.w + bleed * 2, box.h + bleed * 2), ClipOp.Intersect, true);
        this.stage.paintWidget(widget, pen, box, now);
      });
    }
    guard(() => this.stage.paintFront(pen, w, h, now));
    return { picture: recorder.finishRecordingAsPicture(), key: String(pen.key) };
  }

  dispose() {
    this.stage.dispose();
    this.pictures.close();
  }
}
