/**
 * The book itself: a cover that opens, and paper pages you turn. The app half
 * of riftn.com's PagedBook.
 *
 * Turning folds the sheet over along a moving line, like a real page: what is
 * under it shows as it lifts, its back travels with it, and it follows the
 * finger. Swipe, or tap near the side of the page. Everything that moves is a
 * transform on an already drawn page, run on the UI thread.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type NativeSyntheticEvent, type TextLayoutEventData } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { PAGE_INDENT, chunksOf, cutPages, linesOf, pageOfAnchor, type MeasuredLine, type PageSlice } from "../../libs/book-pages";
import type { Book, ChapterRead } from "../../libs/books-api";
import { BookCover, SERIF, useBooksCopy } from "./BookParts";

export interface PaperLook { paper: string; ink: string; muted: string; dark: boolean }
export interface BookPlace { no: number; pct: number; para: number; at: number }

type Page =
  | { kind: "text"; slices: PageSlice[]; opener: boolean; num: number }
  | { kind: "lock" | "end"; num: number };
interface Pos { no: number; page: number }
interface Turn { id: number; from: Pos; to: Pos; dir: 1 | -1; byHand: boolean }

export interface PagedBookProps {
  book: Book | null;
  no: number;
  chapters: Record<number, ChapterRead>;
  parasOf: (c: ChapterRead) => string[];
  look: PaperLook;
  font: string;
  size: number;
  rtl: boolean;
  /** Where to open, once known. Undefined while it is still being looked up. */
  start: BookPlace | null | undefined;
  /** Room to leave for the phone's own bar at the bottom. */
  bottom: number;
  renderText: (chapterNo: number, para: number, text: string, from: number, to: number) => React.ReactNode;
  onHoldPara: (chapterNo: number, para: number, text: string) => void;
  lockCard: (c: ChapterRead) => React.ReactNode;
  endCard: (c: ChapterRead) => React.ReactNode;
  onPlace: (p: BookPlace) => void;
  onChapter: (no: number) => void;
  onNeed: (no: number) => void;
}

const TURN_MS = 560;
const OPEN_MS = 900;
/** A swipe that has started but not yet shown which way it goes. */
const UNDECIDED = 2;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

function layoutFor(w: number, h: number, size: number, bottom: number) {
  const tablet = w >= 640;
  const pageH = tablet ? Math.min(h - 32, 1000) : h;
  const pageW = Math.round(tablet ? Math.min(pageH * 0.76, w - 64) : w);
  const padX = tablet ? Math.round(clamp(pageW * 0.1, 36, 64)) : 26;
  const top = tablet ? 44 : 22;
  const foot = (tablet ? 48 : 36) + (tablet ? 0 : bottom);
  const line = Math.round(size * 1.6);
  const rows = Math.max(4, Math.floor((pageH - top - foot) / line));
  return { tablet, pageW, pageH, padX, top, foot, line, rows, textW: pageW - padX * 2, openerRows: rows < 14 ? 4 : Math.min(8, Math.round(rows * 0.3)) };
}
type Layout = ReturnType<typeof layoutFor>;

