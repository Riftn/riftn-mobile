/**
 * Hold the profile picture or the banner: a glass sheet with Change, Paste,
 * Copy and Delete for the owner, Copy for everyone else. Mirrors the web
 * right-click / hold menu (dehubweb useProfileImageMenu).
 *
 * Paste reads an image off the clipboard and sends it through the same
 * cropper as a picked photo, so it lands in the profile's shape.
 */
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import ImageCropPicker from "react-native-image-crop-picker";
import HoldSheet, { type HoldLayout, type HoldTile } from "../ui/HoldSheet";
import { AVATAR_UPLOAD_SIDE } from "../../libs/assets.util";
import { Buffer } from "buffer";
import { randomUUID } from "expo-crypto";
import { avatarFormat } from "./avatar-format";
import { copyImage } from "../../libs/assistantMedia";
import { toastError, toastInfo } from "../../libs/toast";

export type ProfileImageKind = "avatar" | "cover";

/** Crop box per picture, the same the photo picker uses. */
export const PROFILE_IMAGE_CROP: Record<ProfileImageKind, { width: number; height: number }> = {
  avatar: { width: AVATAR_UPLOAD_SIDE, height: AVATAR_UPLOAD_SIDE },
  cover: { width: 1800, height: 600 },
};

const isCancel = (e: unknown) => {
  const code = (e as { code?: string })?.code;
  const msg = String((e as { message?: string })?.message || "");
  return code === "E_PICKER_CANCELLED" || /cancel/i.test(msg);
};

/**
 * The clipboard's image, cropped to the picture's shape, as a local file.
 * Null when there is no image (a toast says so) or the crop was cancelled.
 */
export async function pasteProfileImage(kind: ProfileImageKind, noImageText: string): Promise<string | null> {
  let has = false;
  try {
    has = await Clipboard.hasImageAsync();
  } catch {
    has = false;
  }
  if (!has) {
    toastInfo(noImageText);
    return null;
  }
  const image = await Clipboard.getImageAsync({ format: "jpeg", jpegQuality: 0.95 });
  const data = image?.data || "";
  const base64 = data.includes(",") ? data.slice(data.indexOf(",") + 1) : data;
  if (!base64) {
    toastInfo(noImageText);
    return null;
  }
  const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? "";
  const path = `${dir}pasted_${kind}_${Date.now()}.jpg`;
  await FileSystem.writeAsStringAsync(path, base64, { encoding: FileSystem.EncodingType.Base64 });
  try {
    const cropped: any = await ImageCropPicker.openCropper({
      path,
      ...PROFILE_IMAGE_CROP[kind],
      cropping: true,
      cropperCircleOverlay: false,
      compressImageQuality: 0.9,
      forceJpg: true,
      mediaType: "photo",
    } as any);
    return cropped?.path ?? null;
  } catch (e) {
    if (isCancel(e)) return null;
    throw e;
  }
}

export interface ProfileImageMenuTarget {
  kind: ProfileImageKind;
  layout: HoldLayout | null;
  /** A tap on a face with a live Moment: only "View Moment" and "View photo". */
  choose?: boolean;
}

/** Measure the held picture so the sheet can dim around it, then open. */
export function useProfileImageMenu(avatarRadius?: number) {
  const [target, setTarget] = useState<ProfileImageMenuTarget | null>(null);
  const avatarRef = useRef<View>(null);
  const coverRef = useRef<View>(null);
  const open = useCallback((kind: ProfileImageKind, choose?: boolean) => {
    const node = kind === "avatar" ? avatarRef.current : coverRef.current;
    if (!node?.measureInWindow) {
      setTarget({ kind, layout: null, choose });
      return;
    }
    node.measureInWindow((x, y, width, height) => {
      setTarget({ kind, layout: Number.isFinite(y) && height > 0 ? { x, y, width, height, ...(kind === "avatar" ? { radius: avatarRadius ?? width / 2 } : null) } : null, choose });
    });
  }, [avatarRadius]);
  const close = useCallback(() => setTarget(null), []);
  return { target, open, close, avatarRef, coverRef };
}

interface ProfileImageMenuProps {
  target: ProfileImageMenuTarget | null;
  onClose: () => void;
  /** The profile owner: Change, Paste, Delete. */
  canEdit: boolean;
  owner?: string;
  /** Full-size picture to copy; undefined hides Copy. */
  imageUrl: (kind: ProfileImageKind) => string | undefined;
  /** A real uploaded picture (not the default art): Delete shows only then. */
  hasImage: (kind: ProfileImageKind) => boolean;
  onChange?: (kind: ProfileImageKind) => void;
  /** A pasted image, already cropped. */
  onPasted?: (kind: ProfileImageKind, uri: string) => void;
  onRemove?: (kind: ProfileImageKind) => void;
  /** Shown first when a tap on the picture does something else (plays their Moment). */
  onView?: (kind: ProfileImageKind) => void;
  /** Plays their Moment; offered first when the tap asks Moment or photo. */
  onMoment?: () => void;
}

