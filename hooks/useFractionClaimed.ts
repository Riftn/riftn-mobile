import { useQuery } from "@tanstack/react-query";
import { supabase } from "../services/supabase";

/** How many fractions this person already claimed from a giveaway; declined ones don't count. */
export function useMyClaimed(listingId: string | null | undefined, wallet: string | null | undefined) {
  const me = (wallet ?? "").toLowerCase();
  return useQuery({
    queryKey: ["fraction-claimed", listingId, me],
    enabled: !!listingId && !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("fraction_trades")
        .select("quantity")
        .eq("listing_id", listingId!)
        .ilike("buyer_address", me)
        .not("status", "in", "(declined,cancelled)");
      if (error) throw error;
      return ((data ?? []) as { quantity: number }[]).reduce((sum, row) => sum + row.quantity, 0);
    },
  });
}
