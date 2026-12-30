/**
 * Governance service
 * ==================
 * Reads the Supabase `governance_proposals` table, mirroring the web app's
 * use-governance hooks. Votes go through the same `governance-vote` edge
 * function web uses: it reads the voter off the Riftn token and the weight off
 * their badge, so nothing about the vote's worth is decided here. Proposal
 * submission (which can charge a DHB fee) is still web only.
 */
import { signVote } from "../libs/vote-signature";
import { supabase } from "./supabase";
import { dehubAuthHeaders } from "./ai.service";
import { translateCopy as _translateCopy } from '../i18n/copy';

export type GovernanceStatus = "open" | "completed" | "passed" | "rejected";
export type GovernanceTab = "active" | "passed" | "rejected";

export interface GovernanceProposal {
  id: string;
  title: string;
  description: string;
  status: GovernanceStatus;
  author_wallet_address: string;
  author_username: string | null;
  author_avatar: string | null;
  vote_count: number;
  like_count: number;
  dislike_count: number;
  comment_count: number;
  created_at: string;
  updated_at: string;
  /** When voting closes. Null on rows that predate the seven-day window. */
  voting_ends_at?: string | null;
  /** The short public number web shares links with: dehub.io/app/governance/<n>. */
  proposal_number?: number | null;
  /** The answers of a multiple choice proposal (2 to 6). Null on a yes/no one. */
  options?: string[] | null;
  /** Weighted result per answer, same order as `options`. Kept by a trigger. */
  option_tallies?: { weight: number; voters: number }[] | null;
}

export interface OptionTally {
  weight: number;
  voters: number;
}

/** True when a proposal is a multiple choice vote rather than yes/no. */
export function isMultipleChoice(proposal: Pick<GovernanceProposal, "options"> | null | undefined): boolean {
  return Array.isArray(proposal?.options) && proposal!.options!.length >= 2;
}

/** Per-answer weight and voters, padded to the answer list. */
export function optionTallies(proposal: Pick<GovernanceProposal, "options" | "option_tallies">): OptionTally[] {
  const raw = Array.isArray(proposal.option_tallies) ? proposal.option_tallies : [];
  return (proposal.options ?? []).map((_, i) => ({
    weight: Number(raw[i]?.weight) || 0,
    voters: Number(raw[i]?.voters) || 0,
  }));
}

/**
 * The leading answer, or null on a tie at the top or no votes. The same rule
 * the server applies when the vote closes, so "Winner" here is the verdict.
 */
export function leadingOption(tallies: OptionTally[]): number | null {
  let best = -1;
  let tie = false;
  tallies.forEach((tally, i) => {
    if (best === -1 || tally.weight > tallies[best].weight) { best = i; tie = false; }
    else if (tally.weight === tallies[best].weight) tie = true;
  });
  if (best === -1 || tie || tallies[best].weight <= 0) return null;
  return best;
}

/** Whether a link's proposal key is the public number rather than the uuid. */
export function isProposalNumber(key: string | null | undefined): key is string {
  return !!key && /^\d{1,9}$/.test(key);
}

/** Whether a proposal still takes votes, by the same rule the server applies. */
export function isVotingOpen(proposal: GovernanceProposal): boolean {
  if (proposal.status !== "open") return false;
  return !proposal.voting_ends_at || Date.parse(proposal.voting_ends_at) > Date.now();
}

/**
 * The verdict of a decided proposal, mirroring the web app's `verdictOf`.
 *
 * `status` is the record where one was written. Proposals decided before the
 * verdict columns existed carry the older 'completed' and no verdict, so those
 * fall back to the tally — like_count and dislike_count are sums of vote
 * weight, not head counts. Filtering strictly on 'passed'/'rejected', which is
 * what this did, made every one of those proposals invisible on mobile while
 * the web board still listed them.
 */
function verdictOf(proposal: GovernanceProposal): "passed" | "rejected" | null {
  if (proposal.status === "passed") return "passed";
  if (proposal.status === "rejected") return "rejected";
  if (proposal.status === "completed") {
    return proposal.like_count > proposal.dislike_count ? "passed" : "rejected";
  }
  return null;
}

