import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import ImageCropPicker from "react-native-image-crop-picker";
import type { StudioResult } from "../Upload/PhotoStudio";
import { AD_SHAPES, type AdShapeId } from "../../libs/adShapes";
import type { AdArt } from "../../libs/adsManager";
import { isGifUri, prepareImageForUpload } from "../../libs/assets.util";
import { runWithPermissions } from "../../libs/permissions.util";
import { optionalSkia } from "../../libs/skia";
import { fileExtension, localFileSize, uploadLocalFileToBucket } from "../../libs/storage-upload";
import { toastError } from "../../libs/toast";
import { captureVideoCoverFrame, withVideoFrameSize } from "../../libs/videoCover";

const MAX_BYTES = 100 * 1024 * 1024;
const VIDEOS = ["mp4", "mov", "webm"];

/** Skia, so older installs keep the phone's own cropper. */
const PhotoStudio = optionalSkia(
  () => require("../Upload/PhotoStudio").default as typeof import("../Upload/PhotoStudio").default,
);

interface Local { uri: string; width?: number; height?: number; mimeType?: string | null; fileName?: string | null }

// The ad-media bucket is private: its public links answer 404 and the ad is blank.
const upload = (uri: string, type: string) => uploadLocalFileToBucket({
  bucket: "store-media", path: `ads/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${type}`, uri,
});

async function uploadPicture(asset: Local): Promise<AdArt> {
  const ready = await prepareImageForUpload(asset);
  const type = fileExtension(ready, "jpg");
  return {
    kind: "image", media_url: await upload(ready.uri, type), thumbnail_url: null,
    width: ready.width || null, height: ready.height || null, duration_seconds: null,
  };
}

/**
 * Pick the picture or video of an ad and put it where ads load from. A picture
 * keeps its original, so it can be cropped to a shape again and again.
 */
export function useAdPicture(onReady: (art: AdArt) => void) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [original, setOriginal] = useState<Local | null>(null);
  const [shape, setShape] = useState<AdShapeId | null>(null);

  const working = async (work: () => Promise<void>) => {
    setUploading(true);
    try { await work(); } catch (error) { toastError(error, t("ads.loadFailed")); } finally { setUploading(false); }
  };

  const uploadVideo = async (asset: ImagePicker.ImagePickerAsset): Promise<AdArt> => {
    const type = fileExtension(asset, "mp4");
    if (!VIDEOS.includes(type)) throw new Error(t("ads.videoUnreadable"));
    if ((asset.fileSize ?? (await localFileSize(asset.uri)) ?? 0) > MAX_BYTES) throw new Error(t("ads.fileTooBig"));
    const cover = await captureVideoCoverFrame(asset.uri);
    const { width, height } = withVideoFrameSize(asset, cover);
    const [media_url, thumbnail_url] = await Promise.all([upload(asset.uri, type), upload(cover.uri, "jpg")]);
    return { kind: "video", media_url, thumbnail_url, width, height, duration_seconds: asset.duration ? asset.duration / 1000 : null };
  };

  const pick = () => runWithPermissions(["photos"], async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 1 });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset?.uri) return;
    await working(async () => {
      const video = asset.type === "video";
      onReady(video ? await uploadVideo(asset) : await uploadPicture(asset));
      setOriginal(video || asset.mimeType === "image/gif" || isGifUri(asset.uri) ? null : asset);
    });
  });

  /** Bring down a picture that is already online, so it can be cropped too. */
  const adopt = async (url: string | null) => {
    setOriginal(null);
    if (!url || !FileSystem.cacheDirectory) return;
    const file = await FileSystem.downloadAsync(url, `${FileSystem.cacheDirectory}ad-${Date.now()}.jpg`).catch(() => null);
    const type = Object.entries(file?.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1];
    if (file?.status === 200 && type?.startsWith("image/") && !type.includes("gif")) setOriginal({ uri: file.uri, mimeType: type });
  };

  const cropTo = (next: AdShapeId) => {
    if (!original) return;
    if (PhotoStudio) { setShape(next); return; }
    const [w, h] = AD_SHAPES.find(({ id }) => id === next)!.size.split(" x ").map(Number);
    void ImageCropPicker.openCropper({ path: original.uri, mediaType: "photo", width: w, height: h, compressImageQuality: 0.9, forceJpg: true })
      .then((cut) => working(async () => onReady(await uploadPicture({ uri: cut.path, width: cut.width, height: cut.height, mimeType: "image/jpeg" }))))
      .catch(() => undefined);
  };

  const editor = PhotoStudio && shape && original ? (
    <PhotoStudio
      photos={[{ baseUri: original.uri, mimeType: original.mimeType ?? "image/jpeg" }]}
      startIndex={0}
      startTab="crop"
      lockRatio={AD_SHAPES.find(({ id }) => id === shape)!.ratio}
      onClose={() => setShape(null)}
      onDone={([cut]: StudioResult[]) => {
        setShape(null);
        // No result: the picture already had this shape, so the whole of it goes back in.
        void working(async () => onReady(await uploadPicture(cut ?? original)));
      }}
    />
  ) : null;

  return { pick, uploading, adopt, editor, cropTo: original ? cropTo : undefined };
}
