import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txt } from '../components/Txt';
import { Focusable } from '../components/Focusable';
import { Loading } from '../components/States';
import { SignInScreen } from './SignInScreen';
import { useAuth } from '../contexts/AuthContext';
import { Avatar } from '../components/Avatar';
import { useRings } from '../services/rings.service';
import env from '../config/env';
import { buttonPad, colors, radius, spacing, OVERSCAN, STAGE_INSET, s } from '../config/theme';
import { t } from '../lib/i18n';
import { TIPS_ENABLED } from '../lib/storefront';

/** Signed out, this is the sign-in flow. Signed in, it is the account panel. */
export function AccountScreen() {
  const { user, isSignedIn, isRestoring, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const ringFor = useRings([user?.address]);

  if (isRestoring) return <Loading label={t('Checking your session')} />;
  if (!isSignedIn) return <SignInScreen />;

  const name = user?.displayName || user?.username || t('Your account');
  const handle = user?.username ? `@${user.username}` : shortAddress(user?.address);
  const host = env.APP_ORIGIN.replace(/^https?:\/\//, '');

  return (
    <View style={styles.root}>
      <View style={styles.identity}>
        <Avatar uri={user?.avatarImageUrl} size={s(72)} ring={ringFor(user?.address)} />
        <View style={styles.identityText}>
          <Txt variant="title">{name}</Txt>
          {!!handle && (
            <Txt variant="body" color={colors.mutedForeground}>
              {handle}
            </Txt>
          )}
        </View>
      </View>

      <View style={styles.notes}>
        <Note
          icon="wallet-outline"
          title={t('Your wallet stays on your phone')}
          body={TIPS_ENABLED
            ? t('Everything you have saved is on the home screen, and your likes carry across from your phone. Small tips go straight from this TV; bigger ones are approved on your phone with a QR code. This TV never holds your wallet key.')
            : t('Everything you have saved is on the home screen, and your likes carry across from your phone. This TV never holds your wallet key.')}
        />
        <Note
          icon="shield-checkmark-outline"
          title={t('Signed in somewhere you would rather not be?')}
          body={t('Open {host} or the Riftn app, go to Settings → Active sessions, and sign this television out remotely. It shows up there as “Riftn TV”.', { host })}
        />
      </View>

      <Focusable
        onPress={async () => {
          setSigningOut(true);
          await signOut();
          setSigningOut(false);
        }}
        autoFocus
        scaleOnFocus={false}
        ring={false}
        borderRadius={radius.button}
      >
        {(focused) => (
          <View style={[styles.signOut, focused && styles.signOutFocused]}>
            <Ionicons
              name="log-out-outline"
              size={s(20)}
              color={focused ? colors.controlFocusedForeground : colors.foreground}
            />
            <Txt variant="card" color={focused ? colors.controlFocusedForeground : colors.foreground}>
              {signingOut ? t('Signing out…') : t('Sign out of this TV')}
            </Txt>
          </View>
        )}
      </Focusable>
    </View>
  );
}

function Note({
  icon,
  title,
  body,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.note}>
      <View style={styles.noteHead}>
        <Ionicons name={icon} size={s(20)} color={colors.foreground} />
        {/* Shrinks and wraps inside the card; a long title ran past its edge. */}
        <Txt variant="card" style={styles.noteTitle}>{title}</Txt>
      </View>
      <Txt variant="meta" color={colors.mutedForeground}>
        {body}
      </Txt>
    </View>
  );
}

/** `0x08c4…3cfb` — enough to recognise, short enough to read across a room. */
function shortAddress(address?: string): string {
  if (!address || address.length < 12) return '';
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // Transparent: BrowseScreen paints the theme behind every section.
    backgroundColor: 'transparent',
    paddingTop: OVERSCAN.y,
    paddingBottom: OVERSCAN.y,
    paddingLeft: STAGE_INSET,
    paddingRight: OVERSCAN.x,
    gap: spacing.xl,
    justifyContent: 'center',
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  identityText: {
    gap: spacing.xs,
  },
  notes: {
    flexDirection: 'row',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  note: {
    flex: 1,
    minWidth: s(280),
    maxWidth: s(400),
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.card,
    gap: spacing.sm,
  },
  noteHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  noteTitle: {
    flex: 1,
    flexShrink: 1,
  },
  signOut: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...buttonPad,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
  },
  signOutFocused: {
    backgroundColor: colors.controlFocused,
    borderColor: colors.borderFocused,
  },
});
