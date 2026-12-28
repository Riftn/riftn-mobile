/**
 * A new chapter as a feed card: who wrote it, the book and chapter, read time
 * and readers, the first lines, and the early-access box when it is locked
 * for this reader.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Icon from "../ui/Icon";
import { formatCount } from "../../libs/format-count";
import { BOOK_COVER_URL, BOOK_PAGE_URL, type FeedChapter } from "../../libs/books-api";
import { holdPage } from "../../libs/item-menu";
import { useGutter } from "../page/PageKit";
import {
  BOOK_INK, BOOK_MUTED, BookCover, PersonDot, SERIF, authorName, useAgo, useAhead, useBookColors, useBooksCopy,
} from "./BookParts";

export default function ChapterCard({ item, onOpen, onUnlock }: { item: FeedChapter; onOpen: (item: FeedChapter) => void; onUnlock?: (item: FeedChapter) => void }) {
  const tx = useBooksCopy();
  const ago = useAgo();
  const ahead = useAhead();
  const c = useBookColors();
  const gutter = useGutter();
  const side = { paddingHorizontal: gutter };
  const { book, chapter } = item;
  const locked = chapter.access === "early" || chapter.access === "locked";
  const name = book.byline || authorName(book.author);
  const open = () => onOpen(item);
  const hold = () => holdPage({ title: chapter.title, sub: book.title, image: BOOK_COVER_URL(book.slug), url: BOOK_PAGE_URL(book.slug, chapter.no), open });
  return (
    <View style={[styles.card, { borderBottomColor: c.hairline }]}>
      <View style={[styles.head, side]}>
        <PersonDot person={book.author} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={styles.name}>{name}</Text>
          <Text numberOfLines={1} style={styles.meta}>
            {book.author.username ? `@${book.author.username} · ` : ""}{tx("newChapterAgo", { when: ago(chapter.releasedAt) })}
          </Text>
        </View>
      </View>
      <Pressable onPress={open} onLongPress={hold} accessibilityRole="button" style={({ pressed }) => [styles.bookRow, side, pressed && { opacity: 0.85 }]}>
        <BookCover book={book} width={58} rounded={6} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={styles.meta}>{tx("chapterLabel", { book: book.title, n: chapter.no })}</Text>
          <Text numberOfLines={2} style={styles.title}>{chapter.title}</Text>
          <View style={styles.inline}>
            <Icon name="Clock" size={13} color={BOOK_MUTED} />
            <Text numberOfLines={1} style={[styles.meta, { flexShrink: 1 }]}>{chapter.readers > 0 ? tx("minReaders", { min: chapter.readMinutes, count: chapter.readers, readers: formatCount(chapter.readers) }) : tx("readTime", { n: chapter.readMinutes })}</Text>
          </View>
        </View>
      </Pressable>
      {chapter.firstLines ? (
        <Pressable onPress={open} onLongPress={hold}>
          <Text numberOfLines={3} style={[styles.lines, side]}>{chapter.firstLines}</Text>
        </Pressable>
      ) : null}
      {locked ? (
        <View style={[styles.early, { marginHorizontal: gutter, backgroundColor: c.chipBg, borderColor: c.hairline }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name}>{tx(book.mode === "book" ? "chapterForSale" : "earlyAccess")}</Text>
            <Text style={[styles.meta, { marginTop: 2 }]}>
              {book.mode === "book" ? tx("lockedChapterSale") : chapter.freeAt ? tx("earlyBoxLine", { when: ahead(chapter.freeAt) }) : tx("lockedEarlyNoFree")}
            </Text>
          </View>
          <Pressable onPress={() => (onUnlock ? onUnlock(item) : open())} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <View style={[styles.price, { backgroundColor: c.activeBg }]}>
              <Icon name="Lock" size={13} color={c.activeInk} />
              <Text style={[styles.priceLabel, { color: c.activeInk }]}>{tx("tokens", { n: formatCount(book.earlyPrice) })}</Text>
            </View>
          </Pressable>
        </View>
      ) : null}
      {item.holders > 0 ? (
        <View style={[styles.inline, { justifyContent: "flex-end", marginTop: 10 }, side]}>
          <Icon name="ChartPie" size={13} color={BOOK_MUTED} />
          <Text style={styles.meta}>{tx("holdersEarn", { n: formatCount(item.holders) })}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { color: BOOK_INK, fontSize: 14, fontWeight: "600" },
  meta: { color: BOOK_MUTED, fontSize: 12, lineHeight: 17 },
  bookRow: { flexDirection: "row", gap: 12, marginTop: 12 },
  title: { color: BOOK_INK, fontSize: 16, fontWeight: "600", lineHeight: 21, marginTop: 2 },
  inline: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  lines: { color: "#E4E4E7", fontFamily: SERIF, fontSize: 15, lineHeight: 23, marginTop: 12, opacity: 0.85 },
  early: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  price: { height: 36, borderRadius: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  priceLabel: { fontSize: 13, fontWeight: "600" },
});
