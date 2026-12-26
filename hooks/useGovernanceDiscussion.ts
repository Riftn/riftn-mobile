import { useTranslation as _useCopy } from 'react-i18next';
/**
 * Governance discussion data layer
 * ================================
 * Native port of the web app's use-proposal-discussion.ts. Reads and writes the
 * same Supabase tables (`governance_proposals`, `governance_comments`) with the
 * same threading rule — replies hang off `parent_id`, one visible level deep, a
 * reply to a reply joining its root thread — so both clients show one thread.
 *
 * Replies notify the parent comment's author through the table's trigger
 * (`governance_reply`); the proposal's author hears about every comment the
 * same way. Nothing is written by the client beyond the comment itself.
 *
 * Reactions and editing exist on web; here the thread is read, reply and
 * delete-your-own, which is what the discussion needs to work.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { useUser } from "../context/AuthContext";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { toastError, toastSuccess } from "../libs/toast";
import { createLogger } from "../libs/logger";
import { castVote, getMyOption, getMyVote, getProposal, isProposalNumber, needsOwnBadge } from "../services/governance.service";

const log = createLogger("useGovernanceDiscussion");

export interface ProposalComment {
  id: string;
  proposal_id: string;
  wallet_address: string;
  username: string | null;
  avatar: string | null;
  content: string;
  created_at: string;
  /** Null on a top-level comment; the comment being replied to otherwise. */
  parent_id: string | null;
  /** Set the first time the author edits it (on web). */
  updated_at: string | null;
}

/** A top-level comment with its replies, oldest first, at one visible level. */
export interface ProposalThread {
  comment: ProposalComment;
  replies: ProposalComment[];
}

function useWallet(): string | null {
  const user = useUser() as any;
  return (user?.walletAddress || user?.address || null) as string | null;
}

/**
 * Group comments into threads, one visible level deep.
 *
 * An orphan — its root deleted between two reads — is dropped rather than
 * promoted; promoting it would reword the thread.
 */
export function buildProposalThreads(comments: ProposalComment[]): ProposalThread[] {
  const roots = comments.filter((comment) => !comment.parent_id);
  const rootIds = new Set(roots.map((comment) => comment.id));
  const byId = new Map(comments.map((comment) => [comment.id, comment]));

  const rootFor = (comment: ProposalComment): string | null => {
    let current = comment;
    // Bounded by the list length, so a cycle cannot outlive the walk.
    for (let hop = 0; hop < comments.length; hop += 1) {
      if (!current.parent_id) return current.id;
      if (rootIds.has(current.parent_id)) return current.parent_id;
      const parent = byId.get(current.parent_id);
      if (!parent) return null;
      current = parent;
    }
    return null;
  };

  const threads = new Map<string, ProposalThread>(
    roots.map((comment) => [comment.id, { comment, replies: [] }]),
  );
  for (const comment of comments) {
    if (!comment.parent_id) continue;
    const root = rootFor(comment);
    if (root) threads.get(root)?.replies.push(comment);
  }
  return roots.map((comment) => threads.get(comment.id)!);
}

/**
 * One proposal by its uuid or its public number. Votes, comments and reposts
 * are all keyed by the uuid, so a number is resolved to its row first and the
 * row is seeded under the uuid, which the detail query then reads.
 */
export function useGovernanceProposal(proposalKey: string | null | undefined) {
  const queryClient = useQueryClient();
  const byNumber = isProposalNumber(proposalKey);
  const resolved = useQuery({
    queryKey: ["governance-proposal-number", proposalKey],
    queryFn: async () => {
      const row = await getProposal(proposalKey!);
      if (!row) throw new Error("Proposal not found");
      queryClient.setQueryData(["governance-proposal", row.id], row);
      return row.id;
    },
    enabled: byNumber,
    staleTime: Infinity,
  });
  const proposalId = byNumber ? resolved.data : proposalKey;
  const detail = useQuery({
    queryKey: ["governance-proposal", proposalId],
    queryFn: () => getProposal(proposalId!),
    enabled: !!proposalId,
    staleTime: 60_000,
  });
  if (byNumber && !proposalId) {
    return { ...detail, isLoading: resolved.isLoading, isError: resolved.isError, refetch: resolved.refetch } as unknown as typeof detail;
  }
  return detail;
}

