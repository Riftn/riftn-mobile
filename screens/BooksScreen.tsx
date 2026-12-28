/**
 * BooksScreen (menu > Books): the Books shelf, the same page as
 * riftn.com/app/books. Tabs For you / My library / Serials / Free classics,
 * the book you're reading, Top this week, what friends read (or the free
 * classics), New on Riftn, search and Publish.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import { KitButton, PageEmpty, PageTabs, ScenePane, useGutter } from "../components/page/PageKit";
import { DeHubRefreshControl } from "../components/Feed/DeHubRefreshControl";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { formatCount } from "../libs/format-count";
import { ScreenNames } from "../navigation/ScreenNames";
import { BOOK_COVER_URL, BOOK_PAGE_URL, booksApi, type Book, type BooksHome, type FeedChapter, type ShelfItem } from "../libs/books-api";
import {
  BOOK_INK, BOOK_MUTED, BookCover, SERIF, HeaderButton, PeopleStack, ProgressBar, RowButton, bookByline, bookInputStyle, leftText, useBookColors, useBooksCopy, type BooksTx,
} from "../components/Books/BookParts";
import ChapterCard from "../components/Books/ChapterCard";
import UnlockSheet, { type UnlockTarget } from "../components/Books/UnlockSheet";
import { holdPage } from "../libs/item-menu";
import { RouteBusyMark } from "../context/RouteBusyContext";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import LoadErrorState from "../components/ui/LoadErrorState";

type Tab = "foryou" | "library" | "serials" | "classics";

function priceText(tx: BooksTx, b: Book): string {
  if (b.classic || b.mode === "free") return b.classic ? tx("freeClassic") : tx("free");
  if (b.mode === "book" && b.bookPrice) return tx("tokens", { n: formatCount(b.bookPrice) });
  return b.freeChapters > 0
    ? `${tx("free")} · ${tx("chaptersCount", { count: b.freeChapters, n: formatCount(b.freeChapters) })}`
    : tx("tokens", { n: formatCount(b.earlyPrice) });
}

export default function BooksScreen() {
  const gutter = useGutter();
  const tx = useBooksCopy();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const c = useBookColors();
  const [tab, setTab] = useState<Tab>("foryou");
  const [home, setHome] = useState<BooksHome | null>(null);
  const [failed, setFailed] = useState(false);
  // Kept per shelf, so going back to one shows its books at once.
  const [lists, setLists] = useState<Partial<Record<Tab, ShelfItem[]>>>({});
  /** The shelf that could not be asked for: not the same as an empty one. */
  const [shelfFailed, setShelfFailed] = useState<Tab | null>(null);
  const list = lists[tab] ?? null;
  const [feed, setFeed] = useState<FeedChapter[] | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<ShelfItem[] | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unlock, setUnlock] = useState<UnlockTarget | null>(null);
  const [epoch, setEpoch] = useState(0);

  const loadHome = useCallback(async () => {
    try {
      setHome(await booksApi.home());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { loadHome(); }, [loadHome, isSignedIn, epoch]);
  // My library belongs to the person signed in.
  useEffect(() => { setLists({}); }, [isSignedIn]);

  useEffect(() => {
    let live = true;
    if (tab === "foryou") return;
    booksApi.list({ tab, limit: 48 }).then((r) => {
      if (!live) return;
      setLists((all) => ({ ...all, [tab]: r.items }));
      setShelfFailed(null);
    }).catch(() => live && setShelfFailed(tab));
    if (tab === "serials") booksApi.feed().then((r) => live && setFeed(r.items)).catch(() => live && setFeed([]));
    return () => { live = false; };
  }, [tab, isSignedIn, epoch]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setFound(null); setSearchFailed(false); return; }
    const timer = setTimeout(() => {
      booksApi.list({ q, limit: 30 }).then((r) => { setFound(r.items); setSearchFailed(false); }).catch(() => setSearchFailed(true));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, epoch]);

  const refresh = async () => {
    setRefreshing(true);
    setEpoch((e) => e + 1);
    await loadHome();
    setRefreshing(false);
  };

  const openBook = (b: Book) => navigation.navigate(ScreenNames.Book, { slug: b.slug, title: b.title });
  const holdBook = (b: Book) => holdPage({ title: b.title, sub: b.byline, image: BOOK_COVER_URL(b.slug), url: BOOK_PAGE_URL(b.slug), open: () => openBook(b) });
  const readBook = (b: Book, no = 1) => navigation.navigate(ScreenNames.BookReader, { slug: b.slug, no });
  const publish = () => (isSignedIn ? navigation.navigate(ScreenNames.BookPublish) : openSignIn(() => navigation.navigate(ScreenNames.BookPublish)));

  const current = home?.continue?.[0];

  // Signed out, or nothing started yet: the same hero offers the top book
  // ("Start reading"), as on riftn.com and in the concept.
  const starter = !current ? (home?.top || []).find((b) => !b.classic) || home?.top?.[0] || null : null;
  const heroBook = current?.book || starter;
  const heroChapter = current?.progress?.chapterNo || 1;
  const hero = heroBook ? (
    <ScenePane gutter={12} openStyle={[styles.section, { marginTop: 16 }]}>
      <Text style={styles.sectionLabel}>{current ? tx("continueReading") : tx("startReading")}</Text>
      <View style={{ flexDirection: "row", gap: 16 }}>
        <Pressable onPress={() => openBook(heroBook)} onLongPress={() => holdBook(heroBook)} accessibilityRole="button" accessibilityLabel={heroBook.title}>
          <BookCover book={heroBook} width={100} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, justifyContent: "center" }}>
          <Text numberOfLines={2} style={styles.heroTitle}>{heroBook.title}</Text>
          <Text numberOfLines={1} style={[styles.meta, { marginTop: 2 }]}>
            {bookByline(heroBook)} · {current
              ? tx("chapterOf", { n: heroChapter, total: formatCount(heroBook.chapterCount) })
              : [tx("chaptersCount", { count: heroBook.chapterCount, n: formatCount(heroBook.chapterCount) }), heroBook.readers > 0 ? tx("readersCount", { count: heroBook.readers, n: formatCount(heroBook.readers) }) : ""].filter(Boolean).join(" · ")}
          </Text>
          {current ? (
            <>
              <ProgressBar value={current.progress?.overall || 0} style={{ marginTop: 12, maxWidth: 220 }} />
              <Text style={[styles.meta, { marginTop: 8 }]}>
                {tx("progressLine", { pct: Math.round((current.progress?.overall || 0) * 100), left: leftText(tx, current.progress?.leftMinutes || 0) })}
              </Text>
            </>
          ) : heroBook.description ? (
            <Text numberOfLines={2} style={[styles.meta, { marginTop: 8, fontFamily: SERIF }]}>{heroBook.description}</Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <KitButton
              label={tx("read")}
              icon={<Icon name="BookOpen" size={16} color={c.primaryInk} />}
              onPress={() => readBook(heroBook, heroChapter)}
            />
            {!current ? <KitButton variant="quiet" label={tx("chapters")} onPress={() => openBook(heroBook)} /> : null}
          </View>
        </View>
      </View>
    </ScenePane>
  ) : null;

  const coverRow = (title: string, books: Book[], more?: () => void) => (books.length ? (
    <ScenePane gutter={12} openStyle={styles.section}>
      <View style={styles.rowHead}>
        <Text numberOfLines={1} style={[styles.sectionLabel, { flexShrink: 1 }]}>{title}</Text>
        {more ? (
          <Pressable onPress={more} hitSlop={8} accessibilityRole="button" style={{ flexShrink: 0, marginLeft: 12 }}>
            <Text style={styles.seeAll}>{tx("seeAll")}</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: gutter }} style={{ marginHorizontal: -gutter }}>
        {books.map((b) => (
          <Pressable key={b.id} onPress={() => openBook(b)} onLongPress={() => holdBook(b)} accessibilityRole="button" style={{ width: 84 }}>
            <BookCover book={b} width={84} />
            <Text numberOfLines={2} style={[styles.coverTitle, { marginTop: 8 }]}>{b.title}</Text>
            <Text numberOfLines={1} style={styles.small}>{priceText(tx, b)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </ScenePane>
  ) : null);

  const bookRow = (b: Book, sub: string, people?: React.ReactNode, last = false) => (
    <Pressable key={b.id} onPress={() => openBook(b)} onLongPress={() => holdBook(b)} accessibilityRole="button" style={({ pressed }) => [styles.bookRow, { borderBottomColor: c.hairline }, last && { borderBottomWidth: 0, paddingBottom: 0 }, pressed && { opacity: 0.85 }]}>
      <BookCover book={b} width={44} rounded={6} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={styles.rowTitle}>{b.title}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
          {people ?? null}
          <Text numberOfLines={1} style={[styles.meta, { flexShrink: 1 }]}>{sub}</Text>
        </View>
      </View>
      <RowButton label={tx("sample")} onPress={() => readBook(b, 1)} />
    </Pressable>
  );

  const friendsBlock = home ? (
    <ScenePane gutter={12} openStyle={styles.section}>
      <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>{home.friends.length ? tx("friendsReading") : tx("tabClassics")}</Text>
      {home.friends.length
        ? home.friends.map((f, i) => bookRow(
            f.book,
            f.readerCount > 1
              ? tx("friendsMore", { name: (f.readers[0]?.displayName || f.readers[0]?.username || "").split(" ")[0], count: f.readerCount - 1, n: formatCount(f.readerCount - 1) })
              : tx("friendsOne", { name: f.readers[0]?.displayName || f.readers[0]?.username || "", n: f.chapterNo }),
            <PeopleStack people={f.readers} size={16} />,
            i === home.friends.length - 1,
          ))
        : home.classics.map((b, i) => bookRow(b, [b.byline || b.author?.displayName, tx("chaptersCount", { count: b.chapterCount, n: formatCount(b.chapterCount) })].filter(Boolean).join(" · "), undefined, i === home.classics.length - 1))}
    </ScenePane>
  ) : null;

  const listBlock = list === null ? (
    shelfFailed === tab ? <LoadErrorState art="books" gutter={12} onRetry={() => { setShelfFailed(null); setEpoch((e) => e + 1); }} /> : <RowsSkeleton />
  ) : list.length ? (
    <ScenePane gutter={12} style={{ marginTop: 8 }}>
      {list.map(({ book: b, progress }) => bookRow(
        b,
        progress
          ? `${tx("chapterOf", { n: progress.chapterNo, total: formatCount(b.chapterCount) })} · ${Math.round(progress.overall * 100)}%`
          : `${bookByline(b)} · ${priceText(tx, b)}`,
      ))}
    </ScenePane>
  ) : tab === "library" ? (
    <PageEmpty gutter={12} icon="books" title={tx("emptyLibraryTitle")} action={<KitButton label={tx("browseBooks")} onPress={() => setTab("foryou")} />} />
  ) : (
    <PageEmpty gutter={12} icon="books" title={tx("emptyShelfTitle")} action={<KitButton label={tx("publish")} onPress={publish} />} />
  );

  let body: React.ReactNode;
  if (failed && !home) {
    body = <LoadErrorState art="books" gutter={12} onRetry={refresh} />;
  } else if (searchFailed) {
    body = <LoadErrorState art="books" gutter={12} onRetry={() => setEpoch((e) => e + 1)} />;
  } else if (found) {
    body = found.length
      ? <ScenePane gutter={12} style={{ marginTop: 8 }}>{found.map(({ book: b }) => bookRow(b, `${bookByline(b)} · ${priceText(tx, b)}`))}</ScenePane>
      : <PageEmpty gutter={12} icon="books" title={tx("nothingFound")} />;
  } else if (tab === "foryou") {
    body = home ? (
      <>
        {hero}
        {coverRow(tx("topThisWeek"), home.top.filter((b) => b.id !== starter?.id || home.top.length < 3), () => setTab("serials"))}
        {friendsBlock}
        {coverRow(tx("freshBooks"), home.fresh.filter((b) => !b.classic))}
      </>
    ) : <ShelfSkeleton />;
  } else if (tab === "serials") {
    // New chapters sit above the list, so both land together.
    body = shelfFailed === tab && !list ? listBlock : !feed || !list ? <ChaptersSkeleton /> : (
      <>
        {feed.length ? (
          <ChapterPane>
            {feed.map((item) => (
              <ChapterCard
                key={`${item.book.id}-${item.chapter.no}`}
                item={item}
                onOpen={(it) => readBook(it.book, it.chapter.no)}
                onUnlock={(it) => setUnlock({ book: it.book, chapterNo: it.chapter.no, chapterTitle: it.chapter.title, freeAt: it.chapter.freeAt })}
              />
            ))}
          </ChapterPane>
        ) : null}
        {listBlock}
      </>
    );
  } else {
    body = listBlock;
  }

  return (
    <View className="bg-theme-background" style={styles.root}>
      <ScreenHeader
        title={tx("title")}
        icon="books"
        drawerOpen={searchOpen}
        rightContent={
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <HeaderButton
              label={tx("search")}
              active={searchOpen}
              onPress={() => { setSearchOpen((o) => !o); if (searchOpen) setQuery(""); }}
              icon={<Icon name="Search" size={18} color={BOOK_INK} />}
            />
            <HeaderButton label={tx("publish")} onPress={publish} icon={<Icon name="Plus" size={20} color={BOOK_INK} />} />
          </View>
        }
      >
        {searchOpen ? (
          <View style={[bookInputStyle(c.hairline, c.chipBg), { flexDirection: "row", alignItems: "center", gap: 8 }]}>
            <Icon name="Search" size={16} color={BOOK_MUTED} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={tx("search")}
              placeholderTextColor="#71717A"
              accessibilityLabel={tx("search")}
              returnKeyType="search"
              autoCorrect={false}
              style={{ flex: 1, color: BOOK_INK, fontSize: 16, paddingVertical: 10 }}
            />
          </View>
        ) : null}
      </ScreenHeader>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#FFFFFF" />}
      >
        {/* The shelves sit in a chip row under the header, as on web: in the
            header pill, beside search and Write, the last one was cut off. */}
        <View style={{ marginHorizontal: -gutter }}>
          <PageTabs<Tab>
            value={tab}
            onChange={(next) => { setTab(next); setQuery(""); }}
            tabs={[
              { id: "foryou", label: tx("tabForYou") },
              { id: "library", label: tx("tabLibrary") },
              { id: "serials", label: tx("tabSerials") },
              { id: "classics", label: tx("tabClassics") },
            ]}
          />
        </View>
        {body}
      </ScrollView>
      <UnlockSheet
        target={unlock}
        onClose={() => setUnlock(null)}
        onDone={(t) => { setUnlock(null); if (t.chapterNo) readBook(t.book, t.chapterNo); }}
      />
    </View>
  );
}

/** The shapes of what is coming, in the theme's own colour. */
const bone = (width: number | `${number}%`, height: number, extra?: ViewStyle) => <SkeletonBlock style={{ width, height, borderRadius: 4, ...extra }} />;

/** For you: the book you're reading, then a row of covers, each on its own pane. */
function ShelfSkeleton() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <RouteBusyMark />
      <ScenePane gutter={12} openStyle={[styles.section, { marginTop: 16 }]}>
        {bone(92, 13, { marginTop: 2, marginBottom: 10 })}
        <View style={{ flexDirection: "row", gap: 16 }}>
          {bone(100, 150, { borderRadius: 8 })}
          <View style={{ flex: 1, justifyContent: "center" }}>
            {bone("80%", 16)}
            {bone("60%", 12, { marginTop: 8 })}
            {bone("70%", 42, { marginTop: 14, borderRadius: 10 })}
          </View>
        </View>
      </ScenePane>
      <ScenePane gutter={12} openStyle={styles.section}>
        {bone(92, 13, { marginTop: 2, marginBottom: 10 })}
        <View style={{ flexDirection: "row", gap: 12, overflow: "hidden" }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: 84 }}>
              {bone(84, 126, { borderRadius: 8 })}
              {bone("90%", 11, { marginTop: 10 })}
              {bone("55%", 10, { marginTop: 22 })}
            </View>
          ))}
        </View>
      </ScenePane>
    </View>
  );
}

