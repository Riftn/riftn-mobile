import { useDraftState } from '../hooks/useDraftState';
import { useState } from 'react';
import { CHAT_LIMIT, cleanLinks, insertLine, prepareDraft, toolCopy, type SavedLine, type Tool } from './community-tools';

export interface ChatToolsProps {
  room: string;
  draft: string;
  language: string;
  change: (value: string) => void;
}

export function useCommunityTools({ room, draft, language, change }: ChatToolsProps) {
  const copy = toolCopy(language);
  const [lines, setLines] = useDraftState<SavedLine[]>('community:' + room + ':tools', []);
  const [open, setOpen] = useState(false);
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
  return {
    copy, lines, error, open, apply, save, canSave,
    canClean: open && cleanLinks(draft) !== draft,
    toggle: () => { setOpen(!open); setError(''); },
    undo: last && last.after === draft ? () => { change(last.before); setLast(null); setError(''); } : null,
    insert: (line: SavedLine) => replace(insertLine(draft, line.value)),
    check: (index: number) => setLines(lines.map((line, i) => index === i ? { ...line, done: !line.done } : line)),
    remove: (index: number) => setLines(lines.filter((_, i) => i !== index)),
  };
}
