import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import ImageCropPicker from "react-native-image-crop-picker";
import * as ImageManipulator from "expo-image-manipulator";

export type CropOptions = {
  width?: number; // omit for free crop
  height?: number; // omit for free crop
  forceJpg?: boolean;
  quality?: number; // 0..1
  circle?: boolean;
  free?: boolean; // enable free-style crop (no aspect lock)
  /**
   * Hand an animated GIF back as picked, uncropped. The cropper re-encodes to a
   * still JPEG, so a GIF avatar or banner lost its animation before upload; the
   * server sizes and crops it to the profile shape and keeps it moving.
   */
  keepGif?: boolean;
};

/** A local or remote image path that is a GIF, by its extension. */
export const isGifUri = (uri: string | null | undefined): boolean =>
  !!uri && /\.gif$/i.test(uri.split("?")[0]);

/**
 * Opens the photo library. On iPhone that is the phone's own picker, which shows
 * every photo; the crop picker only lists the ones Riftn was given one by one.
 */
const openLibrary = async (opts: Record<string, unknown>): Promise<any> => {
  if (Platform.OS !== "ios") return ImageCropPicker.openPicker({ cropping: false, ...opts } as any);
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: opts.mediaType === "any" ? ["images", "videos"] : ["images"],
    quality: 1,
    allowsEditing: false,
  });
  const asset = picked.canceled ? null : picked.assets?.[0];
  return asset ? { path: asset.uri, width: asset.width, height: asset.height, size: asset.fileSize, mime: asset.mimeType } : null;
};

export const openCroppedImagePicker = async (opts: CropOptions): Promise<string | null> => {
  const { width, height, forceJpg = true, quality = 0.9, circle = false, free = false } = opts;
  const pickerOpts: any = {
    cropping: true,
    cropperCircleOverlay: circle,
    mediaType: "photo",
    compressImageQuality: quality,
    forceJpg,
  };
  // If free crop, do not enforce width/height and enable freestyle if supported
  if (!free) {
    if (width) pickerOpts.width = width;
    if (height) pickerOpts.height = height;
  } else {
    pickerOpts.freeStyleCropEnabled = true;
  }
  if (opts.keepGif) {
    // Pick first, untouched (quality 1, no forceJpg, so a GIF keeps its bytes),
    // then crop only what is not a GIF.
    const raw: any = await openLibrary({
      mediaType: "photo",
      cropping: false,
      compressImageQuality: 1,
      forceJpg: false,
    } as any);
    const rawUri: string | undefined = raw?.path || raw?.sourceURL;
    if (!rawUri) return null;
    // The picker's copy keeps the .gif extension, which is what isGifUri()
    // downstream reads to keep it out of the JPEG re-encode.
    if (isGifUri(rawUri)) return rawUri;
    const { cropping: _c, mediaType: _m, ...cropOpts } = pickerOpts;
    const cropped: any = await ImageCropPicker.openCropper({ ...cropOpts, path: rawUri, mediaType: "photo" } as any);
    return cropped?.path ?? null;
  }
  if (Platform.OS === "ios") {
    const raw = await openLibrary({ mediaType: "photo" });
    if (!raw?.path) return null;
    const { cropping: _c, mediaType: _m, ...cropOpts } = pickerOpts;
    const cropped: any = await ImageCropPicker.openCropper({ ...cropOpts, path: raw.path, mediaType: "photo" } as any);
    return cropped?.path ?? null;
  }
  const img = await ImageCropPicker.openPicker(pickerOpts);
  const pickedUri = (img as any)?.path || (img as any)?.sourceURL;
  return pickedUri ?? null;
};

/**
 * Picks one photo as it is, with no crop step: chat photos are sent whole.
 * Only shrinks it (longest side `maxSide`) and re-encodes as JPEG.
 */
export const openImagePicker = async (opts: { quality?: number; maxSide?: number } = {}): Promise<string | null> => {
  const { quality = 0.85, maxSide = 2048 } = opts;
  if (Platform.OS === "ios") {
    const raw = await openLibrary({ mediaType: "photo" });
    if (!raw?.path) return null;
    const wide = Number(raw.width) >= Number(raw.height);
    const resize = Math.max(Number(raw.width) || 0, Number(raw.height) || 0) > maxSide ? [{ resize: wide ? { width: maxSide } : { height: maxSide } }] : [];
    return (await ImageManipulator.manipulateAsync(raw.path, resize, { compress: quality, format: ImageManipulator.SaveFormat.JPEG })).uri;
  }
  const img: any = await ImageCropPicker.openPicker({
    mediaType: "photo",
    cropping: false,
    forceJpg: true,
    compressImageQuality: quality,
    compressImageMaxWidth: maxSide,
    compressImageMaxHeight: maxSide,
  } as any);
  return img?.path || img?.sourceURL || null;
};

