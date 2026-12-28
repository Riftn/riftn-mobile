/**
 * Riftn Books REST endpoints (/api/books), the app half of the web client
 * (dehubweb src/lib/api/dehub/books.ts). Reading works signed out; the
 * session is sent when there is one, so access, progress and highlights come
 * back for the reader. A locked chapter only ever arrives as a preview.
 */
import { apiClient } from './api.client';
import { getAuthToken } from './auth.utils';
import env from '../config/env';

export type BookMode = 'serial' | 'book' | 'free';
export type ChapterAccess = 'free' | 'open' | 'early' | 'locked' | 'scheduled';
export type HighlightColor = 'yellow' | 'teal' | 'pink';

export interface BookPerson {
  address: string;
  username: string | null;
  displayName: string | null;
  avatar: string | null;
}

export interface Book {
  id: string;
  slug: string;
  title: string;
  description: string;
  genres: string[];
  language: string;
  mode: BookMode;
  freeChapters: number;
  earlyPrice: number;
  freeAfterDays: number;
  bookPrice: number | null;
  schedule: string;
  aiWritten: boolean;
  ageRating: 'all' | 'teen' | '18';
  status: 'draft' | 'published' | 'hidden';
  coverStyle: number;
  coverUrl: string | null;
  coverPostId: number | null;
  badgeFree: boolean;
  holdersFree: boolean;
  /** One-book mode: chapters are also sold one by one at earlyPrice. */
  chapterSale?: boolean;
  classic: boolean;
  byline: string;
  chapterCount: number;
  words: number;
  readMinutes: number;
  readers: number;
  reads: number;
  lastChapterAt: string | null;
  createdAt: string;
  author: BookPerson;
}

export interface BookProgress {
  chapterNo: number;
  pct: number;
  overall: number;
  furthest: number;
  leftMinutes: number;
  updatedAt: string;
}

export interface ShelfItem { book: Book; progress: BookProgress | null }

export interface FriendsReading { book: Book; readers: BookPerson[]; readerCount: number; chapterNo: number }

export interface BooksHome {
  continue: ShelfItem[];
  library: ShelfItem[];
  top: Book[];
  classics: Book[];
  serials: Book[];
  fresh: Book[];
  friends: FriendsReading[];
  genres: string[];
  genreGroups?: { fiction: string[]; nonfiction: string[] };
}

export interface ChapterRow {
  no: number;
  title: string;
  words: number;
  readMinutes: number;
  releasedAt: string;
  status: 'published' | 'draft';
  access: ChapterAccess;
  freeAt: string | null;
  reads: number;
}

export interface BookDetail {
  book: Book;
  chapters: ChapterRow[];
  nextRelease: string | null;
  progress: BookProgress | null;
  inLibrary: boolean;
  viewer: { isAuthor: boolean; wholeBook: boolean; badge: boolean; holder: boolean; listed?: boolean; signedIn: boolean };
  /** Only for the author: people they let read the whole book free. */
  freeReaders?: BookPerson[];
  fractions: { postId: number; holders: number; supply: number } | null;
  topReaders: BookPerson[];
}

export interface Highlight {
  id: string;
  chapterNo: number;
  para: number;
  start: number;
  end: number;
  text: string;
  color: HighlightColor;
  note: string;
  createdAt: string;
}

export interface ChapterRead {
  book: Book;
  chapter: {
    no: number;
    title: string;
    words: number;
    readMinutes: number;
    releasedAt: string;
    access: ChapterAccess;
    locked: boolean;
    body: string;
    freeAt: string | null;
    price: number | null;
  };
  prev: { no: number; title: string } | null;
  next: { no: number; title: string; access: ChapterAccess | null } | null;
  highlights: Highlight[];
  viewer: { isAuthor: boolean; signedIn: boolean };
}

export interface FeedChapter {
  book: Book;
  chapter: { no: number; title: string; readMinutes: number; releasedAt: string; readers: number; firstLines: string; access: ChapterAccess; freeAt: string | null };
  holders: number;
}

export interface SplitChapter { title: string; body: string; words: number }
export interface ImportResult {
  title: string;
  chapters: SplitChapter[];
  words: number;
  images: number;
  /** Pages of the file that aren't chapters and were left out. */
  skipped?: string[];
}

export interface BookStats {
  month: number;
  total: number;
  chapterUnlocks: { count: number; tokens: number };
  bookSales: { count: number; tokens: number };
  days: number[];
  perChapter: { no: number; title: string; readers: number; finished: number }[];
  dropAt: { no: number; lost: number } | null;
  readers: number;
}

