/**
 * Getting a chat photo up reliably: big stills are shrunk the way post photos
 * are before they go, and a bare 5xx from the upload gets one more try.
 */
import i18n from "i18next";
import { Image } from "react-native";
import { localFileSize } from "./upload-limits";

export type PickedPhoto = {
  uri: string;
  width?: number;
  height?: number;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

/**
 * Redraw a picked still at most 2048px on its long side as JPEG (PNG and WebP
 * keep their format), then measure it. GIFs and anything that fails come back
 * as picked. `fileSize` is the size on disk after, or null when unknown.
 */
export async function shrinkPickedPhoto<T extends PickedPhoto>(photo: T): Promise<T & { fileSize: number | null }> {
  try {
    let { width, height } = photo;
    if (!width || !height) {
      const size = await new Promise<{ width: number; height: number }>((resolve) =>
        Image.getSize(photo.uri, (w, h) => resolve({ width: w, height: h }), () => resolve({ width: 0, height: 0 })),
      );
      width = size.width;
      height = size.height;
    }
    const { prepareImageForUpload } = await import("./assets.util");
    const out = await prepareImageForUpload({ ...photo, width, height });
    const fileSize = out.uri === photo.uri ? photo.fileSize ?? (await localFileSize(photo.uri)) : await localFileSize(out.uri);
    return { ...out, fileSize: fileSize ?? null };
  } catch {
    return { ...photo, fileSize: photo.fileSize ?? null };
  }
}

/**
 * Storage answers a dropped or slow body with a bare 500; one retry after a
 * short pause clears most. Any other answer is returned as it came.
 */
export async function retryUploadOnce(send: () => Promise<Response>): Promise<Response> {
  const first = await send();
  if (first.status < 500) return first;
  await new Promise((resolve) => setTimeout(resolve, 1200));
  return send();
}

/** "That file is over 10 MB. Pick a smaller one." */
export function fileTooBigMessage(limitBytes: number): string {
  return i18n.t("chat.fileTooBig", { size: Math.round(limitBytes / (1024 * 1024)) });
}
