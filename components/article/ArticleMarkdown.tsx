import React, { useCallback, useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ArticleLook } from '../../libs/article';
import { articleBlocks } from '../../libs/article-blocks';
import MarkdownText from '../ui/MarkdownText';
import ArticleFigure from './ArticleFigure';

export default function ArticleMarkdown({ content, look, size }: {
  content: string; look: ArticleLook; size: number;
}) {
  const sections = useMemo(() => articleBlocks(content), [content]);
  const renderImage = useCallback((src: string, caption: string, key: string) => (
    <ArticleFigure key={key} src={src} caption={caption} look={look} />
  ), [look]);
  const text = { fontSize: size, lineHeight: Math.round(size * 1.65), fontFamily: look.font };
  return (
    <>
      {sections.map(section => {
        if (section.kind === 'text') {
          return <MarkdownText key={section.start} content={section.body} color={look.ink2}
            accent={look.accent} renderImage={renderImage} style={text} />;
        }
        return (
          <View key={section.start} style={[styles.frame, { borderColor: look.line, borderRadius: look.radius }]}>
            <ScrollView horizontal nestedScrollEnabled>
              {section.kind === 'code' ? (
                <Text selectable style={[styles.code, { color: look.ink, fontSize: size - 1, lineHeight: text.lineHeight }]}>
                  {section.body}
                </Text>
              ) : (
                <View>
                  {section.rows.map((row, r) => (
                    <View key={r} style={[styles.row, r ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: look.line }
                      : { backgroundColor: look.wash }]}>
                      {row.map((cell, i) => (
                        <Text key={i} selectable accessibilityRole={r === 0 ? 'header' : undefined}
                          style={[text, styles.cell, { width: size * 10, textAlign: section.align[i],
                            color: r ? look.ink2 : look.ink, fontWeight: r ? '400' : '700' }]}>
                          {cell}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  frame: { maxWidth: '100%', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, marginVertical: 8 },
  row: { flexDirection: 'row' },
  cell: { paddingVertical: 8, paddingHorizontal: 10 },
  code: { padding: 12, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
});
