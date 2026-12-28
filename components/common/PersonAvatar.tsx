import React from "react";
import { Platform, TouchableOpacity } from "react-native";
import Avatar from "./Avatar";
import { useMaybeUserProfileSheet } from "../../context/UserProfileSheetContext";
import { holdPerson } from "../../libs/item-menu";

/** iPhone: a profile can only come up once the sheet over the page has gone. */
const AFTER_SHEET_MS = Platform.OS === "ios" ? 420 : 0;

export interface AvatarPerson {
  address?: string | null;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
}

/**
 * Someone's picture that opens their profile (Requests ac79242b). Hold it for
 * the person's menu. With nobody to open it is a plain picture.
 *
 * Not for rows where a tap on the whole row already means something else, such
 * as picking that person.
 */
export default function PersonAvatar({ person, onLeave, className, ...props }: Omit<React.ComponentProps<typeof Avatar>, "onPress" | "onLongPress"> & {
  person: AvatarPerson | null | undefined;
  /** Inside a sheet: closes it, so the profile isn't left underneath. */
  onLeave?: () => void;
}) {
  const sheet = useMaybeUserProfileSheet();
  const id = person?.username?.trim().replace(/^@+/, "") || person?.address?.trim();
  if (!id || !sheet) return <Avatar {...props} className={className} />;
  const open = () => {
    if (!onLeave) { sheet.showUserProfile(id); return; }
    onLeave();
    setTimeout(() => sheet.showUserProfile(id), AFTER_SHEET_MS);
  };
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={open}
      onLongPress={onLeave ? undefined : () => holdPerson(person, open)}
      delayLongPress={450}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={props.name || id}
      className={className}
    >
      <Avatar {...props} />
    </TouchableOpacity>
  );
}