export function PagedBook(props: PagedBookProps) {
  const { book, no, chapters, parasOf, look, font, size, rtl, start, bottom, onPlace, onChapter, onNeed } = props;
  const tx = useBooksCopy();
  const reduce = useReducedMotion();
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const L = useMemo(() => layoutFor(room.w, room.h, size, bottom), [room, size, bottom]);
  const [lines, setLines] = useState<Record<string, MeasuredLine[]>>({});
  const [pos, setPos] = useState<Pos | null>(null);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [opened, setOpened] = useState(false);
  const anchor = useRef<{ no: number; para: number; at: number } | null>(null);
  const placedGrid = useRef("");
  const reported = useRef(no);
  const placeFn = useRef(onPlace);
  placeFn.current = onPlace;

  // ── Cutting pages ──────────────────────────────────────────────────────
  // Measured lines belong to one width, one type and one text.
  const gridKey = `${L.textW}|${L.line}|${font}`;
  const keyOf = (n: number) => {
    const c = chapters[n];
    if (!c || L.textW < 80) return null;
    const paras = parasOf(c);
    return `${gridKey}|${n}|${paras.length}|${paras.reduce((a, p) => a + p.length, 0)}|${(paras[0] || "").slice(0, 12)}`;
  };
  const cuts = useRef(new Map<string, Page[]>());
  const pagesOf = (n: number): Page[] | null => {
    const key = keyOf(n);
    const c = chapters[n];
    const measured = key ? lines[key] : undefined;
    if (!key || !c || !measured) return null;
    const full = `${key}|${L.rows}|${L.openerRows}|${c.chapter.locked}|${c.next?.no}`;
    const kept = cuts.current.get(full);
    if (kept) return kept;
    const pages: Page[] = cutPages(parasOf(c), measured, L.rows, L.openerRows)
      .map((slices, i) => ({ kind: "text", slices, opener: i === 0, num: i + 1 }));
    if (c.chapter.locked) pages.push({ kind: "lock", num: pages.length + 1 });
    else if (!c.next) pages.push({ kind: "end", num: pages.length + 1 });
    cuts.current.set(full, pages);
    return pages;
  };

  const here = pos?.no ?? no;
  // The open chapter first, then the ones either side, one at a time.
  const toMeasure = [here, chapters[here]?.next?.no, chapters[here]?.prev?.no]
    .find((n): n is number => { const key = n ? keyOf(n) : null; return !!key && !lines[key]; });
  const measureKey = toMeasure ? keyOf(toMeasure) : null;
  const pagesNow = pagesOf(here);
  const textPages = (pages: Page[]) => pages.flatMap((p) => (p.kind === "text" ? [p.slices] : []));

  // Open at the saved place, and stay on the same words when the text size,
  // the font or the screen changes.
  useLayoutEffect(() => {
    if (!pagesNow || start === undefined) return;
    if (!pos) {
      let page = 0;
      if (start && start.no === no) {
        if (start.para >= 0) {
          page = pageOfAnchor(textPages(pagesNow), start.para, start.at);
          anchor.current = { no, para: start.para, at: start.at };
        } else if (start.pct > 0) page = Math.round((clamp(start.pct, 0, 100) / 100) * (pagesNow.length - 1));
      }
      setPos({ no, page: clamp(page, 0, pagesNow.length - 1) });
      return;
    }
    const a = anchor.current;
    const page = a && a.no === pos.no ? pageOfAnchor(textPages(pagesNow), a.para, a.at) : Math.min(pos.page, pagesNow.length - 1);
    if (page !== pos.page) setPos({ no: pos.no, page });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridKey, L.rows, !!pagesNow, start === undefined]);

  // Contents picked another chapter.
  useEffect(() => {
    if (!pos || no === reported.current) return;
    reported.current = no;
    if (pos.no !== no) { live.current = null; setTurn(null); anchor.current = null; setPos({ no, page: 0 }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [no]);

  const gridNow = `${gridKey}|${L.rows}`;
  useEffect(() => {
    if (!pos || !pagesNow) return;
    const a = anchor.current;
    if (placedGrid.current !== gridNow && a && a.no === pos.no && pageOfAnchor(textPages(pagesNow), a.para, a.at) !== pos.page) return;
    placedGrid.current = gridNow;
    const page = pagesNow[pos.page];
    const first = page?.kind === "text" ? page.slices[0] : undefined;
    const last = page?.kind === "text" ? page.slices[page.slices.length - 1] : undefined;
    const still = a && a.no === pos.no && first && last
      && (a.para > first.para || (a.para === first.para && a.at >= first.start))
      && (a.para < last.para || (a.para === last.para && a.at < last.end));
    if (!still) anchor.current = first ? { no: pos.no, para: first.para, at: first.start } : null;
    const pct = pagesNow.length <= 1 ? 100 : Math.round((pos.page / (pagesNow.length - 1)) * 100);
    placeFn.current({ no: pos.no, pct, para: anchor.current?.para ?? -1, at: anchor.current?.at ?? 0 });
    if (reported.current !== pos.no) { reported.current = pos.no; onChapter(pos.no); }
    const c = chapters[pos.no];
    if (c?.next && !chapters[c.next.no]) onNeed(c.next.no);
    if (c?.prev && !chapters[c.prev.no] && pos.page < 3) onNeed(c.prev.no);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, pagesNow, chapters]);

  const neighbour = (p: Pos, dir: 1 | -1): Pos | null => {
    const pages = pagesOf(p.no);
    if (!pages) return null;
    const page = p.page + dir;
    if (page >= 0 && page < pages.length) return { no: p.no, page };
    const other = dir > 0 ? chapters[p.no]?.next?.no : chapters[p.no]?.prev?.no;
    if (!other) return null;
    const their = pagesOf(other);
    if (!their) { onNeed(other); return null; }
    return { no: other, page: dir > 0 ? 0 : their.length - 1 };
  };

  // ── Turning ────────────────────────────────────────────────────────────
  /** How far the sheet is folded over: 0 lies flat, 1 is fully turned. */
  const p = useSharedValue(0);
  const dirNow = useSharedValue(0);
  const canNext = useSharedValue(false);
  const canBack = useSharedValue(false);
  const live = useRef<Turn | null>(null);
  const turns = useRef(0);
  const W = L.pageW;
  const sign = rtl ? -1 : 1;

  const nextPos = pos && !turn ? neighbour(pos, 1) : null;
  const prevPos = pos && !turn ? neighbour(pos, -1) : null;
  useEffect(() => {
    if (turn) return;
    canNext.value = !!nextPos;
    canBack.value = !!prevPos;
  });

  const settle = useCallback((id: number, kept: boolean) => {
    const t = live.current;
    if (t?.id !== id) return;
    live.current = null;
    if (kept) setPos(t.to);
    setTurn(null);
  }, []);

  const begin = (dir: 1 | -1, byHand: boolean) => {
    // A quick second turn lands the first one straight away.
    const from = live.current ? live.current.to : pos;
    if (!from) return;
    const to = neighbour(from, dir);
    if (!to) { if (live.current) settle(live.current.id, true); return; }
    turns.current += 1;
    const t: Turn = { id: turns.current, from, to, dir, byHand };
    if (live.current) setPos(from);
    live.current = t;
    if (!byHand) { cancelAnimation(p); p.value = dir > 0 ? 0 : 1; }
    setTurn(t);
  };

  const run = (t: Turn, kept: boolean, ms: number) => {
    const goal = (t.dir > 0) === kept ? 1 : 0;
    const id = t.id;
    p.value = withTiming(goal, { duration: ms, easing: t.byHand ? Easing.out(Easing.cubic) : Easing.inOut(Easing.quad) }, (done) => {
      "worklet";
      if (done) runOnJS(settle)(id, kept);
    });
  };

  // A tapped turn starts once its pages are on screen, so none of it is missed.
  useEffect(() => {
    if (turn && !turn.byHand) run(turn, true, TURN_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  const go = (dir: 1 | -1) => {
    if (!opened) return;
    if (reduce) { const to = pos && neighbour(pos, dir); if (to) setPos(to); return; }
    begin(dir, false);
  };
  const letGo = (kept: boolean, left: number) => {
    const t = live.current;
    if (t?.byHand) run(t, kept, Math.max(140, 420 * left));
  };

  const pan = Gesture.Pan()
    .enabled(opened && !reduce)
    .maxPointers(1)
    // The outer strip stays the phone's own "go back" swipe.
    .hitSlop(rtl ? { right: -24 } : { left: -24 })
    .activeOffsetX([-12, 12])
    .failOffsetY([-16, 16])
    .onStart(() => {
      "worklet";
      // Travel is counted from here, so which way it goes shows on the first move.
      dirNow.value = UNDECIDED;
    })
    .onUpdate((e) => {
      "worklet";
      if (dirNow.value === UNDECIDED) {
        if (!e.translationX) return;
        const dir = e.translationX * sign < 0 ? 1 : -1;
        const ok = dir > 0 ? canNext.value : canBack.value;
        dirNow.value = ok ? dir : 0;
        if (!ok) return;
        cancelAnimation(p);
        p.value = dir > 0 ? 0 : 1;
        runOnJS(begin)(dir as 1 | -1, true);
      }
      if (!dirNow.value) return;
      const travel = (e.translationX * sign) / (W * 1.15);
      p.value = Math.min(1, Math.max(0, dirNow.value > 0 ? -travel : 1 - travel));
    })
    .onFinalize((e, ok) => {
      "worklet";
      const dir = dirNow.value;
      dirNow.value = 0;
      if (!dir) return;
      if (dir === UNDECIDED) {
        // A flick so quick it ended before it was seen to move.
        if (ok && Math.abs(e.velocityX) > 350) runOnJS(go)(e.velocityX * sign < 0 ? 1 : -1);
        return;
      }
      const done = dir > 0 ? p.value : 1 - p.value;
      const push = -e.velocityX * sign * dir;
      const kept = ok && (push > 350 || (done > 0.3 && push > -250));
      runOnJS(letGo)(kept, kept ? 1 - done : done);
    });

  const front = useAnimatedStyle(() => ({ transform: [{ translateX: -W * p.value * sign }] }), [W, sign]);
  const frontIn = useAnimatedStyle(() => ({ transform: [{ translateX: W * p.value * sign }] }), [W, sign]);
  const flap = useAnimatedStyle(() => ({ transform: [{ translateX: W * (1 - p.value) * sign }] }), [W, sign]);
  const cast = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.sin(Math.PI * p.value) * 1.6), transform: [{ translateX: W * (1 - p.value) * sign }] }), [W, sign]);
  const lift = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.sin(Math.PI * p.value) * 1.6), transform: [{ translateX: (2 * W * (1 - p.value) - W) * sign }] }), [W, sign]);

  // ── The cover ──────────────────────────────────────────────────────────
  const ready = !!pos && !!pagesNow && !!book;
  const open = useSharedValue(0);
  const born = useRef(Date.now());
  const finishOpening = useCallback(() => setOpened(true), []);
  useEffect(() => {
    if (!ready || opened) return;
    if (reduce) { setOpened(true); return; }
    // Long enough to see which book it is, never longer.
    const wait = Math.max(60, 480 - (Date.now() - born.current));
    open.value = withDelay(wait, withTiming(1, { duration: OPEN_MS, easing: Easing.bezier(0.45, 0, 0.15, 1) }, (done) => {
      "worklet";
      if (done) runOnJS(finishOpening)();
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, reduce]);
  const lie = useAnimatedStyle(() => ({ transform: [{ scale: 0.78 + 0.22 * open.value }] }));
  const swing = useAnimatedStyle(() => ({
    opacity: open.value > 0.86 ? Math.max(0, 1 - (open.value - 0.86) * 9) : 1,
    transform: [{ perspective: 1600 }, { rotateY: `${(rtl ? 1 : -1) * 170 * open.value}deg` }],
  }), [rtl]);
  // Past upright you see the inside of the board, not the title backwards.
  const inside = useAnimatedStyle(() => ({ opacity: open.value * 170 > 90 ? 1 : 0 }));

  const onTap = (e: GestureResponderEvent) => {
    const x = room.w ? e.nativeEvent.pageX / room.w : 0.5;
    const at = rtl ? 1 - x : x;
    if (at > 0.6) go(1); else if (at < 0.3) go(-1);
  };

  const face = (at: Pos | null, ghost = false) => (
    <PageFace key={at ? `${at.no}-${at.page}` : "none"} {...props} L={L} at={at} pages={at ? pagesOf(at.no) : null} onTap={onTap} ghost={ghost} />
  );

  // A is the earlier page, B the later one: turning on lays A over onto B,
  // turning back is the same picture run the other way.
  const A = turn ? (turn.dir > 0 ? turn.from : turn.to) : null;
  const B = turn ? (turn.dir > 0 ? turn.to : turn.from) : pos;
  const shade = look.dark ? 0.55 : 0.26;
  const toward = (alpha: number) => [`rgba(0,0,0,${alpha})`, "rgba(0,0,0,0)"] as const;
  const L0 = { x: 0, y: 0.5 };
  const R0 = { x: 1, y: 0.5 };
  const near = rtl ? R0 : L0;
  const far = rtl ? L0 : R0;

  return (
    <View
      style={styles.room}
      onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setRoom((r) => (r.w === width && r.h === height ? r : { w: width, h: height })); }}
      accessibilityActions={[{ name: "increment", label: tx("nextPage") }, { name: "decrement", label: tx("prevPage") }]}
      onAccessibilityAction={(e) => go(e.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      {measureKey && toMeasure ? (
        <Measure key={measureKey} paras={parasOf(chapters[toMeasure])} width={L.textW} font={font} size={size} line={L.line} onDone={(got) => setLines((all) => ({ ...all, [measureKey]: got }))} />
      ) : null}
      {room.w ? (
        <GestureDetector gesture={pan}>
          <Animated.View style={[{ width: W, height: L.pageH }, lie]} collapsable={false}>
            <View style={[StyleSheet.absoluteFill, { overflow: "hidden", borderRadius: L.tablet || !opened ? 6 : 0, backgroundColor: look.paper, opacity: book ? 1 : 0 }]}>
              {face(B)}
              {turn ? (
                <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  {/* The part still lying flat. */}
                  <Animated.View style={[styles.sheet, { width: W }, front]}>
                    <Animated.View style={[StyleSheet.absoluteFill, frontIn]}>{face(A)}</Animated.View>
                  </Animated.View>
                  {/* Shade on the page underneath, beside the fold. */}
                  <Animated.View style={[styles.strip, { width: 64, left: rtl ? W - 64 : 0 }, cast]}>
                    <LinearGradient colors={toward(shade)} start={near} end={far} style={StyleSheet.absoluteFill} />
                  </Animated.View>
                  {/* Shade ahead of the travelling edge. */}
                  <Animated.View style={[styles.strip, { width: 40, left: rtl ? W : -40 }, lift]}>
                    <LinearGradient colors={toward(shade * 0.8)} start={far} end={near} style={StyleSheet.absoluteFill} />
                  </Animated.View>
                  {/* The back of the sheet, folded over, with the print showing faintly through. */}
                  <Animated.View style={[styles.sheet, { width: W * 2, left: rtl ? 0 : -W }, front]}>
                    <Animated.View style={[styles.strip, { width: W, left: rtl ? 0 : W, backgroundColor: look.paper }, flap]}>
                      <View style={[StyleSheet.absoluteFill, { transform: [{ scaleX: -1 }], opacity: look.dark ? 0.1 : 0.13 }]}>{face(A, true)}</View>
                    </Animated.View>
                    <LinearGradient
                      colors={[`rgba(0,0,0,${look.dark ? 0.5 : 0.24})`, `rgba(255,255,255,${look.dark ? 0.07 : 0.4})`, `rgba(0,0,0,${look.dark ? 0.16 : 0.05})`, "rgba(0,0,0,0)"]}
                      locations={[0, 0.34, 0.62, 1]}
                      start={far}
                      end={near}
                      style={[styles.strip, { width: Math.min(110, W * 0.28), left: rtl ? 0 : W * 2 - Math.min(110, W * 0.28) }]}
                    />
                  </Animated.View>
                </View>
              ) : null}
            </View>
            {!opened && book ? (
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transformOrigin: rtl ? "right" : "left" }, swing]}>
                <BookCover book={book} width={W} rounded={6} style={{ height: L.pageH }} />
                <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 6, backgroundColor: "#e9dfc9" }, inside]} />
              </Animated.View>
            ) : null}
          </Animated.View>
        </GestureDetector>
      ) : null}
    </View>
  );
}

