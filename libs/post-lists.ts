import type { FollowGroup } from "./follow-groups";

/** A post for saved lists: which lists, and who on them is left out. Same as web's lib/post-lists. */
export interface ListAudience {
  /** Ids of the picked lists. */
  lists: string[];
  /** Left out, with a name to show before their row has loaded. */
  except: { address: string; name: string }[];
}

export const NO_LISTS: ListAudience = { lists: [], except: [] };

/** Who gets the post: everyone on the lists once, minus those left out and yourself. */
export function listReach(audience: ListAudience, groups: FollowGroup[], self?: string | null): string[] {
  const out = new Set(audience.except.map((p) => p.address.toLowerCase()));
  out.add((self || "").toLowerCase());
  const people = new Set(groups.filter((g) => audience.lists.includes(g.id)).flatMap((g) => g.members));
  return [...people].filter((address) => !out.has(address));
}

export function toggleList(audience: ListAudience, id: string): ListAudience {
  const lists = audience.lists.includes(id) ? audience.lists.filter((l) => l !== id) : [...audience.lists, id];
  return { ...audience, lists };
}
