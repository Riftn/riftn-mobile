/**
 * BookPublishScreen (riftn.com/app/books/new, ?edit=<slug>): publish a book
 * in three steps, as on the web.
 * 1. Pick a manuscript (EPUB, DOCX, Markdown, text) or paste it. Keep it
 *    whole or find chapters you can rename, reorder or drop. Title,
 *    description, genres, cover, the AI-written tick and age rating.
 * 2. How readers get it: one book, serial or free; release, free chapters,
 *    early access price and days, whole-book price, who reads free.
 * 3. Fractions: link a post with fractions so holders read free and share
 *    every sale.
 * Publishing creates the book as a draft, saves the chapters in one go, then
 * publishes it. When editing, a new file replaces the book's text and readers
 * keep purchases, places and highlights.
 */
import React, { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { runWithPermissions } from "../libs/permissions.util";
import { uploadArticleImage } from "../services/articleImage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Buffer } from "buffer";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import CustomSwitch from "../components/ui/CustomSwitch";
import { KitButton, PageEmpty, ScenePane, useFlatPage, useGutter } from "../components/page/PageKit";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { formatCount } from "../libs/format-count";
import { toastError, toastSuccess } from "../libs/toast";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import {
  booksApi, bookErrorText, type Book, type BookInput, type BookMode, type BookPerson, type ImportResult, type PickedFile, type SplitChapter,
} from "../libs/books-api";
import { FICTION_GENRES, MAX_BOOK_GENRES, NONFICTION_GENRES } from "../libs/book-genres";
import { personName } from "../libs/person-name";
import { getAccountSummariesByUsernames } from "../services/user.service";
import { manuscriptFromBytes, manuscriptFromMarkdown, manuscriptKind, type Manuscript } from "../libs/manuscript-text";
import { singleChapterManuscript, splitManuscriptText } from "../libs/manuscript-split";
import {
  BOOK_FAINT, BOOK_INK, BOOK_MUTED, BookChip, BookCover, COVER_PALETTES, HeaderButton, bookInputStyle, booksStyles, genreLabel,
  useBookColors, useBooksCopy,
} from "../components/Books/BookParts";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const MAX_FREE_READERS = 200;
const FREE_AFTER = [0, 1, 2, 3, 5, 7, 14, 30];
const MAX_BYTES = 15 * 1024 * 1024;
const FILE_TYPES = [
  "application/epub+zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "application/octet-stream",
  "application/zip",
  "application/x-zip-compressed",
  "*/*",
];
const MIME_EXT: Record<string, string> = {
  "application/epub+zip": ".epub",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "text/markdown": ".md",
  "text/x-markdown": ".md",
  "text/plain": ".txt",
};

type Step = 1 | 2 | 3;

interface Draft {
  title: string;
  description: string;
  genres: string[];
  coverStyle: number;
  coverUrl: string | null;
  aiWritten: boolean;
  ageRating: "all" | "teen" | "18";
  mode: BookMode;
  schedule: string;
  freeChapters: number;
  earlyPrice: number;
  freeAfterDays: number;
  bookPrice: number | null;
  badgeFree: boolean;
  holdersFree: boolean;
  /** One-book mode: sell chapters one by one at earlyPrice too. */
  chapterSale: boolean;
  /** People the author lets read free. */
  freeReaders: BookPerson[];
  coverPostId: string;
}

const EMPTY: Draft = {
  title: "", description: "", genres: [], coverStyle: 0, coverUrl: null, aiWritten: false, ageRating: "all",
  mode: "serial", schedule: "", freeChapters: 5, earlyPrice: 20, freeAfterDays: 3, bookPrice: 600,
  badgeFree: true, holdersFree: true, chapterSale: false, freeReaders: [], coverPostId: "",
};

const readText = (uri: string) => FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });

/**
 * EPUB, DOCX and Markdown are read into chapters right on the phone, from the
 * file's own contents list and headings. Null for plain text and for a file
 * that can't be read here; those go to the importer.
 */
async function readManuscript(file: PickedFile): Promise<Manuscript | null> {
  const kind = manuscriptKind(file.name || "");
  if (!kind || kind === "txt") return null;
  try {
    if (kind === "md") return manuscriptFromMarkdown(await readText(file.uri));
    const b = Buffer.from(await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 }), "base64");
    return manuscriptFromBytes(kind, new Uint8Array(b.buffer, b.byteOffset, b.length));
  } catch {
    return null;
  }
}

function postIdOf(v: string): number | null {
  const m = v.trim().match(/(\d+)\s*$/) || v.match(/post\/(\d+)/);
  return m ? Number(m[1]) : null;
}

