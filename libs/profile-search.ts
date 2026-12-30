interface ProfilePost {
  minter?: string;
  minterUser?: { address?: string };
  isRepost?: boolean;
  repostedAt?: string;
}

// isReposted records a viewer action on an original. Only a repost row
// or a post without a matching author should disappear from profile search.
export function profileSearchRows<T extends ProfilePost>(rows: T[], address: string): T[] {
  const author = address.toLowerCase();
  return rows.filter(row => !row.isRepost && !row.repostedAt &&
    (row.minter || row.minterUser?.address)?.toLowerCase() === author);
}
