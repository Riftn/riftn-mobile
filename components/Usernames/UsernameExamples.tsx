import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ScenePane } from '../page/PageKit';
import type { useBrowseUsernames } from '../../hooks/useUsernameMarket';

const examples = ['@orbit_x7', '@mint_v4', '@dusk_n8', '@fern_p2', '@luna_z6', '@echo_k3'];

export function UsernameExamples({ query }: { query: ReturnType<typeof useBrowseUsernames> }) {
  const { t } = useTranslation();
  if (!query.isSuccess || query.isPlaceholderData) return null;
  const { total, listings } = query.data;
  if (!Number.isInteger(total) || total < 0 || total >= 5 || listings.length >= 5) return null;

  return (
    <ScenePane edge style={styles.block} openStyle={styles.open}>
      <Text className="text-theme-neutrals-100" style={styles.heading}>
        {t('usernames.examplesHeading', { defaultValue: 'Examples only' })}
      </Text>
      <View style={styles.names}>
        {examples.map(name => (
          <Text key={name} className="text-theme-neutrals-300" style={styles.name}>{name}</Text>
        ))}
      </View>
    </ScenePane>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 16 },
  open: { paddingHorizontal: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,128,128,0.4)' },
  heading: { textAlign: 'center', fontSize: 14, fontWeight: '600' },
  names: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 4, marginTop: 8 },
  name: { maxWidth: '100%', writingDirection: 'ltr', fontSize: 14 },
});
