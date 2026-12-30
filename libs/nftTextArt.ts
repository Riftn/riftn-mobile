/**
 * Words as NFT art: an NFT made from text alone still needs a picture for
 * wallets and markets, so the words are drawn on a plain square card, the
 * same card web draws (src/lib/nft/text-art.ts).
 *
 * Skia only: load this through `optionalSkia` (libs/skia), because importing
 * Skia on a binary without it throws.
 */
import { Skia, ImageFormat, FontWeight, TextAlign } from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";

const SIZE = 1080;
const PAD = 96;
const BG = "#0b0b0c";
const INK = "#ffffff";

function paragraph(text: string, size: number, maxLines?: number) {
  const builder = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Left, ...(maxLines ? { maxLines, ellipsis: "…" } : null) });
  builder.pushStyle({ color: Skia.Color(INK), fontSize: size, heightMultiplier: 1.25, fontStyle: { weight: FontWeight.Bold } });
  builder.addText(text);
  builder.pop();
  const p = builder.build();
  p.layout(SIZE - PAD * 2);
  return p;
}

/** The text drawn as a 1080 x 1080 PNG in the cache folder, ready to upload. */
export async function renderTextArt(text: string): Promise<{ uri: string; name: string; mimeType: string } | null> {
  const surface = Skia.Surface.Make(SIZE, SIZE) ?? Skia.Surface.MakeOffscreen(SIZE, SIZE);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color(BG));
  canvas.drawRect(Skia.XYWHRect(0, 0, SIZE, SIZE), bg);
  const words = text.trim();
  // Biggest size (96 down to 32) that fits; past that, cut with an ellipsis.
  let p = paragraph(words, 32, Math.floor((SIZE - PAD * 2) / 40));
  for (let size = 96; size >= 32; size -= 4) {
    const tryP = paragraph(words, size);
    if (tryP.getHeight() <= SIZE - PAD * 2) { p = tryP; break; }
  }
  p.paint(canvas, PAD, (SIZE - p.getHeight()) / 2);
  surface.flush();
  const b64 = surface.makeImageSnapshot().makeNonTextureImage().encodeToBase64(ImageFormat.PNG, 100);
  if (!b64) return null;
  const name = `nft-text-${Date.now()}.png`;
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
  return { uri, name, mimeType: "image/png" };
}
