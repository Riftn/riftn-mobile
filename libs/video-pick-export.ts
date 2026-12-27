import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { shrinkVideo, videoShrinkSupported } from "../modules/media-bridge";

/**
 * iPhone videos come out of the library as HEVC, often 4K, 60 fps and HDR.
 * Sent as they are, that is hundreds of MB to upload and a full re-encode on
 * the server, which decodes HEVC at about half real time: a minute-long clip
 * sat on "Transcoding" for most of a minute after posting, and HDR clips came
 * out washed out.
 *
 * Asking the picker for the 1080p H.264 export instead has the phone's own
 * video hardware convert it while the picker closes (a few seconds), the file
 * is a fraction of the size, HDR is turned into normal colour by iOS, and the
 * server copies it as it is in about a second. 1080p is the most the server
 * keeps anyway.
 *
 * Android ignores the option. There, store builds that have the native
 * shrink convert anything bigger than 1080p after the pick instead (see
 * shrinkAndroidAssets). If an export ever fails, later picks this session go
 * back to sending the original.
 */
const H264_1080 = (ImagePicker.VideoExportPreset?.H264_1920x1080 ?? 7) as ImagePicker.VideoExportPreset;

let exportFailed = false;

export function videoPickOptions(): Partial<ImagePicker.ImagePickerOptions> {
  if (Platform.OS !== "ios" || exportFailed) return {};
  return { videoExportPreset: H264_1080 };
}

/** Short side the server keeps; anything bigger is shrunk to this. */
const TARGET_SHORT_SIDE = 1080;
let shrinkFailed = false;

type PickedAsset = { uri: string; type?: string | null; width?: number; height?: number; mimeType?: string; fileName?: string | null; fileSize?: number };

/** Android: shrink picked videos above 1080p on the phone. Any failure keeps the original. */
export async function shrinkAndroidAssets<T>(result: T): Promise<T> {
  const assets = (result as { canceled?: boolean; assets?: PickedAsset[] | null })?.assets;
  if (shrinkFailed || !assets?.length || !videoShrinkSupported()) return result;
  const out: PickedAsset[] = [];
  for (const asset of assets) {
    const short = Math.min(asset.width || 0, asset.height || 0);
    if (asset.type !== "video" || short <= TARGET_SHORT_SIDE) {
      out.push(asset);
      continue;
    }
    try {
      const uri = await shrinkVideo(asset.uri, TARGET_SHORT_SIDE);
      const scale = TARGET_SHORT_SIDE / short;
      out.push({
        ...asset,
        uri,
        width: Math.round((asset.width || 0) * scale),
        height: Math.round((asset.height || 0) * scale),
        mimeType: "video/mp4",
        fileName: (asset.fileName || "video").replace(/\.[^.]+$/, "") + ".mp4",
        fileSize: undefined,
      });
    } catch (err) {
      shrinkFailed = true;
      console.warn("[video-pick] shrink failed, sending originals from now on:", err);
      out.push(asset);
    }
  }
  return { ...(result as object), assets: out } as T;
}

/** Run a picker call with the export; on a failed export remember it and rethrow. */
export async function pickWithVideoExport<T>(launch: (extra: Partial<ImagePicker.ImagePickerOptions>) => Promise<T>): Promise<T> {
  if (Platform.OS === "android") return shrinkAndroidAssets(await launch({}));
  const extra = videoPickOptions();
  try {
    return await launch(extra);
  } catch (err) {
    if (extra.videoExportPreset !== undefined) {
      exportFailed = true;
      console.warn("[video-pick] 1080p export failed, sending originals from now on:", err);
      // Same pick again without the export, so the creator still gets their video.
      return await launch({});
    }
    throw err;
  }
}

/** For tests. */
export function resetVideoExportForTests() {
  exportFailed = false;
  shrinkFailed = false;
}
