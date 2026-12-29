import React, { lazy, memo, Suspense, useCallback, useState, type ReactNode } from "react";
import { usePostForSale } from "../../hooks/usePostForSale";
import { usePostNftListing } from "../../hooks/usePostNftListing";
import type { FractionListing } from "../../hooks/useFractionMarket";
import type { MarketOrder } from "../../services/nft-market.service";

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
  const listing = usePostForSale(tokenId);
  const whole = usePostNftListing(tokenId);
  const [buying, setBuying] = useState<FractionListing | null>(null);
  const [order, setOrder] = useState<MarketOrder | null>(null);
  // Stays mounted after the first tap, so the sheet can close with its motion.
  const [used, setUsed] = useState(false);
  const open = useCallback(() => { setUsed(true); if (listing) setBuying(listing); else setOrder(whole); }, [listing, whole]);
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
