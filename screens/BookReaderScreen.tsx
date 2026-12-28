/**
 * BookReaderScreen (riftn.com/app/book/<slug>/<no>): the reader.
 *
 * Opens as a real book: the cover swings open and you turn paper pages (see
 * PagedBook), or as one long scroll for people who switch to it. Serif text
 * on a page look of your choice (Paper, Night, Day or the theme), text size
 * and font, contents, and your place saved on the phone at once and to your
 * account every few seconds.
 *
 * Hold a paragraph for its menu: three highlight colours, a note, Ask
 * @assistant (it only sees the book up to this chapter), Translate, a quote
 * card and Copy. Highlights show inline; tap one to edit its note or colour.
 * A locked chapter arrives from the server as a preview only.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View,
  type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as Clipboard from "expo-clipboard";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import GrowingInput from "../components/ui/GrowingInput";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import WhenOpened from "../components/ui/WhenOpened";
import { KitButton, PageEmpty } from "../components/page/PageKit";
import { useAuthActions, useAuthState, useUser } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { formatCount } from "../libs/format-count";
import { storage } from "../libs/storage";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { ensureAiConsent } from "../libs/ai-consent";
import { KeepDarkScope } from "../libs/jsx/tone";
import { getUserLanguage, translateText, SUPPORTED_LANGUAGES } from "../services/translation.service";
import { sendAIChat, type AIChatMessage } from "../services/ai.service";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import {
  BOOK_PAGE_URL, booksApi, bookErrorStatus, bookErrorText, highlightsMarkdown,
  type Book, type ChapterRead, type ChapterRow, type Highlight, type HighlightColor,
  knownBook,
} from "../libs/books-api";
import {
  BOOK_INK, BOOK_MUTED, BookChip, BookCover, BooksSheet, EASY, HeaderButton, SANS, SERIF, authorName, bookByline, bookInputStyle, booksStyles,
  paletteOf, useAhead, useBookColors, useBooksCopy,
} from "../components/Books/BookParts";
import { PagedBook, type BookPlace, type PaperLook } from "../components/Books/PagedBook";
import { isRtlBook } from "../libs/book-pages";
import { useOwnEdgeSwipe } from "../hooks/useSwipeBack";
import { useAppTheme } from "../context/ThemeContext";
import UnlockSheet, { type UnlockTarget } from "../components/Books/UnlockSheet";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import LoadErrorState from "../components/ui/LoadErrorState";

const GlassTipSheet = React.lazy(() => import("../components/Tip/GlassTipSheet"));

type Look = "night" | "paper" | "day" | "theme";
type FontKey = "serif" | "sans" | "easy";
type Turning = "pages" | "scroll";
interface ReaderPrefs { look: Look; size: number; font: FontKey; mode: Turning }
interface PageLook { bg: string; ink: string; muted: string; mark: Record<HighlightColor, string> }

const PREFS_KEY = "riftn.books.reader";
const POS_KEY = (bookId: string) => `riftn.books.pos.${bookId}`;
const LOOKS: Record<Look, PageLook | null> = {
  night: { bg: "#0d0d0f", ink: "#e4e0d6", muted: "rgba(228,224,214,0.6)", mark: { yellow: "rgba(233,196,106,0.32)", teal: "rgba(56,200,200,0.3)", pink: "rgba(236,112,180,0.3)" } },
  paper: { bg: "#f4ecd8", ink: "#3b3127", muted: "rgba(59,49,39,0.72)", mark: { yellow: "rgba(233,180,40,0.38)", teal: "rgba(40,170,170,0.3)", pink: "rgba(220,90,160,0.28)" } },
  day: { bg: "#ffffff", ink: "#16161a", muted: "rgba(22,22,26,0.7)", mark: { yellow: "rgba(250,204,21,0.4)", teal: "rgba(45,212,191,0.35)", pink: "rgba(244,114,182,0.32)" } },
  theme: null,
};
const THEME_MARK: Record<HighlightColor, string> = { yellow: "rgba(233,196,106,0.34)", teal: "rgba(56,200,200,0.3)", pink: "rgba(236,112,180,0.3)" };
const SWATCH: Record<HighlightColor, string> = { yellow: "#f5c84c", teal: "#4fd1c5", pink: "#f472b6" };
const COLORS = Object.keys(SWATCH) as HighlightColor[];
const FONTS: Record<FontKey, string> = { serif: SERIF, sans: SANS, easy: EASY };
const MIN_SIZE = 15;
const MAX_SIZE = 26;

function readPrefs(): ReaderPrefs {
  try {
    const p = JSON.parse(storage.getString(PREFS_KEY) || "{}") as Partial<ReaderPrefs>;
    // Before pages there was no `mode`, and the look was saved without anyone
    // choosing it: those readers get the book as a new reader would.
    const look = p.look && p.look in LOOKS && (p.mode || p.look !== "theme") ? p.look : "paper";
    return {
      look,
      size: Math.min(MAX_SIZE, Math.max(MIN_SIZE, Number(p.size) || 19)),
      font: p.font && p.font in FONTS ? p.font : "serif",
      mode: p.mode === "scroll" ? "scroll" : "pages",
    };
  } catch {
    return { look: "paper", size: 19, font: "serif", mode: "pages" };
  }
}

function paragraphsOf(body: string): string[] {
  // The classics mark italics as _this_; on the page that is just noise.
  return body.split(/\n{2,}/).map((p) => p.replace(/\s*\n\s*/g, " ").replace(/(^|[^\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_])/gu, "$1$2").trim()).filter(Boolean);
}

interface SavedPlace { no: number; pct: number; para?: number; at?: number; t?: number }

function readPlace(bookId: string): SavedPlace | null {
  try {
    const s = JSON.parse(storage.getString(POS_KEY(bookId)) || "null") as SavedPlace | null;
    return s && s.no > 0 ? s : null;
  } catch { return null; }
}

/** A language's name in the reader's own language where the device knows it. */
function languageName(code: string, uiLang: string): string {
  try {
    const DisplayNames = (Intl as unknown as { DisplayNames?: new (l: string[], o: { type: string }) => { of: (c: string) => string | undefined } }).DisplayNames;
    if (DisplayNames) {
      const name = new DisplayNames([uiLang], { type: "language" }).of(code);
      if (name) return name;
    }
  } catch { /* older engines */ }
  return SUPPORTED_LANGUAGES[code] || code.toUpperCase();
}

async function translate(text: string, lang: string): Promise<string | null> {
  try {
    const out = await translateText(text, lang, "auto", { isPublic: true });
    return out.translatedText?.trim() ? out.translatedText : null;
  } catch {
    return null;
  }
}

