import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useUser } from "../../context/AuthContext";
import { getAuthToken, getAuthUser, tokenAddress, userAddresses } from "../../libs/auth.utils";
import type { MentionUser } from "../../services/mention.service";
import { getCloseFriends, setCloseFriends, type StoryAuthor } from "../../services/stories.service";

const asPerson = (friend: StoryAuthor) => ({
  address: friend.address, username: friend.username || "", displayName: friend.displayName || "",
  avatarImageUrl: friend.avatarImageUrl || "", isFollowing: false,
} as MentionUser);

// A reopened editor must read after the last explicit replacement, even if
// the previous editor closed while its request was still in flight.
// Keep the last void promise as a revision marker after it settles. A
// queued upload from an older editor can outlive the entire next save.
const writes = new Map<string, Promise<void>>();

async function checkOwner(owner: string) {
  const user = await getAuthUser<{ walletAddress?: string; address?: string }>();
  const issued = tokenAddress(await getAuthToken());
  if (!owner || (user?.walletAddress || user?.address)?.toLowerCase() !== owner ||
      !issued || !userAddresses(user).includes(issued)) throw new Error();
}

function matches(friends: StoryAuthor[], expected: string[]) {
  const actual = new Set(friends.map(friend => friend.address.toLowerCase()));
  return friends.length === expected.length && actual.size === expected.length && expected.every(address => actual.has(address));
}

export function useCloseFriends(enabled: boolean, onError: () => void) {
  const user = useUser();
  const owner = (user?.walletAddress || user?.address || "").toLowerCase();
  const session = useMemo(() => ({
    revision: writes.get(owner), active: false, saved: Promise.resolve(true), flush: () => {},
  }), [owner]);
  const [list, setList] = useState<{ session: typeof session; people: MentionUser[] }>();
  const people = list?.session === session ? list.people : null;
  const current = useRef(session);
  const report = useRef(onError);
  useLayoutEffect(() => { report.current = onError; });
  useLayoutEffect(() => {
    current.current = session;
    session.active = true;
    return () => { session.active = false; };
  }, [session]);

  useEffect(() => {
    if (!enabled || !owner || people !== null) return;
    let cancelled = false;
    async function load() {
      const revision = writes.get(owner);
      await revision;
      await checkOwner(owner);
      if (cancelled) return;
      const { friends } = await getCloseFriends();
      await checkOwner(owner);
      if (cancelled) return;
      if (revision !== writes.get(owner)) throw new Error();
      session.revision = revision;
      setList({ session, people: friends.map(asPerson) });
    }
    load().catch(() => { if (!cancelled) report.current(); });
    return () => { cancelled = true; };
  }, [enabled, owner, people, session, report]);

  function changeCloseFriends(next: MentionUser[]) {
    if (!session.active || !owner || !people) return;
    if (session.revision !== writes.get(owner)) return report.current();
    const addresses = next.map(person => person.address.toLowerCase());
    setList({ session, people: next });
    // Keep the editor's 500 ms debounce. Share flushes it immediately.
    session.flush();
    const delay = new Promise<void>(resolve => {
      const timer = setTimeout(resolve, 500);
      session.flush = () => { clearTimeout(timer); resolve(); };
    });
    const previous = writes.get(owner) ?? Promise.resolve();
    const saved: Promise<boolean> = previous.then(async () => {
      await delay;
      if (current.current !== session || session.saved !== saved) return false;
      await checkOwner(owner);
      if (current.current !== session || session.saved !== saved) return false;
      const { friends } = await setCloseFriends(addresses);
      await checkOwner(owner);
      if (!matches(friends, addresses)) throw new Error();
      return true;
    }).catch(() => {
      if (session.active && session.saved === saved) report.current();
      return false;
    });
    session.saved = saved;
    session.revision = saved.then(() => {});
    writes.set(owner, session.revision);
  }

  // Capture the exact edit at Share. Never substitute a later audience or
  // retry a failed replacement as a side effect of publishing.
  const saved = session.saved;
  async function confirmCloseFriends() {
    if (!people?.length || session.saved !== saved || !session.active) throw new Error();
    session.flush();
    if (!(await saved)) throw new Error();
    await checkOwner(owner);
    const revision = session.revision;
    if (!session.active || session.saved !== saved || writes.get(owner) !== revision) throw new Error();
    const expected = people.map(person => person.address.toLowerCase());
    return async () => {
      if (writes.get(owner) !== revision) throw new Error();
      await checkOwner(owner);
      const { friends } = await getCloseFriends();
      await checkOwner(owner);
      if (writes.get(owner) !== revision || !matches(friends, expected)) throw new Error();
    };
  }

  return { closeFriends: people, changeCloseFriends, confirmCloseFriends };
}
