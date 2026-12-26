import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useAuthState, useUser } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { barEditor } from '../../libs/barEditor';
import { saveNavOrder, useNavOrder } from '../../libs/navOrder';
import { justDropped, ReorderItem, useReorder } from '../common/Reorder';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';

export default function BarOrderGrid({ onClose }: { onClose: () => void }) {
  // Load the bar only when the Appearance sheet opens.
  const { DEFAULT_BAR_IDS, fixedBarIds, orderedBarEntries } =
    require('../../navigation/FloatingBottomTabBar') as typeof import('../../navigation/FloatingBottomTabBar');
  const { t } = useTranslation();
  const { theme, colors } = useAppTheme();
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;
  const user = useUser();
  const wallet = ((user as any)?.walletAddress || (user as any)?.address || '').toLowerCase() || null;
  const order = useNavOrder('bar');
  const [width, setWidth] = useState(0);
  const [selected, select] = useState('');
  // The parent unmounts this editor in Kids Mode.
  const entries = useMemo(() => orderedBarEntries(order, false, isAuthed), [order, isAuthed, orderedBarEntries]);
  const editor = useMemo(() => {
    const media = theme === 'scroller' || theme === 'immersive';
    return barEditor(entries.map(entry => entry.id), media ? fixedBarIds(theme === 'scroller') : []);
  }, [entries, theme, fixedBarIds]);
  const save = (next: string[] | null) => {
    if (next) saveNavOrder('bar', next, DEFAULT_BAR_IDS, isAuthed ? wallet : null);
  };
  const drag = useReorder({ ids: editor.ids, onCommit: next => save(editor.restore(next)) });
  const byId = new Map(entries.map(entry => [entry.id, entry.tab ?? entry.item]));
  const active = editor.ids.includes(selected) ? selected : editor.ids[0];
  const index = editor.ids.indexOf(active);
  const columns = Math.min(5, Math.max(2, Math.floor(width / 84)));
  const ink = { color: colors.foreground };
  const status = active ? t(byId.get(active)!.labelKey) + ' · ' + (index + 1) + ' / ' + editor.ids.length : '';

  return (
    <GlassModal visible onClose={onClose} presentation="bottom">
      <View style={{ flexShrink: 1, paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text accessibilityRole="header" style={[ink, { flex: 1, fontSize: 17, fontWeight: '600' }]}>
            {t('settings.navBarOrder')}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={{ padding: 14 }}>
            <Text style={ink}>{t('common.done')}</Text>
          </Pressable>
        </View>
        <Text style={ink}>{t('nav.reorderHint')}</Text>
        <Text accessibilityLiveRegion="polite" style={[ink, { textAlign: 'center', marginTop: 8 }]}>{status}</Text>
        <View style={{ flexDirection: 'row' }}>
          {([-1, 1] as const).map(step => {
            const disabled = !!drag.draggingId || index + step < 0 || index + step >= editor.ids.length;
            return (
              <Pressable key={step} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
                onPress={() => { select(active); save(editor.move(active, step)); }}
                style={{ flex: 1, padding: 14, opacity: disabled ? 0.4 : 1 }}>
                <Text style={[ink, { textAlign: 'center' }]}>
                  {step < 0 ? t('editor.film.earlier') : t('editor.film.later')}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Animated.ScrollView ref={drag.scrollRef} scrollEnabled={!drag.draggingId} style={{ flexShrink: 1 }}
          onLayout={event => {
            drag.onViewportLayout(event);
            setWidth(event.nativeEvent.layout.width);
          }}
          contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {drag.order.map(id => {
            const item = byId.get(id);
            if (!item || !editor.ids.includes(id)) return null;
            const label = t(item.labelKey);
            return (
              <ReorderItem key={id} id={id} ctx={drag.ctx} style={{ width: `${100 / columns}%` }}>
                <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: id === active }}
                  onPress={() => { if (!justDropped()) select(id); }}
                  style={{ minHeight: 84, alignItems: 'center', justifyContent: 'center', padding: 4,
                    borderRadius: 12, borderWidth: 1, borderColor: id === active ? colors.foreground : 'transparent' }}>
                  <Icon name={item.icon} size={24} color={colors.foreground} />
                  <Text style={[ink, { textAlign: 'center', fontSize: 12, marginTop: 4 }]}>{label}</Text>
                </Pressable>
              </ReorderItem>
            );
          })}
        </Animated.ScrollView>
      </View>
    </GlassModal>
  );
}
