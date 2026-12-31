/**
 * Quick account switcher in the menu header.
 *
 * A small pill beside your name: the faces of the other accounts saved on this
 * device, your own last, and a chevron. Tapping it lists every saved account
 * so you can jump between them without leaving the menu for Settings.
 *
 * Switching and removal use AuthContext and the saved profile registry.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import Icon from '../ui/Icon';
import Avatar from '../common/Avatar';
import RemoveSavedProfileButton from '../common/RemoveSavedProfileButton';
import MuteAccountAlertsButton from '../common/MuteAccountAlertsButton';
import { useMutedAccounts } from '../../services/push/device-accounts';
import SavedProfileName from '../common/SavedProfileName';
import GlassModal from '../ui/GlassModal';
import { useAuthActions, useUser } from '../../context/AuthContext';
import { getAvatarUrl } from '../../libs/misc';
import { listProfiles, subscribeProfilesChanged, type StoredProfile } from '../../libs/profiles';
import { toastError } from '../../libs/toast';
import type { TeamMembershipRow } from '../../services/team.service';
import { someone } from "../../libs/person-name";

/** Faces shown in the pill besides your own. */
const MAX_OTHERS = 2;
const FACE = 22;

interface MenuAccountSwitcherProps {
  /** Your own avatar and name, as the header above shows them. */
  avatarUrl?: string;
  name?: string;
  activeAddress?: string | null;
  /** The sheet colour behind the pill, so overlapping faces read as separate. */
  ringColor: string;
  square?: boolean;
  line?: boolean;
  /** Close the menu once an account is picked. */
  onPicked: () => void;
}