export default function BookPublishScreen() {
  const gutter = useGutter();
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.BookPublish>>();
  const editSlug = params?.edit;
  const tx = useBooksCopy();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const c = useBookColors();
  const flat = useFlatPage();
  const [step, setStep] = useState<Step>(1);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [readerName, setReaderName] = useState("");
  const [addingReader, setAddingReader] = useState(false);
  const [chapters, setChapters] = useState<SplitChapter[]>([]);
  const [fileName, setFileName] = useState("");
  const [found, setFound] = useState<{ words: number; skipped: string[] } | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [singleChapter, setSingleChapter] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Draft made by an earlier try that didn't finish. */
  const made = useRef<string | null>(null);
  /** Chapters the book being edited has now. */
  const [chaptersNow, setChaptersNow] = useState(0);
  const [editing, setEditing] = useState<Book | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameText, setRenameText] = useState("");

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  useEffect(() => {
    if (!editSlug || !isSignedIn) return;
    booksApi.detail(editSlug).then((d) => {
      if (!d.viewer.isAuthor) { navigation.replace(ScreenNames.Book, { slug: editSlug }); return; }
      const b = d.book;
      setEditing(b);
      setChaptersNow(d.chapters.length);
      setDraft({
        title: b.title, description: b.description, genres: b.genres, coverStyle: b.coverStyle, coverUrl: b.coverUrl, aiWritten: b.aiWritten, ageRating: b.ageRating,
        mode: b.mode, schedule: b.schedule, freeChapters: b.freeChapters, earlyPrice: b.earlyPrice, freeAfterDays: b.freeAfterDays,
        bookPrice: b.bookPrice, badgeFree: b.badgeFree, holdersFree: b.holdersFree, coverPostId: b.coverPostId ? String(b.coverPostId) : "",
        chapterSale: !!b.chapterSale, freeReaders: d.freeReaders ?? [],
      });
    }).catch(() => toastError(tx("errGeneric")));
  }, [editSlug, isSignedIn, navigation, tx]);

  const takeResult = (r: ImportResult) => {
    setChapters(r.chapters);
    setFound({ words: r.words, skipped: r.skipped ?? [] });
    setRenaming(null);
    setDraft((d) => ({ ...d, title: d.title || (r.title === "pasted" ? "" : r.title) || "" }));
  };

  const pickCover = async () => {
    setUploadingCover(true);
    try {
      await runWithPermissions(["photos"], async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
        if (result.canceled) return;
        const url = await uploadArticleImage(result.assets[0]);
        // Article layout dimensions are not part of the cover URL.
        set("coverUrl", url.replace(/#w=\d+&h=\d+$/, ""));
      });
    } catch {
      toastError(tx("coverFailed"));
    } finally {
      setUploadingCover(false);
    }
  };

  const pickFile = async () => {
    if (reading) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: FILE_TYPES, copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.length) return;
      const picked = res.assets[0];
      // Some Android providers hand over a name with no extension; the type still says what it is.
      const file = { ...picked, name: manuscriptKind(picked.name || "") ? picked.name : `${picked.name || "book"}${MIME_EXT[picked.mimeType || ""] || ""}` };
      if (!manuscriptKind(file.name)) { toastError(tx("unreadable")); return; }
      if (file.size && file.size > MAX_BYTES) { toastError(tx("fileTooBig")); return; }
      setFileName(file.name);
      setReading(true);
      const isText = manuscriptKind(file.name) === "txt";
      const m = await readManuscript({ uri: file.uri, name: file.name, mimeType: file.mimeType });
      if (singleChapter) {
        if (!m && !isText) throw new Error("unreadable");
        const result = singleChapterManuscript(m ? m.text : await readText(file.uri), m?.title || file.name.replace(/\.[^.]+$/, ""));
        if (!result.chapters.length) throw new Error("empty");
        takeResult(result);
        return;
      }
      if (m) {
        takeResult({ title: m.title, chapters: m.chapters, words: m.chapters.reduce((n, ch) => n + ch.words, 0), images: 0, skipped: m.skipped });
        return;
      }
      let r: ImportResult | null = await booksApi.importFile({ uri: file.uri, name: file.name, mimeType: file.mimeType }).catch((err: unknown) => {
        if (!isText) throw err;
        return null;
      });
      if (!r?.chapters?.length && isText) r = splitManuscriptText(await readText(file.uri));
      if (!r?.chapters?.length) throw new Error("empty");
      takeResult(r);
    } catch (err) {
      setFileName("");
      toastError(bookErrorText(err) || tx("unreadable"));
    } finally { setReading(false); }
  };

  const splitPaste = async (): Promise<boolean> => {
    if (!paste.trim() || reading) return false;
    if (singleChapter) {
      setFileName("");
      takeResult(singleChapterManuscript(paste));
      return true;
    }
    setReading(true);
    try {
      setFileName("");
      const r = await booksApi.importText(paste);
      if (r?.chapters?.length) { takeResult(r); return true; }
    } catch { /* fall back to the on-device split below */ } finally { setReading(false); }
    const local = splitManuscriptText(paste);
    if (local.chapters.length) { takeResult(local); return true; }
    toastError(tx("unreadable"));
    return false;
  };

  const move = (i: number, by: -1 | 1) => setChapters((list) => {
    const j = i + by;
    if (j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const commitRename = () => {
    if (renaming === null) return;
    const v = renameText.trim();
    setChapters((l) => l.map((x, k) => (k === renaming ? { ...x, title: v || x.title } : x)));
    setRenaming(null);
  };

  const input = (): BookInput => ({
    title: draft.title.trim(),
    description: draft.description.trim(),
    genres: draft.genres,
    coverStyle: draft.coverStyle,
    coverUrl: draft.coverUrl,
    aiWritten: draft.aiWritten,
    ageRating: draft.ageRating,
    mode: draft.mode,
    schedule: draft.mode === "serial" ? draft.schedule.trim() : "",
    freeChapters: draft.freeChapters,
    earlyPrice: draft.earlyPrice,
    freeAfterDays: draft.freeAfterDays,
    bookPrice: draft.mode === "free" ? null : draft.bookPrice,
    badgeFree: draft.badgeFree,
    holdersFree: draft.holdersFree,
    chapterSale: draft.mode === "book" && draft.chapterSale,
    freeReaders: draft.freeReaders.map((p) => p.address),
    coverPostId: postIdOf(draft.coverPostId),
  });

  const save = async (publish: boolean) => {
    if (!draft.title.trim()) { toastError(tx("needTitle")); setStep(1); return; }
    if (!editing && !chapters.length) { toastError(tx("needChapters")); setStep(1); return; }
    setSaving(true);
    try {
      if (editing) {
        if (chapters.length) await booksApi.replaceChapters(editing.id, chapters);
        const b = await booksApi.update(editing.id, { ...input(), ...(publish ? { status: "published" as const } : {}) });
        toastSuccess(tx(chapters.length ? "replacedToast" : publish && editing.status !== "published" ? "publishedToast" : "changesSaved"));
        navigation.replace(ScreenNames.Book, { slug: b?.slug || editing.slug });
        return;
      }
      // A retry after a dropped connection carries on with the same book.
      const book = made.current
        ? await booksApi.update(made.current, { ...input(), status: "draft" })
        : await booksApi.create({ ...input(), status: "draft" });
      made.current = book.id;
      await booksApi.replaceChapters(book.id, chapters);
      if (publish) await booksApi.update(book.id, { status: "published" });
      toastSuccess(publish ? tx("publishedToast") : tx("draftToast"));
      navigation.replace(ScreenNames.Book, { slug: book.slug });
    } catch (err) {
      toastError(bookErrorText(err) || tx("errGeneric"));
    } finally { setSaving(false); }
  };

  if (!isSignedIn) {
    return (
      <View className="bg-theme-background" style={styles.root}>
        <ScreenHeader title={tx("newBook")} icon="books" />
        <PageEmpty icon="books" title={tx("signInTitle")} body={tx("signInBody")} action={<KitButton label={tx("signIn")} onPress={() => openSignIn()} />} />
      </View>
    );
  }

  const title = step === 1 ? (editing ? tx("editTitle") : tx("newBook")) : step === 2 ? tx("howReadersGet") : tx("fractions");
  const coverPreview = { title: draft.title || tx("bookTitlePlaceholder"), coverStyle: draft.coverStyle, coverUrl: draft.coverUrl, byline: "" };
  const keepCurrent = () => { setChapters([]); setFound(null); setFileName(""); setPaste(""); setRenaming(null); };
  const goNext = async () => {
    if (reading || uploadingCover) return;
    if (step === 1 && !editing && !chapters.length) {
      if (!paste.trim()) { toastError(tx("needChapters")); return; }
      if (!(await splitPaste())) return;
    }
    if (step === 1 && !draft.title.trim()) { toastError(tx("needTitle")); return; }
    setStep((s) => (Math.min(3, s + 1) as Step));
  };
  const goBack = () => (step > 1 ? setStep((s) => (s - 1) as Step) : navigation.canGoBack() ? navigation.goBack() : navigation.navigate(ScreenNames.Books));

  const row = (label: string, control: React.ReactNode, hint?: string) => (
    <View style={[styles.row, { borderBottomColor: c.hairline }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>{control}</View>
    </View>
  );
  const num = (v: number, onChange: (n: number) => void, min = 0, max = 100000, width = 80) => (
    <View style={[bookInputStyle(c.hairline, c.chipBg), { minHeight: 36, width, paddingHorizontal: 8, justifyContent: "center" }]}>
      <TextInput
        keyboardType="number-pad"
        value={String(v)}
        onChangeText={(s) => onChange(Math.min(max, Math.max(min, Number(s.replace(/\D/g, "")) || 0)))}
        style={[booksStyles.input, { paddingVertical: 6, textAlign: "right", fontWeight: "600" }]}
      />
    </View>
  );
  const textInput = (value: string, onChange: (s: string) => void, placeholder: string, opts: { multiline?: boolean; max: number; label: string }) => (
    <View style={[bookInputStyle(c.hairline, c.chipBg), { marginTop: 6 }]}>
      <TextInput
        value={value}
        onChangeText={(s) => onChange(s.slice(0, opts.max))}
        placeholder={placeholder}
        placeholderTextColor="#71717A"
        accessibilityLabel={opts.label}
        multiline={opts.multiline}
        textAlignVertical={opts.multiline ? "top" : "center"}
        style={[booksStyles.input, opts.multiline && { minHeight: 84 }]}
      />
    </View>
  );

  const addReader = async () => {
    const name = readerName.trim().replace(/^@/, "");
    if (!name || addingReader) return;
    if (draft.freeReaders.some((p) => p.username?.toLowerCase() === name.toLowerCase())) { setReaderName(""); return; }
    if (draft.freeReaders.length >= MAX_FREE_READERS) { toastError(tx("readersFull", { n: MAX_FREE_READERS })); return; }
    setAddingReader(true);
    try {
      const found = (await getAccountSummariesByUsernames([name]).catch(() => []))
        .find((a) => a.address && a.username?.toLowerCase() === name.toLowerCase());
      if (!found) { toastError(tx("readerNotFound", { name })); return; }
      const address = found.address.toLowerCase();
      if (!draft.freeReaders.some((p) => p.address === address)) {
        set("freeReaders", [...draft.freeReaders, { address, username: found.username ?? name, displayName: found.displayName ?? null, avatar: found.avatarImageUrl ?? null }]);
      }
      setReaderName("");
    } finally {
      setAddingReader(false);
    }
  };

  const genreChips = (list: readonly string[]) => (
    <View style={styles.wrap}>
      {list.map((g) => (
        <BookChip
          key={g}
          active={draft.genres.includes(g)}
          label={genreLabel(tx, g)}
          onPress={() => set("genres", draft.genres.includes(g) ? draft.genres.filter((x) => x !== g) : [...draft.genres, g].slice(-MAX_BOOK_GENRES))}
        />
      ))}
    </View>
  );

  const step1 = (
    <>
      {!editSlug || editing ? (
        <>
          {editing ? <Text style={booksStyles.label}>{tx("bookText")}</Text> : null}
          {row(tx("singleChapter"), <CustomSwitch value={singleChapter} onValueChange={setSingleChapter} accessibilityLabel={tx("singleChapter")} />)}
          <Pressable onPress={pickFile} accessibilityRole="button" accessibilityLabel={tx("pickFile")} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <View style={[styles.drop, { borderColor: c.hairline }]}>
              <Icon name="Upload" size={30} color={BOOK_INK} />
              <Text style={styles.dropTitle}>{reading ? tx("readingFile") : tx(editing ? "replaceFile" : "dropManuscript")}</Text>
              <Text style={[styles.meta13, styles.dropHint]}>{tx(editing ? "replaceHint" : "dropHint")}</Text>
            </View>
          </Pressable>
          {found ? (
            <View style={[styles.foundRow, { borderBottomColor: c.hairline }]}>
              <BookCover book={coverPreview} width={44} rounded={6} />
              <View style={{ flex: 1, minWidth: 0 }}>
                {fileName ? <Text numberOfLines={1} style={styles.rowTitle}>{fileName}</Text> : null}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Icon name="Check" size={14} color={BOOK_MUTED} />
                  <Text style={styles.meta13}>{tx(chapters.length === 1 ? "oneChapterLine" : "foundLine", { n: chapters.length, words: formatCount(found.words) })}</Text>
                </View>
                {editing ? <Text style={styles.hint}>{tx("replaceLine", { old: chaptersNow })}</Text> : null}
                {found.skipped.length ? <Text style={styles.hint}>{tx("leftOut", { names: found.skipped.join(", ") })}</Text> : null}
                {editing ? <KitButton fit variant="quiet" label={tx("keepCurrent")} onPress={keepCurrent} style={{ marginTop: 8 }} /> : null}
              </View>
            </View>
          ) : (
            <View style={{ marginTop: 12 }}>
              <Pressable onPress={() => setPasteOpen((o) => !o)} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.linkText}>{tx("orPaste")}</Text>
              </Pressable>
              {pasteOpen ? (
                <>
                  <View style={[bookInputStyle(c.hairline, c.chipBg), { marginTop: 8 }]}>
                    <TextInput
                      value={paste}
                      onChangeText={setPaste}
                      multiline
                      textAlignVertical="top"
                      placeholder={tx(singleChapter ? "pasteWhole" : "pastePlaceholder")}
                      placeholderTextColor="#71717A"
                      style={[booksStyles.input, { minHeight: 160 }]}
                    />
                  </View>
                  <KitButton variant="quiet" label={tx(singleChapter ? "importText" : "findChapters")} disabled={reading || !paste.trim()} onPress={() => { void splitPaste(); }} style={{ marginTop: 8 }} />
                </>
              ) : null}
            </View>
          )}
          {chapters.length ? (
            <View style={{ marginTop: 16 }}>
              <Text style={booksStyles.label}>{tx("chaptersFound")}</Text>
              {chapters.map((ch, i) => (
                <View key={`${i}-${ch.title}`} style={[styles.chapRow, { borderBottomColor: c.hairline }]}>
                  <Text style={styles.chapNo}>{i + 1}</Text>
                  {renaming === i ? (
                    <View style={[bookInputStyle(c.hairline, c.chipBg), { flex: 1, minHeight: 36, justifyContent: "center" }]}>
                      <TextInput
                        autoFocus
                        value={renameText}
                        onChangeText={setRenameText}
                        onBlur={commitRename}
                        onSubmitEditing={commitRename}
                        returnKeyType="done"
                        accessibilityLabel={tx("rename")}
                        style={[booksStyles.input, { paddingVertical: 6 }]}
                      />
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => { setRenaming(i); setRenameText(ch.title); }}
                      accessibilityRole="button"
                      accessibilityLabel={tx("rename")}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      <Text numberOfLines={1} style={styles.chapTitle}>{ch.title}</Text>
                      <Text style={styles.faint}>{formatCount(ch.words)}</Text>
                    </Pressable>
                  )}
                  <IconBtn icon="ArrowUp" label={tx("moveUp")} disabled={i === 0} onPress={() => move(i, -1)} />
                  <IconBtn icon="ArrowDown" label={tx("moveDown")} disabled={i === chapters.length - 1} onPress={() => move(i, 1)} />
                  <IconBtn icon="X" label={tx("remove")} onPress={() => setChapters((l) => l.filter((_, k) => k !== i))} />
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <View style={{ marginTop: 20 }}>
        <Text style={booksStyles.label}>{tx("bookTitle")}</Text>
        {textInput(draft.title, (s) => set("title", s), tx("bookTitlePlaceholder"), { max: 140, label: tx("bookTitle") })}
        <Text style={[booksStyles.label, { marginTop: 12 }]}>{tx("description")}</Text>
        {textInput(draft.description, (s) => set("description", s), tx("descriptionPlaceholder"), { max: 2000, multiline: true, label: tx("description") })}
        <Text style={[booksStyles.label, { marginTop: 12 }]}>{tx("genres")} <Text style={styles.faint}>· {tx("genresPick", { n: MAX_BOOK_GENRES })}</Text></Text>
        <Text style={[styles.faint, { marginTop: 8, fontWeight: "600" }]}>{tx("genresFiction")}</Text>
        {genreChips(FICTION_GENRES)}
        <Text style={[styles.faint, { marginTop: 8, fontWeight: "600" }]}>{tx("genresNonfiction")}</Text>
        {genreChips(NONFICTION_GENRES)}
        <Text style={[booksStyles.label, { marginTop: 16 }]}>{tx("cover")}</Text>
        <View style={[styles.wrap, { alignItems: "center" }]}>
          {draft.coverUrl ? <BookCover book={coverPreview} width={72} rounded={6} /> : null}
          <KitButton
            fit variant="quiet"
            label={uploadingCover ? tx("uploadingCover") : draft.coverUrl ? tx("replaceCover") : tx("uploadCover")}
            disabled={uploadingCover || (!!editSlug && !editing)}
            onPress={pickCover}
          />
          {draft.coverUrl ? (
            <KitButton fit variant="quiet" label={tx("removeCover")} disabled={uploadingCover} onPress={() => set("coverUrl", null)} />
          ) : null}
        </View>
        {!draft.coverUrl && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }} style={{ marginTop: 6 }}>
          {COVER_PALETTES.map((_, i) => (
            <Pressable
              key={i}
              onPress={() => set("coverStyle", i)}
              accessibilityRole="button"
              accessibilityLabel={tx("coverStyle", { n: i + 1 })}
              accessibilityState={{ selected: draft.coverStyle === i }}
            >
              <View style={{ padding: 2, borderRadius: 8, borderWidth: 2, borderColor: draft.coverStyle === i ? "#FFFFFF" : "transparent" }}>
                <BookCover book={{ ...coverPreview, coverStyle: i }} width={54} rounded={6} />
              </View>
            </Pressable>
          ))}
        </ScrollView>}
        <Text style={[booksStyles.label, { marginTop: 16 }]}>{tx("checks")}</Text>
        {row(tx("aiTick"), <CustomSwitch value={draft.aiWritten} onValueChange={(v) => set("aiWritten", v)} accessibilityLabel={tx("aiTick")} />)}
        <View style={[styles.rowStack, { borderBottomColor: c.hairline }]}>
          <Text style={styles.rowLabel}>{tx("ageRating")}</Text>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
            {(["all", "teen", "18"] as const).map((a) => (
              <BookChip key={a} active={draft.ageRating === a} label={tx(a === "all" ? "age_all" : a === "teen" ? "age_teen" : "age_18")} onPress={() => set("ageRating", a)} />
            ))}
          </View>
        </View>
      </View>
    </>
  );

  const step2 = (
    <>
      <View style={[styles.segment, { backgroundColor: c.chipBg, borderColor: c.hairline }]} accessibilityRole="tablist">
        {(["book", "serial", "free"] as BookMode[]).map((m) => {
          const on = draft.mode === m;
          return (
            <Pressable key={m} onPress={() => set("mode", m)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ flex: 1 }}>
              <View style={[styles.segmentCell, on && { backgroundColor: c.activeBg }]}>
                <Text numberOfLines={2} style={{ color: on ? c.activeInk : "#D4D4D8", fontSize: 14, fontWeight: "600", textAlign: "center" }}>
                  {tx(m === "book" ? "modeBook" : m === "serial" ? "modeSerial" : "modeFree")}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.meta13, { marginTop: 8, paddingHorizontal: 4, lineHeight: 18 }]}>
        {tx(draft.mode === "book" ? "modeBookHint" : draft.mode === "serial" ? "modeSerialHint" : "modeFreeHint")}
      </Text>
      {draft.mode !== "free" ? (
        <>
          <Text style={[booksStyles.label, { marginTop: 16 }]}>{tx("release")}</Text>
          {draft.mode === "serial" ? row(tx("newChapterWhen"), (
            <View style={[bookInputStyle(c.hairline, c.chipBg), { minHeight: 36, width: 176, justifyContent: "center" }]}>
              <TextInput
                value={draft.schedule}
                onChangeText={(s) => set("schedule", s.slice(0, 60))}
                placeholder={tx("schedulePlaceholder")}
                placeholderTextColor="#71717A"
                accessibilityLabel={tx("newChapterWhen")}
                style={[booksStyles.input, { paddingVertical: 6, textAlign: "right" }]}
              />
            </View>
          )) : null}
          {row(tx("freeToStart"), num(draft.freeChapters, (n) => set("freeChapters", n), 0, 100, 64), tx("freeToStartHint"))}
          {draft.mode === "serial" ? row(tx("chapterPrice"), (
            <>
              {num(draft.earlyPrice, (n) => set("earlyPrice", n), 1, 10000)}
              <Text style={styles.meta13}>{tx("tokens", { n: "" }).trim()}</Text>
            </>
          ), tx("chapterPriceHint")) : null}
          {draft.mode === "book" ? row(tx("chapterSale"), <CustomSwitch value={draft.chapterSale} onValueChange={(v) => set("chapterSale", v)} accessibilityLabel={tx("chapterSale")} />, tx("chapterSaleHint")) : null}
          {draft.mode === "book" && draft.chapterSale ? row(tx("oneChapterPrice"), (
            <>
              {num(draft.earlyPrice, (n) => set("earlyPrice", n), 1, 10000)}
              <Text style={styles.meta13}>{tx("tokens", { n: "" }).trim()}</Text>
            </>
          )) : null}
          {draft.mode === "serial" ? (
            <View style={[styles.rowStack, { borderBottomColor: c.hairline }]}>
              <Text style={styles.rowLabel}>{tx("freeAfter")}</Text>
              <Text style={styles.hint}>{tx("freeAfterHint")}</Text>
              <View style={[styles.wrap, { marginTop: 8 }]}>
                {FREE_AFTER.map((d) => (
                  <BookChip key={d} active={draft.freeAfterDays === d} label={d === 0 ? tx("never") : tx("daysN", { n: d })} onPress={() => set("freeAfterDays", d)} />
                ))}
              </View>
            </View>
          ) : null}
          {row(tx("wholeBookPriceLabel"), (
            <>
              {draft.bookPrice !== null ? num(draft.bookPrice, (n) => set("bookPrice", n), 1, 100000) : null}
              <BookChip active={draft.bookPrice === null} label={tx("notForSale")} onPress={() => set("bookPrice", draft.bookPrice === null ? 600 : null)} />
            </>
          ), tx(draft.bookPrice !== null ? "wholeBookPriceHint" : draft.mode === "book" ? "notForSaleBookHint" : "notForSaleSerialHint"))}
          <Text style={[booksStyles.label, { marginTop: 16 }]}>{tx("whoReadsFree")}</Text>
          <Text style={styles.hint}>{tx("whoReadsFreeHint")}</Text>
          {row(tx("badgeHolders"), <CustomSwitch value={draft.badgeFree} onValueChange={(v) => set("badgeFree", v)} accessibilityLabel={tx("badgeHolders")} />)}
          {row(tx("fractionHolders"), <CustomSwitch value={draft.holdersFree} onValueChange={(v) => set("holdersFree", v)} accessibilityLabel={tx("fractionHolders")} />)}
          <View style={[styles.rowStack, { borderBottomColor: c.hairline }]}>
            <Text style={styles.rowLabel}>{tx("readersByName")}</Text>
            <Text style={styles.hint}>{tx("readersByNameHint")}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
              <View style={[bookInputStyle(c.hairline, c.chipBg), { flex: 1, minWidth: 0 }]}>
                <TextInput
                  value={readerName}
                  onChangeText={(s) => setReaderName(s.slice(0, 40))}
                  placeholder={tx("readersAddPlaceholder")}
                  placeholderTextColor={BOOK_FAINT}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={() => { void addReader(); }}
                  accessibilityLabel={tx("readersByName")}
                  style={booksStyles.input}
                />
              </View>
              <KitButton fit variant="quiet" label={tx("readersAdd")} disabled={!readerName.trim() || addingReader} onPress={() => { void addReader(); }} />
            </View>
            {draft.freeReaders.length ? (
              <View style={[styles.wrap, { marginTop: 8 }]}>
                {draft.freeReaders.map((p) => {
                  const name = personName(p, p.username ? `@${p.username}` : "");
                  return (
                    <View key={p.address} style={[styles.readerChip, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
                      {p.avatar ? <Image source={{ uri: p.avatar }} style={styles.readerAvatar} /> : <View style={[styles.readerAvatar, { backgroundColor: "rgba(255,255,255,0.15)" }]} />}
                      <Text style={styles.readerName} numberOfLines={1}>{name}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tx("readersRemove", { name })}
                        hitSlop={8}
                        onPress={() => set("freeReaders", draft.freeReaders.filter((x) => x.address !== p.address))}
                        style={styles.readerRemove}
                      >
                        <Icon name="X" size={14} color={BOOK_MUTED} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </>
  );

  const step3 = (
    <>
      <Text style={styles.h1}>{tx("fractionsTitle")}</Text>
      <Text style={[styles.meta13, { fontSize: 14, lineHeight: 20, marginTop: 4 }]}>{tx("fractionsBody")}</Text>
      <Text style={[booksStyles.label, { marginTop: 16 }]}>{tx("fractionsPost")}</Text>
      {textInput(draft.coverPostId, (s) => set("coverPostId", s), tx("fractionsPostPlaceholder"), { max: 300, label: tx("fractionsPost") })}
      <Text style={[styles.faint, { marginTop: 4 }]}>{tx("fractionsLater")}</Text>
      <Text style={[styles.rowLabel, { fontWeight: "600", marginTop: 20 }]}>{tx("everyHundred")}</Text>
      <View style={styles.split}>
        <View style={[styles.splitCell, { flex: 72, backgroundColor: "#FFFFFF" }]}>
          <Text numberOfLines={1} style={[styles.splitLabel, { color: "#0B0B0C" }]}>{`${tx("you")} 72`}</Text>
        </View>
        <View style={[styles.splitCell, { flex: 18, backgroundColor: "#71717A" }]}>
          <Text numberOfLines={1} style={[styles.splitLabel, { color: "#FFFFFF" }]}>{`${tx("holdersShare")} 18`}</Text>
        </View>
        <View style={[styles.splitCell, { flex: 10, backgroundColor: c.chipBg }]}>
          <Text numberOfLines={1} style={[styles.splitLabel, { color: "#D4D4D8" }]}>{"10"}</Text>
        </View>
      </View>
      <Text style={[styles.faint, { marginTop: 4 }]}>{tx("feeLine")}</Text>
    </>
  );

  return (
    <View className="bg-theme-background" style={styles.root}>
      <ScreenHeader
        title={title}
        icon="books"
        onBackPress={goBack}
        rightContent={step < 3 ? (
          <HeaderButton
            label={tx("next")}
            disabled={reading || uploadingCover}
            onPress={() => { void goNext(); }}
            icon={<Icon name="ChevronRight" size={20} color={BOOK_INK} />}
          />
        ) : undefined}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.steps} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[1, 2, 3].map((s) => <View key={s} style={[styles.stepBar, { backgroundColor: s <= step ? "#FFFFFF" : c.hairline }]} />)}
        </View>
        <ScenePane gutter={12}>{step === 1 ? step1 : step === 2 ? step2 : step3}</ScenePane>
        <View style={{ marginTop: flat ? 24 : 0, marginHorizontal: flat ? 0 : -4, gap: 8 }}>
          {step < 3 ? (
            <>
              <KitButton label={tx("next")} disabled={reading || uploadingCover || saving} onPress={() => { void goNext(); }} />
              {editing ? (
                <KitButton variant="quiet" label={saving ? tx("savingBook") : tx("save")} disabled={reading || uploadingCover || saving} onPress={() => save(false)} />
              ) : null}
            </>
          ) : (
            <>
              <KitButton
                fit
                label={saving ? tx("savingBook") : editing && editing.status === "published" ? tx("save") : tx("publishBook")}
                disabled={saving}
                onPress={() => save(true)}
              />
              {!editing || editing.status !== "published" ? (
                <KitButton fit variant="quiet" label={tx("saveDraft")} disabled={saving} onPress={() => save(false)} />
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function IconBtn({ icon, label, onPress, disabled }: { icon: "ArrowUp" | "ArrowDown" | "X"; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: disabled ? 0.3 : pressed ? 0.7 : 1 })}>
      <View style={{ width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={16} color="#D4D4D8" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  steps: { flexDirection: "row", gap: 4, marginBottom: 12 },
  stepBar: { flex: 1, height: 4, borderRadius: 2 },
  drop: { alignItems: "center", borderRadius: 16, borderWidth: 1, borderStyle: "dashed", paddingHorizontal: 16, paddingVertical: 32 },
  dropTitle: { color: BOOK_INK, fontSize: 15, fontWeight: "600", marginTop: 12, textAlign: "center" },
  dropHint: { lineHeight: 18, marginTop: 4, textAlign: "center" },
  meta13: { color: BOOK_MUTED, fontSize: 13, marginTop: 2 },
  faint: { color: BOOK_FAINT, fontSize: 12 },
  linkText: { color: "#D4D4D8", fontSize: 14, fontWeight: "600" },
  foundRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowTitle: { color: BOOK_INK, fontSize: 15, fontWeight: "600" },
  chapRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  chapNo: { width: 28, color: BOOK_FAINT, fontSize: 13 },
  chapTitle: { color: BOOK_INK, fontSize: 14 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  readerChip: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, maxWidth: "100%", borderRadius: 16, paddingLeft: 4, paddingRight: 4, borderWidth: StyleSheet.hairlineWidth },
  readerAvatar: { width: 24, height: 24, borderRadius: 12 },
  readerName: { color: BOOK_INK, fontSize: 13, flexShrink: 1 },
  readerRemove: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 52, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  rowStack: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { color: "#D4D4D8", fontSize: 14, flexShrink: 1 },
  hint: { color: BOOK_MUTED, fontSize: 12, lineHeight: 16, marginTop: 2 },
  segment: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  segmentCell: { minHeight: 36, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, paddingVertical: 4 },
  h1: { color: BOOK_INK, fontSize: 20, fontWeight: "700" },
  split: { flexDirection: "row", height: 36, borderRadius: 8, overflow: "hidden", marginTop: 8 },
  splitCell: { alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  splitLabel: { fontSize: 12, fontWeight: "600" },
});