interface Picked { no: number; para: number; text: string }

export default function BookReaderScreen() {
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.BookReader>>();
  const slug = params?.slug || "";
  const no = Math.max(1, Number(params?.no) || 1);
  const tx = useBooksCopy();
  const ahead = useAhead();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const myAddress = useUser()?.address?.toLowerCase();
  const [tipOpen, setTipOpen] = useState(false);
  const openSignIn = useOpenSignIn();
  const c = useBookColors();
  const { isLight: light, accent } = useAppTheme();
  const [chapters, setChapters] = useState<Record<number, ChapterRead>>({});
  const data = chapters[no] || null;
  /** Undefined while the last place read is being looked up. */
  const [start, setStart] = useState<BookPlace | null | undefined>(undefined);
  const [contents, setContents] = useState<ChapterRow[] | null>(null);
  const [contentsOpen, setContentsOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [prefs, setPrefs] = useState<ReaderPrefs>(readPrefs);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [noteFor, setNoteFor] = useState<{ h?: Highlight; pick?: Picked } | null>(null);
  const [askOpen, setAskOpen] = useState<{ about?: string } | null>(null);
  const [quote, setQuote] = useState<string | null>(null);
  const [snippet, setSnippet] = useState<{ text: string; out: string | null } | null>(null);
  const [translations, setTranslations] = useState<Record<number, string[]>>({});
  const translated = translations[no] || null;
  const [showOriginal, setShowOriginal] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [unlock, setUnlock] = useState<UnlockTarget | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const article = useRef({ y: 0, h: 0 });
  const viewportH = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPct = useRef(0);
  const restored = useRef(0);
  const unsent = useRef<(() => void) | null>(null);
  const asked = useRef(new Set<number>());
  const paged = prefs.mode === "pages";
  // A sideways drag here turns the page; the phone's own edge swipe still goes back.
  useOwnEdgeSwipe(paged);

  const look = LOOKS[prefs.look];
  const markColors = look?.mark || THEME_MARK;
  const ink = look?.ink || "#E4E4E7";
  const muted = look?.muted || BOOK_MUTED;

  useEffect(() => {
    try { storage.set(PREFS_KEY, JSON.stringify(prefs)); } catch { /* full */ }
  }, [prefs]);

  const fetchChapter = useCallback(async (n: number, quiet = false) => {
    if (asked.current.has(n)) return;
    asked.current.add(n);
    try {
      const d = await booksApi.chapter(slug, n);
      setChapters((all) => ({ ...all, [n]: d }));
      setHighlights((list) => [...list.filter((h) => h.chapterNo !== n), ...(d.highlights || [])]);
      if (!quiet) { setMissing(false); setFailed(false); }
    } catch (err) {
      asked.current.delete(n);
      if (quiet) return;
      if (bookErrorStatus(err) === 404) setMissing(true);
      else setFailed(true);
    }
  }, [slug]);

  /** After an unlock every chapter may read differently, so ask again. */
  const reload = async () => {
    asked.current.clear();
    const d = await booksApi.chapter(slug, no).catch(() => null);
    if (!d) return;
    asked.current.add(no);
    setChapters({ [no]: d });
    setContents(null);
  };

  // Another book, or another account: nothing carries over.
  useEffect(() => {
    asked.current.clear(); restored.current = 0;
    setChapters({}); setTranslations({}); setContents(null); setStart(undefined); setHighlights([]);
  }, [slug, isSignedIn]);

  useEffect(() => {
    setShowOriginal(false); setPicked(null); setMissing(false); setFailed(false);
    lastPct.current = -1;
    if (!paged) scrollRef.current?.scrollTo({ y: 0, animated: false });
    fetchChapter(no);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [no, fetchChapter, isSignedIn]);

  const paras = useMemo(() => (data ? paragraphsOf(data.chapter.body) : []), [data]);
  const book = data?.book || Object.values(chapters)[0]?.book || knownBook(slug);
  const ch = data?.chapter;
  const uiLang = getUserLanguage();
  const bookLang = (book?.language || "en").slice(0, 2);
  const readerLang = (uiLang || "en").slice(0, 2);
  const bookLangName = languageName(bookLang, readerLang);

  const paraCache = useRef(new WeakMap<ChapterRead, string[]>());
  const parasOf = (d: ChapterRead): string[] => {
    const t = !showOriginal ? translations[d.chapter.no] : undefined;
    if (t) return t;
    const kept = paraCache.current.get(d);
    if (kept) return kept;
    const list = paragraphsOf(d.chapter.body);
    paraCache.current.set(d, list);
    return list;
  };

  // Where you left off: this phone's own note, or your account's when that is
  // newer (you read on another device since). Decided once per visit.
  const bookId = book?.id;
  useEffect(() => {
    if (!bookId || start !== undefined) return;
    const mine = readPlace(bookId);
    const here = mine && mine.no === no ? { no, pct: mine.pct, para: mine.para ?? -1, at: mine.at ?? 0 } : null;
    if (!isSignedIn) { setStart(here); return; }
    let on = true;
    const settle = (p: BookPlace | null) => { if (on) { on = false; setStart(p); } };
    const id = setTimeout(() => settle(here), 1500);
    booksApi.detail(slug).then((d) => {
      setContents(d.chapters);
      const p = d.progress;
      if (p && p.chapterNo === no && p.pct < 1 && new Date(p.updatedAt).getTime() > (mine?.t || 0) + 5000) settle({ no, pct: p.pct * 100, para: -1, at: 0 });
      else settle(here);
    }).catch(() => settle(here));
    return () => { on = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, isSignedIn, start === undefined]);

  useEffect(() => {
    if (!contentsOpen || contents) return;
    booksApi.detail(slug).then((d) => setContents(d.chapters)).catch(() => toastError(tx("errGeneric")));
  }, [contentsOpen, contents, slug, tx]);

  const lockedRef = useRef<Record<number, boolean>>({});
  lockedRef.current = Object.fromEntries(Object.entries(chapters).map(([n, d]) => [n, d.chapter.locked]));
  const savePlace = useCallback((p: BookPlace) => {
    if (!bookId) return;
    const pct = Math.min(100, Math.max(0, Math.round(p.pct)));
    try { storage.set(POS_KEY(bookId), JSON.stringify({ no: p.no, pct, ...(p.para >= 0 ? { para: p.para, at: p.at } : {}), t: Date.now() })); } catch { /* full */ }
    if (!isSignedIn || lockedRef.current[p.no]) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const send = () => { unsent.current = null; booksApi.progress(bookId, p.no, pct).catch(() => undefined); };
    unsent.current = send;
    saveTimer.current = setTimeout(send, pct === 100 ? 200 : 1500);
  }, [bookId, isSignedIn]);
  // Closing the book straight after a turn still keeps that page.
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); unsent.current?.(); }, []);

  /** Scroll mode: pick up where you left off, once the text has a size. */
  const restore = () => {
    if (!data || start === undefined || restored.current === no || !article.current.h || !viewportH.current) return;
    const first = restored.current === 0;
    restored.current = no;
    const pct = first && start?.no === no ? start.pct : 0;
    if (isSignedIn && !data.chapter.locked) booksApi.progress(data.book.id, no, pct).catch(() => undefined);
    if (pct > 2 && pct < 98) {
      const span = Math.max(1, article.current.h - viewportH.current * 0.5);
      scrollRef.current?.scrollTo({ y: article.current.y + span * (pct / 100), animated: false });
    }
  };
  useEffect(() => { if (!paged) restore(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [start === undefined, paged]);

  const onArticleLayout = (e: LayoutChangeEvent) => {
    article.current = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height };
    restore();
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!data || data.chapter.locked || !article.current.h || restored.current !== no) return;
    const y = e.nativeEvent.contentOffset.y;
    const span = Math.max(1, article.current.h - viewportH.current * 0.5);
    const pct = Math.round(Math.min(100, Math.max(0, ((y - article.current.y) / span) * 100)));
    // At the end of a chapter the footer can keep scrolling for many frames.
    // Record completion once without repeatedly postponing the progress save.
    if (pct === lastPct.current || (Math.abs(pct - lastPct.current) < 2 && pct !== 100)) return;
    lastPct.current = pct;
    savePlace({ no, pct, para: -1, at: 0 });
  };

  const needSignIn = (msg: string) => {
    toastInfo(msg);
    openSignIn();
  };

  const addHighlight = async (color: HighlightColor, pick: Picked | null = picked, note?: string) => {
    if (!pick || !book) return;
    if (!isSignedIn) { needSignIn(tx("signInToHighlight")); return; }
    setPicked(null);
    try {
      const h = await booksApi.addHighlight(book.id, {
        chapterNo: pick.no, para: pick.para, start: 0, end: pick.text.length, text: pick.text.slice(0, 2000), color, note,
      });
      setHighlights((list) => [...list, h]);
      toastSuccess(tx("saved"));
    } catch (err) { toastError(bookErrorText(err) || tx("errGeneric")); }
  };

  const translateChapter = async () => {
    if (translated) { setShowOriginal((s) => !s); return; }
    if (!(await ensureAiConsent())) return;
    setTranslating(true);
    try {
      const chunks: string[][] = [];
      let cur: string[] = [];
      let len = 0;
      for (const p of paras) {
        if (len + p.length > 3500 && cur.length) { chunks.push(cur); cur = []; len = 0; }
        cur.push(p); len += p.length + 2;
      }
      if (cur.length) chunks.push(cur);
      const out: string[] = [];
      for (const chunk of chunks) {
        const t = await translate(chunk.join("\n\n"), readerLang);
        const parts = t ? t.split(/\n{2,}/) : null;
        if (!parts) throw new Error("translate");
        if (parts.length === chunk.length) out.push(...parts);
        else out.push(...chunk.map((_, i) => (i === 0 ? parts.join(" ") : "")));
      }
      setTranslations((all) => ({ ...all, [no]: out }));
      setShowOriginal(false);
    } catch { toastError(tx("translateFailed")); } finally { setTranslating(false); }
  };

  const translateSnippet = async (text: string) => {
    setPicked(null);
    if (!(await ensureAiConsent())) return;
    setSnippet({ text, out: null });
    const out = await translate(text, readerLang);
    if (!out) { setSnippet(null); toastError(tx("translateFailed")); return; }
    setSnippet({ text, out });
  };

  // Same screen, next chapter: the book stays open in your hands.
  const goChapter = (n: number) => navigation.setParams({ slug, no: n });
  // popTo, not navigate: navigate stacks a second copy of the book on the
  // reader, and Back then bounces between the two.
  const toBook = () => navigation.popTo(ScreenNames.Book, { slug });

  const shareChapter = () => {
    const url = BOOK_PAGE_URL(slug, no);
    Share.share({ message: `${ch?.title || ""} · ${book?.title || ""}\n${url}`, url }).catch(() => undefined);
  };

  const exportHighlights = async () => {
    if (!book) return;
    try {
      const all = await booksApi.highlights(book.id);
      await Clipboard.setStringAsync(highlightsMarkdown(book, all.items, (n) => tx("chapterShort", { n })));
      toastSuccess(tx("highlightsCopied"));
    } catch { toastError(tx("errGeneric")); }
  };

  if (missing) {
    return (
      <View className="bg-theme-background" style={styles.root}>
        <ScreenHeader title={tx("title")} icon="books" />
        <PageEmpty icon="books" title={tx("notFoundTitle")} body={tx("notFoundBody")} action={<KitButton label={tx("backToBook")} onPress={toBook} />} />
      </View>
    );
  }

  if (failed && !chapters[no]) {
    return (
      <View className="bg-theme-background" style={styles.root}>
        <ScreenHeader title={tx("title")} icon="books" />
        <LoadErrorState art="books" onRetry={() => fetchChapter(no)} />
      </View>
    );
  }

  const showTranslated = !!translated && !showOriginal;
  const textStyle = { fontFamily: FONTS[prefs.font], fontSize: prefs.size, lineHeight: Math.round(prefs.size * 1.65), color: ink };

  /** Letters [from, to) of a paragraph, with this reader's highlights in place. */
  const renderText = (chapterNo: number, i: number, text: string, from: number, to: number, plain = false): React.ReactNode => {
    const marks = plain ? [] : highlights.filter((h) => h.chapterNo === chapterNo && h.para === i && h.end > from && h.start < to && h.end > h.start).sort((a, b) => a.start - b.start);
    if (!marks.length) return text.slice(from, to);
    const out: React.ReactNode[] = [];
    let at = from;
    for (const h of marks) {
      const s = Math.max(at, h.start);
      const e = Math.min(to, h.end);
      if (e <= s) continue;
      if (s > at) out.push(text.slice(at, s));
      out.push(
        // On paper a note is an underline: an extra sign would push the words along.
        <Text key={h.id} onPress={() => setNoteFor({ h })} style={[{ backgroundColor: markColors[h.color] }, paged && h.note ? { textDecorationLine: "underline" } : null]}>
          {text.slice(s, e)}
          {h.note && !paged ? " ✎" : ""}
        </Text>,
      );
      at = e;
    }
    if (at < to) out.push(text.slice(at, to));
    return out;
  };
  const renderPara = (text: string, i: number) => renderText(no, i, text, 0, text.length, showTranslated);

  // The theme's own paper: its tint in the sheet, never see-through.
  const themePaper: PaperLook = light
    ? { paper: "#ffffff", ink: "#16161a", muted: "rgba(22,22,26,0.72)", dark: false }
    : { paper: tintedPaper(accent), ink: "#ecebf0", muted: "rgba(236,235,240,0.66)", dark: true };
  const paper: PaperLook = look
    ? { paper: look.bg, ink: look.ink, muted: look.muted, dark: prefs.look === "night" }
    : themePaper;
  // Printed on a paper page, so buttons take the page's ink, not the theme's.
  const onPaper = paged || !!look;
  const cardInk = paged ? paper.ink : ink;
  const cardMuted = paged ? paper.muted : muted;
  const askRecap = () => (isSignedIn ? setAskOpen({}) : needSignIn(tx("signInToAsk")));

  const lockCard = ({ book: b, chapter: k }: ChapterRead) => (
    <View style={[styles.lockCard, { backgroundColor: onPaper ? inkWash(paper, 0.06) : c.chipBg, borderColor: onPaper ? inkWash(paper, 0.18) : c.hairline }]}>
      <Icon name="Lock" size={20} color={cardInk} />
      <Text style={[styles.lockTitle, { color: cardInk }]}>{tx("lockedTitle")}</Text>
      <Text style={[styles.small, { color: cardMuted, textAlign: "center", lineHeight: 19, marginTop: 4 }]}>
        {k.access === "early" ? (b.mode === "book" ? tx("lockedChapterSale") : k.freeAt ? tx("lockedEarly", { when: ahead(k.freeAt) }) : tx("lockedEarlyNoFree")) : tx("lockedBook")}
      </Text>
      {k.access === "early" ? (
        <PageButton
          paper={onPaper ? paper : undefined}
          label={tx("unlockChapter", { n: formatCount(k.price || b.earlyPrice) })}
          onPress={() => setUnlock({ book: b, chapterNo: k.no, chapterTitle: k.title, freeAt: k.freeAt })}
          style={{ alignSelf: "stretch", marginTop: 12 }}
        />
      ) : null}
      {b.bookPrice ? (
        <PageButton
          paper={onPaper ? paper : undefined}
          quiet={k.access === "early"}
          label={tx("buyWhole", { n: formatCount(b.bookPrice) })}
          onPress={() => setUnlock({ book: b, chapterNo: 0 })}
          style={{ alignSelf: "stretch", marginTop: 8 }}
        />
      ) : null}
    </View>
  );

  // A classic's writer has no account to pay, and nobody tips themselves.
  const canTip = !!book && !book.classic && book.author.address.toLowerCase() !== myAddress;
  const openTip = () => requireAuth(() => setTipOpen(true));

  const endCard = (d: ChapterRead) => (
    <EndCard
      no={d.chapter.no}
      isLast={!d.next}
      title={d.book.title}
      nextTitle={d.next?.title}
      nextLocked={d.next?.access === "early" || d.next?.access === "locked"}
      ink={cardInk}
      muted={cardMuted}
      paper={onPaper ? paper : undefined}
      flush={paged}
      onNext={() => d.next && goChapter(d.next.no)}
      onPrev={d.prev && !paged ? () => goChapter(d.prev!.no) : undefined}
      onBook={toBook}
      onAsk={askRecap}
      onShare={shareChapter}
      onTip={canTip ? openTip : undefined}
    />
  );
  const shown = showTranslated ? translated! : paras;
  const visible = shown;

  const page = (
    <View style={[styles.page, look ? { backgroundColor: look.bg } : null]}>
      {!data ? (
        <View style={{ gap: 12 }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={{ height: 14, borderRadius: 4, width: `${90 - (i % 3) * 12}%`, backgroundColor: c.chipBg }} />)}
        </View>
      ) : (
        <>
          <Text style={[styles.eyebrow, { color: muted }]}>{book?.title}</Text>
          <Text style={[styles.chapterTitle, { color: ink }]}>{ch?.title}</Text>
          <Text style={[styles.small, { color: muted }]}>{tx("readTime", { n: ch?.readMinutes || 1 })}</Text>
          {translating ? <Text style={[styles.small, { color: muted, marginTop: 16 }]}>{tx("translating")}</Text> : null}
          {translated ? (
            <View style={[styles.translatedBar, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
              <Icon name="Globe" size={14} color={muted} />
              <Text numberOfLines={1} style={[styles.small, { color: muted, flex: 1 }]}>{tx("autoTranslated", { lang: bookLangName })}</Text>
              <Pressable onPress={() => setShowOriginal((s) => !s)} hitSlop={8} accessibilityRole="button">
                <Text style={[styles.small, { color: ink, fontWeight: "600" }]}>{showOriginal ? tx("showTranslation") : tx("seeOriginal")}</Text>
              </Pressable>
            </View>
          ) : null}
          <View onLayout={onArticleLayout} style={{ marginTop: 24 }}>
            {visible.map((p, i) => {
              const fade = ch?.locked ? Math.max(0.12, 1 - Math.max(0, i - (visible.length - 4)) * 0.28) : 1;
              return (
                <Text
                  key={i}
                  onLongPress={showTranslated || ch?.locked ? undefined : () => setPicked({ no, para: i, text: p })}
                  suppressHighlighting
                  style={[textStyle, { marginBottom: Math.round(prefs.size * 0.9), opacity: fade }]}
                >
                  {i > 0 ? " " : ""}{renderPara(p, i)}
                </Text>
              );
            })}
          </View>
          {data.chapter.locked ? lockCard(data) : endCard(data)}
        </>
      )}
    </View>
  );

  return (
    <View className="bg-theme-background" style={[styles.root, look && !paged ? { backgroundColor: look.bg } : null]}>
      <ScreenHeader
        title={showTranslated ? `${tx("chapterShort", { n: no })} · ${languageName(readerLang, readerLang)}` : paged ? book?.title || tx("title") : tx("chapterShort", { n: no })}
        subtitle={paged ? undefined : book?.title}
        icon="books"
        onBackPress={toBook}
        rightContent={
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {bookLang !== readerLang && ch && !ch.locked ? (
              <HeaderButton
                label={tx("translateTo")}
                active={showTranslated}
                disabled={translating}
                onPress={translateChapter}
                icon={<Icon name="Globe" size={18} color={BOOK_INK} />}
              />
            ) : null}
            {canTip ? <HeaderButton label={tx("tipAuthor")} onPress={openTip} icon={<Icon name="Gift" size={18} color={BOOK_INK} />} /> : null}
            <HeaderButton label={tx("contents")} onPress={() => setContentsOpen(true)} icon={<Icon name="List" size={18} color={BOOK_INK} />} />
            <HeaderButton label={tx("readingSettings")} onPress={() => setSettingsOpen(true)} icon={<Icon name="Type" size={18} color={BOOK_INK} />} />
          </View>
        }
      />
      {paged ? (
        <View style={styles.root}>
        {book ? null : (
          <View style={StyleSheet.absoluteFill}><PageContentSkeleton shape="article" count={5} /></View>
        )}
        <KeepDarkScope>
          <PagedBook
            key={slug}
            book={book || null}
            no={no}
            chapters={chapters}
            parasOf={parasOf}
            look={paper}
            font={FONTS[prefs.font]}
            size={prefs.size}
            rtl={isRtlBook(showTranslated ? readerLang : bookLang)}
            start={start}
            bottom={insets.bottom}
            renderText={(n, i, text, from, to) => renderText(n, i, text, from, to, !!translations[n] && !showOriginal)}
            onHoldPara={(n, para, text) => { if (!(translations[n] && !showOriginal) && !lockedRef.current[n]) setPicked({ no: n, para, text }); }}
            lockCard={lockCard}
            endCard={endCard}
            onPlace={savePlace}
            onChapter={goChapter}
            onNeed={(n) => fetchChapter(n, true)}
          />
        </KeepDarkScope>
        </View>
      ) : (
      <ScrollView
        ref={scrollRef}
        onLayout={(e) => { viewportH.current = e.nativeEvent.layout.height; restore(); }}
        onScroll={onScroll}
        scrollEventThrottle={64}
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
      >
        {look ? <KeepDarkScope>{page}</KeepDarkScope> : page}
      </ScrollView>
      )}

      {/* Paragraph menu: highlight, note, ask, translate, quote, copy. */}
      <BooksSheet visible={!!picked} onClose={() => setPicked(null)} title={tx("highlight")}>
        {picked ? (
          <>
            <Text numberOfLines={4} style={styles.quoteLine}>{picked.text}</Text>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
              {COLORS.map((col) => (
                <Pressable
                  key={col}
                  onPress={() => addHighlight(col)}
                  accessibilityRole="button"
                  accessibilityLabel={`${tx("highlight")} ${col}`}
                  hitSlop={6}
                >
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: SWATCH[col] }} />
                </Pressable>
              ))}
            </View>
            <View style={styles.menuGrid}>
              <MenuRow icon="PenLine" label={tx("note")} onPress={() => { if (!isSignedIn) return needSignIn(tx("signInToHighlight")); setNoteFor({ pick: picked }); setPicked(null); }} />
              <MenuRow icon="MessageCircle" label={tx("ask")} onPress={() => { if (!isSignedIn) return needSignIn(tx("signInToAsk")); setAskOpen({ about: picked.text }); setPicked(null); }} />
              <MenuRow icon="Globe" label={tx("translate")} onPress={() => translateSnippet(picked.text)} />
              <MenuRow icon="Quote" label={tx("quote")} onPress={() => { setQuote(picked.text); setPicked(null); }} />
              <MenuRow icon="Copy" label={tx("copy")} onPress={async () => { await Clipboard.setStringAsync(picked.text); setPicked(null); toastSuccess(tx("copied")); }} />
            </View>
          </>
        ) : null}
      </BooksSheet>

      <BooksSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} title={tx("readingSettings")}>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
          {(["pages", "scroll"] as Turning[]).map((m) => (
            <BookChip
              key={m}
              active={prefs.mode === m}
              label={tx(m === "pages" ? "pageTurn" : "scroll")}
              style={{ flex: 1 }}
              onPress={() => {
                if (prefs.mode === m) return;
                const p = bookId ? readPlace(bookId) : null;
                restored.current = 0;
                setStart(p && p.no === no ? { no, pct: p.pct, para: p.para ?? -1, at: p.at ?? 0 } : null);
                setPrefs((v) => ({ ...v, mode: m }));
              }}
            />
          ))}
        </View>
        <Text style={styles.settingLabel}>{tx("pageLook")}</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          {(["paper", "night", "day", "theme"] as Look[]).map((k) => {
            const l = LOOKS[k];
            const on = prefs.look === k;
            const label = tx(k === "night" ? "lookNight" : k === "paper" ? "lookPaper" : k === "day" ? "lookDay" : "lookTheme");
            return (
              <Pressable key={k} onPress={() => setPrefs((p) => ({ ...p, look: k }))} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                <KeepDarkScope>
                  <View style={[styles.lookRing, { borderColor: on ? (light ? "#111114" : "#FFFFFF") : "transparent" }]}>
                    <View style={[styles.lookSwatch, { backgroundColor: l ? l.bg : themePaper.paper, borderColor: light ? "rgba(17,17,20,0.14)" : "rgba(255,255,255,0.14)" }]}>
                      <Text style={{ fontFamily: SERIF, fontSize: 17, color: l ? l.ink : themePaper.ink }}>{"Aa"}</Text>
                    </View>
                  </View>
                </KeepDarkScope>
                <Text style={styles.small}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.settingRow}>
          <Text style={[styles.settingLabel, { flex: 1 }]}>{tx("textSize")}</Text>
          <SizeButton label="A" small disabled={prefs.size <= MIN_SIZE} onPress={() => setPrefs((p) => ({ ...p, size: Math.max(MIN_SIZE, p.size - 1) }))} a11y={tx("textSize")} />
          <Text style={[styles.small, { width: 28, textAlign: "center" }]}>{prefs.size}</Text>
          <SizeButton label="A" disabled={prefs.size >= MAX_SIZE} onPress={() => setPrefs((p) => ({ ...p, size: Math.min(MAX_SIZE, p.size + 1) }))} a11y={tx("textSize")} />
        </View>
        <View style={styles.settingRow}>
          <Text style={[styles.settingLabel, { flex: 1 }]}>{tx("font")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6, flexShrink: 1 }}>
            {(["serif", "sans", "easy"] as FontKey[]).map((f) => (
              <BookChip
                key={f}
                active={prefs.font === f}
                fontFamily={FONTS[f]}
                label={tx(f === "serif" ? "fontSerif" : f === "sans" ? "fontSans" : "fontEasy")}
                onPress={() => setPrefs((p) => ({ ...p, font: f }))}
              />
            ))}
          </View>
        </View>
        {book && isSignedIn && highlights.length ? (
          <KitButton variant="quiet" label={tx("exportHighlights")} onPress={exportHighlights} style={{ marginTop: 20 }} />
        ) : null}
      </BooksSheet>

      <BooksSheet visible={contentsOpen} onClose={() => setContentsOpen(false)} title={tx("contents")} subtitle={book?.title}>
        {(contents || []).filter((k) => k.access !== "scheduled" && k.status !== "draft").map((k) => {
          const on = k.no === no;
          return (
            <Pressable key={k.no} onPress={() => { setContentsOpen(false); if (!on) goChapter(k.no); }} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <View style={[styles.contentsRow, { borderBottomColor: c.hairline }]}>
                <Text style={[styles.small, { width: 26 }, on ? { color: BOOK_INK, fontWeight: "600" } : null]}>{k.no}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: BOOK_INK, fontFamily: SERIF, fontSize: 15, fontWeight: on ? "700" : "400" }}>{k.title}</Text>
                {on ? <Icon name="Check" size={16} color={BOOK_INK} /> : k.access === "early" || k.access === "locked" ? <Icon name="Lock" size={14} color={BOOK_MUTED} /> : null}
              </View>
            </Pressable>
          );
        })}
        {!contents ? [0, 1, 2, 3, 4].map((i) => <View key={i} style={{ height: 20, marginVertical: 12, borderRadius: 4, backgroundColor: c.chipBg }} />) : null}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
          <KitButton fit variant="quiet" label={tx("recapSoFar")} onPress={() => { setContentsOpen(false); askRecap(); }} style={{ flex: 1 }} />
          <KitButton fit variant="quiet" label={tx("share")} onPress={shareChapter} style={{ flex: 1 }} />
        </View>
      </BooksSheet>

      <WhenOpened open={tipOpen}>
        {() => book ? (
          <React.Suspense fallback={null}>
            <GlassTipSheet visible={tipOpen} onClose={() => setTipOpen(false)} toAddress={book.author.address} recipientName={authorName(book.author)} tipContext="user" />
          </React.Suspense>
        ) : null}
      </WhenOpened>

      <NoteSheet
        target={noteFor}
        onClose={() => setNoteFor(null)}
        onSaveNew={(note, pick) => { setNoteFor(null); addHighlight("yellow", pick, note); }}
        onUpdate={async (h, note) => {
          setNoteFor(null);
          try {
            const next = await booksApi.updateHighlight(h.id, { note });
            setHighlights((l) => l.map((x) => (x.id === h.id ? { ...x, ...next } : x)));
          } catch (err) { toastError(bookErrorText(err) || tx("errGeneric")); }
        }}
        onRecolor={(h, color) => {
          setHighlights((l) => l.map((x) => (x.id === h.id ? { ...x, color } : x)));
          setNoteFor((t) => (t?.h ? { h: { ...t.h, color } } : t));
          booksApi.updateHighlight(h.id, { color }).catch(() => undefined);
        }}
        onDelete={(h) => {
          setNoteFor(null);
          setHighlights((l) => l.filter((x) => x.id !== h.id));
          booksApi.deleteHighlight(h.id).catch(() => toastError(tx("errGeneric")));
        }}
      />

      {book ? (
        <AskSheet
          visible={!!askOpen}
          about={askOpen?.about}
          bookId={book.id}
          bookTitle={book.title}
          author={bookByline(book)}
          chapterNo={no}
          language={readerLang}
          onClose={() => setAskOpen(null)}
        />
      ) : null}

      <BooksSheet visible={!!snippet} onClose={() => setSnippet(null)} title={tx("translate")}>
        {snippet ? (
          <>
            <Text style={{ color: BOOK_INK, fontFamily: SERIF, fontSize: 16, lineHeight: 24 }}>{snippet.out ?? tx("translating")}</Text>
            <Text style={[styles.quoteLine, { marginTop: 12 }]}>{snippet.text}</Text>
            <Text style={[styles.small, { marginTop: 8 }]}>{tx("autoTranslated", { lang: bookLangName })}</Text>
          </>
        ) : null}
      </BooksSheet>

      {book ? <QuoteSheet text={quote} book={book} slug={slug} no={no} onClose={() => setQuote(null)} /> : null}

      <UnlockSheet target={unlock} onClose={() => setUnlock(null)} onDone={() => { setUnlock(null); reload(); }} />
    </View>
  );
}

