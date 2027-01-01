import type { FollowGroup } from "./follow-groups";

/** A post for saved lists: which lists, and who on them is left out. Same as web's lib/post-lists. */
export interface ListAudience {
  /** Ids of the picked lists. */
  lists: string[];
  /** Left out, with a name to show before their row has loaded. */
  except: { address: string; name: string }[];
}

export const NO_LISTS: ListAudience = { lists: [], except: [] };

/** Never carry over recipients or drop a draft's exclusions when its saved data is incomplete. */
export function draftListAudience(draft?: { visibility?: string; listAudience?: ListAudience }): ListAudience {
  const audience = draft?.listAudience;
  if (draft?.visibility !== "lists" || !audience) return NO_LISTS;
  if (!Array.isArray(audience.lists) || !audience.lists.every((id) => typeof id === "string" && id.length > 0)) return NO_LISTS;
  if (!Array.isArray(audience.except) || !audience.except.every((person) =>
    typeof person?.address === "string" && /^\S+$/.test(person.address) && typeof person.name === "string"
  )) return NO_LISTS;
  return { ...audience, except: audience.except.map((person) => ({ ...person, address: person.address.toLowerCase() })) };
}

/** Restore chat recipients only from an active subscriber selection. */
export function draftShareGroups(saved: { subscribersEnabled: boolean; shareGroups?: string[] }): string[] | undefined {
  const groups = saved.shareGroups;
  return saved.subscribersEnabled === true && Array.isArray(groups)
    && groups.every((id) => typeof id === "string" && id.trim().length > 0) ? groups : undefined;
}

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
