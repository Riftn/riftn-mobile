import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  NativeSyntheticEvent,
  TextInputSelectionChangeEventData,
} from "react-native";
import { pageMentionSearch, type MentionUser } from "../services/mention.service";
import { caretFromEdit } from "../libs/caret-from-edit";
import {
  fetchCommunities,
  fetchPeople,
  guessCommunities,
  guessPeople,
  keepStill,
  rememberMentionPick,
  settledCommunities,
  settledPeople,
  warmMentionPeople,
} from "../libs/mentionPeople";

/**
 * How long after a letter the server is asked. The first letter of a list
 * goes at once; the wait only spaces out the letters that follow it.
 */
const ASK_AFTER_MS = 110;

/** Same rows in the same order: nothing for the list to redraw. */
function sameList(a: MentionUser[], b: MentionUser[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && (a[i].address !== b[i].address || a[i].username !== b[i].username || a[i].isFollowing !== b[i].isFollowing)) return false;
  }
  return true;
}

/**
 * Hook that adds @mention typeahead to any TextInput.
 *
 * Features:
 * - Detects `@query` at cursor → names the phone already knows at once,
 *   then the server's answer when it lands
 * - Stays shut inside an email address and when deleting outside an active query
 * - Also finds public communities and our pages, which insert their
 *   riftn.com link (a card once sent) instead of `@username `
 * - Inserts `@username ` on selection
 * - Backspacing into a filled mention deletes the whole `@username `
 */
