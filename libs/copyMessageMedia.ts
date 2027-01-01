/**
 * "Copy media" on a held chat message.
 *
 * A photo goes on the clipboard as the picture itself, so it pastes into
 * another chat or app. A GIF would freeze on its first frame as a picture, so
 * it copies its address, which every chat box here turns back into the moving
 * GIF (libs/pasted-gif). A video can't sit on a clipboard, so its link is copied.
 */
import * as Clipboard from "expo-clipboard";
import { copiedDmVideoUrl } from "./media-origin";
import { copyImage } from "./assistantMedia";
import { rememberCopiedGif } from "./pasted-gif";
import { toastError, toastSuccess } from "./toast";
import { translateCopy as _translateCopy } from "../i18n/copy";

export type CopyMediaKind = "image" | "gif" | "video";

export async function copyMessageMedia(url: string, kind: CopyMediaKind): Promise<void> {
  if (kind === "image") {
    await copyImage(url);
    return;
  }
  try {
    await Clipboard.setStringAsync(kind === "video" ? copiedDmVideoUrl(url) : url);
    if (kind === "gif") rememberCopiedGif(url);
    toastSuccess(kind === "gif"
      ? _translateCopy("chatHold.gifCopied", { defaultValue: "GIF copied" })
      : _translateCopy("chatHold.videoLinkCopied", { defaultValue: "Link copied" }));
  } catch {
    toastError(_translateCopy("chatHold.copyFailed", { defaultValue: "Couldn't copy" }));
  }
}