/** Dark paper with a little of the theme's colour in it, like riftn.com. */
const tintedPaper = (accent: readonly number[]) => {
  const mix = (base: number, tint: number) => Math.round(base * 0.91 + (Number(tint) || 0) * 0.09);
  return `rgb(${mix(23, accent[0])},${mix(23, accent[1])},${mix(27, accent[2])})`;
};

/** The page's own ink, thinned: boxes and hairlines printed on the paper. */
const inkWash = (paper: PaperLook, alpha: number) => (paper.dark ? `rgba(236,235,240,${alpha})` : `rgba(40,32,24,${alpha})`);

/** A button on the page. On paper it takes the page's ink, elsewhere the theme's key. */
function PageButton({ paper, quiet, label, onPress, style }: { paper?: PaperLook; quiet?: boolean; label: string; onPress: () => void; style?: object }) {
  if (!paper) return <KitButton fit variant={quiet ? "quiet" : undefined} label={label} onPress={onPress} style={style} />;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }, style]}>
      <View style={[styles.pageButton, quiet ? { backgroundColor: inkWash(paper, 0.06), borderColor: inkWash(paper, 0.18) } : { backgroundColor: paper.ink, borderColor: paper.ink }]}>
        <Text style={{ fontSize: 14, fontWeight: "600", textAlign: "center", color: quiet ? paper.ink : paper.dark ? "#141416" : "#ffffff" }}>{label}</Text>
      </View>
    </Pressable>
  );
}

