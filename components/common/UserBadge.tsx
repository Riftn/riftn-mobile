/**
 * UserBadge: the staking badge beside a name, for rows whose payload already
 * carries the holder's balance and locked tier (follower lists). Draws nothing
 * below the first tier or when the holder hides their badge.
 * Rows that only know a handle or wallet use AccountBadge instead.
 */
import React from "react";
import BadgeArtwork from "./BadgeArtwork";
import { getBadgeHoverOpticalStyle, getBadgeUrlFor, type BadgeLock } from "../../libs/misc";

interface UserBadgeProps {
  user: {
    username?: string;
    badgeBalance?: number;
    badgeLock?: BadgeLock | null;
    hideBadgeAndBalance?: boolean;
  };
  /** The name's font size. */
  size: number;
  /** The name's line height, so the badge sits on its baseline. */
  lineHeight: number;
}

export default function UserBadge({ user, size, lineHeight }: UserBadgeProps) {
  const source = user.hideBadgeAndBalance ? undefined : getBadgeUrlFor(user);
  if (!source) return null;
  return (
    <BadgeArtwork
      source={source}
      style={[getBadgeHoverOpticalStyle(source, size, 0, lineHeight), { marginLeft: 2, flexShrink: 0 }]}
      contentFit="contain"
    />
  );
}