/**
 * Picks one photo for the photo editor: a GIF comes back untouched, anything
 * else as a JPEG (the editor cannot open HEIC) with its longest side at most
 * `maxSide`.
 */
export const openPhotoForEditor = async (maxSide = 3000): Promise<string | null> => {
  const raw: any = await openLibrary({
    mediaType: "photo",
    cropping: false,
    compressImageQuality: 1,
    forceJpg: false,
  } as any);
  const uri: string | undefined = raw?.path || raw?.sourceURL;
  if (!uri) return null;
  if (isGifUri(uri)) return uri;
  const width = Number(raw?.width) || 0;
  const height = Number(raw?.height) || 0;
  const resize = Math.max(width, height) > maxSide
    ? [{ resize: width >= height ? { width: maxSide } : { height: maxSide } }]
    : [];
  const jpeg = await ImageManipulator.manipulateAsync(uri, resize, { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG });
  return jpeg.uri;
};

/**
 * Side a profile picture is cropped and uploaded at. Big enough that opening
 * it full screen on a phone stays sharp; rows and headers load a small
 * resized copy from the CDN, so this costs nothing there.
 */
export const AVATAR_UPLOAD_SIDE = 1080;

export type ResizeOptions = {
  width: number;
  height: number;
  compress?: number; // 0..1
  format?: "jpeg" | "png" | "webp";
};

const saveFormat = (fmt: ResizeOptions["format"]) => {
  switch (fmt) {
    case "png":
      return ImageManipulator.SaveFormat.PNG;
    case "webp":
      return ImageManipulator.SaveFormat.WEBP;
    case "jpeg":
    default:
      return ImageManipulator.SaveFormat.JPEG;
  }
};

export const resizeAndCompress = async (
  uri: string,
  { width, height, compress = 0.85, format = "jpeg" }: ResizeOptions
): Promise<string> => {
  // A re-encode keeps only the first frame of a GIF; the server sizes it instead.
  if (isGifUri(uri)) return uri;
  const manip = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width, height } }],
    { compress, format: saveFormat(format) }
  );
  return manip.uri;
};

/** Longest side a post photo is uploaded at. Phone cameras shoot 4000px+. */
export const UPLOAD_IMAGE_MAX_SIDE = 2048;
const UPLOAD_IMAGE_QUALITY = 0.85;

type UploadableImage = {
  uri: string;
  width?: number;
  height?: number;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

const photoExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
};

/** Draft and queued uploads must describe the same file after preparation. */
export function postImageFile(asset: UploadableImage) {
  const name = getFileName(asset.uri.split("#")[0], "image");
  const hint = asset.mimeType?.trim().toLowerCase();
  const fromName = (value: string) => {
    const ext = value.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
    return Object.keys(photoExtensions).find(type => photoExtensions[type] === ext || (ext === "jpeg" && type === "image/jpeg"));
  };
  const mimeType = hint && Object.prototype.hasOwnProperty.call(photoExtensions, hint)
    ? hint
    : fromName(name) ?? fromName(asset.fileName ?? "") ?? "image/jpeg";
  const filename = fromName(name) === mimeType
    ? name
    : (name.replace(/\.[^.]+$/, "") || "image") + "." + photoExtensions[mimeType];
  return { uri: asset.uri, name: filename, mimeType };
}

/**
 * Shrink a picked photo to at most UPLOAD_IMAGE_MAX_SIDE on its long side and
 * re-encode at 0.85 before it is uploaded. GIFs pass through untouched (a
 * re-encode would drop the animation), PNG and WebP keep their format so
 * transparency survives, and anything that fails comes back as picked.
 */
