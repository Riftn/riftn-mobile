/**
 * Is this post for sale, and at what price? The feed's trolley asks.
 *
 * Every card asks as it mounts, so requests within one 50ms tick are merged
 * into a single query, like usePostTopGift.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { fractionKeys, hasAvailableFractions, useFractionWallet, type FractionListing } from "./useFractionMarket";

type Waiting = { resolve: (rows: FractionListing[]) => void; reject: (error: unknown) => void };

const NONE: FractionListing[] = [];
const pending = new Map<string, Waiting[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const batch = new Map(pending);
  pending.clear();
  const { data, error } = await supabase
    .from("fraction_listings")
    .select("*")
    .in("token_id", [...batch.keys()])
    .eq("status", "active")
    .order("price_per_fraction", { ascending: true });
  const rows = ((data || []) as FractionListing[]).filter(hasAvailableFractions);
  batch.forEach((waiting, id) => waiting.forEach(({ resolve, reject }) => (
    error ? reject(error) : resolve(rows.filter((row) => String(row.token_id) === id))
  )));
}

function requestListings(tokenId: string): Promise<FractionListing[]> {
  return new Promise((resolve, reject) => {
    pending.set(tokenId, [...(pending.get(tokenId) ?? []), { resolve, reject }]);
    if (!timer) timer = setTimeout(flush, 50);
  });
}

/** The cheapest listing somebody else has open on this post, or the seller's own so they see it is up. */
export function cheapestForViewer(listings: readonly FractionListing[], viewer?: string | null): FractionListing | null {
  const me = viewer?.toLowerCase();
  return listings.find((listing) => listing.seller_address.toLowerCase() !== me) ?? listings[0] ?? null;
}

export function usePostForSale(tokenId: string | number | null | undefined): FractionListing | null {
  const id = Number(tokenId) > 0 ? String(tokenId) : "";
  const viewer = useFractionWallet();
  const { data } = useQuery({
    queryKey: fractionKeys.forSale(id),
    queryFn: () => requestListings(id),
    enabled: !!id,
    staleTime: 60_000,
    // Nearly every post answers "none": the card shows that already.
    placeholderData: NONE,
  });
  return data?.length ? cheapestForViewer(data, viewer) : null;
}
