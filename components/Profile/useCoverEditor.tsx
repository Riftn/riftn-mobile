import React, { useCallback, useState } from "react";
import { isGifUri, openCroppedImagePicker, openPhotoForEditor } from "../../libs/assets.util";
import { optionalSkia } from "../../libs/skia";
import type { StudioResult } from "../Upload/PhotoStudio";

/** Width over height of a profile cover, as it is uploaded (1500 x 500). */
export const COVER_RATIO = 3;

/** The photo editor posts and requests use. Skia, so older installs keep the phone's own cropper. */
const PhotoStudio = optionalSkia(
  () => require("../Upload/PhotoStudio").default as typeof import("../Upload/PhotoStudio").default,
);

/**
 * Picks a profile cover and opens it in the photo editor with the crop held to
 * the cover's shape. `pickCover` resolves once the photo library closes; the
 * finished cover reaches `onReady`. A GIF skips the editor and keeps moving.
 */
export function useCoverEditor(onReady: (uri: string) => void) {
  const [uri, setUri] = useState<string | null>(null);

  const pickCover = useCallback(async () => {
    if (!PhotoStudio) {
      const cropped = await openCroppedImagePicker({ width: 1800, height: 600, quality: 0.9, keepGif: true });
      if (cropped) onReady(cropped);
      return;
    }
    const picked = await openPhotoForEditor();
    if (!picked) return;
    if (isGifUri(picked)) onReady(picked);
    else setUri(picked);
  }, [onReady]);

  const editor = PhotoStudio && uri ? (
    <PhotoStudio
      photos={[{ baseUri: uri, mimeType: "image/jpeg" }]}
      startIndex={0}
      startTab="crop"
      lockRatio={COVER_RATIO}
      onClose={() => setUri(null)}
      onDone={(results: StudioResult[]) => {
        setUri(null);
        // No result: the picture already had the cover's shape.
        onReady(results[0]?.uri ?? uri);
      }}
    />
  ) : null;

  return { pickCover, editor };
}
