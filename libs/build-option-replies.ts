import { isAssistantAddress } from './assistant';

interface BuildComment {
  id: string;
  feature_request_id: string;
  parent_id: string | null;
  wallet_address: string;
  content: string;
  created_at: string;
  updated_at?: string | null;
}

// A list of suggestions alone is not a request for a decision. Only accept
// a standalone instruction with an explicit set of letter or number keys.
function offeredKeys(text: string): Set<string> | undefined {
  const instruction = /^(?:please +)?(?:reply with|respond with|choose|pick) +(?:option +)?(.+?)[.!?]?$/i;
  const prompts = text.split(/\r?\n/).map(line => instruction.exec(line.trim())).filter(Boolean);
  if (prompts.length !== 1) return;
  const options = prompts[0]?.[1].toUpperCase();
  if (!options) return;

  // Require "A or B", "A, B, or C" or "1/2/3", never free-form labels.
  const list = /^[A-Z1-9](?: *, *[A-Z1-9])* *,? +OR +[A-Z1-9]$/;
  const slashList = /^[A-Z1-9](?: *\/ *[A-Z1-9])+$/;
  if (!list.test(options) && !slashList.test(options)) return;
  const keys = options.split(/ *,? +OR +| *[,/] */);
  const unique = new Set(keys);
  if (unique.size !== keys.length) return;
  if (keys.some(key => /\d/.test(key)) && keys.some(key => /[A-Z]/.test(key))) return;
  return unique;
}

/**
 * Return comment IDs with no recognized author selection in a complete Build
 * discussion. Pass raw rows, preserving parent IDs even for nested replies.
 * Pass undefined for missing or partial data. This does not infer a DM response.
 */
export function pendingBuildOptionIds(
  request: { id: string; author_wallet_address: string },
  comments: readonly BuildComment[] | undefined,
): string[] | undefined {
  const author = request.author_wallet_address.toLowerCase();
  if (!comments || !request.id || !author || isAssistantAddress(author)) return;

  const pending = new Map<string, { keys: Set<string>; since: number }>();
  for (const row of comments) {
    if (row.feature_request_id !== request.id || !row.id || !isAssistantAddress(row.wallet_address)) continue;
    const keys = offeredKeys(row.content);
    const since = Date.parse(row.updated_at ?? row.created_at);
    if (keys && Number.isFinite(since)) pending.set(row.id, { keys, since });
  }

  for (const row of comments) {
    if (row.feature_request_id !== request.id || !row.parent_id || row.wallet_address.toLowerCase() !== author) continue;
    const prompt = pending.get(row.parent_id);
    const sent = Date.parse(row.created_at);
    if (!prompt || !Number.isFinite(sent) || sent <= prompt.since) continue;
    // Both clients can add @assistant when replying to the bot.
    const answer = /^(?:@assistant\s+)?(?:option\s+)?([a-z1-9])[.!]?$/i.exec(row.content.trim());
    if (answer && prompt.keys.has(answer[1].toUpperCase())) pending.delete(row.parent_id);
  }
  return [...pending.keys()];
}
