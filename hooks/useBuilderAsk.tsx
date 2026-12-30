/** Sends a prompt to the builder. Too little balance opens the top-up; anything else says what went wrong. */
import React, { useState } from "react";
import SubscriptionCreditsTopUpSheet from "../components/SubscriptionCreditsTopUpSheet";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import { toastError } from "../libs/toast";

export function useBuilderAsk() {
  const [sending, setSending] = useState(false);
  const [topUp, setTopUp] = useState(false);
  /** True when it went through. */
  const ask = async (run: () => Promise<unknown>) => {
    setSending(true);
    try {
      await run();
      return true;
    } catch (e) {
      if ((e as { status?: number }).status === 402 && DIGITAL_PURCHASES_ENABLED) setTopUp(true);
      // The balance message ends in a web link; the words before it are enough here.
      else toastError((e instanceof Error ? e.message : String(e)).replace(/\s*Top up at \S+$/, ""));
      return false;
    } finally {
      setSending(false);
    }
  };
  const topUpSheet = topUp ? <SubscriptionCreditsTopUpSheet visible onClose={() => setTopUp(false)} /> : null;
  return { ask, sending, topUpSheet };
}
