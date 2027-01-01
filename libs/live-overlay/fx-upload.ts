/**
 * Puts a creator's picture or sound where overlays may load it from. The twin
 * of the web's fx-upload: the bytes are judged before anything is sent, and
 * the file is named by us, inside the creator's own wallet folder.
 *
 * A phone cannot open a WebM with its see-through parts, so a clip is taken
 * only with the sheet of frames the server makes of it: that is what phones
 * show, and the making of it is also what checks the clip.
 */
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { createAudioPlayer } from "expo-audio";
import { base64ToBytes } from "../editor/storage";
import { storageWalletHeaders, uploadLocalFileToBucket } from "../storage-upload";
import { errorCode, isMissing, makeSheet } from "../../services/overlay-packs.service";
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

export interface Uploaded {
  url: string;
  /** Its frames side by side, for screens that cannot play the original. */
  sheet?: string;
}

const MOVES = new Set<string>(["gif", "webp", "webm"]);
const WHY: Record<string, UploadProblem> = { SHEET_TYPE: "type", SHEET_SIZE: "size", SHEET_DIMENSIONS: "dimensions", SHEET_LENGTH: "length", SHEET_HEAVY: "frames", SHEET_DAMAGED: "damaged", SHEET_STILL: "damaged" };

async function pick(want: "picture" | "sound"): Promise<Uploaded | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: want === "sound" ? "audio/*" : ["image/png", "image/webp", "image/gif", "video/webm"],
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
  if (isSound(facts.kind) !== (want === "sound")) throw new OverlayUploadError("kind");
  if (want === "sound" && (await soundSeconds(uri)) > MEDIA_LIMITS.soundSeconds + 0.25) throw new OverlayUploadError("length");

  const { "x-wallet-address": wallet } = await storageWalletHeaders();
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
  const clip = facts.kind === "webm";
  const laidOut = MOVES.has(facts.kind) && (facts.frames ?? 2) > 1
    ? makeSheet({ uri, name: `overlay.${facts.kind}`, type: facts.mime }).catch((err) => {
        // A GIF or WebP plays here as it is. A clip does not, so without its sheet it is not taken.
        if (clip) throw new OverlayUploadError(WHY[errorCode(err)] ?? (isMissing(err) ? "type" : "failed"));
        return undefined;
      })
    : undefined;
  // A clip is checked before it is kept; anything else goes up meanwhile.
  if (clip && !(await laidOut)) throw new OverlayUploadError("failed");
  const url = await uploadLocalFileToBucket({
    bucket: want === "sound" ? "soundboard-sounds" : clip ? "feature-media" : "community-media",
    path: `${wallet}/overlay/${id}.${facts.kind}`,
    uri,
    // The type is the one the bytes have, not the one the file claimed.
    contentType: facts.mime,
  });
  if (!isCreatorMedia(url)) throw new OverlayUploadError("failed");
  const sheet = await laidOut;
  return { url, ...(sheet && { sheet }) };
}

export const pickOverlayPicture = () => pick("picture");
export const pickOverlaySound = () => pick("sound");
