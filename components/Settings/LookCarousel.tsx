import { usePanelScrollEvents } from "../../hooks/useFeedScrollLifecycle";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";

/**
 * The row of look cards in Settings → Appearance (Sign-in screen, After you
 * sign in): a side-swipe carousel where one and a half cards show. A card's
 * preview is only built once it has been swiped into view, and only plays
 * while it is in view, so a row of looping previews never runs at once.
 * Bleeds through the bento's padding like ThemePicker, so cards slide out
 * under the bento's edge instead of being sliced off inside it.
 */
const BENTO_PAD = 16;
const GAP = 12;

export type LookCardView = { seen: boolean; inView: boolean; width: number };

/** Same width for every card: 60% of the bento's inside. */
export function useLookCardWidth(): number {
  const { width } = useWindowDimensions();
  const { skin } = useAppTheme();
  const inside = width - (skin ? 16 : 0) - BENTO_PAD * 2;
  return Math.round(Math.min(inside * 0.6, 260));
}

/** Where the row opens: on the picked card, or at its end when the last cards all fit. */
export function startOffset(activeIndex: number, count: number, step: number, cardW: number, viewport: number): number {
  const end = Math.max(0, (count - 1) * step + cardW + BENTO_PAD * 2 - viewport);
  return Math.min(end, Math.max(0, activeIndex * step));
}

/** First and last card in view. A card counts once a quarter of it shows. */
export function cardsInView(x: number, viewport: number, cardW: number, step: number, count: number): [number, number] {
  return [
    Math.max(0, Math.ceil((x - BENTO_PAD - cardW * 0.75) / step)),
    Math.min(count - 1, Math.floor((x - BENTO_PAD + viewport - cardW * 0.25) / step)),
  ];
}

export default function LookCarousel({
  count,
  activeIndex,
  renderCard,
}: {
  count: number;
  /** The picked card, brought into view when the row first shows. */
  activeIndex: number;
  renderCard: (index: number, view: LookCardView) => React.ReactNode;
}) {
  const cardW = useLookCardWidth();
  const step = cardW + GAP;
  const { width: windowW } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  const [viewport, setViewport] = useState(0);
  // The row opens ON the picked card, drawn. Scrolled there after its first layout, it
  // showed the first cards for a moment and then jumped.
  const [start] = useState(() => ({ x: startOffset(activeIndex, count, step, cardW, windowW), y: 0 }));
  const [range, setRange] = useState<[number, number]>(() => cardsInView(start.x, windowW, cardW, step, count));
  const [seen, setSeen] = useState<Set<number>>(() => {
    const first = new Set<number>();
    for (let i = range[0]; i <= range[1]; i++) first.add(i);
    return first;
  });
  const opened = useRef(false);
  const events = usePanelScrollEvents();
  const visible = useRef<[number, number]>(range);

  const update = useCallback(
    (x: number, w: number) => {
      if (!w) return;
      const [first, last] = cardsInView(x, w, cardW, step, count);
      if (visible.current[0] === first && visible.current[1] === last) return;
      visible.current = [first, last];
      setRange(visible.current);
      setSeen((prev) => {
        let next: Set<number> | null = null;
        for (let i = first; i <= last; i++) {
          if (!prev.has(i)) (next ??= new Set(prev)).add(i);
        }
        return next ?? prev;
      });
    },
    [cardW, step, count],
  );

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      setViewport(w);
      if (opened.current) return;
      opened.current = true;
      // Now the row's real width is known. Usually the same place it already opened on.
      const x = startOffset(activeIndex, count, step, cardW, w);
      if (Math.abs(x - start.x) > 1) scroller.current?.scrollTo({ x, animated: false });
      update(x, w);
    },
    [activeIndex, count, step, cardW, start, update],
  );

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => update(e.nativeEvent.contentOffset.x, viewport),
    [update, viewport],
  );

  const offsets = useMemo(() => Array.from({ length: count }, (_, i) => i * step), [count, step]);

  return (
    <ScrollView
      ref={scroller}
      {...events}
      horizontal
      contentOffset={start}
      accessibilityRole="radiogroup"
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToOffsets={offsets}
      onLayout={onLayout}
      onScroll={onScroll}
      scrollEventThrottle={32}
      style={{ marginHorizontal: -BENTO_PAD }}
      contentContainerStyle={{ gap: GAP, paddingHorizontal: BENTO_PAD, paddingVertical: 2 }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: cardW }}>
          {renderCard(i, { seen: seen.has(i), inView: i >= range[0] && i <= range[1], width: cardW })}
        </View>
      ))}
    </ScrollView>
  );
}
