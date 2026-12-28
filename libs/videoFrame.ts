import { Platform, type View } from 'react-native';
import { Image, type ImageRef } from 'expo-image';
import { optionalSkia } from './skia';

/** Wide enough to pass for the clip while a page fades in, quick to encode. */
const MAX_WIDTH = 720;

/**
 * The frame a clip is on, as a picture ready to draw. Android only: there a
 * clip is an ordinary view that can be copied. Null when it can't be.
 */
export async function copyVideoFrame(view: View | null | undefined): Promise<ImageRef | null> {
  if (Platform.OS !== 'android' || !view) return null;
  const skia = optionalSkia(() => require('@shopify/react-native-skia') as typeof import('@shopify/react-native-skia'));
  if (!skia) return null;
  const { Skia, ImageFormat, makeImageFromView } = skia;
  const full = await makeImageFromView({ current: view as any });
  if (!full) return null;
  const width = Math.min(MAX_WIDTH, full.width());
  const height = Math.round(full.height() * width / full.width());
  const surface = Skia.Surface.Make(width, height);
  if (!surface) return null;
  surface.getCanvas().drawImageRect(full, Skia.XYWHRect(0, 0, full.width(), full.height()), Skia.XYWHRect(0, 0, width, height), Skia.Paint(), true);
  const picture = surface.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, 85);
  return Image.loadAsync(`data:image/jpeg;base64,${picture}`);
}
