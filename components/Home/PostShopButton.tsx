import React, { lazy, memo, Suspense, useCallback, useState, type ReactNode } from "react";
import { IS_APP_STORE_BUILD, usePurchaseOfferVisible } from "../../config/storefront";
import { openWebPurchase } from "../common/WebPurchaseLink";
import { usePostForSale } from "../../hooks/usePostForSale";
import { usePostNftListing } from "../../hooks/usePostNftListing";
import type { FractionListing } from "../../hooks/useFractionMarket";
import type { MarketOrder } from "../../services/nft-market.service";

/** Fractions are paid in Tokens, which the App Store build cannot do: riftn.com can. */
const PAYS_ON_WEB = IS_APP_STORE_BUILD;

const PostShopSheets = lazy(() => import("./PostShopSheets"));

/**
 * The trolley beside a post's three dots, on every post type. Only posts that
 * are for sale have one, in fractions or whole; a tap opens the buy sheet over
 * the feed. The caller draws the button, so it matches the dots it sits beside.
 */
export const PostShopButton = memo(function PostShopButton({ tokenId, children }: {
  tokenId?: string | number | null;
  children: (open: () => void) => ReactNode;
}) {
  const offered = usePostForSale(tokenId);
  const canOffer = usePurchaseOfferVisible();
  const free = Number(offered?.price_per_fraction) === 0;
  const listing = canOffer || free ? offered : null;
  const whole = usePostNftListing(tokenId);
  const [buying, setBuying] = useState<FractionListing | null>(null);
  const [order, setOrder] = useState<MarketOrder | null>(null);
  // Stays mounted after the first tap, so the sheet can close with its motion.
  const [used, setUsed] = useState(false);
  const open = useCallback(() => {
    if (listing && PAYS_ON_WEB && !free) { openWebPurchase(`/app/post/${tokenId}`); return; }
    setUsed(true);
    if (listing) setBuying(listing); else setOrder(whole);
  }, [listing, whole, free, tokenId]);
  return (
    <>
      {listing || whole ? children(open) : null}
      {used ? (
        <Suspense fallback={null}>
          <PostShopSheets buying={buying} whole={order} onClose={() => { setBuying(null); setOrder(null); }} />
        </Suspense>
      ) : null}
    </>
  );
});
