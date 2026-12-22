export interface LiveSeed {
  creator: Record<string, unknown> | null;
  title: string;
  tips: number;
}

/**
 * What the tapped post already knows about a live, for its header to open on
 * while the stream itself loads. No creator unless the post names one: an
 * address alone would show as a stranger and then change.
 */
export function liveSeed(nft: any): LiveSeed {
  const user = nft?.minterUser;
  const username = user?.username || nft?.minterUsername || nft?.mintername || undefined;
  const displayName = user?.displayName || nft?.minterDisplayName || undefined;
  const address = user?.address || user?.walletAddress || nft?.minter || undefined;
  const creator = username || displayName
    ? {
        ...(user ?? {}),
        address, username, displayName,
        avatarImageUrl: user?.avatarImageUrl || nft?.minterAvatarUrl || undefined,
      }
    : null;
  const tips = Number(nft?.stream?.totalTips ?? nft?.totalTips);
  return {
    creator,
    title: String(nft?.stream?.title || nft?.title || nft?.name || "").trim(),
    tips: Number.isFinite(tips) && tips > 0 ? tips : 0,
  };
}

/**
 * Whether what was tapped is over and will play as a replay. Only when the tap
 * says so itself: a live that has not loaded yet must not open as "ended".
 */
export function opensAsReplay(params: { isLive?: unknown; nft?: any }): boolean {
  if (params.isLive !== false) return false;
  const info = params.nft?.streamInfo;
  return !(info?.isLockContent || info?.isPayPerView);
}
