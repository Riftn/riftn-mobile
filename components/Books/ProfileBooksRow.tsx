/**
 * "Books by this writer" on a profile's Home tab: the writer's published
 * books as covers, same row as riftn.com. Renders nothing for people with no
 * books, so most profiles look exactly as before.
 */
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { formatCount } from "../../libs/format-count";
import { ScreenNames } from "../../navigation/ScreenNames";
import { booksApi, type Book } from "../../libs/books-api";
import LateArrival from "../common/LateArrival";
import { BOOK_INK, BOOK_MUTED, BookCover, useBooksCopy } from "./BookParts";

export default function ProfileBooksRow({ address }: { address?: string | null }) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(224, Math.max(168, (width - 24) * 0.55));
  const tx = useBooksCopy();
  const navigation = useNavigation<any>();
  const [books, setBooks] = useState<Book[]>([]);

  useEffect(() => {
    let live = true;
    setBooks([]);
    if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) return;
    booksApi.list({ author: address, limit: 24 })
      .then((r) => live && setBooks(r.items.map((i) => i.book).filter((b) => b.author?.address?.toLowerCase() === address.toLowerCase())))
      .catch(() => undefined);
    return () => { live = false; };
  }, [address]);

  if (!books.length) return null;
  return (
    <LateArrival late>
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text numberOfLines={1} style={styles.label}>{tx("profileBooks")}</Text>
        <Pressable onPress={() => navigation.navigate(ScreenNames.Books)} hitSlop={8} accessibilityRole="button">
          <Text style={styles.more}>{tx("title")}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 12 }}>
        {books.map((b) => (
          <Pressable key={b.id} onPress={() => navigation.navigate(ScreenNames.Book, { slug: b.slug })} accessibilityRole="button" accessibilityLabel={b.title} style={[styles.card, { width: cardWidth }]}>
            <BookCover book={b} width={44} rounded={5} />
            <View style={styles.details}>
              <Text numberOfLines={2} style={styles.title}>{b.title}</Text>
              <Text numberOfLines={1} style={styles.small}>{tx("chaptersCount", { n: formatCount(b.chapterCount) })}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
    </LateArrival>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 12, paddingBottom: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, marginBottom: 8 },
  label: { color: BOOK_MUTED, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  more: { color: BOOK_INK, fontSize: 13, fontWeight: "600", marginLeft: 12 },
  card: { flexDirection: "row", alignItems: "center", gap: 8 },
  details: { flex: 1 },
  title: { color: BOOK_INK, fontSize: 12, lineHeight: 16, fontWeight: "600" },
  small: { color: BOOK_MUTED, fontSize: 11 },
});