function MenuRow({ icon, label, onPress }: { icon: "PenLine" | "MessageCircle" | "Globe" | "Quote" | "Copy"; label: string; onPress: () => void }) {
  const c = useBookColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ flexBasis: "47%", flexGrow: 1, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.menuRow, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
        <Icon name={icon} size={16} color={BOOK_INK} />
        <Text numberOfLines={1} style={{ color: BOOK_INK, fontSize: 14, fontWeight: "600", flexShrink: 1 }}>{label}</Text>
      </View>
    </Pressable>
  );
}

function SizeButton({ label, small, disabled, onPress, a11y }: { label: string; small?: boolean; disabled?: boolean; onPress: () => void; a11y: string }) {
  const c = useBookColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => ({ opacity: disabled ? 0.35 : pressed ? 0.8 : 1 })}>
      <View style={{ width: 42, height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg, borderWidth: 1, borderColor: c.hairline }}>
        <Text style={{ color: BOOK_INK, fontFamily: SERIF, fontSize: small ? 13 : 20 }}>{label}</Text>
      </View>
    </Pressable>
  );
}

function EndCard({ no, isLast, title, nextTitle, nextLocked, ink, muted, paper, flush, onNext, onPrev, onBook, onAsk, onShare, onTip }: {
  no: number; isLast: boolean; title: string; nextTitle?: string; nextLocked: boolean; ink: string; muted: string; paper?: PaperLook; flush?: boolean;
  onNext: () => void; onPrev?: () => void; onBook: () => void; onAsk: () => void; onShare: () => void; onTip?: () => void;
}) {
  const tx = useBooksCopy();
  const c = useBookColors();
  return (
    <View style={flush ? null : [styles.endCard, { borderTopColor: paper ? inkWash(paper, 0.18) : c.hairline }]}>
      <Text style={[styles.eyebrow, { color: muted, textAlign: "center" }]}>{isLast ? tx("theEnd") : tx("endOfChapter", { n: no })}</Text>
      {isLast ? <Text style={{ color: ink, fontFamily: SERIF, fontSize: 17, fontWeight: "600", textAlign: "center", marginTop: 4 }}>{tx("finishedBook", { title })}</Text> : null}
      {!isLast ? (
        <KitButton
          fit
          label={`${tx("nextChapter")}${nextTitle ? ` · ${nextTitle}` : ""}`}
          icon={nextLocked ? <Icon name="Lock" size={16} color={c.primaryInk} /> : undefined}
          onPress={onNext}
          style={{ marginTop: 16 }}
        />
      ) : null}
      {paper ? (
        <View style={[styles.endGrid, { marginTop: 16 }]}>
          {onPrev ? <PageButton paper={paper} quiet style={styles.endCell} label={tx("prevChapter")} onPress={onPrev} /> : null}
          <PageButton paper={paper} quiet style={styles.endCell} label={tx("backToBook")} onPress={onBook} />
          <PageButton paper={paper} quiet style={styles.endCell} label={tx("share")} onPress={onShare} />
          <PageButton paper={paper} quiet style={styles.endCell} label={tx("recapSoFar")} onPress={onAsk} />
          {onTip ? <PageButton paper={paper} quiet style={styles.endCell} label={tx("tipAuthor")} onPress={onTip} /> : null}
        </View>
      ) : (
      <View style={styles.endGrid}>
        {onPrev ? (
          <KitButton fit variant="quiet" style={styles.endCell} label={tx("prevChapter")} icon={<Icon name="ChevronLeft" size={16} color={BOOK_INK} />} onPress={onPrev} />
        ) : null}
        <KitButton fit variant="quiet" style={styles.endCell} label={tx("backToBook")} onPress={onBook} />
        <KitButton fit variant="quiet" style={styles.endCell} label={tx("recapSoFar")} icon={<Icon name="MessageCircle" size={16} color={BOOK_INK} />} onPress={onAsk} />
        <KitButton fit variant="quiet" style={styles.endCell} label={tx("share")} icon={<Icon name="Share2" size={16} color={BOOK_INK} />} onPress={onShare} />
        {onTip ? <KitButton fit variant="quiet" style={styles.endCell} label={tx("tipAuthor")} icon={<Icon name="Gift" size={16} color={BOOK_INK} />} onPress={onTip} /> : null}
      </View>
      )}
    </View>
  );
}