export type BookInput = Partial<Pick<Book,
  'title' | 'description' | 'genres' | 'language' | 'mode' | 'freeChapters' | 'earlyPrice' | 'freeAfterDays' | 'bookPrice' |
  'schedule' | 'aiWritten' | 'ageRating' | 'status' | 'coverStyle' | 'coverUrl' | 'coverPostId' | 'badgeFree' | 'holdersFree' | 'chapterSale'>> & {
  /** Wallets or usernames of people who read free. Replaces the whole list. */
  freeReaders?: string[];
};

/** A file picked on the device (expo-document-picker asset). */
export interface PickedFile { uri: string; name: string; mimeType?: string | null }

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
interface CallOptions { method?: Method; body?: unknown; params?: Record<string, unknown>; timeoutMs?: number }

const API_ORIGIN = (env.API_URL || 'https://api.dehub.io/api').replace(/\/+$/, '').replace(/\/api$/, '');

const unwrap = <T,>(payload: unknown): T => {
  const env2 = payload as { result?: T } | null;
  return env2 && typeof env2 === 'object' && 'result' in env2 ? (env2.result as T) : (payload as T);
};

/** Signed when there is a session, anonymous otherwise (reading is open). */
const call = async <T,>(endpoint: string, options: CallOptions = {}): Promise<T> => {
  const signedIn = !!(await getAuthToken());
  return unwrap<T>(await apiClient.fetch(`/books${endpoint}`, {
    method: options.method ?? 'GET',
    body: options.body,
    params: options.params,
    timeoutMs: options.timeoutMs,
    isAuthRequired: signedIn,
    quiet: true,
  }));
};

const authed = async <T,>(endpoint: string, options: CallOptions = {}): Promise<T> =>
  unwrap<T>(await apiClient.fetch(`/books${endpoint}`, {
    method: options.method ?? 'GET',
    body: options.body,
    params: options.params,
    timeoutMs: options.timeoutMs,
    isAuthRequired: true,
    quiet: true,
  }));

export const BOOK_COVER_URL = (slug: string, card = false, chapterNo?: number) =>
  `${API_ORIGIN}/api/books/cover/${encodeURIComponent(slug)}.png${card ? `?card=1${chapterNo ? `&ch=${chapterNo}` : ''}` : ''}`;

export const BOOK_PAGE_URL = (slug: string, no?: number) =>
  `https://riftn.com/app/book/${encodeURIComponent(slug)}${no ? `/${no}` : ''}`;

/** Books this phone has already been given, so a tapped one opens with its cover and name. */
const known = new Map<string, Book>();
export const knownBook = (slug: string): Book | undefined => known.get(slug);
export function rememberBooks(...books: (Book | null | undefined)[]) {
  for (const book of books) if (book?.slug) known.set(book.slug, book);
}

