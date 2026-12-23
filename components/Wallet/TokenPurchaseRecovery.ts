import { useEffect } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "../../context/AuthContext";

export const TOKEN_PACKS_QUERY = "token-store-packs";

/**
 * Credits Token packs that were paid for but never reported (app closed mid
 * purchase, no network, Ask to Buy or a pending payment that cleared later).
 * Runs at launch, when the app comes back to the front and when the store
 * says a purchase finished.
 */
export function TokenPurchaseRecovery() {
  const queryClient = useQueryClient();
  const { isSignedIn: signedIn } = useAuthState();
  useEffect(() => {
    if (!signedIn) return;
    const { TOKEN_STORE_AVAILABLE, getTokenPacks, onStoreTokenPurchase, settleUnfinishedTokenPurchases } =
      require("../../libs/token-store") as typeof import("../../libs/token-store");
    if (!TOKEN_STORE_AVAILABLE) return;
    const { APP_TOKENS_QUERY_KEY } = require("../../hooks/useAppTokens") as typeof import("../../hooks/useAppTokens");
    let running = false;
    const settle = () => {
      if (running) return;
      running = true;
      queryClient.fetchQuery({ queryKey: [TOKEN_PACKS_QUERY], queryFn: getTokenPacks, staleTime: 5 * 60_000 })
        .then(settleUnfinishedTokenPurchases)
        .then(count => { if (count) void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] }); })
        .catch(() => {})
        .finally(() => { running = false; });
    };
    const offStore = onStoreTokenPurchase(settle);
    const foreground = AppState.addEventListener("change", state => { if (state === "active") settle(); });
    settle();
    return () => { offStore(); foreground.remove(); };
  }, [queryClient, signedIn]);
  return null;
}
