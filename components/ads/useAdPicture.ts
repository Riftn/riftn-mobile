import { useState } from "react";
import { useTranslation } from "react-i18next";
import * as ImagePicker from "expo-image-picker";
import { prepareImageForUpload } from "../../libs/assets.util";
import { runWithPermissions } from "../../libs/permissions.util";
import { uploadLocalFileToBucket } from "../../libs/storage-upload";
import { toastError } from "../../libs/toast";

/** Pick a photo and put it where ads load their pictures from. */
export function useAdPicture(onReady: (url: string) => void) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const pick = () => runWithPermissions(["photos"], async () => {
    const mediaTypes: any = (ImagePicker as any).MediaType ? [(ImagePicker as any).MediaType.image] : ImagePicker.MediaTypeOptions.Images;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes, quality: 0.85 });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset?.uri) return;
    setUploading(true);
    try {
      const ready = await prepareImageForUpload(asset);
      const type = ready.uri.toLowerCase().split("?")[0].match(/\.(png|webp|gif)$/)?.[1] ?? "jpg";
      const name = `ads/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${type}`;
      // The ad-media bucket is private: its public links answer 404 and the ad is blank.
      onReady(await uploadLocalFileToBucket({ bucket: "store-media", path: name, uri: ready.uri }));
    } catch (error) {
      toastError(error, t("ads.loadFailed"));
    } finally {
      setUploading(false);
    }
  });
  return { pick, uploading };
}
