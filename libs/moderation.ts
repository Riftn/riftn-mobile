/**
 * Decentralized Moderation data (riftn.com/moderation, the Moderation screen
 * and the Home "Moderate" feed). Same as web src/lib/moderation.ts.
 * API: riftn-backend src/decentralized-moderation. Rules come back with the
 * overview, so the screen states them exactly.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { apiClient } from "./api.client";
import { personName as nameOf } from "../libs/person-name";

const BASE = "/decentralized-moderation";

export interface ModerationPerson {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
}

export type AppealStatus = "open" | "passed" | "failed" | "void";
export type AppealChoice = "unban" | "keep";

export interface AppealTally {
  unbanWeight: number;
  keepWeight: number;
  unbanVoters: number;
  keepVoters: number;
}

export interface BanAppeal {
  id: string;
  user: ModerationPerson;
  statement: string;
  banReason: string;
  bannedAt: string | null;
  status: AppealStatus;
  openedAt: string;
  closesAt: string;
  closedAt: string | null;
  tally: AppealTally;
  myVote: AppealChoice | null;
}

export interface ModerationRules {
  voteHours: number;
  quorumVoters: number;
  retryDays: number;
  minChars: number;
  maxChars: number;
  minBuryingAccounts: number;
  chatDownvotesToHide: number;
  chatMuteDays: number;
}

export interface ModerationOverview {
  rules: ModerationRules;
  counts: { posts: number; chat: number; banned: number; openAppeals: number };
  me: null | {
    isBanned: boolean;
    banReason: string | null;
    bannedAt: string | null;
    canVote: boolean;
    weight: number;
    badgeName: string | null;
    canAppeal: boolean;
    nextAppealAt: string | null;
    appeal: BanAppeal | null;
  };
}

export interface HiddenChatLine {
  id: string;
  author: ModerationPerson;
  messageType: string;
  content: string;
  downvotes: number;
  sentAt: string | null;
  hiddenAt: string | null;
  mutedUntil: string | null;
}

export interface BannedAccount extends ModerationPerson {
  bannedAt: string | null;
  reason: string;
  appeal: { id: string; status: AppealStatus; closesAt: string } | null;
}

interface Paged<T> {
  status?: boolean;
  result: T[];
  pagination?: { page: number; limit: number; totalCount: number; totalPages: number; hasMore: boolean };
}

/** Used until the server answers, so the screen can still explain itself. */
export const DEFAULT_RULES: ModerationRules = {
  voteHours: 72,
  quorumVoters: 10,
  retryDays: 30,
  minChars: 20,
  maxChars: 1000,
  minBuryingAccounts: 2,
  chatDownvotesToHide: 6,
  chatMuteDays: 7,
};

export const moderationKeys = {
  all: ["decentralized-moderation"] as const,
  overview: (signedIn: boolean) => ["decentralized-moderation", "overview", signedIn] as const,
  list: (kind: string) => ["decentralized-moderation", "list", kind] as const,
};

const unwrap = <T,>(res: T | { result: T }): T =>
  res && typeof res === "object" && "result" in (res as object) ? (res as { result: T }).result : (res as T);

export function useModerationOverview(signedIn: boolean) {
  return useQuery({
    queryKey: moderationKeys.overview(signedIn),
    queryFn: async () => unwrap(await apiClient.get<ModerationOverview | { result: ModerationOverview }>(BASE, { quiet: true })),
    staleTime: 30_000,
  });
}

function usePaged<T>(kind: string, path: string, params: Record<string, string> = {}, enabled = true) {
  return useInfiniteQuery({
    queryKey: [...moderationKeys.list(kind), params],
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({ ...params, page: String(pageParam), limit: "20" }).toString();
      const res = await apiClient.get<Paged<T>>(`${BASE}${path}?${qs}`, { quiet: true });
      return { items: res?.result ?? [], nextPage: res?.pagination?.hasMore ? pageParam + 1 : undefined };
    },
    getNextPageParam: (last) => last.nextPage,
    initialPageParam: 1,
    staleTime: 30_000,
    enabled,
  });
}

export const useDownvotedPosts = (enabled = true) => usePaged<Record<string, unknown>>("posts", "/posts", {}, enabled);
export const useHiddenChatLines = (enabled = true) => usePaged<HiddenChatLine>("chat", "/chat", {}, enabled);
export const useBannedAccounts = (enabled = true) => usePaged<BannedAccount>("banned", "/banned", {}, enabled);
export const useAppeals = (status: "open" | "closed", enabled = true) =>
  usePaged<BanAppeal>(`appeals-${status}`, "/appeals", { status }, enabled);

type AppealPages = InfiniteData<{ items: BanAppeal[]; nextPage?: number }>;

/** The totals with the reader's vote on `choice` instead of where it was. */
export function moveVote({ tally, myVote }: Pick<BanAppeal, "tally" | "myVote">, choice: AppealChoice | null, weight: number): AppealTally {
  const by = (side: AppealChoice) => Number(choice === side) - Number(myVote === side);
  return {
    unbanWeight: Math.max(0, tally.unbanWeight + by("unban") * weight),
    keepWeight: Math.max(0, tally.keepWeight + by("keep") * weight),
    unbanVoters: Math.max(0, tally.unbanVoters + by("unban")),
    keepVoters: Math.max(0, tally.keepVoters + by("keep")),
  };
}

export function useAppealVote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, choice }: { id: string; choice: AppealChoice | null; /** What this vote counts for, to move the totals before the server answers. */ weight: number }) =>
      unwrap(await apiClient.post<{ result: { id: string; myVote: AppealChoice | null; weight: number; tally: AppealTally } }>(
        `${BASE}/appeals/${encodeURIComponent(id)}/vote`,
        { choice },
      )),
    onMutate: async ({ id, choice, weight }) => {
      const queryKey = moderationKeys.list("appeals-open");
      await qc.cancelQueries({ queryKey });
      const before = qc.getQueriesData<AppealPages>({ queryKey });
      qc.setQueriesData<AppealPages>({ queryKey }, (data) => data && ({
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.map((appeal) => (appeal.id === id ? { ...appeal, myVote: choice, tally: moveVote(appeal, choice, weight) } : appeal)),
        })),
      }));
      return before;
    },
    onError: (_error, _vote, before) => before?.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: moderationKeys.all });
    },
  });
}

export function useFileAppeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (statement: string) =>
      unwrap(await apiClient.post<{ result: BanAppeal }>(`${BASE}/appeals`, { statement })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: moderationKeys.all });
    },
  });
}

export function personName(p: ModerationPerson): string {
  return nameOf(p);
}