export async function getProposals(tab: GovernanceTab): Promise<GovernanceProposal[]> {
  let query = supabase.from("governance_proposals").select("*");

  if (tab === "active") {
    query = query
      .eq("status", "open")
      .order("vote_count", { ascending: false })
      .order("created_at", { ascending: false });
  } else {
    query = query
      .in("status", ["passed", "rejected", "completed"])
      .order("updated_at", { ascending: false });
  }

  const { data, error } = await query;
  if (error) throw error;

  const proposals = (data ?? []) as GovernanceProposal[];
  if (tab === "active") return proposals;
  return proposals.filter((p) => verdictOf(p) === tab);
}

/**
 * One proposal by its uuid or its public number, for the detail screen and a
 * link's card. Web shares proposals as /app/governance/<n>; asking for that
 * number as the uuid is a database error, so every shared link opened here on
 * "Couldn't load proposals".
 */
export async function getProposal(key: string): Promise<GovernanceProposal | null> {
  const { data, error } = await supabase
    .from("governance_proposals")
    .select("*")
    .eq(isProposalNumber(key) ? "proposal_number" : "id", isProposalNumber(key) ? Number(key) : key)
    .maybeSingle();
  if (error) throw error;
  return (data as GovernanceProposal | null) ?? null;
}

/** The signed-in wallet's vote on one proposal: 1 for, -1 against, 0 none. */
export async function getMyVote(proposalId: string, wallet: string): Promise<1 | -1 | 0> {
  const { data, error } = await supabase
    .from("governance_votes")
    .select("vote_type")
    .eq("proposal_id", proposalId)
    .eq("wallet_address", wallet.toLowerCase())
    .maybeSingle();
  if (error) throw error;
  const type = (data as { vote_type?: number } | null)?.vote_type;
  return type === 1 || type === -1 ? type : 0;
}

/** The answer the signed-in wallet picked on a multiple choice proposal, or null. */
export async function getMyOption(proposalId: string, wallet: string): Promise<number | null> {
  const { data, error } = await supabase
    .from("governance_votes")
    .select("*")
    .eq("proposal_id", proposalId)
    .eq("wallet_address", wallet.toLowerCase())
    .maybeSingle();
  if (error) throw error;
  const index = (data as { option_index?: number | null } | null)?.option_index;
  return typeof index === "number" ? index : null;
}

/**
 * A refused vote. `code` is LENT_BADGE (the badge they wear was lent to them,
 * and lent badges don't vote) or NO_BADGE when holding is the fix.
 */
export class VoteError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
  }
}

/** Whether buying DHB is what would let this voter vote. */
export function needsOwnBadge(error: unknown): boolean {
  const code = (error as VoteError | undefined)?.code;
  return code === "LENT_BADGE" || code === "NO_BADGE";
}

export interface VoteResult {
  action: "voted" | "removed";
  weight: number;
  badgeName: string | null;
}

/**
 * Cast a vote (1 or -1) or take it back (0). The voter signs exactly that with
 * their wallet, and the server decides what the vote weighs.
 *
 * On a refusal supabase-js only says "non-2xx status code"; the reason a voter
 * needs ("you need a staking badge", "voting has closed") is in the body.
 */
export async function castVote(
  proposalId: string,
  voteType: 1 | -1 | 0,
  wallet: string,
  /** The answer picked on a multiple choice proposal. */
  optionIndex?: number,
): Promise<VoteResult> {
  const choice = voteType === 0 || optionIndex === undefined ? { voteType } : { voteType: 1 as const, optionIndex };
  const signed = await signVote({ board: "governance", proposalId, ...choice, wallet });
  const headers = await dehubAuthHeaders(wallet);
  const { data, error } = await supabase.functions.invoke("governance-vote", {
    body: { proposalId, ...choice, ...signed },
    headers,
  });
  if (error) {
    const ctx = (error as { context?: any }).context;
    let payload: { error?: string; code?: string } | undefined;
    try {
      if (ctx && typeof ctx.json === "function") payload = await ctx.json();
      else if (typeof ctx?.body === "string") payload = JSON.parse(ctx.body);
    } catch {
      // Not JSON; fall through to the generic message.
    }
    throw new VoteError(payload?.error || error.message || _translateCopy("copy.cfce761befa8", { defaultValue: "Request failed" }), payload?.code);
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as VoteResult;
}
