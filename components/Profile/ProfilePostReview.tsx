import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReviewContext } from '../../libs/profilePostReview';
import { usePostReview } from './usePostReview';

export function ProfilePostReview({ context }: { context: ReviewContext }) {
  if (!context.viewer || context.viewer.toLowerCase() !== context.profile.toLowerCase()) return null;
  return <ReviewSession key={context.viewer.toLowerCase()} context={context} />;
}

function ReviewSession({ context }: { context: ReviewContext }) {
  const { active, reviewing, ids, rows, toggle, start, cancel, back, review } = usePostReview(context);
  if (!active && !rows.length) return null;
  return (
    <View style={s.launch}>
      <Pressable accessibilityRole="button" onPress={start} style={s.button}>
        <Text style={s.label}>Select posts</Text>
      </Pressable>
      {active && (
        <Modal transparent animationType="fade" onRequestClose={reviewing ? back : cancel}>
          <View style={s.shade}>
            <View style={s.panel} accessibilityViewIsModal>
              <View style={s.bar}>
                <Text accessibilityRole="header" style={s.heading}>{reviewing ? 'Review posts' : 'Select posts'}</Text>
                <Pressable accessibilityRole="button" onPress={cancel} style={s.button}>
                  <Text style={s.label}>Cancel</Text>
                </Pressable>
              </View>
              <Text style={s.hint}>{reviewing ? 'In selection order. No posts will be deleted.' : 'Choose from your loaded posts. Select again to deselect.'}</Text>
              <ScrollView key={String(reviewing)} style={s.list}>
                {!rows.length && <Text style={s.hint}>No posts available</Text>}
                {rows.map(({ id, title, kind }, index) => {
                  const checked = ids.has(id);
                  const label = title.trim() || 'Untitled post';
                  return (
                    <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked }}
                      accessibilityLabel={`${label}, ${kind}, post ${id}`}
                      accessibilityHint={checked ? 'Deselect post' : 'Select post'}
                      style={[s.row, checked && s.selected]} onPress={() => toggle(id)}>
                      <Text style={[s.check, checked && s.mark]}>{reviewing ? index + 1 : checked ? '✓' : ''}</Text>
                      <View style={s.copy}>
                        <Text numberOfLines={2} style={s.label}>{label}</Text>
                        <Text style={s.meta}>{kind} · #{id}</Text>
                      </View>
                      {reviewing && <Text style={s.remove}>Deselect</Text>}
                    </Pressable>
                  );
                })}
              </ScrollView>
              <View style={[s.bar, s.footer]}>
                <Text accessibilityLiveRegion="polite" style={s.count}>{ids.size} selected</Text>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ids.size }}
                  disabled={!ids.size} onPress={reviewing ? back : review} style={[s.button, s.primary, !ids.size && s.disabled]}>
                  <Text style={[s.label, s.dark]}>{reviewing ? 'Back to selection' : 'Review'}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  launch: { alignItems: 'flex-end', paddingVertical: 4, paddingHorizontal: 12 },
  button: { minHeight: 44, paddingHorizontal: 15, backgroundColor: '#28282d', borderRadius: 24, justifyContent: 'center', flexShrink: 1 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#fafafa' },
  shade: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,.68)' },
  panel: { backgroundColor: '#141416', width: '94%', maxWidth: 540, maxHeight: '86%', borderRadius: 24, borderWidth: 1, borderColor: '#39393e', padding: 18, gap: 12 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { color: '#fafafa', fontSize: 22, fontWeight: '700', flexShrink: 1 },
  hint: { color: '#bfbfc7', fontSize: 14, lineHeight: 21 },
  list: { flexShrink: 1 },
  row: { paddingVertical: 13, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6, backgroundColor: '#202023', borderRadius: 14 },
  selected: { backgroundColor: '#302c40' },
  check: { minWidth: 24, minHeight: 24, borderRadius: 12, borderWidth: 1, borderColor: '#888891', textAlign: 'center', lineHeight: 22, fontWeight: '600' },
  mark: { backgroundColor: '#d3c6ff', color: '#191426', borderColor: '#d3c6ff' },
  copy: { flex: 1, minWidth: 0 },
  meta: { color: '#bfbfc7', fontSize: 12, marginTop: 4, textTransform: 'capitalize' },
  remove: { color: '#d3c6ff', fontSize: 13, fontWeight: '600', flexShrink: 1 },
  footer: { paddingTop: 14, borderTopColor: '#38383c', borderTopWidth: 1 },
  count: { color: '#fafafa', fontSize: 14, flexShrink: 1 },
  primary: { backgroundColor: '#f5f5f7' },
  disabled: { opacity: 0.45 },
  dark: { color: '#161618' },
});