export function useProposalDiscussion(proposalId: string | null | undefined) {
  return useQuery({
    queryKey: ["governance-comments", proposalId],
    queryFn: async (): Promise<ProposalThread[]> => {
      if (!proposalId) return [];
      const { data, error } = await supabase
        .from("governance_comments")
        .select("*")
        .eq("proposal_id", proposalId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return buildProposalThreads((data || []) as ProposalComment[]);
    },
    enabled: !!proposalId,
    staleTime: 30_000,
  });
}

/** Everything a comment write touches: the thread, and the counts on the board. */
function invalidateProposal(queryClient: ReturnType<typeof useQueryClient>, proposalId: string) {
  queryClient.invalidateQueries({ queryKey: ["governance-comments", proposalId] });
  queryClient.invalidateQueries({ queryKey: ["governance-proposal", proposalId] });
  queryClient.invalidateQueries({ queryKey: ["governance-proposals"] });
}

export function useSubmitProposalComment() {
  const { t: _copy } = _useCopy();
  const queryClient = useQueryClient();
  const wallet = useWallet();
  const user = useUser() as any;

  return useMutation({
    mutationFn: async ({
      proposalId,
      content,
      parentId,
    }: {
      proposalId: string;
      content: string;
      /** The comment being replied to, or nothing for a new thread. */
      parentId?: string | null;
    }) => {
      if (!wallet) throw new Error(_copy("governance.discussion.signInToComment"));
      const addr = wallet.toLowerCase();
      // The Supabase fetch attaches a verified wallet session for this address.

      const { data, error } = await withWalletHeader(
        supabase
          .from("governance_comments")
          .insert({
            proposal_id: proposalId,
            wallet_address: addr,
            username: user?.username || null,
            avatar: user?.avatarImageUrl || null,
            content: content.trim(),
            parent_id: parentId ?? null,
          })
          .select()
          .single(),
        addr,
      );
      if (error) throw error;
      return data as ProposalComment;
    },
    onSuccess: (_data, variables) => {
      invalidateProposal(queryClient, variables.proposalId);
    },
    onError: (error) => {
      if (error.message === 'Badge holders only') {
        toastError(_copy('governance.badgeHoldersOnly'));
        return;
      }
      log.error("Post comment failed:", error);
      toastError(error, _copy("copy.791ab06be905", { defaultValue: "Failed to post comment" }));
    },
  });
}

export function useDeleteProposalComment() {
  const { t: _copy } = _useCopy();
  const queryClient = useQueryClient();
  const wallet = useWallet();

  return useMutation({
    mutationFn: async ({ commentId }: { commentId: string; proposalId: string }) => {
      if (!wallet) throw new Error(_copy("governance.discussion.signInToComment"));
      const addr = wallet.toLowerCase();
      const { error } = await withWalletHeader(
        supabase.from("governance_comments").delete().eq("id", commentId),
        addr,
      );
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      invalidateProposal(queryClient, variables.proposalId);
      toastSuccess(_copy("copy.7199a134a339", { defaultValue: "Comment deleted" }));
    },
    onError: (error) => {
      log.error("Delete comment failed:", error);
      toastError(error, _copy("copy.c65a5314ca9e", { defaultValue: "Failed to delete comment" }));
    },
  });
}

/** The signed-in wallet's vote on a proposal (1, -1, or 0 for none). */
export function useMyProposalVote(proposalId: string | null | undefined) {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["governance-my-vote", proposalId, wallet?.toLowerCase()],
    queryFn: () => getMyVote(proposalId!, wallet!),
    enabled: !!proposalId && !!wallet,
    staleTime: 60_000,
  });
}

/** The answer the viewer picked on a multiple choice proposal, or null. */
export function useMyProposalOption(proposalId: string | null | undefined, enabled: boolean) {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["governance-my-option", proposalId, wallet?.toLowerCase()],
    queryFn: () => getMyOption(proposalId!, wallet!),
    enabled: enabled && !!proposalId && !!wallet,
    staleTime: 60_000,
  });
}

/**
 * Vote for (1) or against (-1); pressing the side already chosen withdraws it.
 * On a multiple choice proposal, `optionIndex` is the answer picked instead,
 * and picking the same answer again withdraws it.
 * The tallies are re-summed by a trigger on the votes table, so the proposal
 * is re-read afterwards rather than patched here.
 */
export function useVoteOnProposal() {
  const { t } = _useCopy();
  const queryClient = useQueryClient();
  const wallet = useWallet();

  return useMutation({
    mutationFn: async ({ proposalId, voteType, optionIndex }: { proposalId: string; voteType: 1 | -1; optionIndex?: number }) => {
      if (!wallet) throw new Error(t("governance.discussion.signInToComment"));
      // `onMutate` has just settled the tap: nothing picked now means it took the vote back.
      const now = queryClient.getQueryData<number | null>(
        [optionIndex === undefined ? "governance-my-vote" : "governance-my-option", proposalId, wallet.toLowerCase()],
      );
      const withdrawn = optionIndex === undefined ? now === 0 : now === null;
      return castVote(proposalId, withdrawn ? 0 : voteType, wallet, optionIndex);
    },
    // The side picked shows on the tap; the tallies wait for the server, which alone knows the weight.
    onMutate: async ({ proposalId, voteType, optionIndex }) => {
      const twoSided = optionIndex === undefined;
      const queryKey = [twoSided ? "governance-my-vote" : "governance-my-option", proposalId, wallet?.toLowerCase()];
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData(queryKey) ?? null;
      const answer = twoSided ? voteType : optionIndex;
      queryClient.setQueryData(queryKey, before === answer ? (twoSided ? 0 : null) : answer);
      return { queryKey, answer: before };
    },
    onSuccess: (result, { proposalId, voteType, optionIndex }) => {
      queryClient.setQueryData(
        ["governance-my-vote", proposalId, wallet?.toLowerCase()],
        result.action === "removed" ? 0 : voteType,
      );
      if (optionIndex !== undefined) {
        queryClient.setQueryData(
          ["governance-my-option", proposalId, wallet?.toLowerCase()],
          result.action === "removed" ? null : optionIndex,
        );
      }
    },
    onError: (error, _vote, undo) => {
      if (undo) queryClient.setQueryData(undo.queryKey, undo.answer);
      // A missing or lent badge is explained by the screen, with a way to buy.
      if (needsOwnBadge(error)) return;
      log.error("Vote failed:", error);
      toastError(error, t("governance.mustHoldTokens"));
    },
    onSettled: (_data, _error, { proposalId }) => {
      queryClient.invalidateQueries({ queryKey: ["governance-proposal", proposalId] });
      queryClient.invalidateQueries({ queryKey: ["governance-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["governance-my-vote", proposalId] });
      queryClient.invalidateQueries({ queryKey: ["governance-my-option", proposalId] });
    },
  });
}