export async function prepareImageForUpload<T extends UploadableImage>(asset: T): Promise<T> {
  const lowerName = (asset.fileName || asset.uri || "").toLowerCase().split("?")[0];
  const mime = (asset.mimeType || "").toLowerCase();
  if (mime === "image/gif" || lowerName.endsWith(".gif")) return asset;

  const w = asset.width ?? 0;
  const h = asset.height ?? 0;
  if (!w || !h) return asset;

  const scale = Math.min(1, UPLOAD_IMAGE_MAX_SIDE / Math.max(w, h));
  const keepFormat: "png" | "webp" | null =
    mime === "image/png" || lowerName.endsWith(".png") ? "png"
    : mime === "image/webp" || lowerName.endsWith(".webp") ? "webp"
    : null;
  // A lossless format already within bounds gains nothing from a re-encode.
  if (keepFormat && scale === 1) return asset;

  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  try {
    const uri = await resizeAndCompress(asset.uri, {
      width,
      height,
      compress: UPLOAD_IMAGE_QUALITY,
      format: keepFormat ?? "jpeg",
    });
    const ext = keepFormat ?? "jpg";
    const base = (asset.fileName || "image").replace(/\.[^.]+$/, "");
    return {
      ...asset,
      uri,
      width,
      height,
      mimeType: keepFormat ? `image/${keepFormat}` : "image/jpeg",
      fileName: `${base}.${ext}`,
      fileSize: undefined,
    } as T;
  } catch {
    return asset;
  }
}

export type PickedMedia = { uri: string; video: boolean; size: number };

/**
 * Pick a picture, GIF or video from the gallery. A still picture goes through
 * the cropper at `width`x`height`; a GIF and a video come back untouched (the
 * server sizes them and keeps them moving).
 */
export const openMediaPicker = async (opts: { width: number; height: number; quality?: number }): Promise<PickedMedia | null> => {
  const raw: any = await openLibrary({
    mediaType: "any",
    cropping: false,
    compressImageQuality: 1,
    forceJpg: false,
  } as any);
  const uri: string | undefined = raw?.path || raw?.sourceURL;
  if (!uri) return null;
  const size = Number(raw?.size) || 0;
  if (/^video\//i.test(String(raw?.mime || "")) || /\.(?:mp4|mov|m4v|webm|3gp|mkv)$/i.test(uri.split("?")[0])) {
    return { uri, video: true, size };
  }
  if (isGifUri(uri)) return { uri, video: false, size };
  const cropped: any = await ImageCropPicker.openCropper({
    path: uri,
    mediaType: "photo",
    width: opts.width,
    height: opts.height,
    compressImageQuality: opts.quality ?? 0.9,
    forceJpg: true,
  } as any);
  return cropped?.path ? { uri: cropped.path, video: false, size: Number(cropped?.size) || 0 } : null;
};

export type RNFile = { uri: string; name: string; type: string };

/** Map a prepared post photo to the native multipart fields used by the editor. */
export function postImagePart(image: UploadableImage): RNFile {
  // Keep picker metadata for formats outside the shared extension table.
  const type = image.mimeType?.trim().toLowerCase();
  if (type?.startsWith("image/") && !photoExtensions[type]) {
    return { uri: image.uri, name: image.fileName || getFileName(image.uri, "image"), type };
  }
  const { uri, name, mimeType } = postImageFile(image);
  return { uri, name, type: mimeType };
}

/** A picked video as a multipart file part, keeping its own extension and type. */
export const createRNVideoFile = (uri: string, namePrefix: string): RNFile => {
  const ext = (/\.([a-z0-9]{2,4})$/i.exec(uri.split("?")[0])?.[1] || "mp4").toLowerCase();
  return { uri, name: `${namePrefix}_${Date.now()}.${ext}`, type: guessMime(uri, "video/mp4") };
};

export const createRNImageFile = (
  uri: string,
  namePrefix: string,
  mime: string = "image/jpeg"
): RNFile => isGifUri(uri)
  ? { uri, name: `${namePrefix}_${Date.now()}.gif`, type: "image/gif" }
  : {
      uri,
      name: `${namePrefix}_${Date.now()}.jpg`,
      type: mime,
    };

export const getFileName = (uri: string, fallback: string): string => {
  try {
    const p = uri.split('?')[0];
    const name = p.substring(p.lastIndexOf('/') + 1) || fallback;
    return name;
  } catch {
    return fallback;
  }
};

export const guessMime = (uri: string, fallback: string): string => {
  const lower = (uri || '').toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.m4v')) return 'video/x-m4v';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return fallback;
};
