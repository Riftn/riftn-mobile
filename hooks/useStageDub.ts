import { useEffect, useRef } from "react";
import type { IRtcEngine } from "react-native-agora";
import { TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { enterStageDubRoom, leaveStageDubRoom } from "../libs/stage-dub";
import { useAppTokensConfig } from "./useAppTokens";

/** Tells the translated voice which room the phone is in. Leaving it stops the voice and shows the bill. */
export function useStageDubRoom({ spaceId, wallet, getEngine }: {
  spaceId: string | null;
  wallet: string | null;
  getEngine: () => IRtcEngine;
}) {
  const getEngineRef = useRef(getEngine);
  getEngineRef.current = getEngine;
  useEffect(() => {
    if (!spaceId || !wallet || !TOKEN_SPENDING_ENABLED) return;
    enterStageDubRoom({ spaceId, wallet, getEngine: () => getEngineRef.current() });
    return leaveStageDubRoom;
  }, [spaceId, wallet]);
}

/** Paid from Tokens, so only where Tokens can be spent and the server takes them. */
export function useStageDubOffered(): boolean {
  const { data } = useAppTokensConfig();
  return TOKEN_SPENDING_ENABLED && data?.enabled === true && data.payRiftn === true;
}
