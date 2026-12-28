/**
 * BookScreen (riftn.com/app/book/<slug>): one book. Cover, how to read it
 * (free start, early access, whole book), the chapter list, fractions and
 * badge perks, and for the writer: add a chapter, edit, publish, delete and
 * earnings.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import { KitButton, PageEmpty, ScenePane } from "../components/page/PageKit";
import { DeHubRefreshControl } from "../components/Feed/DeHubRefreshControl";
import { useAuthState } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { formatCount } from "../libs/format-count";
import { toastError, toastSuccess } from "../libs/toast";
import { saveBookFile } from "../libs/save-book-file";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import {
  BOOK_PAGE_URL, booksApi, bookErrorStatus, bookErrorText, type BookDetail, type BookStats, type ChapterRow,
  knownBook,
} from "../libs/books-api";
import {
  BOOK_FAINT, BOOK_INK, BOOK_MUTED, BookChip, BookCover, BookTag, BooksSheet, HeaderButton, PeopleStack, PersonDot, ProgressBar, RowButton, SERIF,
  authorName, BookPanel, bookByline, bookInputStyle, booksStyles, genreLabel, useAhead, useBookColors, useBooksCopy,
} from "../components/Books/BookParts";
import UnlockSheet, { type UnlockTarget } from "../components/Books/UnlockSheet";
import { RouteBusyMark } from "../context/RouteBusyContext";
import { holdPerson } from "../libs/item-menu";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import LoadErrorState from "../components/ui/LoadErrorState";

function daysUntil(iso: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

export default function BookScreen() {
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.Book>>();
  const slug = params?.slug || "";
  const tx = useBooksCopy();
  const ahead = useAhead();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const { showUserProfile } = useUserProfileSheet();
  const c = useBookColors();
  const [data, setData] = useState<BookDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unlock, setUnlock] = useState<UnlockTarget | null>(null);
  const [adding, setAdding] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [stats, setStats] = useState<BookStats | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await booksApi.detail(slug);
      setData(d);
      setMissing(false);
      setFailed(false);
      if (d.viewer.isAuthor) booksApi.stats(d.book.id).then(setStats).catch(() => undefined);
    } catch (err) {
      if (bookErrorStatus(err) === 404) setMissing(true);
      else setFailed(true);
    }
  }, [slug]);

  useEffect(() => { setData(null); load(); }, [load, isSignedIn]);

  const book = data?.book ?? knownBook(slug);
  const readChapter = (no: number) => navigation.navigate(ScreenNames.BookReader, { slug, no });

  const share = () => {
    const url = BOOK_PAGE_URL(slug);
    Share.share({ message: book ? `${book.title} · ${bookByline(book)}\n${url}` : url, url }).catch(() => undefined);
  };

  const follow = async () => {
    if (!book) return;
    if (!isSignedIn) { openSignIn(); return; }
    const next = !data?.inLibrary;
    setData((d) => (d ? { ...d, inLibrary: next } : d));
    try {
      if (next) await booksApi.progress(book.id, data?.progress?.chapterNo || 0, (data?.progress?.pct || 0) * 100, true);
      else await booksApi.leaveLibrary(book.id);
    } catch (err) {
      setData((d) => (d ? { ...d, inLibrary: !next } : d));
      toastError(bookErrorText(err) || tx("errGeneric"));
    }
  };

  const publishNow = async () => {
    if (!book) return;
    try {
      await booksApi.update(book.id, { status: "published" });
      toastSuccess(tx("publishedToast"));
      load();
    } catch (err) { toastError(bookErrorText(err) || tx("errGeneric")); }
  };

  const removeBook = async () => {
    if (!book) return;
    setConfirmDelete(false);
    try {
      await booksApi.remove(book.id);
      toastSuccess(tx("deleted"));
      if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate(ScreenNames.Books);
    } catch (err) { toastError(bookErrorText(err) || tx("errGeneric")); }
  };

  const nextUp = useMemo(() => {
    if (!data) return 1;
    if (data.progress?.chapterNo) return data.progress.chapterNo;
    return data.chapters[0]?.no || 1;
  }, [data]);

  if (missing) {
    return (
      <View className="bg-theme-background" style={styles.root}>
        <ScreenHeader title={tx("title")} icon="books" />
        <PageEmpty
          icon="books"
          title={tx("notFoundTitle")}
          body={tx("notFoundBody")}
          action={<KitButton label={tx("browseBooks")} onPress={() => navigation.navigate(ScreenNames.Books)} />}
        />
      </View>
    );
  }

  if (failed && !data) {
    return (
      <View className="bg-theme-background" style={styles.root}>
        <ScreenHeader title={tx("title")} icon="books" />
        <LoadErrorState onRetry={load} />
      </View>
    );
  }

  const v = data?.viewer;
  const owned = !!(v?.wholeBook || v?.isAuthor);
  const scheduled = data?.chapters.filter((ch) => ch.access === "scheduled") || [];
  const nextRelease = data?.nextRelease;
  const nextNo = scheduled[0]?.no || (data ? (data.chapters[data.chapters.length - 1]?.no || 0) + 1 : 0);

  const chapterRight = (ch: ChapterRow) => {
    const p = data?.progress;
    if (ch.access === "early" && book) {
      return (
        <RowButton
          label={formatCount(book.earlyPrice)}
          icon={<Icon name="Lock" size={13} color={BOOK_INK} />}
          onPress={() => setUnlock({ book, chapterNo: ch.no, chapterTitle: ch.title, freeAt: ch.freeAt })}
        />
      );
    }
    if (ch.access === "locked") return <Icon name="Lock" size={16} color={BOOK_FAINT} accessibilityLabel={tx("locked")} />;
    if (ch.access === "scheduled") return <Text numberOfLines={2} style={styles.faint}>{ahead(ch.releasedAt)}</Text>;
    if (p && ch.no < (p.furthest || 0)) return <Icon name="Check" size={16} color={BOOK_MUTED} accessibilityLabel={tx("finished")} />;
    if (p && ch.no === p.chapterNo && p.pct > 0) return <ProgressBar value={p.pct > 1 ? p.pct / 100 : p.pct} width={56} />;
    return <Text style={styles.faint}>{tx("minLeft", { n: ch.readMinutes })}</Text>;
  };

  const chapterSub = (ch: ChapterRow) => {
    if (ch.access === "early") {
      if (book?.mode === "book") return tx("chapterForSale");
      const d = daysUntil(ch.freeAt);
      return `${tx("earlyAccess")}${ch.freeAt ? ` · ${d <= 0 ? tx("freeSoon") : d === 1 ? tx("freeTomorrow") : tx("freeInDays", { n: d })}` : ""}`;
    }
    if (ch.access === "locked") return tx("locked");
    if (ch.access === "scheduled") return tx("comingWhen", { when: ahead(ch.releasedAt) });
    if (ch.status === "draft") return tx("draft");
    if (ch.access === "free") return tx("free");
    return tx("readTime", { n: ch.readMinutes });
  };

  const header = book ? (
    <View style={{ alignItems: "center" }}>
      <BookCover book={book} width={132} rounded={8} />
      <Text style={styles.title}>{book.title}</Text>
      <Pressable
        onPress={() => !book.classic && showUserProfile(book.author.username || book.author.address)}
        onLongPress={() => !book.classic && holdPerson(book.author, () => showUserProfile(book.author.username || book.author.address))}
        accessibilityRole="button"
        style={styles.byRow}
      >
        {!book.classic ? <PersonDot person={book.author} size={18} /> : null}
        <Text style={styles.by}>{tx("by", { name: bookByline(book) })}</Text>
      </Pressable>
      <Text style={[styles.meta, { textAlign: "center", marginTop: 4 }]}>
        {[
          book.genres[0] ? genreLabel(tx, book.genres[0]) : null,
          book.mode === "serial" ? tx("serialTag") : null,
          tx("chaptersCount", { count: book.chapterCount, n: formatCount(book.chapterCount) }),
          book.readers ? tx("readersCount", { count: book.readers, n: formatCount(book.readers) }) : null,
          book.mode === "serial" && book.schedule ? tx("newEvery", { schedule: book.schedule }) : null,
        ].filter(Boolean).join(" · ")}
      </Text>
      <View style={styles.tags}>
        {book.classic ? <BookTag strong label={tx("freeClassic")} /> : null}
        {book.genres.slice(1, 4).map((g) => <BookTag key={g} label={genreLabel(tx, g)} />)}
        {book.aiWritten ? <BookTag label={tx("aiWritten")} /> : null}
        {book.ageRating !== "all" ? <BookTag label={tx(book.ageRating === "18" ? "age_18" : "age_teen")} /> : null}
        {book.status === "draft" ? <BookTag strong label={tx("draft")} /> : null}
      </View>
      {!data ? (
        // What you can do with it depends on you, so the buttons wait for the answer in their own size.
        <View style={styles.actions} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {(book.bookPrice && book.mode !== "free" ? [0, 1, 2] : [0, 1]).map((i) => <View key={i} style={{ height: 42, borderRadius: 10, backgroundColor: c.chipBg }} />)}
        </View>
      ) : <View style={styles.actions}>
        <KitButton
          fit
          label={data?.progress?.chapterNo
            ? tx("continueChapter", { n: data.progress.chapterNo })
            : book.freeChapters > 0 || book.mode === "free" ? tx("startFree") : tx("startReading")}
          onPress={() => readChapter(nextUp)}
          disabled={!data?.chapters.length}
        />
        {!v?.isAuthor ? (
          <KitButton
            fit
            variant="quiet"
            icon={<Icon name={data?.inLibrary ? "BellRing" : "Bell"} size={16} color={BOOK_INK} />}
            label={data?.inLibrary
              ? (book.mode === "serial" ? tx("gettingChapters") : tx("inLibrary"))
              : book.mode === "serial" ? tx("getNewChapters") : tx("addToLibrary")}
            onPress={follow}
          />
        ) : null}
        {book.bookPrice && book.mode !== "free" && !owned ? (
          <KitButton fit variant="quiet" label={tx("buyWhole", { n: formatCount(book.bookPrice) })} onPress={() => setUnlock({ book, chapterNo: 0 })} />
        ) : v?.wholeBook && !v.isAuthor ? <Text style={[styles.meta, { textAlign: "center" }]}>{tx("ownBook")}</Text> : null}
      </View>}
    </View>
  ) : (
    // The page's first placeholder stays until the book is here.
    <View style={{ alignItems: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <RouteBusyMark />
      <View style={{ width: 132, height: 198, borderRadius: 8, backgroundColor: c.chipBg }} />
      <View style={{ width: "60%", height: 22, borderRadius: 4, backgroundColor: c.chipBg, marginTop: 20 }} />
      <View style={{ width: "35%", height: 12, borderRadius: 4, backgroundColor: c.chipBg, marginTop: 12 }} />
      <View style={{ width: "50%", height: 12, borderRadius: 4, backgroundColor: c.chipBg, marginTop: 8 }} />
      <View style={styles.actions}>
        {[0, 1].map((i) => <View key={i} style={{ height: 42, borderRadius: 10, backgroundColor: c.chipBg }} />)}
      </View>
      <View style={{ alignSelf: "stretch", gap: 10, marginTop: 24 }}>
        {["100%", "96%", "100%", "62%"].map((width, i) => <View key={i} style={{ width: width as `${number}%`, height: 13, borderRadius: 4, backgroundColor: c.chipBg }} />)}
      </View>
    </View>
  );

  const download = async () => {
    if (!book || downloading) return;
    setDownloading(true);
    try {
      await saveBookFile(await booksApi.epub(book.id));
    } catch (err) { toastError(bookErrorText(err) || tx("errGeneric")); } finally { setDownloading(false); }
  };

  const authorTools = v?.isAuthor && book ? (
    <BookPanel>
      <Text style={styles.eyebrow}>{tx("yourBook")}</Text>
      <View style={styles.toolGrid}>
        <KitButton fit style={styles.tool} label={tx("addChapter")} icon={<Icon name="Plus" size={16} color={c.primaryInk} />} onPress={() => setAdding(true)} />
        <KitButton fit style={styles.tool} variant="quiet" label={tx("editBook")} icon={<Icon name="Pencil" size={16} color={BOOK_INK} />} onPress={() => navigation.navigate(ScreenNames.BookPublish, { edit: book.slug })} />
        {book.status !== "published" ? <KitButton fit style={styles.tool} variant="quiet" label={tx("publishNow")} onPress={publishNow} /> : null}
        <KitButton fit style={styles.tool} variant="quiet" label={tx("downloadFile")} disabled={downloading || !book.chapterCount} icon={<Icon name="Download" size={16} color={BOOK_INK} />} onPress={download} />
        <KitButton fit style={styles.tool} variant="quiet" label={tx("delete")} icon={<Icon name="Trash2" size={16} color={BOOK_INK} />} onPress={() => setConfirmDelete(true)} />
      </View>
    </BookPanel>
  ) : null;

  const side = data && book ? (
    <>
      {data.fractions ? (
        <BookPanel>
          <Text style={styles.panelTitle}>{tx("ownPiece")}</Text>
          <Text style={[styles.meta, { marginTop: 4, fontSize: 13 }]}>{tx("ownPieceBody", { supply: formatCount(data.fractions.supply) })}</Text>
          <Text style={[styles.body13, { marginTop: 8 }]}>
            {formatCount(data.fractions.holders)} {tx("holders")}{book.holdersFree ? ` · ${tx("holdersRead")}` : ""}
          </Text>
          <KitButton
            label={tx("buyFraction")}
            style={{ marginTop: 12 }}
            onPress={() => navigation.navigate(ScreenNames.FeedDetail, { postId: String(data.fractions?.postId) })}
          />
        </BookPanel>
      ) : null}
      {!book.classic && book.mode !== "free" ? (
        <BookPanel>
          <Text style={styles.panelTitle}>{tx("badgePerks")}</Text>
          <View style={styles.kv}><Text style={styles.kvKey}>{tx("anyBadge")}</Text><Text style={styles.kvVal}>{book.badgeFree ? tx("earlyFree") : "-"}</Text></View>
          <View style={styles.kv}><Text style={styles.kvKey}>{tx("holdersPerk")}</Text><Text style={styles.kvVal}>{book.holdersFree ? tx("wholeBookFree") : "-"}</Text></View>
        </BookPanel>
      ) : null}
      {data.topReaders.length ? (
        <BookPanel>
          <Text style={styles.panelTitle}>{tx("topReaders")}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
            <PeopleStack people={data.topReaders.slice(0, 6)} size={24} />
            <Text numberOfLines={1} style={[styles.meta, { flexShrink: 1 }]}>{authorName(data.topReaders[0])}</Text>
          </View>
        </BookPanel>
      ) : null}
    </>
  ) : null;

  const chapters = data ? (
    <ScenePane gutter={12} openStyle={{ marginTop: 24 }}>
      <View style={[styles.chapHead, { borderBottomColor: c.hairline }]}>
        <Text style={styles.h2}>{tx("chapters")}</Text>
        {book?.mode === "serial" && nextRelease ? (
          <Text numberOfLines={1} style={[styles.meta, { flexShrink: 1 }]}>{tx("nextRelease", { n: nextNo, when: ahead(nextRelease) })}</Text>
        ) : null}
      </View>
      {data.chapters.map((ch, index) => {
        const current = data.progress?.chapterNo === ch.no;
        const canOpen = ch.access !== "scheduled" || v?.isAuthor;
        return (
          <Pressable
            key={ch.no}
            onPress={() => (canOpen ? readChapter(ch.no) : undefined)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.chapRow, { borderBottomColor: c.hairline }, index === data.chapters.length - 1 && styles.lastRow, pressed && { opacity: 0.85 }]}
          >
            <Text style={[styles.chapNo, { color: current ? BOOK_INK : BOOK_FAINT }]}>{ch.no}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[styles.chapTitle, ch.access === "scheduled" && { color: BOOK_FAINT }]}>{ch.title}</Text>
              <Text numberOfLines={1} style={styles.meta}>{chapterSub(ch)}</Text>
            </View>
            <View style={{ flexShrink: 0, maxWidth: ch.access === "scheduled" ? "33%" : undefined }}>{chapterRight(ch)}</View>
          </Pressable>
        );
      })}
    </ScenePane>
  ) : null;

  return (
    <View className="bg-theme-background" style={styles.root}>
      <ScreenHeader
        title={book?.title || params?.title || tx("title")}
        icon="books"
        rightContent={<HeaderButton label={tx("share")} onPress={share} icon={<Icon name="Share2" size={18} color={BOOK_INK} />} />}
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor="#FFFFFF" />}
      >
        <ScenePane gutter={12}>
          {header}
          {book?.description ? <Text style={styles.description}>{book.description}</Text> : null}
        </ScenePane>
        {authorTools}
        {v?.isAuthor && stats ? <BookEarnings stats={stats} /> : null}
        {side}
        {chapters}
      </ScrollView>
      <UnlockSheet
        target={unlock}
        onClose={() => setUnlock(null)}
        onDone={(t) => { setUnlock(null); load(); if (t.chapterNo) readChapter(t.chapterNo); }}
      />
      {book ? <AddChapterSheet visible={adding} bookId={book.id} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); load(); }} /> : null}
      <BooksSheet visible={confirmDelete} onClose={() => setConfirmDelete(false)} title={tx("deleteBook")} subtitle={tx("deleteBookBody")}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <KitButton fit variant="quiet" label={tx("cancel")} onPress={() => setConfirmDelete(false)} style={{ flex: 1 }} />
          <Pressable onPress={removeBook} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.85 : 1 }]}>
            <View style={booksStyles.danger}><Text style={booksStyles.dangerLabel}>{tx("delete")}</Text></View>
          </Pressable>
        </View>
      </BooksSheet>
    </View>
  );
}

const RELEASE_DAYS = [0, 1, 2, 3, 7] as const;

function AddChapterSheet({ visible, bookId, onClose, onAdded }: { visible: boolean; bookId: string; onClose: () => void; onAdded: () => void }) {
  const tx = useBooksCopy();
  const c = useBookColors();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [days, setDays] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const releasedAt = days ? new Date(Date.now() + days * 86_400_000).toISOString() : undefined;
      await booksApi.addChapter(bookId, { title: title.trim(), body, releasedAt });
      toastSuccess(tx("chapterAdded"));
      setTitle(""); setBody(""); setDays(0);
      onAdded();
    } catch (err) { toastError(bookErrorText(err) || tx("errGeneric")); } finally { setBusy(false); }
  };
  return (
    <BooksSheet visible={visible} onClose={onClose} title={tx("addChapter")} subtitle={tx("addChapterBody")}>
      <Text style={booksStyles.label}>{tx("chapterTitle")}</Text>
      <View style={[bookInputStyle(c.hairline, c.chipBg), { marginTop: 6 }]}>
        <TextInput value={title} onChangeText={setTitle} style={booksStyles.input} placeholderTextColor="#71717A" accessibilityLabel={tx("chapterTitle")} />
      </View>
      <Text style={[booksStyles.label, { marginTop: 12 }]}>{tx("chapterText")}</Text>
      <View style={[bookInputStyle(c.hairline, c.chipBg), { marginTop: 6 }]}>
        <TextInput
          value={body}
          onChangeText={setBody}
          multiline
          textAlignVertical="top"
          accessibilityLabel={tx("chapterText")}
          style={[booksStyles.input, { minHeight: 200, fontFamily: SERIF, lineHeight: 24 }]}
        />
      </View>
      <Text style={[booksStyles.label, { marginTop: 12 }]}>{tx("releaseAt")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
        {RELEASE_DAYS.map((d) => (
          <BookChip key={d} active={days === d} label={d === 0 ? tx("releaseNow") : tx("inDays", { n: d })} onPress={() => setDays(d)} />
        ))}
      </View>
      <KitButton label={days ? tx("save") : tx("publishNow")} disabled={busy || !body.trim()} onPress={save} style={{ marginTop: 16 }} />
    </BooksSheet>
  );
}

export function BookEarnings({ stats }: { stats: BookStats }) {
  const tx = useBooksCopy();
  const max = Math.max(1, ...stats.days);
  const first = stats.perChapter[0]?.readers || 0;
  const dropPct = stats.dropAt && first ? Math.round((stats.dropAt.lost / first) * 100) : 0;
  return (
    <BookPanel>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <Text style={[styles.panelTitle, { flexShrink: 1 }]}>{tx("earningsTitle")}</Text>
        <Text numberOfLines={1} style={[styles.meta, { flexShrink: 1 }]}>{tx("last30")}</Text>
      </View>
      {/* exact-number: money stays exact */}
      <Text style={styles.bigNumber}>{tx("tokens", { n: stats.month.toLocaleString() })}</Text>
      <Text style={styles.meta}>{tx("earnedLine")}</Text>
      <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {stats.days.map((d, i) => (
          <View key={i} style={{ flex: 1, height: `${Math.max(4, (d / max) * 100)}%`, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.7)", opacity: d ? 1 : 0.25 }} />
        ))}
      </View>
      <View style={styles.kv}>
        <Text style={styles.kvKey}>{tx("chapterUnlocks")} · {formatCount(stats.chapterUnlocks.count)}</Text>
        <Text style={styles.kvVal}>{stats.chapterUnlocks.tokens.toLocaleString() /* exact-number */}</Text>
      </View>
      <View style={styles.kv}>
        <Text style={styles.kvKey}>{tx("bookSales")} · {formatCount(stats.bookSales.count)}</Text>
        <Text style={styles.kvVal}>{stats.bookSales.tokens.toLocaleString() /* exact-number */}</Text>
      </View>
      <Text style={[styles.body13, { fontWeight: "600", marginTop: 16 }]}>{tx("whereStop")}</Text>
      <Text style={[styles.meta, { fontSize: 13 }]}>
        {stats.dropAt && dropPct > 0 ? tx("dropLine", { n: stats.dropAt.no, pct: dropPct }) : tx("noDropYet")}
      </Text>
      {first ? (
        <View style={{ marginTop: 8, gap: 4 }}>
          {stats.perChapter.slice(0, 12).map((ch) => (
            <View key={ch.no} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={[styles.faint, { width: 24 }]}>{ch.no}</Text>
              <View style={{ flex: 1, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)" }}>
                <View style={{ height: 6, borderRadius: 3, width: `${(ch.readers / first) * 100}%`, backgroundColor: stats.dropAt?.no === ch.no ? "hsla(43, 96%, 56%, 1)" : "rgba(255,255,255,0.7)" }} />
              </View>
              <Text style={[styles.meta, { width: 44, textAlign: "right" }]}>{formatCount(ch.readers)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </BookPanel>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  title: { color: BOOK_INK, fontFamily: SERIF, fontSize: 24, fontWeight: "700", lineHeight: 30, textAlign: "center", marginTop: 16 },
  byRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  by: { color: "#D4D4D8", fontSize: 14 },
  meta: { color: BOOK_MUTED, fontSize: 12, lineHeight: 17 },
  faint: { color: BOOK_FAINT, fontSize: 12 },
  body13: { color: "#D4D4D8", fontSize: 13 },
  tags: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 8 },
  actions: { alignSelf: "stretch", gap: 8, marginTop: 16 },
  description: { color: "#D4D4D8", fontSize: 15, lineHeight: 23, marginTop: 20 },
  eyebrow: { color: BOOK_MUTED, fontSize: 13, fontWeight: "500" },
  toolGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  tool: { flexGrow: 1, flexBasis: "45%" },
  panelTitle: { color: BOOK_INK, fontSize: 15, fontWeight: "600" },
  kv: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 6 },
  kvKey: { color: BOOK_MUTED, fontSize: 13, flexShrink: 1 },
  kvVal: { color: BOOK_INK, fontSize: 13 },
  chapHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  h2: { color: BOOK_INK, fontSize: 17, fontWeight: "600" },
  lastRow: { borderBottomWidth: 0, paddingBottom: 0 },
  chapRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  chapNo: { width: 24, fontSize: 13, fontWeight: "600" },
  chapTitle: { color: BOOK_INK, fontSize: 15 },
  bigNumber: { color: BOOK_INK, fontSize: 26, fontWeight: "700", marginTop: 4 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 56, marginTop: 12 },
});
