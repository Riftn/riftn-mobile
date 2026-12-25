import React, { type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouteBusy } from '../../context/RouteBusyContext';
import SkeletonBlock from '../Feed/SkeletonBlock';

/**
 * rows: a picture with two lines (people, posts, files).
 * controls: a line and a switch (settings).
 * tiles: two columns of covers with a name under each.
 * figures: one large number over a list of label and amount.
 * article: a title over paragraphs.
 */
export type SkeletonShape = 'rows' | 'controls' | 'tiles' | 'figures' | 'article';

const WIDTHS = ['65%', '52%', '58%', '46%'] as const;

const line = (width: `${number}%`, height: number) => <SkeletonBlock style={{ width, height }} />;

function shapeOf(shape: SkeletonShape, count: number): ReactNode {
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
      <SkeletonBlock style={{ width: 40, height: 40, borderRadius: 8 }} />
      <View style={{ flex: 1, gap: 7 }}>
        {line(WIDTHS[row % 4], 12)}
        {line('38%', 9)}
      </View>
    </View>
  ));
}

/** A page or section on its way in, in the shape of what replaces it. */
export default function PageContentSkeleton({ style, section = false, shape = 'rows', count = 3 }: Pick<ViewProps, 'style'> & {
  section?: boolean;
  shape?: SkeletonShape;
  count?: number;
}) {
  useRouteBusy(!section);
  const { t } = useTranslation();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}
      // Page-level rows start at the top like the real ones, even inside a centred holder.
      style={[{ width: '100%', maxWidth: 560, paddingHorizontal: 16, gap: 16 }, !section && { marginBottom: 'auto', paddingTop: 16 }, style]}>
      {shapeOf(shape, count)}
    </View>
  );
}
