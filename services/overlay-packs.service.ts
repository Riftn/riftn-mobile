/**
 * Overlay looks creators share, and the typefaces and moving pictures they
 * bring. Sharing is free: nothing here has a price. The twin of dehubweb
 * src/lib/api/dehub/overlay-packs.ts.
 *
 * What comes back is somebody else's work, so it goes through the same reader
 * as a pack from a file: unknown names are dropped, numbers are clamped, and
 * fonts and pictures only load from the folders uploads go to.
 */
import { apiClient } from '../libs/api.client';
import { xhrUploadFormData } from '../libs/xhr-upload';
import { isOwnFont, isSheet, readCreatorPack, readOwnFont, type CreatorPack, type OwnFont } from '../libs/live-overlay/fx/config';

const body = (res: any) => {
  const inner = res?.data ?? res;
  return inner && typeof inner === 'object' && 'result' in inner ? inner.result : inner;
};
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = async <T,>(path: string, method: Method = 'GET', send?: unknown, isAuthRequired = true): Promise<T> =>
  body(await apiClient.fetch<any>(`/live-overlay${path}`, { method, ...(send !== undefined && { body: send }), isAuthRequired, quiet: true }));

/** A route this server does not have. The studio leaves that part out until it does. */
export const isMissing = (err: unknown): boolean => (err as { status?: number })?.status === 404;
export const errorCode = (err: unknown): string => String((err as { code?: string })?.code ?? '');

