import { useCallback, useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQueries, useQuery, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { storage } from "../libs/storage";
import { growingPage, MOST_TILES } from "../libs/pageLead";
import { getFollowList, getNetworkCounts, type FollowListItem, type FollowListUser } from "../services/user.service";

/**
 * The people behind the Friends, Following, Followers and Lists tabs.
 *
 * Kept in the query cache per tab, sort, search and filter, so a tab seen
 * before is there at once and only asks again, quietly, when it is old.
 */

export type NetworkSort = "recent" | "oldest" | "joined" | "az" | "za";
export type PeopleTab = "friends" | "following" | "followers";

export interface PeopleView {
  tab: PeopleTab;
  sort: NetworkSort;
  search: string;
  filter?: "notFollowingBack" | "notFollowedBack" | "inactive";
}

type PersonPatch = Partial<Pick<FollowListUser, "isFollowing" | "followsYou" | "isPending">>;

interface PeoplePage {
  items: FollowListItem[];
  hasMore: boolean;
  totalCount: number;
}

interface ListMembers {
  /** Who was asked for: someone missing from `items` is no longer followed. */
  asked: string[];
  items: FollowListItem[];
}

const PAGE_LIMIT = 20;
const LIST_CHUNK = 100;
/** Shown as it is for this long; after that it is shown and checked behind. */
const FRESH_MS = 2 * 60_000;
const PEOPLE = "network-people";
const MEMBERS = "network-list-members";
const COUNTS = "network-counts";

const SORT_API = {
  recent: { sortBy: "createdAt", sortOrder: "desc" },
  oldest: { sortBy: "createdAt", sortOrder: "asc" },
  joined: { sortBy: "joined", sortOrder: "desc" },
  az: { sortBy: "displayName", sortOrder: "asc" },
  za: { sortBy: "displayName", sortOrder: "desc" },
} as const;

const lower = (value?: string | null) => (value || "").toLowerCase();

/** Private accounts asked this session. The list itself doesn't say so. */
const requested = new Set<string>();

/** Fill in what the server leaves implied on your own lists. */
function stamp(items: FollowListItem[], viewer: string, tab: PeopleTab | "lists" | null): FollowListItem[] {
  return items.filter((item) => item?.user?.address).map((item) => {
    const { user } = item;
    const isFollowing = user.isFollowing ?? (tab !== null && tab !== "followers");
    return {
      ...item,
      user: {
        ...user,
        isFollowing,
        followsYou: user.followsYou ?? (tab === "followers" || tab === "friends"),
        isPending: !isFollowing && requested.has(`${viewer}:${lower(user.address)}`),
      },
    };
  });
}

function peopleQuery(viewer: string | null | undefined, profile: string, view: PeopleView) {
  const me = lower(viewer);
  const own = !!me && me === lower(profile);
  return {
    queryKey: [PEOPLE, me, lower(profile), view.tab, view.sort, view.search, view.filter ?? "all"],
    queryFn: async ({ pageParam }: { pageParam: number }): Promise<PeoplePage> => {
      const asked = growingPage(pageParam, PAGE_LIMIT, MOST_TILES);
      const { result } = await getFollowList({
        address: profile,
        type: view.tab,
        filter: view.filter,
        page: asked.page + 1,
        limit: asked.limit,
        search: view.search || undefined,
        ...SORT_API[view.sort],
      });
      return {
        items: stamp(result?.items ?? [], me, own ? view.tab : null),
        hasMore: result?.pagination?.hasMore ?? false,
        totalCount: result?.pagination?.totalCount ?? 0,
      };
    },
    initialPageParam: 0,
    getNextPageParam: (last: PeoplePage, all: PeoplePage[]) => (last.hasMore ? all.length : undefined),
    staleTime: FRESH_MS,
    retry: false,
  };
}

/** One tab's people, page by page. */
export function useNetworkPeople(viewer: string | null | undefined, profile: string, view: PeopleView, enabled: boolean) {
  const query = useInfiniteQuery({ ...peopleQuery(viewer, profile, view), enabled });
  const { data, fetchNextPage, hasNextPage, isFetching } = query;
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (data?.pages ?? []).flatMap((page) => page.items).filter((item) => {
      const key = lower(item.user.address);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [data]);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetching) void fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);
  return {
    items,
    totalCount: data?.pages[0]?.totalCount ?? 0,
    isLoading: !data && !query.isLoadingError,
    failed: query.isLoadingError,
    refetch: query.refetch,
    hasMore: hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMore,
  };
}

/** Long lists meet the server's per-minute limit: a busy answer is waited out, not shown. */
const BUSY_WAITS_MS = [5_000, 10_000, 20_000, 30_000];