export default function ProfileImageMenu({ target, onClose, canEdit, owner, imageUrl, hasImage, onChange, onPasted, onRemove, onView, onMoment }: ProfileImageMenuProps) {
  const { t } = useTranslation();
  const kind = target?.kind ?? "avatar";
  const url = target ? imageUrl(kind) : undefined;

  const paste = useCallback(async () => {
    onClose();
    try {
      const uri = await pasteProfileImage(kind, t("feed.noImagesFound"));
      if (uri) onPasted?.(kind, uri);
    } catch (e) {
      toastError(e, t("converter.errorClipboard"));
    }
  }, [kind, onClose, onPasted, t]);

  // Closing the menu clears target. Track the owner and picture separately
  // while the native cropper and Save prompt are open.
  const avatar = canEdit && owner && onPasted && hasImage("avatar") ? imageUrl("avatar") : undefined;
  const session = useRef(0);
  const busy = useRef(false);
  useLayoutEffect(() => () => { session.current++; }, [owner, avatar]);

  async function reposition() {
    if (!avatar || busy.current || !FileSystem.cacheDirectory) return;
    const id = session.current;
    busy.current = true;
    onClose();
    // Give the native editor a private working copy, even for a cached avatar.
    // Only this path belongs to us. Never unlink a URI supplied by the picker.
    const path = `${FileSystem.cacheDirectory}avatar-edit-${randomUUID()}.jpg`;
    try {
      if (avatar.startsWith("https://")) {
        const { status } = await FileSystem.downloadAsync(avatar, path);
        if (status < 200 || status >= 300) throw new Error(t("settings.avatarUpdateFailed"));
      } else {
        await FileSystem.copyAsync({ from: avatar, to: path });
      }
      const data = await FileSystem.readAsStringAsync(path, {
        encoding: FileSystem.EncodingType.Base64, position: 0, length: 65536,
      });
      if (session.current !== id) return;
      if (!avatarFormat(Buffer.from(data, "base64"))) {
        toastInfo(t("profileImage.cropFailed", { defaultValue: "This picture could not be edited." }));
        return;
      }
      const result = await ImageCropPicker.openCropper({
        path, ...PROFILE_IMAGE_CROP.avatar, mediaType: "photo",
        cropperCircleOverlay: false, compressImageQuality: 0.9, forceJpg: true,
      });
      if (session.current !== id || !result.path || result.path === path || result.path === avatar) return;
      Alert.alert(t("profileImage.saveCrop", { defaultValue: "Save this profile picture?" }), undefined, [
        { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
        { text: t("common.save", { defaultValue: "Save" }), onPress: () => {
          if (session.current === id) onPasted?.("avatar", result.path);
        } },
      ]);
    } catch (e) {
      if (!isCancel(e) && session.current === id) toastError(e, t("settings.avatarUpdateFailed"));
    } finally {
      busy.current = false;
      void FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
    }
  }

  const tiles: HoldTile[] = [];
  if (target?.choose) {
    // Profile tap on a face with a live Moment (owner 12-21, Requests 93920953):
    // ask, instead of jumping straight into the Moment.
    if (onMoment) tiles.push({ key: "moment", icon: "Play", label: t("profileImage.viewMoment", { defaultValue: "View story" }), prime: true, onPress: () => { onClose(); onMoment(); } });
    if (onView && url) tiles.push({ key: "view", icon: "Image", label: t("profileImage.view", { defaultValue: "View photo" }), onPress: () => { onClose(); onView(kind); } });
    return (
      <HoldSheet visible={tiles.length > 0} layout={target.layout ?? null} onClose={onClose} reactions={null} tiles={tiles} />
    );
  }
  if (onView && url) {
    tiles.push({ key: "view", icon: "Image", label: t("profileImage.view", { defaultValue: "View photo" }), prime: !canEdit, onPress: () => { onClose(); onView(kind); } });
  }
  if (canEdit && onChange) {
    tiles.push({ key: "change", icon: "ImagePlus", label: t("profileImage.change"), prime: true, onPress: () => { onClose(); onChange(kind); } });
  }
  if (kind === "avatar" && avatar && FileSystem.cacheDirectory && !/\.(gif|apng|svg|avif|heic)(?:[?#]|$)/i.test(avatar) &&
    (avatar.startsWith("https://") || avatar.startsWith(FileSystem.cacheDirectory))) {
    tiles.push({ key: "reposition", icon: "Crop", label: t("profileImage.reposition", { defaultValue: "Reposition" }), onPress: () => { void reposition(); } });
  }
  if (canEdit && onPasted) {
    tiles.push({ key: "paste", icon: "ClipboardPaste", label: t("common.paste"), onPress: () => { void paste(); } });
  }
  if (url) {
    tiles.push({ key: "copy", icon: "Copy", label: t("common.copy"), onPress: () => { onClose(); void copyImage(url); } });
  }
  if (canEdit && onRemove && target && hasImage(kind)) {
    tiles.push({ key: "delete", icon: "Trash2", label: t("common.delete"), destructive: true, onPress: () => { onClose(); onRemove(kind); } });
  }

  return (
    <HoldSheet
      visible={!!target && tiles.length > 0}
      layout={target?.layout ?? null}
      onClose={onClose}
      reactions={null}
      tiles={tiles}
    />
  );
}