/** One printed page. */
function PageFace({ L, at, pages, chapters, parasOf, look, font, size, rtl, renderText, onHoldPara, lockCard, endCard, onTap, bottom, ghost }: PagedBookProps & {
  L: Layout; at: Pos | null; pages: Page[] | null; onTap: (e: GestureResponderEvent) => void; ghost: boolean;
}) {
  const tx = useBooksCopy();
  const page = at ? pages?.[at.page] : undefined;
  const c = at ? chapters[at.no] : undefined;
  const align = { textAlign: rtl ? "right" : "left", writingDirection: rtl ? "rtl" : "ltr" } as const;
  const paras = c ? parasOf(c) : [];
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: look.paper }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={ghost ? undefined : onTap} accessible={false}>
        {page && c && at ? (
          <>
            <View style={{ position: "absolute", left: L.padX, top: L.top, width: L.textW, height: L.rows * L.line }}>
              {page.kind === "text" ? (
                <>
                  {page.opener ? (
                    <View style={[styles.opener, { height: L.openerRows * L.line }]}>
                      <Text style={[styles.openerNo, { color: look.muted }]}>{tx("chapterShort", { n: c.chapter.no })}</Text>
                      <Text numberOfLines={3} accessibilityRole="header" style={[styles.openerTitle, { color: look.ink }, c.chapter.title.length > 42 || L.rows < 14 ? { fontSize: 20, lineHeight: 25 } : null]}>{c.chapter.title}</Text>
                      <Text style={[styles.openerTime, { color: look.muted }]}>{tx("readTime", { n: c.chapter.readMinutes || 1 })}</Text>
                    </View>
                  ) : null}
                  {page.slices.map((s) => {
                    const text = paras[s.para] || "";
                    return (
                      <Text
                        key={`${s.para}-${s.start}`}
                        onPress={onTap}
                        onLongPress={() => onHoldPara(at.no, s.para, text)}
                        suppressHighlighting
                        allowFontScaling={false}
                        textBreakStrategy="simple"
                        style={[{ fontFamily: font, fontSize: size, lineHeight: L.line, color: look.ink, includeFontPadding: false }, align]}
                      >
                        {s.para && !s.start ? PAGE_INDENT : ""}{renderText(at.no, s.para, text, s.start, s.end)}
                      </Text>
                    );
                  })}
                </>
              ) : (
                <View style={{ flex: 1, justifyContent: "center" }}>{page.kind === "lock" ? lockCard(c) : endCard(c)}</View>
              )}
            </View>
            <Text style={[styles.folio, { color: look.muted, bottom: L.tablet ? 16 : 10 + bottom * 0.7 }]}>{`${page.num} / ${pages!.length}`}</Text>
          </>
        ) : null}
      </Pressable>
      {/* The paper dips into the binding. */}
      <LinearGradient
        pointerEvents="none"
        colors={[`rgba(0,0,0,${look.dark ? 0.42 : 0.1})`, `rgba(0,0,0,${look.dark ? 0.12 : 0.04})`, "rgba(0,0,0,0)"]}
        locations={[0, 0.38, 1]}
        start={{ x: rtl ? 1 : 0, y: 0.5 }}
        end={{ x: rtl ? 0 : 1, y: 0.5 }}
        style={[styles.strip, { width: L.tablet ? 36 : 18, left: rtl ? L.pageW - (L.tablet ? 36 : 18) : 0 }]}
      />
    </View>
  );
}

