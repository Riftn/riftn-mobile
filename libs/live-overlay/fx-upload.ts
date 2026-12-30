/**
 * Puts a creator's picture or sound where overlays may load it from. The twin
 * of the web's fx-upload: the bytes are judged before anything is sent, and
 * the file is named by us, inside the creator's own wallet folder.
 *
 * Clips are chosen on the web only: a phone can neither show their
 * see-through parts nor check one before it goes out.
 */
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { createAudioPlayer } from "expo-audio";
import { base64ToBytes } from "../editor/storage";
import { storageWalletHeaders, uploadLocalFileToBucket } from "../storage-upload";
import { isCreatorMedia } from "./fx/config";
import { MEDIA_LIMITS, inspectMedia, isSound, type MediaProblem } from "./fx/media";

export type UploadProblem = MediaProblem | "length" | "kind" | "failed";
export class OverlayUploadError extends Error {
  constructor(readonly problem: UploadProblem) {
    super(problem);
  }
}

/** How long a sound runs. Rejects one this phone cannot open. */
function soundSeconds(uri: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const player = createAudioPlayer({ uri });
    const done = (fn: () => void) => {
      clearTimeout(timer);
      sub.remove();
      player.release();
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new OverlayUploadError("damaged"))), 10_000);
    const sub = player.addListener("playbackStatusUpdate", (status) => {
      if (status.isLoaded && status.duration > 0) done(() => resolve(status.duration));
    });
  });
}

async function pick(want: "picture" | "sound"): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: want === "sound" ? "audio/*" : ["image/png", "image/webp", "image/gif"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets?.[0]) return null;
  const { uri } = picked.assets[0];
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) throw new OverlayUploadError("damaged");
  // Refused by size before a huge file is read into memory.
  if (info.size > MEDIA_LIMITS.image) throw new OverlayUploadError("size");
  const facts = inspectMedia(base64ToBytes(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 })));
  if (typeof facts === "string") throw new OverlayUploadError(facts);
  if (facts.kind === "webm" || isSound(facts.kind) !== (want === "sound")) throw new OverlayUploadError("kind");
  if (want === "sound" && (await soundSeconds(uri)) > MEDIA_LIMITS.soundSeconds + 0.25) throw new OverlayUploadError("length");

  const { "x-wallet-address": wallet } = await storageWalletHeaders();
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
  const url = await uploadLocalFileToBucket({
    bucket: want === "sound" ? "soundboard-sounds" : "community-media",
    path: `${wallet}/overlay/${id}.${facts.kind}`,
    uri,
    // The type is the one the bytes have, not the one the file claimed.
    contentType: facts.mime,
  });
  if (!isCreatorMedia(url)) throw new OverlayUploadError("failed");
  return url;
}

export const pickOverlayPicture = () => pick("picture");
export const pickOverlaySound = () => pick("sound");
