import { useQuery } from "@tanstack/react-query";
import { TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useAuthState, useUser } from "../context/AuthContext";
import { storage } from "../libs/storage";
import { getAppTokensConfig, getAppTokenStakingStats, getMyAppTokens } from "../services/app-tokens.service";

export const APP_TOKENS_QUERY_KEY = "app-tokens-me";
export const APP_TOKEN_STAKING_STATS_KEY = "app-token-staking-stats";

const LAST_CONFIG_KEY = "app-tokens-config-v1";
type AppTokensConfig = Awaited<ReturnType<typeof getAppTokensConfig>>;

/** What the server said last time, on this phone. */
function lastConfig(): AppTokensConfig | undefined {
  try {
    const raw = storage.getString(LAST_CONFIG_KEY);
    return raw ? JSON.parse(raw) as AppTokensConfig : undefined;
  } catch {
    return undefined;
  }
}

async function loadConfig(): Promise<AppTokensConfig> {
  const config = await getAppTokensConfig();
  try { storage.set(LAST_CONFIG_KEY, JSON.stringify(config)); } catch { /* Only a head start for next time. */ }
  return config;
}

/**
 * Whether app tokens are switched on. The server decides, for web and the app
 * at once. In the App Store build only once Tokens are sold through Apple's
 * In-App Purchase (App Store 3.1.1), see TOKEN_SPENDING_ENABLED.
 */
export function useAppTokensConfig(enabled = true) {
  return useQuery({
    queryKey: ["app-tokens-config"],
    queryFn: loadConfig,
    // Last time's answer until the server gives today's: "Buy tokens" and the
    // Token balance came in late and moved what was already on screen.
    placeholderData: lastConfig,
    staleTime: 5 * 60_000,
    retry: false,
    enabled: enabled && TOKEN_SPENDING_ENABLED,
  });
}

export function useAppTokensEnabled(): boolean {
  return useAppTokensConfig().data?.enabled === true && TOKEN_SPENDING_ENABLED;
}

/** The signed-in account's app-token balance and latest movements. */
export function useAppTokens(enabled = true, purpose?: "tip") {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const address = user?.walletAddress || user?.address;
  return useQuery({
    queryKey: [APP_TOKENS_QUERY_KEY, address?.toLowerCase() ?? null],
    queryFn: getMyAppTokens,
    enabled: enabled && isSignedIn && !!address,
    // Recheck on opening a tip, even if the last read was a recent zero.
    staleTime: purpose === "tip" ? 0 : 15_000,
    retry: false,
  });
}

/**
 * Still finding out which balance is the real one, or how much is on it. Draw a
 * placeholder until then: the old holdings, and then a 0, stood there for a
 * moment first and read as money gone missing.
 */
export function useAppTokensSettling(): boolean {
  const config = useAppTokensConfig();
  const on = useAppTokensEnabled();
  const mine = useAppTokens(on);
  return TOKEN_SPENDING_ENABLED && (config.isLoading || (on && mine.isLoading));
}

/** We asked and got no answer: the balance is a dash, never a 0. */
export function useAppTokensUnknown(): boolean {
  const config = useAppTokensConfig();
  const on = useAppTokensEnabled();
  const mine = useAppTokens(on);
  return TOKEN_SPENDING_ENABLED && (on ? !mine.data : !config.data);
}

/** Everyone's staked tokens and how many people stake, for the staking tab. */
export function useAppTokenStakingStats(enabled = true) {
  return useQuery({
    queryKey: [APP_TOKEN_STAKING_STATS_KEY],
    queryFn: getAppTokenStakingStats,
    enabled: enabled && TOKEN_SPENDING_ENABLED,
    staleTime: 60_000,
    retry: 1,
  });
}
