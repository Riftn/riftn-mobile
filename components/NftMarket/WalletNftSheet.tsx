import React, { useMemo } from "react";
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from "../../config/storefront";
import { useWeb3Provider } from "../../hooks/use-web3";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import type { NftTarget, Signer } from "../../services/nft-market.service";
import NftSheet from "./NftSheet";

/** The market's NFT sheet for use outside the market: it brings its own wallet and sign in. */
export default function WalletNftSheet({ target, onClose }: { target: NftTarget | null; onClose: () => void }) {
  const { provider, account, chainId } = useWeb3Provider();
  const openSignIn = useOpenSignIn();
  const linkOut = useWebPurchaseLinkAllowed();
  const signer: Signer | null = useMemo(
    () => (provider && account ? { provider, account: account.toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
  return (
    <NftSheet target={target} onClose={onClose} onSignIn={() => { onClose(); openSignIn(); }}
      signer={signer} canTrade={DIGITAL_PURCHASES_ENABLED} linkOut={linkOut} />
  );
}