export type PackSort = 'new' | 'top';
export const REPORT_REASONS = ['spam', 'offensive', 'stolen', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const FONT_LICENSES = ['own', 'open', 'commercial'] as const;
export type FontLicense = (typeof FONT_LICENSES)[number];
export type ShareStatus = 'published' | 'unpublished' | 'held' | 'removed';

export interface LicensedFont extends OwnFont {
  license: FontLicense;
}
export interface SharedPack {
  id: string;
  version: number;
  /** The look itself, ready to be worn. Its id is the shared one's. */
  pack: CreatorPack;
  font: OwnFont | null;
  creator: { address: string; username?: string; displayName?: string; avatarImageUrl?: string };
  imports: number;
  mine: boolean;
}
export interface MySharedPack extends SharedPack {
  sourceId: string;
  status: ShareStatus;
}
export interface ReportedPack extends MySharedPack {
  reports: number;
  reasons: Array<{ reason: string; details?: string }>;
}

type Raw = Record<string, any>;

export function readShared(raw: Raw): SharedPack | null {
  const font = raw?.font ? readOwnFont(raw.font) : null;
  const look = { ...raw?.look, ...(font && { font: `own:${font.id}` }) };
  const pack = readCreatorPack({ id: raw?.id, name: raw?.name, base: raw?.base, look, from: { id: raw?.id, v: raw?.version } });
  if (!pack) return null;
  return {
    id: pack.id,
    version: Math.max(1, Math.floor(Number(raw.version) || 1)),
    pack,
    font,
    creator: { ...raw.creator, address: String(raw.creator?.address ?? '') },
    imports: Math.max(0, Number(raw.imports) || 0),
    mine: raw.mine === true,
  };
}
const readMine = (raw: Raw): MySharedPack | null => {
  const card = readShared(raw);
  return card && { ...card, sourceId: String(raw.sourceId ?? ''), status: raw.status as ShareStatus };
};
const all = <T,>(rows: unknown, read: (raw: Raw) => T | null): T[] => (Array.isArray(rows) ? rows : []).map(read).filter((x): x is T => x !== null);

export async function browsePacks(sort: PackSort, q: string, cursor?: string): Promise<{ items: SharedPack[]; nextCursor: string | null }> {
  const res = await call<Raw>(`/packs?sort=${sort}${q ? `&q=${encodeURIComponent(q)}` : ''}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, 'GET', undefined, false);
  return { items: all(res?.items, readShared), nextCursor: typeof res?.nextCursor === 'string' ? res.nextCursor : null };
}

/** The newest version of looks that were added from the gallery. */
export async function packVersions(ids: readonly string[]): Promise<Map<string, number>> {
  const rows = await call<Raw[]>(`/packs/versions?ids=${ids.map(encodeURIComponent).join(',')}`, 'GET', undefined, false);
  return new Map((Array.isArray(rows) ? rows : []).filter((r) => r?.available).map((r) => [String(r.id), Number(r.version) || 0]));
}

export const myShared = async () => all(await call<Raw[]>('/mine/packs'), readMine);

/** What is sent to share a look. Its own font goes by id, because the server checks whose it is. */
export function shareBody(pack: CreatorPack): Record<string, unknown> {
  const { font, ...look } = pack.look;
  return { sourceId: pack.id, name: pack.name, base: pack.base, look: { ...look, ...(font && !isOwnFont(font) && { font }) }, ...(isOwnFont(font) && { font: font.slice(4) }) };
}

/** Whether what is shared is what the creator has now. Numbers are kept to four places on the way there. */
export function sameLook(a: CreatorPack, b: CreatorPack): boolean {
  const flat = (p: CreatorPack) => JSON.stringify([p.name, p.base, Object.entries(p.look).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10_000) : v])]);
  return flat(a) === flat(b);
}

export async function sharePack(pack: CreatorPack): Promise<void> {
  await call('/mine/packs', 'POST', shareBody(pack));
}
export async function stopSharing(id: string): Promise<void> {
  await call(`/mine/packs/${encodeURIComponent(id)}`, 'DELETE');
}
export async function takePack(id: string): Promise<SharedPack> {
  const got = readShared(await call<Raw>(`/mine/packs/${encodeURIComponent(id)}/import`, 'POST', {}));
  if (!got) throw new Error('unreadable');
  return got;
}
export async function reportPack(id: string, reason: ReportReason): Promise<void> {
  await call(`/packs/${encodeURIComponent(id)}/report`, 'POST', { reason });
}

export const reportedPacks = async () =>
  all(await call<Raw[]>('/packs/review'), (raw): ReportedPack | null => {
    const card = readMine(raw);
    return card && { ...card, reports: Number(raw.reports) || 0, reasons: Array.isArray(raw.reasons) ? raw.reasons : [] };
  });
export async function moderatePack(id: string, action: 'keep' | 'remove'): Promise<void> {
  await call(`/packs/${encodeURIComponent(id)}/moderate`, 'POST', { action });
}

// ─── Typefaces and moving pictures ───────────────────────────────────────────

const readFont = (raw: Raw): LicensedFont | null => {
  const font = readOwnFont(raw);
  return font && { ...font, license: FONT_LICENSES.includes(raw.license) ? raw.license : 'commercial' };
};
export const myFonts = async () => all(await call<Raw[]>('/mine/fonts'), readFont);

export const MAX_FONT_BYTES = 2 * 1024 * 1024;
/** A picked file, the way React Native puts one in a form. */
export interface PickedFile {
  uri: string;
  name: string;
  type: string;
}
const withFile = (file: PickedFile) => {
  const form = new FormData();
  form.append('file', file as any);
  return form;
};

export async function addFont(file: PickedFile, license: FontLicense): Promise<LicensedFont> {
  const form = withFile(file);
  form.append('license', license);
  form.append('name', Array.from(file.name.replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ')).slice(0, 40).join(''));
  const font = readFont(body(await xhrUploadFormData<Raw>({ endpoint: '/live-overlay/mine/fonts', formData: form })));
  if (!font) throw new Error('unreadable');
  return font;
}
export async function removeFont(id: string): Promise<void> {
  await call(`/mine/fonts/${encodeURIComponent(id)}`, 'DELETE');
}

/** The frames of a moving picture side by side in one still one, which every screen can show. */
export async function makeSheet(file: PickedFile): Promise<string | undefined> {
  const res = body(await xhrUploadFormData<Raw>({ endpoint: '/live-overlay/mine/sheets', formData: withFile(file) }));
  return typeof res?.url === 'string' && isSheet(res.url) ? res.url : undefined;
}

// ─── Being announced ─────────────────────────────────────────────────────────

/** Whether streams may announce the signed-in viewer when they come in. Off until they say so. */
export const getEntrance = async () => (await call<Raw>('/entrance'))?.show === true;
export const setEntrance = async (show: boolean) => (await call<Raw>('/entrance', 'PUT', { show }))?.show === true;

