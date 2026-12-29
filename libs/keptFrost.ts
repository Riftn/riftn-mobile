import { File, Paths } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * The last soft copy of each theme's scene (libs/backdropFrost), kept on the
 * phone. A 3D scene takes seconds to draw its first picture after a start, and
 * until then every pane wore a flat sheet of the theme's colour (pink on
 * Osaka) over an empty page. With the copy from last time the glass is there
 * from the first frame, and the scene comes up behind it.
 *
 * One file per theme and screen size: a turned tablet or an opened fold has
 * another picture.
 */
const latest = new Map<string, string>();
const nameOf = (theme: string, width: number, height: number) => `backdrop-${theme}-${Math.round(width)}x${Math.round(height)}.png`;

/** Where the picture is, or null when this phone has none yet. Read at once: it has to be there for the first frame. */
export function readKeptFrost(theme: string, width: number, height: number): string | null {
  if (!(width > 0 && height > 0)) return null;
  const name = nameOf(theme, width, height);
  const now = latest.get(name);
  if (now) return now;
  try {
    const file = new File(Paths.cache, name);
    return file.exists && file.size > 0 ? file.uri : null;
  } catch {
    return null;
  }
}

/** `picture` is the data address the scene posts. */
export async function keepFrost(theme: string, width: number, height: number, picture: string): Promise<void> {
  if (!(width > 0 && height > 0)) return;
  const name = nameOf(theme, width, height);
  latest.set(name, picture);
  const to = `${FileSystem.cacheDirectory}${name}`;
  try {
    // Under another name first: an app closed halfway would start on half a picture.
    await FileSystem.writeAsStringAsync(`${to}.new`, picture.slice(picture.indexOf(',') + 1), { encoding: FileSystem.EncodingType.Base64 });
    await FileSystem.moveAsync({ from: `${to}.new`, to });
  } catch {
    // A full phone: the next start waits for the scene, as before.
  }
}
