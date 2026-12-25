/**
 * Paints the words of a post video on a see-through PNG the size of the
 * finished frame. The server lays it over the whole video.
 *
 * Only load this through `optionalSkia` (libs/skia).
 */
import { Skia, ImageFormat, FontSlant, FontWeight, TextAlign, type SkCanvas } from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";
import {
  BOX_PAD_X, BOX_PAD_Y, BOX_RADIUS, LINE_HEIGHT, boxInk, cleanVideoTexts, overlaySize, videoTextFont,
  type VideoTextItem,
} from "../../libs/video-text";

const WEIGHT = { "600": FontWeight.SemiBold, "700": FontWeight.Bold, "800": FontWeight.ExtraBold } as const;

function paragraph(t: VideoTextItem, px: number, color: string, shadow: boolean) {
  const f = videoTextFont(t.style);
  const builder = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center });
  const family = f.family && f.family !== "System" ? [f.family] : undefined;
  builder.pushStyle({
    color: Skia.Color(color),
    fontSize: px,
    heightMultiplier: LINE_HEIGHT,
    fontFamilies: family,
    fontStyle: { weight: WEIGHT[f.weight], slant: f.italic ? FontSlant.Italic : FontSlant.Upright },
    shadows: shadow ? [{ color: Skia.Color("rgba(0,0,0,0.45)"), blurRadius: px * 0.12, offset: { x: 0, y: px * 0.03 } }] : undefined,
  });
  builder.addText(t.text);
  builder.pop();
  const p = builder.build();
  p.layout(100000);
  return p;
}

export function paintVideoTexts(canvas: SkCanvas, W: number, H: number, texts: VideoTextItem[]) {
  for (const t of texts) {
    const px = t.size * W;
    const cx = t.x * W;
    const cy = t.y * H;
    const ink = t.box ? boxInk(t.color) : t.color;
    const p = paragraph(t, px, ink, !t.box);
    const tw = p.getLongestLine();
    const th = p.getHeight();
    if (t.box) {
      const fill = Skia.Paint();
      fill.setAntiAlias(true);
      fill.setColor(Skia.Color(t.color));
      const bw = tw + px * BOX_PAD_X * 2;
      const bh = th + px * BOX_PAD_Y * 2;
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(cx - bw / 2, cy - bh / 2, bw, bh), px * BOX_RADIUS, px * BOX_RADIUS), fill);
    }
    // Laid out centred in a very wide box: shift so its middle lands on cx.
    p.paint(canvas, cx - 50000, cy - th / 2);
  }
}

/** Writes the text layer PNG and returns its file, or null when there are no words. */
export async function renderVideoTextOverlay(texts: VideoTextItem[] | undefined, aspect: number): Promise<{ uri: string; name: string; type: string } | null> {
  const list = cleanVideoTexts(texts);
  if (!list) return null;
  const { w, h } = overlaySize(aspect);
  const surface = Skia.Surface.Make(w, h) ?? Skia.Surface.MakeOffscreen(w, h);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color("transparent"));
  paintVideoTexts(canvas, w, h, list);
  surface.flush();
  const b64 = surface.makeImageSnapshot().makeNonTextureImage().encodeToBase64(ImageFormat.PNG, 100);
  if (!b64) return null;
  const name = `video-text-${Date.now()}.png`;
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
  return { uri, name, type: "image/png" };
}
