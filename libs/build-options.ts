import { pendingBuildOptionIds } from './build-option-replies';

interface RequestRow {
  id: string;
  title: string;
  status: string;
  author_wallet_address: string;
  is_private?: boolean | null;
}

type CompleteThread = Parameters<typeof pendingBuildOptionIds>[1];

export interface OptionsPage {
  // Captured locally when the fetch starts, never inferred from the current screen.
  scope: string;
  viewer: string | null;
  cursor: string | null;
  nextCursor: string | null;
  items: readonly { requestId: string; promptId: string }[];
}

export interface OptionsSource {
  viewer: string | null;
  scope: string;
  pages: readonly OptionsPage[];
  // Current authorized, filtered board projection for this query, including
  // early-access checks. Never look up a request in an unscoped cache.
  visible: ReadonlyMap<string, RequestRow>;
  // Explicit per-request grants for authorized team members.
  privateGrants?: ReadonlySet<string>;
  completeThreads?: ReadonlyMap<string, CompleteThread>;
}

const active = new Set(['open', 'under_review', 'planned', 'in_progress']);

/** Only the server can nominate a prompt. Local data can veto a stale result. */
export function buildOptions(source: OptionsSource) {
  const { scope, pages, visible, completeThreads } = source;
  const viewer = source.viewer?.toLowerCase() || null;
  if (!scope || !pages.length) return null;

  const rows: { requestId: string; promptId: string; title: string; waiting: boolean }[] = [];
  const seen = new Set<string>();
  const cursors = new Set<string | null>();
  let next: string | null = null;
  for (const page of pages) {
    if (page.scope !== scope || page.viewer !== viewer || page.cursor !== next ||
        cursors.has(page.cursor) || page.items.length > 25) return null;
    cursors.add(page.cursor);
    next = page.nextCursor;
    if (next !== null && (!next || cursors.has(next))) return null;

    for (const { requestId, promptId } of page.items) {
      const row = visible.get(requestId);
      if (!row || row.id !== requestId || !requestId || !promptId || seen.has(requestId)) continue;
      seen.add(requestId);
      if (!active.has(row.status) || !row.author_wallet_address) continue;
      const waiting = viewer === row.author_wallet_address.toLowerCase();
      if (row.is_private !== false && (!viewer || (!waiting && !source.privateGrants?.has(requestId)))) continue;

      // Never fetch a thread to populate the list. Only use complete, current
      // rows already available after viewing or answering this discussion.
      const thread = completeThreads?.get(requestId);
      if (thread && !pendingBuildOptionIds(row, thread)?.includes(promptId)) continue;
      rows.push({
        requestId, promptId, title: row.title,
        waiting,
      });
    }
  }
  return { rows, next };
}
