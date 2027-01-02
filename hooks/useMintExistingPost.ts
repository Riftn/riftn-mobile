import { useTranslation as _useCopy } from 'react-i18next';
import { useCallback, useState } from "react";
import { getContractsForMint } from "../libs/contract.factory";
import { createAuthAdapter } from "../services/auth/authAdapter";
import { getMintFee, mintExistingPost, getNFT, type EditionChoice } from "../services/nft.service";
import { mintNftOnChainWithFee, mintWithBounty, isShortOfMintFee, formatMintFee } from "../services/mint.service";
import { supportedTokens } from "../config/constants";
import { mintTakesCoins, ownGasChain } from "../libs/own-gas";
import { getAuthMethod } from "../libs/auth.utils";
import { toastError, toastSuccess } from "../libs/toast";
import { createLogger } from "../libs/logger";

const mintLog = createLogger("MintExistingPost");

// The same post can be open in more than one sheet while a wallet is in front.
const pendingPosts = new Set<string>();

/**
 * Put a post that was published off-chain onto the chain.
 *
 * The post already has its token id, so this is the same two steps as posting
 * — signature, then contract call — minus the upload. The fee rides in the
 * same user operation as the mint, exactly as it does in the upload queue.
 */
export function useMintExistingPost() {
  const { t: _copy } = _useCopy();
  const [isMinting, setIsMinting] = useState(false);

  const mint = useCallback(
    // `chosenChainId` is the chain picked in the mint sheet; without one the
    // post goes on-chain where it was published.
    async (tokenId: number, chainId: number, chosenChainId?: number, edition?: EditionChoice): Promise<boolean> => {
      const key = String(tokenId);
      if (isMinting || pendingPosts.has(key)) return false;
      pendingPosts.add(key);
      setIsMinting(true);
      try {
        const post = (await getNFT(tokenId)).result as any;
        if (post.status === "minted") return true;
        chainId = Number(chosenChainId || post.chainId || chainId);
        const info = post.streamInfo;
        // A bounty held from the app balance is already paid for: a plain mint.
        const hasBounty = !!info?.isAddBounty && info?.addBountyPaidWith !== "app";
        const amount = Number(info?.addBountyAmount);
        const viewers = Number(info?.addBountyFirstXViewers ?? 0);
        const commenters = Number(info?.addBountyFirstXComments ?? 0);
        const bountyToken = supportedTokens.find(t => t.chainId === chainId && t.symbol === info?.addBountyTokenSymbol);
        if (hasBounty && (!bountyToken || !(amount > 0) || !Number.isFinite(amount) ||
          !Number.isInteger(viewers) || viewers < 0 || !Number.isInteger(commenters) || commenters < 0 || viewers + commenters === 0)) {
          throw new Error(_copy("copy.038a8e5ff421", { defaultValue: "This bounty can't be posted without paying it in first." }));
        }
        // Only sponsored sessions are charged, so only they price it.
        const { method } = await getAuthMethod().catch(() => ({ method: null as null }));
        const fee = !hasBounty && method === "local" ? await getMintFee(chainId) : null;

        // Checked before the signature is issued, so being short of the fee's
        // coin (BNB / ETH, or DHB if switched back) is a clear message rather
        // than a reverted transaction.
        if (mintTakesCoins(fee)) {
          if (await isShortOfMintFee(fee, chainId)) {
            const own = ownGasChain(fee.ownGas ? chainId : null);
            toastError(own
              ? _copy("mintChain.notEnoughFee", { defaultValue: "Not enough {{coin}} for the network fee on {{chain}}", coin: own.coin, chain: own.name })
              : _copy("copy.d30dc251d1dc", { defaultValue: "Minting costs {{value1}} {{value2}}. Top up and try again.", value1: formatMintFee(fee.amount), value2: fee.symbol }));
            return false;
          }
        }

        const sig = await mintExistingPost(tokenId, chainId, hasBounty ? { storageTokens: edition?.storageTokens } : edition);
        // The signature binds the chain. A server that ignored the pick signed
        // for the old one, and sending that to another chain would only revert.
        if (Number((sig as any)?.chainId ?? chainId) !== chainId) {
          throw new Error(_copy("mintChain.notAvailable", { defaultValue: "Minting on this chain is not available yet." }));
        }
        // Robinhood (v3) signs EIP-712 with a deadline, which this v1 path
        // can't submit: say so plainly instead of "payload missing".
        if ((sig as any)?.sigVersion === 3) {
          throw new Error(_copy("mintChain.notAvailable", { defaultValue: "Minting on this chain is not available yet." }));
        }
        const timestamp = (sig as any)?.timestamp;
        const v = (sig as any)?.v;
        const r = (sig as any)?.r;
        const s = (sig as any)?.s;
        if (timestamp == null || v == null || !r || !s) {
          throw new Error(_copy("copy.7e94ef2e9800", { defaultValue: "The post couldn't be minted. Try again." }));
        }

        const { collectionContract, controllerContract } = await getContractsForMint(chainId);
        const provider = await createAuthAdapter().getProvider();

        const tx = hasBounty ? await mintWithBounty(
          controllerContract, Number((sig as any).createdTokenId ?? tokenId), timestamp, v, r, s,
          bountyToken!, amount, viewers, commenters, (sig as any)?.uri,
        ) : await mintNftOnChainWithFee(
          collectionContract,
          provider,
          Number((sig as any).createdTokenId ?? tokenId),
          timestamp,
          v,
          r,
          s,
          fee,
          (sig as any)?.uri,
          { supply: (sig as any)?.supply, fees: (sig as any)?.fees },
        );
        await tx?.wait?.(1);

        toastSuccess(_copy("copy.4ae79158e4cd", { defaultValue: "Post minted" }));
        return true;
      } catch (e: any) {
        mintLog.error(e?.message || "Mint failed", { tokenId, chainId: chosenChainId ?? chainId });
        toastError(e?.message || _copy("copy.af3e311c0946", { defaultValue: "Could not mint this post" }));
        return false;
      } finally {
        pendingPosts.delete(key);
        setIsMinting(false);
      }
    },
    [isMinting, _copy],
  );

  return { mint, isMinting };
}
