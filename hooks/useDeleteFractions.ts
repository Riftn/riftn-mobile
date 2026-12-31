/**
 * Delete a post's fractions for good, when one wallet holds all 1,000.
 *
 * Deleting goes to the burn address, so everything that could still need the
 * fractions is checked first: an unfinished sale stops it, and open listings
 * come down before anything is sent. A read that fails stops it too, since
 * nothing here can be undone. Web twin: riftn-web src/lib/delete-fractions.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { STREAM_COLLECTION_CONTRACT_ADDRESSES } from "../config/web3.constants";
import { useWeb3Provider } from "./use-web3";
import { ownershipKind } from "../libs/ownership-kind";
import { collect } from "../services/collect.service";
import { burnNft, CHAIN_LABEL } from "../services/nft-market.service";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { supabase } from "../services/supabase";
import { invalidateFractionQueries, TOTAL_FRACTIONS, useFractionWallet } from "./useFractionMarket";
import { readFractionBalance, type PortfolioPosition } from "./useFractionPortfolio";

export interface WholePost {
  tokenId: string;
  chainId: number;
}

export type DeleteFractionsProblem = "owed" | "not-all" | "wallet" | "chain" | "unread";

export class DeleteFractionsError extends Error {
  constructor(readonly problem: DeleteFractionsProblem, readonly chainId?: number) {
    super(`Fractions not deleted: ${problem}`);
  }
}

/** The post as this wallet can delete it: every fraction held here. Null when not. */
export async function wholePostOf(wallet: string, tokenId: string): Promise<WholePost | null> {
  const edition = (await collect.editions([tokenId])).items?.[tokenId];
  if (!edition?.minted || !edition.chainId || ownershipKind(null, edition) !== "fraction") return null;
  const balance = await readFractionBalance(wallet, tokenId, edition.chainId);
  return balance !== null && balance >= TOTAL_FRACTIONS ? { tokenId, chainId: edition.chainId } : null;
}

export function useWholePost(tokenId: string | number | null | undefined, enabled: boolean) {
  const wallet = useFractionWallet();
  const { data } = useQuery({
    queryKey: ["whole-post", wallet, String(tokenId)],
    queryFn: () => wholePostOf(wallet, String(tokenId)),
    enabled: enabled && !!wallet && tokenId != null,
    staleTime: 30_000,
    retry: false,
  });
  return data ?? null;
}

export function useDeleteFractions() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const wallet = useFractionWallet();
  const { provider, account, chainId } = useWeb3Provider();

  /**
   * How many this wallet can delete. Throws unless it is the one that signs, owes
   * none to a buyer, and holds all of them (any at all when `part` is fine).
   */
  const check = async (post: WholePost, part = false): Promise<number> => {
    if (!wallet || !provider || account?.toLowerCase() !== wallet) throw new DeleteFractionsError("wallet");
    if ((Number(chainId) || 8453) !== post.chainId) throw new DeleteFractionsError("chain", post.chainId);
    const [balance, owed] = await Promise.all([
      readFractionBalance(wallet, post.tokenId, post.chainId),
      supabase
        .from("fraction_trades")
        .select("id")
        .eq("token_id", post.tokenId)
        .eq("chain_id", post.chainId)
        .eq("status", "awaiting_delivery")
        .ilike("seller_address", wallet)
        .limit(1),
    ]);
    if (balance === null || owed.error) throw new DeleteFractionsError("unread");
    if (balance < (part ? 1 : TOTAL_FRACTIONS)) throw new DeleteFractionsError("not-all");
    if (owed.data?.length) throw new DeleteFractionsError("owed");
    return part ? balance : TOTAL_FRACTIONS;
  };

  /** Take the listings down, then burn every fraction (with `part`, every one held here). Resolves once it is on-chain. */
  const remove = async (post: WholePost, part = false) => {
    const amount = await check(post, part);
    const query = supabase
      .from("fraction_listings")
      .update({ status: "cancelled" })
      .eq("token_id", post.tokenId)
      .eq("chain_id", post.chainId)
      .eq("status", "active")
      .ilike("seller_address", wallet);
    const { error } = (await withWalletHeader(query as any, wallet)) as any;
    if (error) throw new DeleteFractionsError("unread");
    const contract = (STREAM_COLLECTION_CONTRACT_ADDRESSES as Readonly<Record<number, string>>)[post.chainId];
    await burnNft(
      { provider, account: wallet, chainId: post.chainId },
      { chainId: post.chainId, contract, tokenId: post.tokenId, standard: "erc1155" },
      BigInt(amount),
    );
    queryClient.setQueriesData<PortfolioPosition[]>({ queryKey: ["fraction-portfolio", wallet] }, (old) =>
      old?.filter((p) => p.tokenId !== post.tokenId || p.chainId !== post.chainId));
    invalidateFractionQueries(queryClient, post.tokenId);
  };

  /** What to tell someone when it did not work. Null = they closed the wallet prompt. */
  const explain = (err: unknown): string | null => {
    if (err instanceof DeleteFractionsError) {
      if (err.problem === "owed") return t("fractions.delOwed", { defaultValue: "A sale of these fractions isn’t finished yet. Finish or cancel it first." });
      if (err.problem === "not-all") return t("fractions.delNotAll", { defaultValue: "You no longer hold all 1,000 fractions, so they can’t be deleted." });
      if (err.problem === "wallet") return t("fractions.delWallet", { defaultValue: "Connect the wallet that holds these fractions first." });
      if (err.problem === "chain") {
        return t("fractions.delWrongChain", {
          chain: CHAIN_LABEL[err.chainId ?? 0] ?? String(err.chainId),
          defaultValue: "These fractions are on {{chain}}. Switch to {{chain}} in Settings, then try again.",
        });
      }
    }
    if (/user rejected|user denied|denied transaction/i.test((err as Error)?.message ?? "")) return null;
    return t("fractions.delFailed", { defaultValue: "Couldn’t delete the fractions. Try again." });
  };

  return { check, remove, explain };
}
