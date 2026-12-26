/**
 * The badge after a person's name, on every screen: the blue tick of a paying
 * member or their animal badge, one height, standing on the name's line.
 * Same as riftn-web src/components/app/NameBadge.tsx.
 *
 * Put it straight after the name's <Text> in a centred row, or inside the
 * <Text> with `inline`. Nothing else may draw a badge beside a name
 * (__tests__/nameBadgeGuard.test.ts).
 */
import React, { useMemo } from "react";
import BadgeArtwork from "./BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import { getBadgeHoverOpticalStyle, getBadgeUrlFor, getInlineBadgeOpticalStyle, type BadgeLock } from "../../libs/misc";
import { getNameArtStyle, NAME_BADGE_GAP } from "../../libs/nameBadgeLayout";

interface NameBadgeProps {
  /** The person's wallet: whether they wear the blue tick is asked by wallet. */
  address?: string | null;
  /** Their animal badge, when the row has worked it out already (nothing when they hide it). */
  badge?: number | null;
  /** Or the account itself, to work it out here. */
  user?: { address?: string; username?: string; badgeBalance?: number; badgeLock?: BadgeLock | null; hideBadgeAndBalance?: boolean } | null;
  /** The name's font size. */
  size: number;
  /** The name's line height, so the badge never makes the row taller. */
  lineHeight?: number;
  /** Space between the name and the badge. */
  gap?: number;
  /** The `gap` the row itself already puts there. */
  rowGap?: number;
  /** Inside a run of text, where a view stands on the line by itself. */
  inline?: boolean;
}

export default function NameBadge({ address, badge, user, size, lineHeight = Math.round(size * 1.4), gap = size * NAME_BADGE_GAP, rowGap = 0, inline }: NameBadgeProps) {
  const source = badge ?? (user && !user.hideBadgeAndBalance ? getBadgeUrlFor(user) : undefined);
  const space = gap - rowGap;
  const badgeStyle = useMemo(() => {
    if (!source) return undefined;
    const style = inline ? getInlineBadgeOpticalStyle(source, size) : getBadgeHoverOpticalStyle(source, size, 0, lineHeight);
    return { ...style, marginLeft: style.marginLeft + space, flexShrink: 0 };
  }, [source, size, lineHeight, space, inline]);
  const tickStyle = useMemo(() => ({ ...getNameArtStyle(size, lineHeight), ...(inline ? INLINE : null), marginLeft: space }), [size, lineHeight, space, inline]);
  return (
    <PremiumMark address={address ?? user?.address} size={tickStyle.height} style={tickStyle}>
      {source ? <BadgeArtwork source={source} style={badgeStyle} contentFit="contain" /> : null}
    </PremiumMark>
  );
}

const INLINE = { marginTop: 0, marginBottom: 0, alignSelf: undefined, transform: undefined };
