/**
 * The overlay engine's `Pen` on a Skia canvas: the shapes `SkiaCtx2D` already
 * draws, plus type, glows, joined corners and pictures.
 *
 * Only load this through `optionalSkia` (libs/skia): importing Skia on an
 * install whose binary predates it throws.
 */
import {
  BlurStyle,
  FilterMode,
  FontWeight,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeJoin,
  type SkCanvas,
  type SkFont,
  type SkImage,
  type SkParagraph,
  type SkTypeface,
  type SkTypefaceFontProvider,
} from "@shopify/react-native-skia";
import { SkGrad, SkiaCtx2D, parseColour } from "../../components/Home/skia-ctx2d";
import { FONTS, forgetWidths, ownFaceReady, ownFamily, type FontId, type Pen } from "./fx/pen";

// ─── Typefaces ────────────────────────────────────────────────────────────────

/** By family: one of ours, or `Own…` for a typeface the creator brought. */
const faces = new Map<string, SkTypeface>();
let provider: SkTypefaceFontProvider | null = null;

/** Give the engine a typeface it asked for. False when the file is not one. */
export function addTypeface(id: string, bytes: Uint8Array | ReturnType<typeof Skia.Data.fromBytes>): boolean {
  const data = bytes instanceof Uint8Array ? Skia.Data.fromBytes(bytes) : bytes;
  const face = Skia.Typeface.MakeFreeTypeFaceFromData(data);
  if (!face) return false;
  faces.set(id, face);
  provider ??= Skia.TypefaceFontProvider.Make();
  provider.registerFont(face, id);
  fonts.clear();
  lines.clear();
  forgetWidths();
  return true;
}

export const hasTypeface = (id: string) => faces.has(id);

/** The same, for a typeface the creator brought. Its capitals are measured, so it sits where the look's own would. */
export function addOwnTypeface(id: string, bytes: ReturnType<typeof Skia.Data.fromBytes>): boolean {
  const family = ownFamily(id);
  if (!addTypeface(family, bytes)) return false;
  const font = Skia.Font(faces.get(family)!, 200);
  ownFaceReady(id, Math.abs(font.measureText("H").y) / 200);
  return true;
}

const fonts = new Map<string, SkFont>();

function fontOf(id: string, px: number): SkFont | null {
  const face = faces.get(id) ?? faces.get("Manrope");
  if (!face) return null;
  const key = `${faces.has(id) ? id : "Manrope"}|${px}`;
  let font = fonts.get(key);
  if (!font) {
    font = Skia.Font(face, px);
    font.setSubpixel(true);
    font.setLinearMetrics(true);
    if (fonts.size > 160) fonts.clear();
    fonts.set(key, font);
  }
  return font;
}

const FONT = /([\d.]+)px "?([^",]+)/;
const readFonts = new Map<string, { id: string; px: number }>();

function readFont(css: string): { id: string; px: number } {
  let hit = readFonts.get(css);
  if (!hit) {
    const m = FONT.exec(css);
    const id = m?.[2] ?? "Manrope";
    hit = { id: id in FONTS || id.startsWith("Own") ? id : "Manrope", px: Math.max(1, Number(m?.[1]) || 10) };
    if (readFonts.size > 400) readFonts.clear();
    readFonts.set(css, hit);
  }
  return hit;
}

/** Letters whose shape depends on their neighbours: a glyph at a time is not enough. */
const SHAPED = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0fff\ufb1d-\ufefc]/;
const glyphs = new Map<string, number[] | null>();

/** The line's glyphs when this typeface has every one, else null. */
function glyphsOf(font: SkFont, id: string, text: string): number[] | null {
  const key = `${faces.has(id) ? id : "Manrope"}|${text}`;
  let out = glyphs.get(key);
  if (out === undefined) {
    const ids = SHAPED.test(text) ? null : font.getGlyphIDs(text);
    out = ids && !ids.includes(0) ? ids : null;
    if (glyphs.size > 1200) glyphs.clear();
    glyphs.set(key, out);
  }
  return out;
}

const lines = new Map<string, SkParagraph>();

/**
 * Text the pack's typeface cannot write by itself: Arabic, Japanese, emoji.
 * The paragraph engine shapes it and borrows what is missing from the phone.
 */
function lineOf(text: string, id: string, px: number, color: string, alpha: number, glow: { color: string; blur: number } | null): SkParagraph {
  const key = `${id}|${px}|${color}|${alpha}|${glow ? `${glow.color},${glow.blur}` : ""}|${text}`;
  let line = lines.get(key);
  if (!line) {
    const c = parseColour(color);
    const g = glow ? parseColour(glow.color) : null;
    const builder = provider ? Skia.ParagraphBuilder.Make({ maxLines: 1 }, provider) : Skia.ParagraphBuilder.Make({ maxLines: 1 });
    builder.pushStyle({
      color: Float32Array.of(c[0], c[1], c[2], c[3] * alpha),
      fontSize: px,
      fontFamilies: [id, "Manrope", "sans-serif"],
      fontStyle: { weight: (FONTS[id as FontId]?.weight ?? 400) >= 700 ? FontWeight.ExtraBold : FontWeight.Normal },
      ...(g ? { shadows: [{ color: Float32Array.of(g[0], g[1], g[2], g[3] * alpha), blurRadius: glow!.blur / 2, offset: { x: 0, y: 0 } }] } : null),
    });
    builder.addText(text);
    line = builder.build();
    line.layout(100_000);
    if (lines.size > 120) lines.clear();
    lines.set(key, line);
  }
  return line;
}