export async function waitOutBusy<T>(work: () => Promise<T>): Promise<T> {
  for (const wait of BUSY_WAITS_MS) {
    try {
      return await work();
    } catch (err) {
      const { status, isTimeout } = err as { status?: number; isTimeout?: boolean };
      if (!(status === 429 || (status ?? 0) >= 500 || isTimeout)) throw err;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return work();
}

/** Everyone behind a view, not only the pages scrolled to so far. */
export async function readWholeView(profile: string, view: PeopleView): Promise<string[]> {
  const found = new Set<string>();
  for (let page = 1; ; page += 1) {
    const { result } = await waitOutBusy(() => getFollowList({
      address: profile, type: view.tab, filter: view.filter, page, limit: 100, search: view.search || undefined, ...SORT_API[view.sort],
    }));
    const items = result?.items ?? [];
    items.forEach((item) => found.add(lower(item.user?.address)));
    found.delete("");
    if (!items.length || !result?.pagination?.hasMore) return [...found];
  }
}

/** Reads the first page of tabs nobody has opened yet, so the first look is instant too. */
export function warmNetworkPeople(client: QueryClient, viewer: string | null | undefined, profile: string, views: PeopleView[]) {
  views.forEach((view) => { void client.prefetchInfiniteQuery(peopleQuery(viewer, profile, view)); });
}

function membersQuery(viewer: string, listId: string, members: string[]) {
  return {
    // Not keyed by who is on the list: a new key would empty it on every change.
    queryKey: [MEMBERS, lower(viewer), listId],
    queryFn: async (): Promise<ListMembers> => {
      const items: FollowListItem[] = [];
      for (let i = 0; i < members.length; i += LIST_CHUNK) {
        const only = members.slice(i, i + LIST_CHUNK);
        const res = await getFollowList({ address: viewer, type: "following", page: 1, limit: only.length, only });
        items.push(...(res.result?.items ?? []));
      }
      return { asked: members, items: stamp(items, lower(viewer), "lists") };
    },
    staleTime: FRESH_MS,
    retry: false,
  };
}

const NO_ONE: string[] = [];

function coversAll(data: ListMembers | undefined, members: string[]): boolean {
  if (!data) return false;
  const asked = new Set(data.asked);
  return members.every((member) => asked.has(member));
}

/**
 * Everyone in one of your lists, loaded whole so search and sort cover all of
 * them. Taking someone off needs no request; adding someone asks behind the
 * rows already there.
 */
export function useListMembers(viewer: string, list: { id: string; members: string[] } | null) {
  const members = list?.members ?? NO_ONE;
  const on = members.length > 0;
  const query = useQuery({
    ...membersQuery(viewer, list?.id ?? "", members),
    enabled: on,
    staleTime: (q) => (coversAll(q.state.data as ListMembers | undefined, members) ? FRESH_MS : 0),
  });
  const { data, refetch } = query;
  // Someone new on the list you have open. A shorter wait alone asks nothing.
  const missing = on && !!data && !coversAll(data, members);
  useEffect(() => { if (missing) void refetch(); }, [missing, members, refetch]);
  const items = useMemo(() => {
    const inList = new Set(members);
    return (data?.items ?? []).filter((item) => inList.has(lower(item.user.address)));
  }, [data, members]);
  return {
    items,
    isLoading: on && !query.isLoadingError && (!data || (!items.length && query.isFetching && !coversAll(data, members))),
    failed: on && query.isLoadingError,
    refetch,
  };
}

/** The rows of several lists together, each person once. Someone you no longer follow has none. */
export function useListPeople(viewer: string, lists: { id: string; members: string[] }[]) {
  const queries = useQueries({
    queries: lists.map((list) => ({ ...membersQuery(viewer, list.id, list.members), enabled: !!viewer && list.members.length > 0 })),
  });
  const people = new Map<string, FollowListItem>();
  queries.forEach((query, i) => {
    const on = new Set(lists[i].members);
    query.data?.items.forEach((item) => {
      const address = lower(item.user.address);
      if (on.has(address)) people.set(address, item);
    });
  });
  people.delete(lower(viewer));
  return {
    items: [...people.values()],
    /** Every list has answered for everyone on it. */
    complete: queries.every((query, i) => !lists[i].members.length || coversAll(query.data, lists[i].members)),
    isLoading: queries.some((query) => query.isLoading),
    failed: queries.some((query) => query.isLoadingError),
    retry: () => queries.forEach((query) => { if (query.isLoadingError) void query.refetch(); }),
  };
}

export function warmListMembers(client: QueryClient, viewer: string, lists: { id: string; members: string[] }[]) {
  lists.forEach((list) => { void client.prefetchQuery(membersQuery(viewer, list.id, list.members)); });
}

/** The numbers over the tabs. */
export function useNetworkCounts(viewer: string | null | undefined, profile: string) {
  return useQuery({
    queryKey: [COUNTS, lower(viewer), lower(profile)],
    queryFn: () => getNetworkCounts(profile),
    staleTime: 30_000,
    retry: false,
  }).data ?? null;
}

/** After a follow, unfollow or removal: new numbers now, and each tab checks itself the next time it is opened. */
export function refreshNetwork(client: QueryClient, viewer: string | null | undefined) {
  void client.invalidateQueries({ queryKey: [COUNTS, lower(viewer)] });
  void client.invalidateQueries({ queryKey: [PEOPLE, lower(viewer)], refetchType: "none" });
  void client.invalidateQueries({ queryKey: [MEMBERS, lower(viewer)], refetchType: "none" });
}

type PeopleData = InfiniteData<PeoplePage, number>;

/** Every copy of the people loaded for this viewer. */
function* loadedPeople(client: QueryClient, viewer: string | null | undefined): Generator<FollowListItem> {
  for (const [, data] of client.getQueriesData<PeopleData>({ queryKey: [PEOPLE, lower(viewer)] })) {
    for (const page of data?.pages ?? []) yield* page.items;
  }
  for (const [, data] of client.getQueriesData<ListMembers>({ queryKey: [MEMBERS, lower(viewer)] })) {
    yield* data?.items ?? [];
  }
}

/** Where you and this person stand right now, whichever tab they were loaded in. */
export function findPerson(client: QueryClient, viewer: string | null | undefined, address: string): FollowListUser | undefined {
  const key = lower(address);
  for (const item of loadedPeople(client, viewer)) {
    if (lower(item.user.address) === key) return item.user;
  }
  return undefined;
}

/** Everyone loaded that you follow or asked to follow. */
export function followedPeople(client: QueryClient, viewer: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const { user } of loadedPeople(client, viewer)) {
    if (user.isFollowing || user.isPending) out.add(lower(user.address));
  }
  return out;
}

/** Changes people, by lowercased address, in every tab and list that holds them. */
export function patchPeople(client: QueryClient, viewer: string | null | undefined, patches: Record<string, PersonPatch>) {
  const me = lower(viewer);
  for (const [address, patch] of Object.entries(patches)) {
    if (patch.isPending === undefined) continue;
    if (patch.isPending) requested.add(`${me}:${address}`);
    else requested.delete(`${me}:${address}`);
  }
  const apply = (items: FollowListItem[]) => (items.some((item) => patches[lower(item.user.address)])
    ? items.map((item) => {
      const patch = patches[lower(item.user.address)];
      return patch ? { ...item, user: { ...item.user, ...patch } } : item;
    })
    : items);
  client.setQueriesData<PeopleData>({ queryKey: [PEOPLE, me] }, (old) => old && {
    ...old,
    pages: old.pages.map((page) => {
      const items = apply(page.items);
      return items === page.items ? page : { ...page, items };
    }),
  });
  client.setQueriesData<ListMembers>({ queryKey: [MEMBERS, me] }, (old) => old && { ...old, items: apply(old.items) });
}

/** Takes one person out of the given tabs of `profile`. Returns how to put them back. */
export function dropPerson(client: QueryClient, viewer: string | null | undefined, profile: string, address: string, tabs: PeopleTab[]): () => void {
  const target = lower(address);
  const before: [readonly unknown[], PeopleData][] = [];
  for (const tab of tabs) {
    for (const [key, data] of client.getQueriesData<PeopleData>({ queryKey: [PEOPLE, lower(viewer), lower(profile), tab] })) {
      if (!data?.pages.some((page) => page.items.some((item) => lower(item.user.address) === target))) continue;
      before.push([key, data]);
      client.setQueryData<PeopleData>(key, {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.filter((item) => lower(item.user.address) !== target),
          totalCount: Math.max(0, page.totalCount - 1),
        })),
      });
    }
  }
  return () => before.forEach(([key, data]) => client.setQueryData(key, data));
}

