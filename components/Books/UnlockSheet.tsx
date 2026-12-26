/**
 * Pay for an early chapter or the whole book with tokens. One tap pays: the
 * server keys the payment by reader and chapter, so a double tap never pays
 * twice. Short of tokens: a button to the wallet's Buy tab.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { useAuthState } from "../../context/AuthContext";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { formatCount } from "../../libs/format-count";
import { toastError, toastSuccess } from "../../libs/toast";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { ScreenNames } from "../../navigation/ScreenNames";
import { booksApi, bookErrorText, isNotEnoughTokens, type Book } from "../../libs/books-api";
import { BOOK_INK, BOOK_MUTED, BookCover, BooksSheet, useAhead, useBookColors, useBooksCopy } from "./BookParts";

export interface UnlockTarget {
  book: Book;
  /** 0 = whole book. */
  chapterNo: number;
  chapterTitle?: string;
  freeAt?: string | null;
}

export default function UnlockSheet({ target, onClose, onDone }: { target: UnlockTarget | null; onClose: () => void; onDone: (t: UnlockTarget) => void }) {
  const tx = useBooksCopy();
  const ahead = useAhead();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const c = useBookColors();
  const [busy, setBusy] = useState(false);
  const [short, setShort] = useState(false);
  const book = target?.book;
  const whole = target?.chapterNo === 0;
  const price = book ? (whole ? book.bookPrice || 0 : book.earlyPrice) : 0;

  const close = () => { setShort(false); onClose(); };

  const pay = async () => {
    if (!target || !book) return;
    if (!isSignedIn) { openSignIn(); return; }
    setBusy(true);
    setShort(false);
    try {
      if (whole) await booksApi.buy(book.id);
      else await booksApi.unlock(book.id, target.chapterNo);
      toastSuccess(tx("unlocked"));
      onDone(target);
    } catch (err) {
      if (isNotEnoughTokens(err)) setShort(true);
      else toastError(bookErrorText(err) || tx("errGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const getTokens = () => {
    close();
    navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
  };

  return (
    <BooksSheet
      visible={!!target}
      onClose={close}
      title={whole ? tx("buyWhole", { n: formatCount(price) }) : tx(book?.mode === "book" ? "chapterForSale" : "earlyAccess")}
    >
      {book ? (
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <BookCover book={book} width={48} rounded={6} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: BOOK_INK, fontSize: 15, fontWeight: "600" }}>{book.title}</Text>
              <Text numberOfLines={1} style={{ color: BOOK_MUTED, fontSize: 13, marginTop: 2 }}>
                {whole
                  ? tx("chaptersCount", { count: book.chapterCount, n: formatCount(book.chapterCount) })
                  : `${tx("chapterShort", { n: target?.chapterNo })}${target?.chapterTitle ? ` · ${target.chapterTitle}` : ""}`}
              </Text>
            </View>
          </View>
          {!whole ? (
            <Text style={{ color: BOOK_MUTED, fontSize: 13, lineHeight: 19, marginTop: 12 }}>
              {book?.mode === "book" ? tx("lockedChapterSale") : target?.freeAt ? tx("lockedEarly", { when: ahead(target.freeAt) }) : tx("lockedEarlyNoFree")}
            </Text>
          ) : null}
          {short ? (
            <View style={{ marginTop: 12, borderRadius: 12, padding: 12, backgroundColor: c.chipBg, borderWidth: 1, borderColor: c.hairline }}>
              <Text style={{ color: BOOK_INK, fontSize: 13 }}>{tx("notEnoughTokens")}</Text>
              {DIGITAL_PURCHASES_ENABLED ? (
                <KitButton variant="quiet" label={tx("getTokens")} onPress={getTokens} style={{ marginTop: 8 }} />
              ) : null}
            </View>
          ) : null}
          <KitButton
            fit
            label={!isSignedIn ? tx("signInToUnlock") : whole ? tx("buyWhole", { n: formatCount(price) }) : tx("unlockChapter", { n: formatCount(price) })}
            icon={<Icon name="Lock" size={16} color={c.primaryInk} />}
            disabled={busy}
            onPress={pay}
            style={{ marginTop: 16 }}
          />
        </View>
      ) : null}
    </BooksSheet>
  );
}
