import { useDraftState } from '../hooks/useDraftState';
import { useEffect, useState } from 'react';
import { ballotLabels, singleBallot } from './community-choices';
import { linkedDraft, localSuggestions, sessionLabels, sprintEnd, sprintInvite, type ReplySource } from './community-sessions';
import { availableTimes, countWords, remainingTime, roomLabels, sharedGames } from './community-extras';
import { CHAT_LIMIT, cleanLinks, insertLine, prepareDraft, toolCopy, type SavedLine, type Tool } from './community-tools';

export interface ChatToolsProps {
  source: ReplySource | null;
  clearReply: () => void;
  cleanOnSend: boolean;
  toggleCleaning: () => void;
  room: string;
  draft: string;
  language: string;
  change: (value: string) => void;
  /** Open state when the tools button lives elsewhere (the chat's top bar). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function useCommunityTools({ room, draft, language, change, source, clearReply, open: shownOpen, onOpenChange }: ChatToolsProps) {
  const session = sessionLabels(language);
  const invitation = source?.text.startsWith('✍️ Riftn · ') ? sprintEnd(source.text, Date.now()) : null;
  const localTimes = source && /^[1-6]️⃣ /.test(source.text) ? localSuggestions(source.text, language) : null;
  const copy = toolCopy(language);
  const ballot = ballotLabels(language);
  const extra = roomLabels(language);
  const [query, setQuery] = useState('');
  const [sprint, setSprint] = useState<{ end: number; initial: number; result?: number } | null>(null);
  const [now, setNow] = useState(0);
  const running = !!sprint && sprint.result === undefined;
  const words = sprint ? Math.max(0, countWords(draft) - sprint.initial) : 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (sprint && running && now >= sprint.end) setSprint({ ...sprint, result: words });
  }, [sprint, running, now, words]);
  const [lines, setLines] = useDraftState<SavedLine[]>('community:' + room + ':tools', []);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = shownOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [error, setError] = useState('');
  const [last, setLast] = useState<{ before: string; after: string } | null>(null);
  const canSave = !!draft.trim() && lines.length < 50 && draft.length <= CHAT_LIMIT &&
    lines.reduce((n, line) => n + line.value.length, draft.length) <= 80_000;
  function replace(next: string) {
    if (next.length > CHAT_LIMIT) { setError(copy.long); return; }
    setError('');
    setLast({ before: draft, after: next });
    change(next);
  }
  function apply(tool: Tool) {
    const result = prepareDraft(tool, draft, language);
    if ('error' in result) setError(result.error);
    else replace(result.text);
  }
  function save(kind: SavedLine['kind']) {
    if (!canSave) return;
    setLines([{ kind, value: draft.trim() }, ...lines]);
    setError('');
    setLast(null);
    change('');
  }
  const tasks = lines.filter(line => line.kind === 'task');
  const needle = lines.length > 1 ? query.trim().toLowerCase() : '';
  return {
    session, localTimes,
    ballot,
    onePick: (games: boolean) => {
      const text = singleBallot(draft, language, games);
      if (text) replace(text);
      else if (games && !sharedGames(draft)?.length) setError(extra.gameHint);
      else setError(ballot.invalid);
    },
    linked: source?.link ? () => {
      const value = linkedDraft(draft, source);
      if (!value) { setError(copy.long); return; }
      replace(value);
      clearReply();
    } : null,
    canInvite: !draft && !source && !sprint,
    invite: (minutes: number) => {
      if (!draft && !source && !sprint) replace(sprintInvite(minutes, language, Date.now()));
    },
    join: source && invitation && !sprint ? () => {
      const start = Date.now();
      const end = sprintEnd(source.text, start);
      if (!end) { setError(session.ended); setOpen(true); return; }
      setNow(start);
      setSprint({ end, initial: countWords(draft) });
      clearReply();
    } : null,
    copy, lines, error, open, apply, save, canSave, extra, query, setQuery,
    matches: lines.map((line, i) => ({ line, i })).filter(({ line }) => !needle || line.value.toLowerCase().includes(needle)),
    tasks: tasks.length,
    list: () => replace(insertLine(draft, tasks.map(line => (line.done ? '☑ ' : '☐ ') + line.value).join('\n'))),
    games: () => {
      const games = sharedGames(draft);
      if (!games?.length) setError(games ? extra.none : extra.gameHint);
      else replace(games.join('\n'));
    },
    times: () => {
      const times = availableTimes(draft);
      if (!times) setError(extra.timeHint);
      else replace(times);
    },
    sprint: sprint ? (sprint.result === undefined ? remainingTime(sprint.end, now) : extra.done) +
      ' · ' + (sprint.result ?? words) + ' ' + extra.words : '',
    begin: (minutes: number) => {
      const start = Date.now();
      setNow(start);
      setSprint({ end: start + minutes * 60000, initial: countWords(draft) });
    },
    stop: () => setSprint(null),
    canClean: open && cleanLinks(draft) !== draft,
    toggle: () => { setOpen(!open); setError(''); setQuery(''); },
    undo: last && last.after === draft ? () => { change(last.before); setLast(null); setError(''); } : null,
    insert: (line: SavedLine) => replace(insertLine(draft, line.value)),
    check: (index: number) => setLines(lines.map((line, i) => index === i ? { ...line, done: !line.done } : line)),
    remove: (index: number) => setLines(lines.filter((_, i) => i !== index)),
  };
}
