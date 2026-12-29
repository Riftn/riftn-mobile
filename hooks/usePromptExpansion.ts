import { useLayoutEffect, useRef, useState } from 'react';
import { useAccountDraftKey } from './useDraftState';
import { FEATURE_PROMPT_MAX_LENGTH } from '../libs/feature-prompt';
import { enhanceText } from '../services/ai.service';

export function usePromptExpansion(
  text: string,
  setText: (update: (current: string) => string) => void,
  onError: () => void,
) {
  const account = useAccountDraftKey('build-expansion');
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<{ original: string; expanded: string; account: typeof account } | null>(null);
  const canUndo = undo !== null && undo.account === account && undo.expanded === text;

  // Edits, dictation, translation and profile changes invalidate the old result.
  useLayoutEffect(() => {
    setBusy(false);
    setUndo(previous => previous?.account === account && previous.expanded === text ? previous : null);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [text, account]);

  const toggle = async () => {
    if (pending.current || !text.trim()) return;
    if (canUndo) {
      setText(current => current === text ? undo.original : current);
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    const timer = setTimeout(() => request.abort(), 45_000);
    try {
      const expanded = await enhanceText(text, 'build-request', undefined, request.signal);
      if (pending.current !== request) return;
      if (!expanded || expanded === text.trim() || expanded.length > FEATURE_PROMPT_MAX_LENGTH) {
        onError();
        return;
      }
      setUndo({ original: text, expanded, account });
      setText(current => current === text ? expanded : current);
    } catch {
      if (pending.current === request) onError();
    } finally {
      clearTimeout(timer);
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  };

  return { busy, canUndo, toggle };
}
