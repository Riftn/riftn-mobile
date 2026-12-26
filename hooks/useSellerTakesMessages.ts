/**
 * Whether a seller takes new messages, from their own DM setting
 * (Settings > Messages > Who can message me). "No one" and "No new
 * conversations" both hide Message seller on products and stores, the same
 * rule the profile's Message button uses. Same as web's use-seller-messages.
 */
import { useQuery } from "@tanstack/react-query";
import { useUser, useAuthState } from "../context/AuthContext";
// The client directly, not services/dm/dm.api: that module drags in the media
// pickers, which store screens (and their tests) have no business loading.
import { apiClient } from "../libs/api.client";

export function useSellerTakesMessages(sellerAddress: string | null | undefined): boolean {
  const user = useUser() as any;
  const { isSignedIn } = useAuthState();
  const me = String(user?.walletAddress || user?.address || "").toLowerCase();
  const addr = String(sellerAddress || "").toLowerCase();
  const { data } = useQuery({
    queryKey: ["dm-user-status", "seller", addr],
    queryFn: async () => {
      const res: any = await apiClient.get(`/dm/user-status/${addr}`, { isAuthRequired: true });
      const status = res?.data || res?.result || res || {};
      const disables: string[] = Array.isArray(status.disables)
        ? status.disables.map((d: unknown) => String(d).toUpperCase())
        : [];
      return !disables.includes("ALL") && !disables.includes("NEW_DM");
    },
    enabled: isSignedIn && !!addr,
    staleTime: 5 * 60_000,
  });
  if (!addr || addr === me) return false;
  if (!isSignedIn) return true;
  return data === true;
}