// ─── Pen ──────────────────────────────────────────────────────────────────────

interface More {
  font: string;
  lineJoin: string;
  shadowBlur: number;
  shadowColor: string;
}

const JOINS: Record<string, StrokeJoin> = { round: StrokeJoin.Round, bevel: StrokeJoin.Bevel };
const blurs = new Map<number, ReturnType<typeof Skia.MaskFilter.MakeBlur>>();
const soft = (blur: number) => {
  const sigma = Math.max(0.5, Math.round(blur * 2) / 4);
  let f = blurs.get(sigma);
  if (!f) {
    f = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, sigma, true);
    if (blurs.size > 80) blurs.clear();
    blurs.set(sigma, f);
  }
  return f;
};

export class SkiaPen extends SkiaCtx2D implements Pen {
  private more: More = { font: "10px Manrope", lineJoin: "miter", shadowBlur: 0, shadowColor: "rgba(0,0,0,0)" };
  private kept: More[] = [];

  constructor(canvas: SkCanvas) {
    super(canvas);
  }

  get font() { return this.more.font; }
  set font(v: string) { this.more.font = v; }
  get lineJoin() { return this.more.lineJoin; }
  set lineJoin(v: string) { this.more.lineJoin = v; }
  get shadowBlur() { return this.more.shadowBlur; }
  set shadowBlur(v: number) { this.more.shadowBlur = v; }
  get shadowColor() { return this.more.shadowColor; }
  set shadowColor(v: string) { this.more.shadowColor = v; }

  save() {
    this.kept.push({ ...this.more });
    super.save();
  }
  restore() {
    const m = this.kept.pop();
    if (!m) return;
    this.more = m;
    super.restore();
  }

  /** Draw it once more underneath, blurred, in the glow's colour. */
  private glowing(stroke: boolean, draw: () => void) {
    if (!(this.more.shadowBlur > 0) || parseColour(this.more.shadowColor)[3] <= 0) return;
    const paint = this.setup(this.more.shadowColor, stroke);
    paint.setStrokeJoin(JOINS[this.more.lineJoin] ?? StrokeJoin.Miter);
    paint.setMaskFilter(soft(this.more.shadowBlur));
    draw();
    paint.setMaskFilter(null);
  }

  fill() {
    this.glowing(false, () => this.canvas.drawPath(this.path, this.paint));
    super.fill();
  }
  stroke() {
    this.glowing(true, () => this.canvas.drawPath(this.path, this.paint));
    this.paint.setStrokeJoin(JOINS[this.more.lineJoin] ?? StrokeJoin.Miter);
    super.stroke();
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.glowing(false, () => this.canvas.drawRect(Skia.XYWHRect(x, y, w, h), this.paint));
    super.fillRect(x, y, w, h);
  }

  measureText(text: string): { width: number } {
    const { id, px } = readFont(this.more.font);
    const font = fontOf(id, px);
    const ids = font && glyphsOf(font, id, text);
    if (font && ids) return { width: font.getGlyphWidths(ids).reduce((a, b) => a + b, 0) };
    return { width: lineOf(text, id, px, "#ffffff", 1, null).getLongestLine() };
  }

  fillText(text: string, x: number, y: number) {
    if (!text) return;
    const { id, px } = readFont(this.more.font);
    const font = fontOf(id, px);
    if (font && glyphsOf(font, id, text)) {
      this.glowing(false, () => this.canvas.drawText(text, x, y, this.paint, font));
      this.canvas.drawText(text, x, y, this.setup(this.st.fillStyle, false), font);
      return;
    }
    // A gradient has no single colour to hand the paragraph engine; its first stop stands in.
    const style = this.st.fillStyle;
    const color = style instanceof SkGrad ? style.first() : typeof style === "string" ? style : "#ffffff";
    const lit = this.more.shadowBlur > 0 && parseColour(this.more.shadowColor)[3] > 0;
    const alpha = Math.round(this.st.globalAlpha * 20) / 20;
    const line = lineOf(text, id, px, color, alpha, lit ? { color: this.more.shadowColor, blur: this.more.shadowBlur } : null);
    line.paint(this.canvas, x, y - (line.getLineMetrics()[0]?.baseline ?? px));
  }

  drawImage(image: unknown, x: number, y: number, w: number, h: number): void;
  drawImage(image: unknown, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number): void;
  drawImage(image: unknown, ...n: number[]) {
    if (n.length > 4) return super.drawImage(image, n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7]);
    const art = image as SkImage;
    const paint = this.setup("#fff", false);
    paint.setStyle(PaintStyle.Fill);
    this.canvas.drawImageRectOptions(art, Skia.XYWHRect(0, 0, art.width(), art.height()), Skia.XYWHRect(n[0], n[1], n[2], n[3]), FilterMode.Linear, MipmapMode.None, paint);
  }
}
