import type { CropRatioId } from "./video-crop";

/** Crop shapes of the photo editor (components/Upload/PhotoStudio). */
export const PHOTO_CROP_RATIOS: { id: CropRatioId; label: string; value: number | null }[] = [
  { id: "original", label: "Original", value: null },
  { id: "free", label: "Free", value: null },
  { id: "4:5", label: "4:5", value: 4 / 5 },
  { id: "1:1", label: "1:1", value: 1 },
  { id: "9:16", label: "9:16", value: 9 / 16 },
  { id: "16:9", label: "16:9", value: 16 / 9 },
];

/** The width / height a crop is held to in a picture turned to `size`, or null when it is free. */
export function heldRatio(id: CropRatioId, size: { w: number; h: number }, lock?: number): number | null {
  if (lock) return lock;
  return id === "original" ? size.w / size.h : PHOTO_CROP_RATIOS.find((r) => r.id === id)?.value ?? null;
}

/** The biggest centred crop of `ratio` inside a picture of `size`, as shares of it. */
export function fitRatio(ratio: number | null, size: { w: number; h: number }) {
  if (!ratio) return { x: 0, y: 0, w: 1, h: 1 };
  let w = 1;
  let h = size.w / ratio / size.h;
  if (h > 1) {
    h = 1;
    w = (size.h * ratio) / size.w;
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
