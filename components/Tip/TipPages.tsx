import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { tipKeyColumns } from "../../libs/tipKeyColumns";

export const TIP_ACROSS = 3;
const GAP = 8;

type Props = {
  /** How wide the page is before it has been measured. */
  width: number;
  /** The options, drawn to fill a tile this wide. */
  tiles: (tileWidth: number) => React.ReactElement[];
};

/**
 * Two rows of options that turn a page at a time. A page always holds whole
 * tiles, so nothing is ever cut at the edge; dots under it say there is more.
 * Tiles read left to right: the first row, then the second, then the next page.
 */
export default function TipPages({ width, tiles }: Props) {
  const [pageWidth, setPageWidth] = useState(width);
  const [page, setPage] = useState(0);
  const tileWidth = Math.floor((pageWidth - GAP * (TIP_ACROSS - 1)) / TIP_ACROSS);
  const columns = tipKeyColumns(tiles(tileWidth), TIP_ACROSS);
  const pages: React.ReactElement[][][] = [];
  for (let i = 0; i < columns.length; i += TIP_ACROSS) pages.push(columns.slice(i, i + TIP_ACROSS));
  const step = pageWidth + GAP;

  return (
    <View onLayout={(event) => setPageWidth(event.nativeEvent.layout.width || width)}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.scroller}
        contentContainerStyle={styles.pages}
        snapToInterval={step}
        snapToAlignment="start"
        disableIntervalMomentum
        decelerationRate="fast"
        scrollEventThrottle={32}
        onScroll={(event) => setPage(Math.max(0, Math.min(pages.length - 1, Math.round(event.nativeEvent.contentOffset.x / step))))}
      >
        {pages.map((held, i) => (
          <View key={i} style={[styles.page, { width: pageWidth }]}>
            {held.map((pair, column) => <View key={column} style={[styles.column, { width: tileWidth }]}>{pair}</View>)}
          </View>
        ))}
      </ScrollView>
      {pages.length > 1 ? (
        <View testID="tip-pages" style={styles.dots}>
          {pages.map((_, i) => <View key={i} style={[styles.dot, i === page && styles.dotOn]} />)}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scroller: { flexGrow: 0 },
  pages: { gap: GAP },
  page: { flexDirection: "row", gap: GAP },
  column: { gap: GAP },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 22 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)" },
  dotOn: { width: 16, backgroundColor: "rgba(255,255,255,0.9)" },
});