export default function MenuAccountSwitcher({
  avatarUrl,
  name,
  activeAddress,
  ringColor,
  square,
  line,
  onPicked,
}: MenuAccountSwitcherProps) {
  const { t } = useTranslation();
  const [profiles, setProfiles] = useState<StoredProfile[]>([]);
  const [open, setOpen] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const busy = !!switchingId || removing;
  const { switchToProfile, openAddProfile } = useAuthActions();
  const user = useUser();
  const mutedAccounts = useMutedAccounts();
  // Accounts this person helps run that aren't on this phone yet. Only asked
  // for once the sheet opens, and never from inside a team session.
  const [teams, setTeams] = useState<TeamMembershipRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      listProfiles().then((list) => {
        if (!cancelled) setProfiles(list);
      }).catch(() => undefined);
    };
    sync();
    const unsub = subscribeProfilesChanged(sync);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeAddress]);

  const active = activeAddress?.toLowerCase();
  const inTeam = profiles.some((p) => p.team && p.address.toLowerCase() === active);
  useEffect(() => {
    setTeams([]);
    if (!open || inTeam || !active) return;
    let cancelled = false;
    import('../../services/team.service')
      .then(({ getTeam }) => getTeam())
      .then((overview) => {
        if (!cancelled) setTeams(overview.acting ? [] : overview.teams.filter((m) => m.status === 'active'));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, inTeam, active]);
  const unsavedTeams = teams.filter((m) => !profiles.some((p) => p.team && p.address.toLowerCase() === m.owner.address.toLowerCase()));
  const openTeam = useCallback(async (owner: string) => {
    if (busy) return;
    setSwitchingId(`team-open:${owner}`);
    try {
      const { switchIntoTeam } = await import('../../libs/team-session');
      setOpen(false);
      onPicked();
      await switchIntoTeam(owner, { username: user?.username }, switchToProfile);
    } catch (error) {
      const message = (error as { message?: string })?.message;
      toastError(message && message.length < 200 ? message : t('teamAccess.openFailed'));
    } finally {
      setSwitchingId(null);
    }
  }, [busy, onPicked, switchToProfile, t, user?.username]);
  const others = profiles.filter((p) => p.address.toLowerCase() !== active).slice(0, MAX_OTHERS);

  const close = useCallback(() => setOpen(false), []);
  const switchTo = useCallback(async (id: string) => {
    if (busy) return;
    setSwitchingId(id);
    try {
      setOpen(false);
      onPicked();
      await switchToProfile(id);
    } finally {
      setSwitchingId(null);
    }
  }, [busy, switchToProfile, onPicked]);
  const addProfile = useCallback(() => {
    setOpen(false);
    onPicked();
    openAddProfile();
  }, [onPicked, openAddProfile]);
  const me = profiles.find((p) => p.address.toLowerCase() === active);
  const rows = me ? [me, ...profiles.filter((p) => p !== me)] : profiles;

  const faces: { key: string; uri?: string; name?: string }[] = [
    ...others.map((p) => ({
      key: p.id,
      uri: p.avatarUrl ? getAvatarUrl(p.avatarUrl) : undefined,
      name: p.name || p.username || undefined,
    })),
    { key: 'me', uri: avatarUrl, name },
  ];

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('settings.switchAccount')}
        testID="menu-account-switcher"
        onPress={() => setOpen(true)}
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        style={[styles.pill, others.length === 0 && styles.pillIcon, square && styles.square, line && styles.pillClear]}
      >
        {line && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pillFill]} />}
        {others.length === 0 ? (
          <Icon name="SwitchAccounts" size={18} color="#E4E4E7" />
        ) : (
          <View style={styles.faces}>
            {faces.map((face, index) => (
              <View
                key={face.key}
                style={[
                  styles.face,
                  { borderColor: ringColor, marginLeft: index === 0 ? 0 : -9, zIndex: index },
                  square && styles.faceSquare,
                ]}
              >
                <Avatar uri={face.uri} size={FACE} name={face.name} />
              </View>
            ))}
          </View>
        )}
        <Icon name="ChevronDown" size={15} color="#A1A1AA" />
      </TouchableOpacity>

      <GlassModal visible={open} onClose={close} presentation="bottom" scrollable>
        <View style={styles.sheet}>
          <Text style={styles.title}>{t('settings.switchAccount')}</Text>
          {rows.map((profile) => {
            const isActive = profile === me;
            const label = profile.name || profile.username || undefined;
            const canAlert = !profile.team && (isActive || !!profile.session);
            const alertsOff = canAlert && mutedAccounts.includes(profile.address.toLowerCase());
            return (
              <View key={profile.id} style={styles.accountRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => { if (!isActive) void switchTo(profile.id); }}
                  disabled={isActive || busy}
                  activeOpacity={0.7}
                  style={[styles.row, styles.accountButton]}
                >
                  <Avatar
                    uri={profile.avatarUrl ? getAvatarUrl(profile.avatarUrl) : isActive ? avatarUrl : undefined}
                    size={40}
                    name={label}
                  />
                  <View style={styles.rowText}>
                    <SavedProfileName profile={profile} rows={rows} fontSize={15} style={styles.rowName} />
                    {(profile.username || profile.team || alertsOff || (!profile.session && !isActive)) && (
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {[
                          profile.username && `@${profile.username}`,
                          profile.team && t('teamAccess.switcherTeam'),
                          alertsOff && t('settings.accountAlertsMuted', { defaultValue: 'alerts off' }),
                          !profile.session && !isActive && t('settings.profileSignedOut'),
                        ].filter(Boolean).join(' · ')}
                      </Text>
                    )}
                  </View>
                  {switchingId === profile.id ? (
                    <ActivityIndicator size="small" color="#A1A1AA" />
                  ) : isActive ? (
                    <Icon name="Check" size={18} color="#FFFFFF" />
                  ) : null}
                </TouchableOpacity>
                {!!active && !isActive && (
                  <RemoveSavedProfileButton profile={profile} disabled={busy} onRemovingChange={setRemoving} />
                )}
                {canAlert && rows.length > 1 && <MuteAccountAlertsButton profile={profile} disabled={busy} />}
              </View>
            );
          })}
          {unsavedTeams.map((team) => {
            const label = team.owner.displayName || team.owner.username || undefined;
            return (
              <TouchableOpacity
                key={`team-${team.owner.address}`}
                accessibilityRole="button"
                onPress={() => void openTeam(team.owner.address)}
                disabled={busy}
                activeOpacity={0.7}
                style={styles.row}
                testID={`menu-team-${team.owner.username || team.owner.address}`}
              >
                <Avatar
                  uri={team.owner.avatarImageUrl ? getAvatarUrl(team.owner.avatarImageUrl) : undefined}
                  size={40}
                  name={label}
                />
                <View style={styles.rowText}>
                  <Text style={styles.rowName} numberOfLines={1}>{label || someone()}</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {[team.owner.username && `@${team.owner.username}`, t('teamAccess.switcherTeam')].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {switchingId === `team-open:${team.owner.address}` ? (
                  <ActivityIndicator size="small" color="#A1A1AA" />
                ) : (
                  <Icon name="Users" size={18} color="#A1A1AA" />
                )}
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={addProfile}
            disabled={busy}
            activeOpacity={0.7}
            style={styles.row}
          >
            <View style={[styles.addIcon, { borderRadius: square ? 6 : 20 }]}>
              <Icon name="Plus" size={16} color="#A1A1AA" />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{t('settings.addProfile')}</Text>
            </View>
          </TouchableOpacity>
        </View>
      </GlassModal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingLeft: 6,
    paddingRight: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  // Minimal: the fill sits inside, so the button matches the tabs bar below it.
  pillClear: { backgroundColor: 'transparent', borderWidth: 0 },
  pillFill: { backgroundColor: 'rgba(255, 255, 255, 0.06)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.10)' },
  pillIcon: {
    paddingLeft: 10,
  },
  square: {
    borderRadius: 4,
  },
  faces: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  face: {
    borderWidth: 1.5,
    borderRadius: FACE / 2 + 1.5,
    overflow: 'hidden',
  },
  faceSquare: {
    borderRadius: 5,
  },
  sheet: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 20,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  accountButton: {
    flex: 1,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    color: '#A1A1AA',
    fontSize: 13,
    marginTop: 1,
  },
  addIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
});
