import React, { lazy, Suspense, useMemo, useRef, useState, type ComponentProps } from "react";
import { useNavigation } from "@react-navigation/native";
import BuyFractionSheet from "../Fractions/BuyFractionSheet";
import MakeOfferSheet from "../Fractions/MakeOfferSheet";
import { useWeb3Provider } from "../../hooks/use-web3";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from "../../config/storefront";
import type { MarketOrder, NftTarget, Signer } from "../../services/nft-market.service";
import { ScreenNames } from "../../navigation/ScreenNames";
import { DEFAULT_FRACTION_CHAIN, type FractionListing } from "../../hooks/useFractionMarket";

const NftSheet = lazy(() => import("../NftMarket/NftSheet"));

/** A post sold whole: the market's own sheet, over the feed. */
function WholePostSheet({ order, onClose }: { order: MarketOrder | null; onClose: () => void }) {
  const { provider, account, chainId } = useWeb3Provider();
  const openSignIn = useOpenSignIn();
  const linkOut = useWebPurchaseLinkAllowed();
  const signer: Signer | null = useMemo(
    () => (provider && account ? { provider, account: account.toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
  const target = useMemo<NftTarget | null>(() => order && {
    chainId: order.chainId, contract: order.contract, tokenId: order.tokenId, standard: order.standard,
    name: order.nftName, image: order.nftImage, collectionName: order.collectionName, postTokenId: order.tokenId,
  }, [order]);
  return (
    <NftSheet target={target} onClose={onClose} onSignIn={() => { onClose(); openSignIn(); }}
      signer={signer} canTrade={DIGITAL_PURCHASES_ENABLED} linkOut={linkOut} />
  );
}

/** What the trolley opens: buy, or make an offer instead. */
export default function PostShopSheets({ buying, whole, onClose }: { buying: FractionListing | null; whole: MarketOrder | null; onClose: () => void }) {
  const wholeUsed = useRef(false);
  if (whole) wholeUsed.current = true;
  const navigation = useNavigation<any>();
  const [offering, setOffering] = useState<ComponentProps<typeof MakeOfferSheet>["target"]>(null);
  return (
    <>
      <BuyFractionSheet
        listing={buying}
        onClose={onClose}
        onSignIn={() => { onClose(); navigation.navigate(ScreenNames.SignIn); }}
        onMakeOffer={(l) => {
          onClose();
          setOffering({
            tokenId: l.token_id,
            chainId: l.chain_id || DEFAULT_FRACTION_CHAIN,
            targetSeller: l.seller_address,
            listingId: l.id,
            title: l.post_title,
          });
        }}
      />
      {wholeUsed.current ? <Suspense fallback={null}><WholePostSheet order={whole} onClose={onClose} /></Suspense> : null}
      <MakeOfferSheet target={offering} onClose={() => setOffering(null)} />
    </>
  );
}
