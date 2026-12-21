import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { buildOptions, type OptionsSource } from '../../libs/build-options';

export function OptionsTab({ selected, onSelect }: { selected: boolean; onSelect: () => void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected }} onPress={onSelect}
      style={[styles.control, selected && styles.selected]}>
      <Text style={styles.label}>Options</Text>
    </Pressable>
  );
}

interface Props {
  source: OptionsSource;
  openPrompt: (requestId: string, promptId: string) => void;
  loadMore: (cursor: string) => void;
  loading?: boolean;
  retry?: () => void;
}

export function OptionsPanel({ source, openPrompt, loadMore, loading, retry }: Props) {
  const result = buildOptions(source);
  const next = result?.next;
  return (
    <View style={styles.list}>
      {result?.rows.map(row => (
        <Pressable key={row.requestId} accessibilityRole="button" style={styles.row}
          onPress={() => openPrompt(row.requestId, row.promptId)}>
          <Text style={styles.label}>{row.title}</Text>
          {row.waiting && <Text style={styles.badge}>Waiting for your answer</Text>}
        </Pressable>
      ))}
      {loading ? <Text style={styles.label}>Loading options…</Text>
        : retry ? <Pressable accessibilityRole="button" style={styles.control} onPress={retry}>
            <Text style={styles.label}>Retry options</Text>
          </Pressable>
        : next ? <Pressable accessibilityRole="button" style={styles.control} onPress={() => loadMore(next)}>
            <Text style={styles.label}>Load more</Text>
          </Pressable>
        : result && !result.rows.length ? <Text style={styles.label}>No matching requests waiting for an answer.</Text>
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  control: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', borderRadius: 10 },
  selected: { backgroundColor: 'rgba(255,255,255,0.15)' },
  row: { gap: 8, padding: 16, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)' },
  label: { color: 'white', fontSize: 15 },
  badge: { alignSelf: 'flex-start', color: 'white', backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, fontSize: 12 },
});
