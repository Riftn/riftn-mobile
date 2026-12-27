import type { QueryClient } from "@tanstack/react-query";

/** Mounted lists already receive the quiet refresh event. An absent profile
 * has no listener, so let its next visit revalidate the existing pages. */
export function markPublishedProfileStale(client: QueryClient, address?: string | null) {
  if (!address) return;
  const author = address.toLowerCase();
  void client.invalidateQueries({
    queryKey: ["infinite-feed", "profile-feed-all"],
    type: "inactive",
    predicate: ({ queryKey }) => typeof queryKey[2] === "string" && queryKey[2].toLowerCase() === author,
    refetchType: "none",
  });
}