/** Takes one person out of your lists as shown (blocked: they are nobody's follow any more). */
export function dropFromLists(client: QueryClient, viewer: string | null | undefined, address: string) {
  const target = lower(address);
  client.setQueriesData<ListMembers>({ queryKey: [MEMBERS, lower(viewer)] }, (old) => old && {
    ...old, items: old.items.filter((item) => lower(item.user.address) !== target),
  });
}

/** Same key as web. */
const SORT_STORAGE_KEY = "riftn.networkSort.v1";
const asSort = (value: string | null | undefined): NetworkSort | null => (value && value in SORT_API ? (value as NetworkSort) : null);

/**
 * The sort picked last on this device, there from the first frame: read later,
 * it loaded and drew the list twice on every visit.
 */
export function useSavedNetworkSort() {
  const [sort, setSort] = useState<NetworkSort | null>(() => asSort(storage.getString(SORT_STORAGE_KEY)));
  // Phones that picked one before this kept it in the slower store.
  const [ready, setReady] = useState(() => storage.contains(SORT_STORAGE_KEY));
  useEffect(() => {
    if (ready) return;
    let gone = false;
    AsyncStorage.getItem(SORT_STORAGE_KEY).catch(() => null).then((saved) => {
      const known = asSort(saved);
      storage.set(SORT_STORAGE_KEY, known ?? "");
      if (gone) return;
      setSort(known);
      setReady(true);
    });
    return () => { gone = true; };
  }, [ready]);
  const save = useCallback((next: NetworkSort) => {
    setSort(next);
    storage.set(SORT_STORAGE_KEY, next);
  }, []);
  return { sort, ready, save };
}