export function useMentions(
  text: string,
  setText: (t: string) => void,
  /**
   * People to offer first, before anyone the search finds: in a group chat,
   * the people talking in it. With a pool, a bare "@" already opens the list.
   */
  pool?: MentionUser[],
  /** Also offer communities and pages. On unless a surface only wants people. */
  withLinks = true,
) {
  const poolRef = useRef<MentionUser[] | undefined>(pool);
  poolRef.current = pool;
  const [suggestions, setSuggestions] = useState<MentionUser[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loading, setLoading] = useState(false);

  const selectionRef = useRef({ start: 0, end: 0 });
  const prevTextRef = useRef(text);
  const trackedRef = useRef<Set<string>>(new Set());
  const queryStartRef = useRef(-1);
  const queryRef = useRef("");
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Keep ref synced with actual state (handles cases where setText is rejected).
  // In the same commit as the text, so a late run can never put an older text
  // back over the one just typed and make a backspace look like typing.
  useLayoutEffect(() => {
    prevTextRef.current = text;
  }, [text]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  /** Walk backwards from cursor to find an `@query` at a word boundary. */
  const extractQuery = useCallback(
    (t: string, cursor: number): string | null => {
      let i = cursor - 1;
      while (i >= 0) {
        if (t[i] === "@") {
          // The @ has to start a word. One in the middle of a word is an
          // email address (name@example.com), not a tag.
          if (i === 0 || !/[\w@./]/.test(t[i - 1])) {
            const q = t.slice(i + 1, cursor);
            return /^[\w.-]*$/.test(q) ? q : null;
          }
          return null;
        }
        if (!/[\w.-]/.test(t[i])) return null;
        i--;
      }
      return null;
    },
    [],
  );

  const handleChangeText = useCallback(
    (newText: string) => {
      const oldText = prevTextRef.current;

      // ── Whole‑mention deletion ──
      if (newText.length === oldText.length - 1) {
        // Find where the deletion started by diffing
        let ds = 0;
        while (ds < newText.length && newText[ds] === oldText[ds]) ds++;

        for (const uname of [...trackedRef.current]) {
          const m = `@${uname}`;
          const mi = oldText.lastIndexOf(m, ds);
          if (mi >= 0 && ds >= mi && ds <= mi + m.length &&
              !/[\w.-]/.test(oldText[mi + m.length] ?? "") &&
              newText === oldText.slice(0, ds) + oldText.slice(ds + 1) &&
              (ds < mi + m.length || oldText[ds] === " ")) {
            const trailing = oldText[mi + m.length] === " " ? 1 : 0;
            const result =
              oldText.slice(0, mi) + oldText.slice(mi + m.length + trailing);
            trackedRef.current.delete(uname);
            prevTextRef.current = result;
            setText(result);
            setShowSuggestions(false);
            setSuggestions([]);
            return;
          }
        }
      }

      prevTextRef.current = newText;
      setText(newText);
      // Somebody is writing: have their own people ready before the @.
      if (newText) warmMentionPeople();

      const cursor = caretFromEdit(oldText, newText, selectionRef.current);
      const q = extractQuery(newText, cursor);
      const start = q == null ? -1 : cursor - q.length - 1;

      // Backspace can shorten the active query, but shouldn't open a new one.
      const shortening = q && start === queryStartRef.current && q.length < queryRef.current.length;
      if (newText.length < oldText.length && !shortening) {
        queryStartRef.current = -1;
        queryRef.current = "";
        setShowSuggestions(false);
        setSuggestions([]);
        setLoading(false);
        if (timerRef.current) clearTimeout(timerRef.current);
        return;
      }

      const local = q != null ? poolMatches(poolRef.current, q) : [];
      queryStartRef.current = start;
      if (q != null) {
        const opening = queryRef.current === "";
        queryRef.current = q;
        if (timerRef.current) clearTimeout(timerRef.current);
        const needle = q.toLowerCase();

        // The list as the phone can draw it this instant: the group's own
        // people, then the server's answer if it already gave one for these
        // letters, else everyone it knows who fits them. Communities and our
        // pages follow, which type their riftn.com link instead of an @.
        const seen = new Set(local.map((u) => u.username.toLowerCase()));
        const pages = withLinks && needle ? pageMentionSearch(q) : [];
        const needPeople = !!needle && !settledPeople(needle);
        const needCommunities = withLinks && !!needle && !settledCommunities(needle);
        let peoplePending = needPeople;
        let communitiesPending = needCommunities;
        // Each group waits for the one above it to be complete, and a row on
        // screen keeps its place until another letter is typed, so nothing
        // slides away from under the finger.
        const compose = () => {
          const people = needle ? settledPeople(needle) ?? guessPeople(needle) : guessPeople("");
          const communities = withLinks && needle && !peoplePending ? settledCommunities(needle) ?? guessCommunities(needle) : [];
          return [
            ...local,
            ...people.filter((u) => !seen.has(u.username.toLowerCase())),
            ...communities,
            ...(peoplePending || communitiesPending ? [] : pages),
          ];
        };
        let shown: MentionUser[] = [];
        const show = (pending: boolean) => {
          const next = keepStill(shown, compose());
          shown = next;
          setSuggestions((current) => (sameList(current, next) ? current : next));
          // While an answer is still due the list stays up, so it does not
          // blink shut and open again between two letters.
          setShowSuggestions(pending || next.length > 0);
          setLoading(pending);
        };

        if (q.length === 0) {
          show(false);
          return;
        }
        show(needPeople);
        if (!needPeople && !needCommunities) return;

        timerRef.current = setTimeout(() => {
          if (queryRef.current !== q) return;
          // Each shows as it lands: the community lookup is the slower of the
          // two and no longer holds the people back.
          if (needPeople) {
            const landed = () => {
              peoplePending = false;
              if (queryRef.current === q) show(false);
            };
            fetchPeople(needle).then(landed, landed);
          }
          if (needCommunities) {
            const landed = () => {
              communitiesPending = false;
              if (queryRef.current === q) show(peoplePending);
            };
            fetchCommunities(needle).then(landed, landed);
          }
        }, opening ? 0 : ASK_AFTER_MS);
      } else {
        queryStartRef.current = -1;
        queryRef.current = "";
        setShowSuggestions(false);
        setSuggestions([]);
        if (timerRef.current) clearTimeout(timerRef.current);
      }
    },
    [setText, extractQuery, withLinks],
  );

  const handleSelectionChange = useCallback(
    (e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
      selectionRef.current = e.nativeEvent.selection;
    },
    [],
  );

  /** Replace the in‑progress `@query` with `@username `. */
  const selectMention = useCallback(
    (user: MentionUser) => {
      const cur = prevTextRef.current;
      const q = queryRef.current;
      const start = queryStartRef.current;
      if (start < 0 || !cur.startsWith(`@${q}`, start)) return;

      // A community or a page types its link; only people are tracked for
      // the whole-mention backspace.
      const after = cur.slice(start + 1 + q.length);
      const replacement = (user.insertText ?? `@${user.username}`) + (/^[\s.,!?;:)\]}]/.test(after) ? '' : ' ');
      const result =
        cur.slice(0, start) + replacement + after;

      if (!user.insertText) trackedRef.current.add(user.username);
      rememberMentionPick(user);
      prevTextRef.current = result;
      setText(result);
      setShowSuggestions(false);
      setSuggestions([]);
      queryStartRef.current = -1;
      queryRef.current = "";
    },
    [setText],
  );

  /** Call after sending / clearing the input. */
  const reset = useCallback(() => {
    trackedRef.current.clear();
    setShowSuggestions(false);
    setSuggestions([]);
    queryStartRef.current = -1;
    queryRef.current = "";
  }, []);

  return {
    handleChangeText,
    handleSelectionChange,
    selectionRef,
    suggestions,
    showSuggestions,
    selectMention,
    loading,
    reset,
  };
}

/** Pool entries whose username or name starts with the query (a word of it). */
function poolMatches(pool: MentionUser[] | undefined, q: string): MentionUser[] {
  if (!pool?.length) return [];
  const needle = q.toLowerCase();
  return pool
    .filter((u) => {
      if (!u.username) return false;
      if (!needle) return true;
      if (u.username.toLowerCase().startsWith(needle)) return true;
      return (u.displayName || "").toLowerCase().split(/\s+/).some((w) => w.startsWith(needle));
    })
    .slice(0, 8);
}