/** The chapter laid out once, unseen, to learn where its lines break. */
function Measure({ paras, width, font, size, line, onDone }: { paras: string[]; width: number; font: string; size: number; line: number; onDone: (lines: MeasuredLine[]) => void }) {
  const chunks = useMemo(() => chunksOf(paras), [paras]);
  const got = useRef<(MeasuredLine[] | undefined)[]>([]);
  const sent = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const check = () => {
    if (sent.current || !chunks.every((_, i) => got.current[i])) return;
    sent.current = true;
    finish.current(got.current.flatMap((l) => l || []));
  };
  // A chapter with no text yet still has its heading page.
  useEffect(() => { if (!chunks.length) check(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <View pointerEvents="none" style={[styles.measure, { width }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {chunks.map((chunk, i) => (
        <Text
          key={i}
          allowFontScaling={false}
          textBreakStrategy="simple"
          style={{ position: "absolute", left: 0, top: 0, width, fontFamily: font, fontSize: size, lineHeight: line, includeFontPadding: false }}
          onTextLayout={(e: NativeSyntheticEvent<TextLayoutEventData>) => {
            got.current[i] = linesOf(chunk, e.nativeEvent.lines.map((l) => l.text));
            check();
          }}
        >
          {chunk.text}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Sides are worked out from the book's own direction, not the app's.
  room: { flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden", direction: "ltr" },
  sheet: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  strip: { position: "absolute", top: 0, bottom: 0 },
  opener: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  openerNo: { fontFamily: SERIF, fontSize: 12, fontWeight: "600", letterSpacing: 1.6, textTransform: "uppercase" },
  openerTitle: { fontFamily: SERIF, fontSize: 24, lineHeight: 29, fontWeight: "700", textAlign: "center", marginTop: 6 },
  openerTime: { fontFamily: SERIF, fontSize: 12, marginTop: 6 },
  folio: { position: "absolute", left: 0, right: 0, textAlign: "center", fontFamily: SERIF, fontSize: 12, fontVariant: ["tabular-nums"] },
  measure: { position: "absolute", left: 0, top: 0, height: 1, opacity: 0, overflow: "hidden" },
});
