import React, { useContext, type ReactNode } from 'react';
import { View, type ViewProps, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouteBusy } from '../../context/RouteBusyContext';
import SkeletonBlock from '../Feed/SkeletonBlock';
import { OnPaneContext } from '../page/openPage';
import { ScenePane } from '../page/PageKit';

/**
 * rows: a picture with two lines (posts, files; people with `round`).
 * controls: a line and a switch (settings).
 * tiles: two columns of covers with a name under each.
 * grid: square pictures only, in `columns`.
 * figures: one large number over a list of label and amount.
 * article: a title over paragraphs.
 */
export type SkeletonShape = 'rows' | 'controls' | 'tiles' | 'grid' | 'figures' | 'article';

const WIDTHS = ['65%', '52%', '58%', '46%'] as const;

const line = (width: `${number}%`, height: number) => <SkeletonBlock style={{ width, height }} />;

function shapeOf(shape: SkeletonShape, count: number, columns: number, round: boolean): ReactNode {
  const each = (draw: (index: number) => ReactNode, total = count) => Array.from({ length: total }, (_, index) => draw(index));
  if (shape === 'tiles') {
    return each((row) => (
      <View key={row} style={{ flexDirection: 'row', gap: 12 }}>
        {[0, 1].map((column) => (
          <View key={column} style={{ flex: 1, gap: 8 }}>
            <SkeletonBlock style={{ width: '100%', aspectRatio: 1, borderRadius: 12 }} />
            {line('70%', 12)}
            {line('40%', 9)}
          </View>
        ))}
      </View>
    ), Math.ceil(count / 2));
  }
  if (shape === 'grid') {
    return (
      <View style={{ gap: 6 }}>
        {each((row) => (
          <View key={row} style={{ flexDirection: 'row', gap: 6 }}>
            {Array.from({ length: columns }, (_, column) => <SkeletonBlock key={column} style={{ flex: 1, aspectRatio: 1, borderRadius: 8 }} />)}
          </View>
        ), Math.ceil(count / columns))}
      </View>
    );
  }
  if (shape === 'controls') {
    return each((row) => (
      <View key={row} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 28 }}>
        {line(WIDTHS[row % 4], 12)}
        <SkeletonBlock style={{ width: 40, height: 22, borderRadius: 11 }} />
      </View>
    ));
  }
  if (shape === 'figures') {
    return (
      <>
        <View style={{ gap: 10, paddingVertical: 8 }}>
          {line('34%', 10)}
          {line('52%', 30)}
        </View>
        {each((row) => (
          <View key={row} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
            {line(row % 2 ? '32%' : '42%', 12)}
            {line('18%', 12)}
          </View>
        ))}
      </>
    );
  }
  if (shape === 'article') {
    return (
      <>
        <View style={{ gap: 10 }}>
          {line('78%', 20)}
          {line('36%', 10)}
        </View>
        {each((row) => (
          <View key={row} style={{ gap: 8 }}>
            {line('100%', 11)}
            {line('94%', 11)}
            {line(WIDTHS[row % 4], 11)}
          </View>
        ))}
      </>
    );
  }
  return each((row) => (
    <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <SkeletonBlock style={{ width: 40, height: 40, borderRadius: round ? 20 : 8 }} />
      <View style={{ flex: 1, gap: 7 }}>
        {line(WIDTHS[row % 4], 12)}
        {line('38%', 9)}
      </View>
    </View>
  ));
}

/**
 * A page or section on its way in, in the shape of what replaces it. `section`
 * is one part of a page that is already there; with `pane` that part has no
 * surface yet, so over a painted scene the shapes bring their own.
 */
export default function PageContentSkeleton({ style, section = false, pane = false, shape = 'rows', count = 3, columns = 3, round = false }: Pick<ViewProps, 'style'> & {
  section?: boolean;
  pane?: boolean;
  shape?: SkeletonShape;
  count?: number;
  columns?: number;
  /** People: the picture is a circle. */
  round?: boolean;
}) {
  useRouteBusy(!section);
  const { t } = useTranslation();
  const onPane = useContext(OnPaneContext);
  const inside = (section && !pane) || onPane;
  const { paddingHorizontal = 16, ...place }: ViewStyle = Object.assign({}, ...([style] as unknown[]).flat(9));
  const pieces = shapeOf(shape, count, columns, round);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}
      // Page-level rows start at the top like the real ones, even inside a centred holder.
      style={[{ width: '100%', maxWidth: 560 }, inside && { paddingHorizontal, gap: 16 }, !section && { marginBottom: 'auto', paddingTop: 16 }, place]}>
      {/* Over a painted scene the shapes stand on the pane their rows will have. */}
      {inside ? pieces : <ScenePane edge><View style={{ paddingHorizontal, gap: 16 }}>{pieces}</View></ScenePane>}
    </View>
  );
}
