import React, { useRef, useState } from 'react';
import * as Updates from 'expo-updates';
import { StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Txt } from '../components/Txt';
import { Focusable } from '../components/Focusable';
import { Grid } from '../components/Grid';
import { useGrid } from '../lib/useGrid';
import { useTvTheme } from '../contexts/ThemeContext';
import { TV_THEMES, type TvTheme } from '../config/themes';
import { colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import { PillRow } from '../components/PillRow';
import { useLanguage, type LanguageChoice } from '../contexts/LanguageContext';
import { LANGUAGES, t } from '../lib/i18n';
import { IS_SAMSUNG_BUILD } from '../lib/storefront';
import type { RootStackParamList } from '../navigation/types';

const COLUMNS = 4;

/**
 * Pick a theme. Same twelve as the site and the phone app.
 *
 * Applied on press, not on focus. Moving the cursor across the grid is not a
 * choice, and repainting the whole TV every time the ring passes a tile would
 * strobe the room.
 */
export function ThemesScreen() {
  const { theme, setTheme } = useTvTheme();
  const { choice, setChoice } = useLanguage();
  const { cellWidth, cellHeight } = useGrid(COLUMNS, 16 / 9);

  return (
    <View style={styles.root}>
      <Grid
        data={TV_THEMES}
        columns={COLUMNS}
        itemWidth={cellWidth}
        itemHeight={cellHeight}
        keyExtractor={(th) => th.key}
        footer={
          <>
            <PrivacyLink />
            {Updates.isEnabled && !IS_SAMSUNG_BUILD && <AppUpdates />}
          </>
        }
        header={
          <View style={styles.header}>
            <Txt variant="title">{t('Themes & language')}</Txt>
            <Txt variant="body" color={colors.mutedForeground}>{t('The same themes as riftn.com and the Riftn app. Saved on this TV only.')}</Txt>
            <Txt variant="rail" style={styles.languageTitle}>{t('Language')}</Txt>
            <PillRow
              inset={false}
              pills={[
                { id: 'auto', label: t('Same as this TV') },
                ...LANGUAGES.map((l) => ({ id: l.code, label: l.name })),
              ]}
              activeId={choice}
              onSelect={(id) => setChoice(id as LanguageChoice)}
            />
            <Txt variant="rail" style={styles.languageTitle}>{t('Theme')}</Txt>
          </View>
        }
        renderItem={(th) => (
          <ThemeTile
            theme={th}
            width={cellWidth}
            height={cellHeight}
            active={th.key === theme.key}
            autoFocus={th.key === theme.key}
            onPress={() => setTheme(th.key)}
          />
        )}
      />
    </View>
  );
}

function ThemeTile({
  theme,
  width,
  height,
  active,
  autoFocus,
  onPress,
}: {
  theme: TvTheme;
  width: number;
  height: number;
  active: boolean;
  autoFocus: boolean;
  onPress: () => void;
}) {
  return (
    <Focusable alignContent onPress={onPress} autoFocus={autoFocus} borderRadius={radius.lg}>
      <View style={[styles.tile, { width, height, backgroundColor: theme.page }]}>
        {theme.backdrop ? (
          <Image source={theme.backdrop} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" />
        ) : (
          <SystemSwatch />
        )}
        <View style={styles.tileShade} />
        {theme.icons && (
          <View style={styles.iconRow}>
            <Image source={theme.icons.home} style={iconStyle} contentFit="contain" />
            <Image source={theme.icons.live} style={iconStyle} contentFit="contain" />
            <Image source={theme.icons.videos} style={iconStyle} contentFit="contain" />
          </View>
        )}
        <View style={styles.label}>
          <View style={[styles.dot, { backgroundColor: theme.accent }]} />
          <Txt variant="card" numberOfLines={1} style={styles.labelText}>
            {theme.name}
          </Txt>
          {active && <Ionicons name="checkmark-circle" size={s(20)} color={theme.accent} />}
        </View>
      </View>
    </Focusable>
  );
}

/** System has no scene: a plain panel with the white focus edge it uses. */
function SystemSwatch() {
  return (
    <View style={styles.systemSwatch}>
      <View style={styles.systemPill} />
      <View style={[styles.systemPill, styles.systemPillShort]} />
    </View>
  );
}

const iconStyle = { width: s(30), height: s(30) } as const;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: OVERSCAN.y,
  },
  header: {
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  languageTitle: {
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  tile: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: s(1),
    borderColor: colors.border,
  },
  tileShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  iconRow: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    flexDirection: 'row',
    gap: spacing.xs,
  },
  label: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  labelText: {
    flex: 1,
  },
  dot: {
    width: s(10),
    height: s(10),
    borderRadius: s(5),
  },
  systemSwatch: {
    ...StyleSheet.absoluteFillObject,
    padding: spacing.md,
    gap: spacing.sm,
  },
  systemPill: {
    height: s(14),
    width: '60%',
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: '#FFFFFF',
  },
  systemPillShort: {
    width: '35%',
    borderColor: colors.border,
  },
  privacy: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
  },
});

function PrivacyLink() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  return (
    <View style={styles.privacy}>
      <Txt variant="rail">{t('Privacy')}</Txt>
      <Focusable alignContent scaleOnFocus={false} onPress={() => navigation.navigate('Privacy')}>
        <View style={styles.privacyRow}>
          <Txt variant="card">{t('Privacy policy')}</Txt>
          <Ionicons name="chevron-forward" size={s(20)} color={colors.neutrals[300]} />
        </View>
      </Focusable>
      <Focusable alignContent scaleOnFocus={false} onPress={() => navigation.navigate('Privacy', { document: 'guidelines' })}>
        <View style={styles.privacyRow}>
          <Txt variant="card">{t('Community guidelines')}</Txt>
          <Ionicons name="chevron-forward" size={s(20)} color={colors.neutrals[300]} />
        </View>
      </Focusable>
    </View>
  );
}

// The native loader checks on launch. Offer a remote action for TVs that
// only suspend their apps. Never restart a programme in progress.
function AppUpdates() {
  const { isUpdatePending, isDownloading, isChecking } = Updates.useUpdates();
  const busy = useRef(false);
  const [state, setState] = useState<'idle' | 'checking' | 'current' | 'error'>('idle');
  const check = async () => {
    if (busy.current || isChecking || isDownloading) return;
    busy.current = true;
    setState('checking');
    try {
      if (isUpdatePending) {
        await Updates.reloadAsync();
        return;
      }
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable || result.isRollBackToEmbedded) {
        await Updates.fetchUpdateAsync();
        setState('idle');
      } else {
        setState('current');
      }
    } catch {
      setState('error');
    } finally {
      busy.current = false;
    }
  };
  const status = isDownloading || isChecking || state === 'checking'
    ? t('Checking for updates…')
    : state === 'error' ? t('Update failed. Try again.')
    : isUpdatePending ? t('Update ready')
    : state === 'current' ? t('Up to date') : '';
  return (
    <View style={{ marginVertical: spacing.lg, gap: spacing.sm }}>
      <Txt variant="rail">{t('App updates')}</Txt>
      <Focusable alignContent scaleOnFocus={false} onPress={check}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md }}>
          <Txt variant="card">{isUpdatePending ? t('Restart to apply') : t('Check for updates')}</Txt>
          <Txt variant="meta" color={colors.neutrals[300]}>{status}</Txt>
        </View>
      </Focusable>
    </View>
  );
}