function NoteSheet({ target, onClose, onSaveNew, onUpdate, onRecolor, onDelete }: {
  target: { h?: Highlight; pick?: Picked } | null;
  onClose: () => void;
  onSaveNew: (note: string, pick: Picked) => void;
  onUpdate: (h: Highlight, note: string) => void;
  onRecolor: (h: Highlight, color: HighlightColor) => void;
  onDelete: (h: Highlight) => void;
}) {
  const tx = useBooksCopy();
  const c = useBookColors();
  const [note, setNote] = useState("");
  useEffect(() => { setNote(target?.h?.note || ""); }, [target?.h?.id, target?.pick]);
  const text = target?.h?.text || target?.pick?.text || "";
  return (
    <BooksSheet visible={!!target} onClose={onClose} title={tx("note")}>
      <Text numberOfLines={8} style={styles.quoteLine}>
        <Text style={{ backgroundColor: `${SWATCH[target?.h?.color || "yellow"]}4d` }}>{text.slice(0, 400)}</Text>
      </Text>
      {target?.h ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          {COLORS.map((col) => (
            <Pressable key={col} onPress={() => target.h && onRecolor(target.h, col)} accessibilityRole="button" accessibilityLabel={`${tx("highlight")} ${col}`}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: SWATCH[col], borderWidth: target.h?.color === col ? 2 : 0, borderColor: "#FFFFFF" }} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={[bookInputStyle(c.hairline, c.chipBg), { marginTop: 12 }]}>
        <TextInput
          value={note}
          onChangeText={setNote}
          multiline
          textAlignVertical="top"
          placeholder={tx("notePlaceholder")}
          placeholderTextColor="#71717A"
          style={[booksStyles.input, { minHeight: 96 }]}
        />
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        {target?.h ? (
          <Pressable onPress={() => target.h && onDelete(target.h)} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.85 : 1 }]}>
            <View style={booksStyles.danger}><Text style={booksStyles.dangerLabel}>{tx("delete")}</Text></View>
          </Pressable>
        ) : null}
        <KitButton
          fit
          label={tx("save")}
          style={{ flex: 1 }}
          onPress={() => { if (target?.h) onUpdate(target.h, note.trim()); else if (target?.pick) onSaveNew(note.trim(), target.pick); }}
        />
      </View>
    </BooksSheet>
  );
}

