import { getAuthToken, tokenAddress } from './auth.utils';

/**
 * A post whose creator is trying several covers or titles. The API sends the
 * other versions beside its own: `postTest: { covers?, titles? }`. Each viewer
 * gets one of them, always the same one, put in place of the post's own cover
 * and title right where a response comes in, so every card, page and player
 * shows it without knowing. Version 0 is the post's own; the creator always
 * sees their own. Same rules as web (src/lib/post-test.ts).
 *
 * What was shown travels with the reach and watch time reports, which is all
 * the server counts from.
 */
export interface ShownVersion { c?: number; n?: number }
interface PostTestVersions { covers?: string[]; titles?: string[]; /** Noted on the row once a version is on it. */ shown?: ShownVersion }
type Row = Record<string, unknown> & { postTest: PostTestVersions };

const shown = new Map<string, ShownVersion>();

/** The same person gets the same version on every device: signed in, the account decides. */
export function versionFor(viewer: string, tokenId: string | number, part: 'cover' | 'title', versions: number): number {
  let h = 2166136261;
  for (const char of `${part}:${tokenId}:${viewer}`) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) % versions;
}

function tested(value: unknown, depth: number, found: Row[]): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) tested(entry, depth, found);
    return;
  }
  const row = value as Row;
  if (row.postTest && typeof row.minter === 'string') found.push(row);
  if (depth <= 0) return;
  for (const child of Object.values(row)) if (child && typeof child === 'object') tested(child, depth - 1, found);
}

function show(row: Row, me: string | null, viewer: string): void {
  const test = row.postTest;
  if ((row.minter as string).toLowerCase() === me) return;
  const id = row.tokenId as string | number;
  const versions: ShownVersion = {};
  if (test.covers?.length) {
    versions.c = versionFor(viewer, id, 'cover', test.covers.length + 1);
    if (versions.c) row.imageUrl = test.covers[versions.c - 1];
  }
  if (test.titles?.length) {
    versions.n = versionFor(viewer, id, 'title', test.titles.length + 1);
    if (versions.n) row.name = test.titles[versions.n - 1];
  }
  shown.set(String(id), versions);
  row.postTest = { ...test, shown: versions };
}

/**
 * Puts this viewer's version on every post of an API response. Undefined, so
 * nothing to wait for, when no post in it is being tested.
 */
export function showTestVersions(response: unknown): Promise<void> | undefined {
  const rows: Row[] = [];
  try { tested(response, 3, rows); } catch { return undefined; }
  if (!rows.length) return undefined;
  return (async () => {
    const me = tokenAddress(await getAuthToken());
    // Lazy, like the reach beacon: keeps the anon id module out of tests that never need it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getAnonViewerId } = require('../services/anonView.service') as typeof import('../services/anonView.service');
    const viewer = me ?? await getAnonViewerId();
    for (const row of rows) show(row, me, viewer);
  })().catch(() => { /* The post's own cover and title do as well. */ });
}

/** Which versions of a post were shown here, for the reports. Empty for any other post. */
export function shownTestVersion(tokenId: string | number): ShownVersion {
  return shown.get(String(tokenId)) ?? {};
}