/** My library and Free classics: one line per book. */
function RowsSkeleton() {
  const c = useBookColors();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ScenePane gutter={12} style={{ marginTop: 8 }}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.bookRow, { borderBottomColor: c.hairline }]}>
            {bone(44, 66, { borderRadius: 6 })}
            <View style={{ flex: 1, gap: 8 }}>
              {bone("64%", 14)}
              {bone("44%", 11)}
            </View>
            {bone(68, 32, { borderRadius: 8 })}
          </View>
        ))}
      </ScenePane>
    </View>
  );
}

/** Serials: new chapters, each with its writer, cover and first lines. */
function ChaptersSkeleton() {
  const gutter = useGutter();
  const c = useBookColors();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ChapterPane>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ paddingVertical: 12, paddingHorizontal: gutter, borderBottomWidth: i < 2 ? StyleSheet.hairlineWidth : 0, borderBottomColor: c.hairline }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              {bone(32, 32, { borderRadius: 16 })}
              <View style={{ flex: 1 }}>{bone("34%", 13)}{bone("52%", 11, { marginTop: 7 })}</View>
            </View>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
              {bone(58, 87, { borderRadius: 6 })}
              <View style={{ flex: 1 }}>{bone("56%", 11, { marginTop: 3 })}{bone("88%", 15, { marginTop: 10 })}{bone("40%", 11, { marginTop: 12 })}</View>
            </View>
            {bone("100%", 13, { marginTop: 17 })}{bone("96%", 13, { marginTop: 10 })}{bone("70%", 13, { marginTop: 10 })}
          </View>
        ))}
      </ChapterPane>
    </View>
  );
}

/** The new chapters bring their own side padding: edge to edge on the open page, one pane over a scene. */
function ChapterPane({ children }: React.PropsWithChildren) {
  const gutter = useGutter();
  return <View style={{ marginHorizontal: -gutter, marginTop: 8 }}><ScenePane edge>{children}</ScenePane></View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  section: { marginTop: 20 },
  sectionLabel: { color: BOOK_MUTED, fontSize: 13, fontWeight: "600", marginBottom: 8 },
  rowHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  seeAll: { color: BOOK_INK, fontSize: 13, fontWeight: "600", marginBottom: 8 },
  heroTitle: { color: BOOK_INK, fontSize: 17, fontWeight: "600" },
  meta: { color: BOOK_MUTED, fontSize: 12, lineHeight: 17 },
  small: { color: BOOK_MUTED, fontSize: 11 },
  // Two lines held for every title, so the price lines up along the row.
  coverTitle: { color: BOOK_INK, fontSize: 12, lineHeight: 16, minHeight: 32, fontWeight: "600" },
  bookRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowTitle: { color: BOOK_INK, fontSize: 15, fontWeight: "600" },
});
