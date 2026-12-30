import { supabase } from "../services/supabase";
import { withWalletHeader } from "./supabase-wallet-client";

export type ReactionMap = Record<string, string[]>;

// Codes PostgREST and Postgres return while the function is not deployed yet.
const MISSING = new Set(["PGRST202", "42883"]);

/**
 * Change only this member's reaction on a community chat message, under a row
 * lock on the server, so votes cast at the same moment never overwrite each
 * other. `clear` lists the other options of a single-choice ballot.
 * Uses `fallback()` while the server function is missing.
 */
export async function setCommunityReaction(
  messageId: string,
  emoji: string,
  add: boolean,
  clear: string[],
  walletAddress: string,
  fallback: () => PromiseLike<{ error: unknown }>,
): Promise<{ reactions?: ReactionMap; error: unknown }> {
  const { data, error } = await withWalletHeader(
    (supabase as any).rpc("set_community_chat_reaction", {
      p_message: messageId, p_emoji: emoji, p_add: add, p_clear: clear,
    }),
    walletAddress,
  );
  if (error && MISSING.has((error as { code?: string }).code ?? "")) return fallback();
  if (error) return { error };
  return { reactions: (data ?? {}) as ReactionMap, error: null };
}
