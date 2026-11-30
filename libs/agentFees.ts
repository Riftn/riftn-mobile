import { apiClient } from "./api.client";

/**
 * Monthly running fee for owner-made agents. Same API as the website: prices,
 * balances and each agent's paid month come from the server, and payments are
 * made and checked there.
 */

export interface AgentFeePrice {
  tier: string | null;
  usdCents: number;
  tokens: number;
}

export interface AgentFeeState {
  id: string;
  paidUntil: string | null;
  active: boolean;
  autoRenew: boolean;
  renewError: string | null;
}

export interface AgentFeeOverview {
  enabled: boolean;
  exempt: boolean;
  price: AgentFeePrice;
  ladder: AgentFeePrice[];
  days: number;
  writesPerDay: number;
  tokensEnabled: boolean;
  tokenBalance: number | null;
  studioUsd: number;
  agents: AgentFeeState[];
}

export type AgentFeeMethod = "tokens" | "studio";

export const fetchAgentFees = () => apiClient.get<AgentFeeOverview>("/agent-fees");

export const payAgentFee = (input: { agentId: string; method: AgentFeeMethod; key: string }) =>
  apiClient.post<{ agentId: string; paidUntil: string; active: boolean }>("/agent-fees/pay", input);

export const setAgentAutoRenew = (agentId: string, on: boolean) =>
  apiClient.post<{ agentId: string; autoRenew: boolean }>("/agent-fees/auto-renew", { agentId, on });

/** A fresh key for each press, so a retried press never pays twice. */
export const agentFeeKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** Money stays exact: "15,000". */
export const feeTokens = (amount: number) => Math.round(amount).toLocaleString("en-US"); // exact-number

export const feeUsd = (usdCents: number) => (usdCents / 100).toFixed(2);

export const paidUntilText = (iso: string, locale?: string) => {
  try { return new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" }); }
  catch { return iso.slice(0, 10); }
};

export const agentFeesQueryKey = (wallet?: string | null) => ["agent-fees", wallet?.toLowerCase()];