function AskSheet({ visible, about, bookId, bookTitle, author, chapterNo, language, onClose }: {
  visible: boolean; about?: string; bookId: string; bookTitle: string; author: string; chapterNo: number; language: string; onClose: () => void;
}) {
  const tx = useBooksCopy();
  const c = useBookColors();
  const [msgs, setMsgs] = useState<AIChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const ctx = useRef<{ upTo: number; text: string } | null>(null);

  useEffect(() => { if (!visible) { setMsgs([]); setInput(""); } }, [visible]);

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    if (!(await ensureAiConsent())) return;
    const next: AIChatMessage[] = [...msgs, { role: "user", content: question }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      if (!ctx.current || ctx.current.upTo !== chapterNo) {
        const got = await booksApi.assistantContext(bookId, chapterNo);
        ctx.current = { upTo: chapterNo, text: got.text };
      }
      // Spoiler guard: the assistant only gets the text up to this chapter.
      const guard = `You are helping someone reading "${bookTitle}" by ${author}. They have read up to the end of chapter ${chapterNo}. Answer only from the text below. Never reveal or hint at anything that happens after chapter ${chapterNo}; if asked, say the book hasn't said yet. Keep it short.`;
      const res = await sendAIChat({
        messages: next.map((m, i) => ({ role: m.role, content: i === 0 ? `${guard}\n\n${m.content}` : m.content })),
        postContext: { type: "post", title: `${bookTitle} (up to chapter ${chapterNo})`, author, caption: ctx.current.text },
        userLanguage: language,
      });
      setMsgs((m) => [...m, { role: "assistant", content: res?.response || tx("assistantFailed") }]);
    } catch {
      setMsgs((m) => [...m, { role: "assistant", content: tx("assistantFailed") }]);
    } finally { setBusy(false); }
  };

  const nameLike = about && /^[A-Z][\p{L}'-]{1,24}$/u.test(about.trim()) ? about.trim() : null;
  const recap = tx("recapSoFar");
  const quick = [
    recap,
    ...(nameLike ? [tx("whoIs", { name: nameLike })] : []),
    ...(about && !nameLike ? [tx("explain", { text: about.length > 40 ? `${about.slice(0, 40)}…` : about })] : []),
  ];

  return (
    <BooksSheet visible={visible} onClose={onClose} title={tx("assistantTitle", { n: chapterNo })}>
      <View style={{ gap: 8 }}>
        {msgs.map((m, i) => (
          <View
            key={i}
            style={[
              styles.bubble,
              m.role === "user"
                ? { alignSelf: "flex-end", backgroundColor: c.activeBg }
                : { alignSelf: "flex-start", backgroundColor: c.chipBg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
            ]}
          >
            <Text selectable style={{ color: m.role === "user" ? c.activeInk : BOOK_INK, fontSize: 14, lineHeight: 21 }}>{m.content}</Text>
          </View>
        ))}
        {busy ? <Text style={styles.small}>{tx("thinking")}</Text> : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
        {quick.map((q) => (
          <BookChip key={q} label={q} onPress={() => send(about && q !== recap ? `${q}\n\n"${about}"` : q)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        <View style={[bookInputStyle(c.hairline, c.chipBg), { flex: 1, justifyContent: "center", paddingVertical: 10 }]}>
          <GrowingInput
            value={input}
            onChangeText={setInput}
            placeholder={tx("askPlaceholder")}
            placeholderTextColor="#71717A"
            line={22}
            returnKeyType="send"
            submitBehavior="submit"
            onSubmitEditing={() => send(input)}
            style={booksStyles.input}
          />
        </View>
        <KitButton label={tx("ask")} disabled={busy || !input.trim()} onPress={() => send(input)} />
      </View>
    </BooksSheet>
  );
}

function QuoteSheet({ text, book, slug, no, onClose }: { text: string | null; book: Book; slug: string; no: number; onClose: () => void }) {
  const tx = useBooksCopy();
  const p = paletteOf(book.coverStyle);
  const url = BOOK_PAGE_URL(slug, no);
  const body = text ? `“${text.slice(0, 500)}”\n\n${book.title} · ${bookByline(book)}\n${url}` : "";
  return (
    <BooksSheet visible={!!text} onClose={onClose} title={tx("quoteCard")}>
      {text ? (
        <>
          <KeepDarkScope>
            <View style={{ borderRadius: 16, overflow: "hidden" }}>
              <LinearGradient colors={[p.top, p.bottom]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ padding: 20 }}>
                <Icon name="Quote" size={24} color={p.ink} />
                <Text style={{ color: p.ink, fontFamily: SERIF, fontSize: 19, lineHeight: 26, marginTop: 8 }}>
                  {text.slice(0, 280)}{text.length > 280 ? "…" : ""}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 }}>
                  <BookCover book={book} width={34} rounded={4} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: p.ink, fontSize: 13, fontWeight: "600" }}>{book.title}</Text>
                    <Text numberOfLines={1} style={{ color: p.accent, fontSize: 12 }}>{bookByline(book)} · riftn.com</Text>
                  </View>
                </View>
              </LinearGradient>
            </View>
          </KeepDarkScope>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <KitButton
              fit
              variant="quiet"
              label={tx("copy")}
              style={{ flex: 1 }}
              onPress={async () => { try { await Clipboard.setStringAsync(body); toastSuccess(tx("quoteCopied")); } catch { toastError(tx("errGeneric")); } }}
            />
            <KitButton
              fit
              label={tx("shareQuote")}
              style={{ flex: 1 }}
              onPress={() => { Share.share({ message: body, url }).catch(() => undefined); }}
            />
          </View>
        </>
      ) : null}
    </BooksSheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  page: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24, minHeight: 480 },
  eyebrow: { fontSize: 12, fontWeight: "600", letterSpacing: 0.8, textTransform: "uppercase" },
  chapterTitle: { fontFamily: SERIF, fontSize: 26, fontWeight: "700", lineHeight: 32, marginTop: 4 },
  small: { color: BOOK_MUTED, fontSize: 13 },
  translatedBar: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, borderWidth: StyleSheet.hairlineWidth },
  lockCard: { alignItems: "center", borderRadius: 16, padding: 16, marginTop: 16, borderWidth: StyleSheet.hairlineWidth },
  contentsRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  pageButton: { minHeight: 42, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  lockTitle: { fontSize: 17, fontWeight: "600", marginTop: 8 },
  endCard: { marginTop: 40, paddingTop: 24, borderTopWidth: StyleSheet.hairlineWidth },
  endGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  endCell: { flexGrow: 1, flexBasis: "47%" },
  quoteLine: { color: "#D4D4D8", fontFamily: SERIF, fontStyle: "italic", fontSize: 14, lineHeight: 21 },
  menuGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  menuRow: { height: 42, borderRadius: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: StyleSheet.hairlineWidth },
  settingLabel: { color: "#D4D4D8", fontSize: 13, fontWeight: "600" },
  settingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 },
  lookRing: { alignSelf: "stretch", borderWidth: 2, borderRadius: 13, padding: 2 },
  lookSwatch: { height: 44, borderWidth: 1, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  bubble: { maxWidth: "92%", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
});
