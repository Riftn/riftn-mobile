/**
 * People some list has already read. Whoever is tapped there has their face
 * and name on the profile page from its first frame, while the account itself
 * is still on its way (hooks/useUserProfileData).
 */
export type KnownPerson = Record<string, any>;

const LIMIT = 800;
const people = new Map<string, KnownPerson>();

const keyOf = (who: unknown) => (typeof who === "string" ? who.replace(/^@/, "").trim().toLowerCase() : "");

/** Accounts as the server sends them: an address, a username, a picture. */
export function rememberPeople(rows: readonly (KnownPerson | null | undefined)[] | null | undefined): void {
  // Last row first: a board longer than the limit pushed its own top rows out,
  // the ones people tap.
  for (const row of [...(rows ?? [])].reverse()) {
    if (!row) continue;
    const username = keyOf(row.username);
    // A row without a name or a picture would only hide a better one.
    if (!username && !row.displayName) continue;
    for (const key of [keyOf(row.address ?? row.account), username]) {
      if (!key) continue;
      people.delete(key);
      people.set(key, row);
    }
  }
  while (people.size > LIMIT) {
    const oldest = people.keys().next().value;
    if (oldest === undefined) break;
    people.delete(oldest);
  }
}

/** A post's author, as the post carries them. A list that knows more wins. */
export function rememberAuthor(post: Record<string, any> | null | undefined): void {
  const username = post?.minterUsername || post?.mintername;
  if (!post?.minter || knownPerson(post.minter)) return;
  rememberPeople([{ address: post.minter, username, displayName: post.minterDisplayName, avatarImageUrl: post.minterAvatarUrl }]);
}

export const knownPerson = (who: string | null | undefined): KnownPerson | null => people.get(keyOf(who)) ?? null;
