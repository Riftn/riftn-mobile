import { useEffect, useRef } from "react";
import { useDmContacts } from "../../store/dm.store";
import { justWrittenIn, chatShareTarget, recentShareTargets } from "../../libs/share-targets";
import { clearShareTargets, publishShareTargets, shareTargetsSupported, shareTargetUsed } from "../../modules/media-bridge";

/** The inbox settles in several steps on launch; one write covers them all. */
const SETTLE_MS = 3000;

/**
 * Keeps the phone's share menu in step with this account's recent chats, and
 * empties it when the account signs out or changes, so nobody else on the
 * phone sees who was being talked to.
 */
export function useShareTargets(account: string, userId: string | undefined, booting: boolean) {
  const chats = useDmContacts();
  const published = useRef("");
  const written = useRef("");
  const owner = useRef<string | null>(null);

  useEffect(() => {
    if (booting || !shareTargetsSupported()) return;
    if (owner.current !== account) {
      // The first account of a launch is the one whose chats are already there.
      if (owner.current !== null || !account) clearShareTargets();
      owner.current = account;
      published.current = "";
      written.current = "";
    }
    if (!account) return;
    const timer = setTimeout(() => {
      const targets = recentShareTargets(chats, account, userId);
      const key = JSON.stringify(targets);
      if (targets.length && key !== published.current) {
        published.current = key;
        publishShareTargets(targets);
      }
      const mine = justWrittenIn(chats, account, userId);
      if (mine && mine.messageId !== written.current) {
        written.current = mine.messageId;
        const target = chatShareTarget(mine.chat, account, userId);
        if (target) shareTargetUsed(target);
      }
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [account, booting, chats, userId]);
}
