import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { getMyPremium } from "../services/premium.service";
import { pickWithVideoExport } from "./video-pick-export";

// This only chooses the picker representation. The upload contains no plan claim.
export async function pickPostVideo<T>(launch: (extra: Partial<ImagePicker.ImagePickerOptions>) => Promise<T>): Promise<T> {
  const premium = await getMyPremium().catch(() => null);
  if (!premium?.plan) return pickWithVideoExport(launch);
  return launch(Platform.OS === "ios" ? {
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    quality: 1,
  } : {});
}
