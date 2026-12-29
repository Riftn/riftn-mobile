import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useTranslation } from 'react-i18next';
import { selectedCalendar, type EventTime } from '../../libs/community-calendar';
import { SceneGlass, ScenePane } from '../page/PageKit';
import { localRange, planEvents, plannerLabels, togglePlan } from '../../libs/event-planner';
import { formatCount } from '../../libs/format-count';
import { sessionLabels } from '../../libs/community-sessions';
import { toastError, toastSuccess } from '../../libs/toast';
import { Tick } from "../ui/TickRow";

export function EventPlanner({ events }: { events: readonly EventTime[] }) {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [titles, setTitles] = useState(false);
  const [limit, setLimit] = useState(8);
  const labels = plannerLabels(language);
  const { eligible, count, conflicts } = useMemo(() => planEvents(events, selected), [events, selected]);
  const clear = () => { setSelected(new Set()); setTitles(false); setLimit(8); };
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  if (!eligible.length) return null;
  const download = async () => {
    if (pending.current) return;
    const data = selectedCalendar(eligible, selected, titles);
    const copy = sessionLabels(language);
    if (!data) { clear(); toastError(copy.failed); return; }
    pending.current = true;
    setSaving(true);
    try {
      const name = 'riftn-calendar-' + Date.now() + '.ics';
      if (Platform.OS === 'android') {
        const saf = FileSystem.StorageAccessFramework;
        const folder = await saf.requestDirectoryPermissionsAsync();
        if (!folder.granted) return;
        const uri = await saf.createFileAsync(folder.directoryUri, name, 'text/calendar');
        await FileSystem.writeAsStringAsync(uri, data);
        toastSuccess(copy.saved);
      } else if (FileSystem.cacheDirectory) {
        const url = FileSystem.cacheDirectory + name;
        try {
          await FileSystem.writeAsStringAsync(url, data);
          await Share.share({ url, title: labels.save });
        } finally {
          await FileSystem.deleteAsync(url, { idempotent: true }).catch(() => undefined);
        }
      } else toastError(copy.failed);
    } catch { toastError(copy.failed); }
    finally { pending.current = false; setSaving(false); }
  };
  return (
    <View style={styles.wrap}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} style={styles.button}>
        <SceneGlass radius={10} />
        <Text style={styles.title}>{open ? labels.close : labels.title}</Text>
      </Pressable>
      {open && <ScenePane style={styles.list}>
        <Text style={styles.hint}>{labels.hint} {labels.duration}</Text>
        {eligible.slice(0, limit).map(event => {
          const checked = selected.has(event.event_number);
          return (
            <Pressable key={event.event_number} accessibilityRole="checkbox" accessibilityState={{ checked }}
              style={[styles.row, checked && styles.selected]}
              onPress={() => setSelected(prev => togglePlan(prev, event.event_number))}>
              <Tick checked={checked} />
              <View style={styles.content}>
                <Text style={styles.title}>{event.title}</Text>
                <Text style={styles.hint}>{localRange(event, language)}</Text>
                {conflicts.has(event.event_number) && <Text style={styles.warning}>{labels.overlap}</Text>}
              </View>
            </Pressable>
          );
        })}
        {eligible.length > limit && (
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => setLimit(n => n + 8)}>
            <Text style={styles.title}>{labels.more}</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: titles }} style={styles.row} onPress={() => setTitles(!titles)}>
          <Tick checked={titles} />
          <Text style={styles.title}>{labels.titles}</Text>
        </Pressable>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={!count || saving} accessibilityState={{ disabled: !count || saving }}
            style={[styles.button, (!count || saving) && styles.dim]} onPress={download}>
            <Text style={styles.title}>{labels.save} · {formatCount(count)}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.button} onPress={clear}>
            <Text style={styles.title}>{labels.clear}</Text>
          </Pressable>
        </View>
      </ScenePane>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginBottom: 12, gap: 8 },
  list: { gap: 8 },
  content: { flex: 1, gap: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
    justifyContent: 'center', minHeight: 44, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, padding: 8, gap: 10, borderRadius: 8 },
  title: { color: '#f4f4f5', fontSize: 14, fontWeight: '500', flexShrink: 1 },
  hint: { color: '#d4d4d8', fontSize: 12 },
  warning: { color: '#fcd34d', fontSize: 12 },
  selected: { backgroundColor: 'rgba(255,255,255,0.09)' },
  dim: { opacity: 0.5 },
});
