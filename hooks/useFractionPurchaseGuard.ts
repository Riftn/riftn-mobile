import { useLayoutEffect, useRef, useState } from "react";
import { useFractionListings, type FractionListing } from "./useFractionMarket";
import { useMyClaimed } from "./useFractionClaimed";
import type { FractionQuote } from "./useFractionCheckout";

function remaining(selected: FractionListing | null, rows?: FractionListing[]) {
  if (!selected || selected.quantity <= selected.filled_quantity || selected.status !== "active") return 0;
  const row = rows?.find(item => item.id === selected.id);
  if (!row || row.status !== "active" || row.seller_address !== selected.seller_address ||
      row.chain_id !== selected.chain_id || row.token_id !== selected.token_id ||
      Number(row.price_per_fraction) !== Number(selected.price_per_fraction)) return 0;
  return Math.max(0, row.quantity - row.filled_quantity);
}

export function useFractionPurchaseGuard(
  listing: FractionListing | null,
  wallet: string | null | undefined,
  quantity: number,
) {
  const book = useFractionListings(listing?.token_id, false, true);
  // A giveaway can cap what one person takes; what you already claimed counts.
  const cap = Number(listing?.price_per_fraction) === 0 ? listing?.max_per_person ?? null : null;
  const claimed = useMyClaimed(cap ? listing?.id : null, wallet);
  const mine = cap ? Math.max(0, cap - (claimed.data ?? 0)) : Infinity;
  const available = book.isError || claimed.isError ? 0 : Math.min(mine, remaining(listing, book.data));
  const [checking, setChecking] = useState(false);
  const locked = useRef(false);
  const generation = useRef(0);
  const session = useRef(0);
  const key = JSON.stringify([listing?.id, wallet, quantity, available, listing?.price_per_fraction]);
  const [response, setResponse] = useState<{ key: string; quote: FractionQuote } | null>(null);
  const quote = response?.key === key ? response.quote : null;
  const setQuote = (value: FractionQuote | null) => setResponse(value ? { key, quote: value } : null);

  // A successful purchase can itself change availability before the drawer closes.
  useLayoutEffect(() => () => { session.current++; }, [listing?.id, wallet]);

  // Closing, switching wallets or editing the order cancels an outstanding check.
  useLayoutEffect(() => {
    setResponse(null);
    return () => { generation.current++; };
  }, [key]);

  const validQuantity = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= available;
  const canSubmit = !!listing && validQuantity && !!quote && !quote.paymentsFrozen &&
    quote.listingId === listing.id && String(quote.tokenId) === String(listing.token_id) &&
    (!listing.chain_id || quote.chainId === listing.chain_id) &&
    quote.sellerAddress.toLowerCase() === listing.seller_address.toLowerCase() &&
    Number(quote.pricePerFraction) === Number(listing.price_per_fraction) &&
    quote.quantity === quantity && quote.available >= quantity &&
    (quote.sellerBalance === null || quote.sellerBalance >= quantity);

  async function submit(purchase: (quote: FractionQuote) => Promise<unknown>) {
    if (!wallet || !quote || !canSubmit || locked.current) return false;
    // A second tap can arrive before React renders the pending state.
    locked.current = true;
    setChecking(true);
    const started = generation.current;
    const owner = session.current;
    try {
      const fresh = await book.refetch();
      if (started !== generation.current || fresh.isError || fresh.isFetching ||
          Math.min(mine, remaining(listing, fresh.data)) !== available) return false;
      await purchase(quote);
      return owner === session.current;
    } finally {
      locked.current = false;
      setChecking(false);
    }
  }

  // Nothing can be bought on numbers that may be old, so a failed refresh counts too: the amount gives way to a retry.
  const unsure = book.isError || claimed.isError;
  return { available, cap, book, unsure, checking, quote, setQuote, canSubmit, submit };
}
