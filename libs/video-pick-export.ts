import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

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
 * Android ignores the option. If an export ever fails, later picks this
 * session go back to sending the original.
 */
const H264_1080 = (ImagePicker.VideoExportPreset?.H264_1920x1080 ?? 7) as ImagePicker.VideoExportPreset;

let exportFailed = false;

export function videoPickOptions(): Partial<ImagePicker.ImagePickerOptions> {
  if (Platform.OS !== "ios" || exportFailed) return {};
  return { videoExportPreset: H264_1080 };
}

/** Run a picker call with the export; on a failed export remember it and rethrow. */
export async function pickWithVideoExport<T>(launch: (extra: Partial<ImagePicker.ImagePickerOptions>) => Promise<T>): Promise<T> {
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
}
