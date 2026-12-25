/**
 * AccountBadge: NameBadge for rows whose payload
 * carries only a handle or wallet address (governance proposals and their
 * discussion). Looks the account up once per name and draws nothing below
 * the first tier or when the holder hides their badge.
 */
import React from "react";
import NameBadge from "./NameBadge";
import { useBadgeAccount } from "../../hooks/useAccountBadge";

interface AccountBadgeProps {
  lookupId: string | null | undefined;
  /** Badge size, matched to the name's font size. */
  size: number;
  /** The name's line height, so the badge sits on its baseline. */
  lineHeight: number;
  /** The `gap` the row itself already puts before the badge. */
  rowGap?: number;
}

export default function AccountBadge({ lookupId, size, lineHeight, rowGap }: AccountBadgeProps) {
  const account = useBadgeAccount(lookupId);
  return account ? <NameBadge user={account} size={size} lineHeight={lineHeight} rowGap={rowGap} /> : null;
}
