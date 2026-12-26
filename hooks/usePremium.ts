import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useAuthState, useUser } from "../context/AuthContext";
import { toastError } from "../libs/toast";
import { getMyPremium, getPremiumOnSale, type PremiumMe } from "../services/premium.service";
import { APP_TOKENS_QUERY_KEY } from "./useAppTokens";
import { tokenPayErrorKey } from "./useTokenCheckout";

/** The signed-in person's Premium, and one way to change it. */
export function usePremium() {
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const address = (user?.walletAddress || user?.address)?.toLowerCase();
  const client = useQueryClient();
  const queryKey = ["premium-me", address ?? null];
  const signedIn = isSignedIn && !!address;
  const { data: me } = useQuery({ queryKey, queryFn: getMyPremium, enabled: signedIn, staleTime: 30_000, retry: 1 });
  const { data: onSale = false } = useQuery({
    queryKey: ["premium-on-sale"], queryFn: getPremiumOnSale, enabled: TOKEN_SPENDING_ENABLED, staleTime: 60_000, retry: 1,
  });

  const change = useMutation({
    mutationFn: (act: () => Promise<PremiumMe>) => act(),
    onSuccess: (next) => {
      client.setQueryData(queryKey, next);
      void client.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
    },
    onError: (error: unknown) => {
      const key = tokenPayErrorKey(error);
      if (key) toastError(null, t(key));
      else toastError(error, t("premiumPlan.failed"));
      void client.invalidateQueries({ queryKey });
    },
  });
  return { me: signedIn ? me : undefined, onSale: onSale && TOKEN_SPENDING_ENABLED, change };
}
