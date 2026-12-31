import { useQuery } from "@tanstack/react-query";
import { useUser } from "../context/AuthContext";
import { lookupPerson } from "../libs/person-lookup";
import { getAvatarUrl } from "../libs/misc";

export function socialAvatarKey(address: string, viewer?: string | null) {
  return ["social-avatar", address.toLowerCase(), viewer?.toLowerCase() || ""];
}

export function useSocialAvatar(address?: string | null, fallback?: string) {
  const user = useUser();
  const key = address?.toLowerCase() || "";
  const viewer = (user?.address || user?.walletAddress)?.toLowerCase();
  const own = !!key && key === viewer;
  // lookupPerson batches all wallets requested in the same render. Keep
  // local upload previews out of the public account results.
  const { data } = useQuery({
    queryKey: socialAvatarKey(key, viewer),
    queryFn: async () => (await lookupPerson(key))?.avatarImageUrl ?? null,
    enabled: !!key && !own,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
  const path = own ? user?.avatarImageUrl : data;
  return path ? getAvatarUrl(path) : fallback;
}