export const booksApi = {
  home: async () => {
    const home = await call<BooksHome>('/home');
    rememberBooks(
      ...(home.classics ?? []), ...(home.serials ?? []), ...(home.fresh ?? []), ...(home.top ?? []),
      ...[...(home.library ?? []), ...(home.continue ?? [])].map((item) => item.book),
    );
    return home;
  },
  list: (params: { tab?: string; genre?: string; q?: string; author?: string; limit?: number }) =>
    call<{ items: ShelfItem[] }>('/list', { params: { tab: params.tab, genre: params.genre, q: params.q || undefined, author: params.author, limit: params.limit } })
      .then((page) => { rememberBooks(...(page.items ?? []).map((item) => item.book)); return page; }),
  feed: () => call<{ items: FeedChapter[] }>('/feed')
    .then((page) => { rememberBooks(...(page.items ?? []).map((item) => item.book)); return page; }),
  detail: (slug: string) => call<BookDetail>(`/b/${encodeURIComponent(slug)}`)
    .then((detail) => { rememberBooks(detail.book); return detail; }),
  chapter: (slug: string, no: number) => call<ChapterRead>(`/b/${encodeURIComponent(slug)}/c/${no}`)
    .then((read) => { rememberBooks(read.book); return read; }),
  mine: () => authed<{ items: Book[] }>('/mine'),
  create: (body: BookInput) => authed<Book>('', { method: 'POST', body }),
  update: (id: string, body: BookInput) => authed<Book>(`/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => authed<{ deleted?: boolean; hidden?: boolean }>(`/${id}`, { method: 'DELETE' }),
  addChapter: (id: string, body: { title: string; body: string; releasedAt?: string; no?: number; status?: 'draft' | 'published' }) =>
    authed<{ no: number; title: string; words: number; releasedAt: string }>(`/${id}/chapters`, { method: 'POST', body, timeoutMs: 45_000 }),
  /** The whole book in one go, in this order. On a published book, purchases, places and highlights follow the text. */
  replaceChapters: (id: string, chapters: { title: string; body: string }[]) =>
    authed<{ chapters: number; before: number; words: number }>(`/${id}/chapters`, { method: 'PUT', body: { chapters: chapters.map(({ title, body }) => ({ title, body })) }, timeoutMs: 120_000 }),
  updateChapter: (id: string, no: number, body: { title?: string; body?: string; releasedAt?: string; status?: string }) =>
    authed<{ ok: boolean }>(`/${id}/chapters/${no}`, { method: 'PATCH', body }),
  deleteChapter: (id: string, no: number) => authed<{ ok: boolean }>(`/${id}/chapters/${no}`, { method: 'DELETE' }),
  reorder: (id: string, order: number[]) => authed<{ ok: boolean }>(`/${id}/chapters/reorder`, { method: 'POST', body: { order } }),
  /** Multipart upload of a manuscript; the server splits it into chapters. */
  importFile: (file: PickedFile) => {
    const form = new FormData();
    form.append('file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as unknown as Blob);
    return authed<ImportResult>('/import', { method: 'POST', body: form, timeoutMs: 120_000 });
  },
  importText: (text: string) => authed<ImportResult>('/import', { method: 'POST', body: { text }, timeoutMs: 60_000 }),
  unlock: (id: string, chapterNo: number) => authed<{ unlocked: boolean; already?: boolean; balance?: string }>(`/${id}/unlock`, { method: 'POST', body: { chapterNo } }),
  buy: (id: string) => authed<{ unlocked: boolean; already?: boolean; balance?: string }>(`/${id}/buy`, { method: 'POST' }),
  /** `percent` is 0 to 100. The server keeps a 0 to 1 share, so a bare percent
   *  would read as "finished" from the first line on. */
  progress: (id: string, chapterNo: number, percent: number, inLibrary?: boolean) =>
    authed<{ ok: boolean }>(`/${id}/progress`, { method: 'PUT', body: { chapterNo, pct: Math.min(1, Math.max(0, percent / 100)), inLibrary } }),
  leaveLibrary: (id: string) => authed<{ ok: boolean }>(`/${id}/library`, { method: 'DELETE' }),
  highlights: (id: string) => authed<{ items: Highlight[] }>(`/${id}/highlights`),
  addHighlight: (id: string, body: { chapterNo: number; para: number; start: number; end: number; text: string; color: HighlightColor; note?: string }) =>
    authed<Highlight>(`/${id}/highlights`, { method: 'POST', body }),
  updateHighlight: (hid: string, body: { note?: string; color?: HighlightColor }) => authed<Highlight>(`/highlights/${hid}`, { method: 'PATCH', body }),
  deleteHighlight: (hid: string) => authed<{ ok: boolean }>(`/highlights/${hid}`, { method: 'DELETE' }),
  assistantContext: (id: string, upTo: number) => authed<{ title: string; author: string; upTo: number; text: string }>(`/${id}/assistant-context`, { params: { upTo } }),
  /** The author's own copy of the whole book, as an EPUB. */
  epub: (id: string) => authed<{ name: string; data: string }>(`/${id}/epub`, { timeoutMs: 60_000 }),
  stats: (id: string) => authed<BookStats>(`/${id}/stats`),
};

/** Highlights as Markdown, built on the device from the reader's own rows. */
export function highlightsMarkdown(book: Book, items: Highlight[], chapterLabel: (no: number) => string): string {
  const lines = [`# ${book.title}`, '', book.byline || book.author.displayName || '', BOOK_PAGE_URL(book.slug), ''];
  let last = 0;
  const sorted = [...items].sort((a, b) => a.chapterNo - b.chapterNo || a.para - b.para || a.start - b.start);
  for (const h of sorted) {
    if (h.chapterNo !== last) {
      lines.push('', `## ${chapterLabel(h.chapterNo)}`, '');
      last = h.chapterNo;
    }
    lines.push(`> ${h.text.replace(/\n+/g, ' ')}`);
    if (h.note) lines.push('', h.note);
    lines.push('');
  }
  return lines.join('\n');
}

/** HTTP status of a failed books call (the app client puts it on `status`). */
export function bookErrorStatus(err: unknown): number | undefined {
  const e = err as { status?: number; httpStatus?: number } | null;
  return e?.status ?? e?.httpStatus;
}

/** The server's sentence for a refused request, or null for a network failure. */
export function bookErrorText(err: unknown): string | null {
  const e = err as { message?: string } | null;
  if (!bookErrorStatus(err) || !e?.message || /^[a-z_]+$/.test(e.message)) return null;
  return e.message;
}

/** True when the reader is short of tokens for an unlock or a purchase. */
export function isNotEnoughTokens(err: unknown): boolean {
  const e = err as { message?: string; name?: string } | null;
  return bookErrorStatus(err) === 402 || e?.name === 'PaymentRequiredError' || /not enough/i.test(e?.message || '');
}
