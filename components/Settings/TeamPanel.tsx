/**
 * Settings → Team. Mirrors web's TeamSettings.
 *
 * Owner side: invite people by username, pick what each can do with one switch
 * per kind of action, remove them, approve their drafts and see what they did.
 * Member side: accept invites and open the accounts you help run.
 * Inside a team session: what you may do here, drafts, and the way back.
 *
 * The server enforces every switch; this screen only edits and explains them.
 */
import PageContentSkeleton from '../common/PageContentSkeleton';
import LoadErrorState from '../ui/LoadErrorState';
import { searchAccounts } from '../../services/search.service';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, TextInput, TouchableOpacity, Pressable, ActivityIndicator } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Icon from '../ui/Icon';
import CustomSwitch from '../ui/CustomSwitch';
import SwitchLine from '../ui/SwitchLine';
import PersonAvatar from '../common/PersonAvatar';
import { SettingsAnchor, SettingsScrollView } from './SettingsAnchor';
import { SettingsSection, Divider } from './SettingsPrimitives';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuthActions, useUser } from '../../context/AuthContext';
import { getAvatarUrl } from '../../libs/misc';
import { toastError, toastSuccess } from '../../libs/toast';
import {
  TEAM_PERMS,
  createTeamDraft,
  declineTeamDraft,
  getTeam,
  getTeamActivity,
  getTeamDrafts,
  inviteTeamMember,
  leaveTeam,
  publishTeamDraft,
  removeTeamMember,
  respondTeamInvite,
  updateTeamMember,
  withdrawTeamDraft,
  type TeamMemberRow,
  type TeamOverview,
  type TeamPerm,
  type TeamPerms,
  type TeamPerson,
  type TeamRole,
} from '../../services/team.service';
import { personName } from "../../libs/person-name";
import { appLocale } from "../../libs/date.util";

export const TEAM_QUERY_KEY = ['team-overview'] as const;
const DRAFTS_KEY = ['team-drafts'] as const;
const ROLES: TeamRole[] = ['admin', 'editor', 'contributor', 'custom'];

type T = ReturnType<typeof useTranslation>['t'];

export function teamPermCopy(t: T, perm: TeamPerm): { title: string; help: string } {
  const copy: Record<TeamPerm, [string, string]> = {
    post: ['Post', 'Posts, Moments, notes and reposts'],
    drafts: ['Write drafts', 'Write posts for you to approve'],
    approve: ['Approve drafts', 'Post drafts other members wrote'],
    edit: ['Edit posts', 'Change posts already up'],
    delete: ['Delete posts', 'Take posts and Moments down'],
    engage: ['Reply and react', 'Comments, likes, votes and follows'],
    dms: ['Messages', 'Read and reply to your DMs'],
    live: ['Go live', 'Start lives and run your live room'],
    profile: ['Edit profile', 'Name, photo, bio, blocks and mutes'],
    money: ['Tips and payments', 'Send tips, buy and pay from your account'],
  };
  const [title, help] = copy[perm];
  return { title: t(`teamAccess.perm.${perm}`, title), help: t(`teamAccess.permHelp.${perm}`, help) };
}

function roleCopy(t: T, role: TeamRole): { title: string; help: string } {
  const copy: Record<TeamRole, [string, string]> = {
    admin: ['Admin', 'Everything except money'],
    editor: ['Editor', 'Posts, edits and replies'],
    contributor: ['Contributor', 'Drafts and replies'],
    custom: ['Custom', 'Your own mix of switches'],
  };
  const [title, help] = copy[role];
  return { title: t(`teamAccess.role.${role}`, title), help: t(`teamAccess.roleHelp.${role}`, help) };
}

function errorText(error: unknown, fallback: string): string {
  const message = (error as { message?: string })?.message;
  return message && message.length < 200 ? message : fallback;
}

const handle = (person: TeamPerson) => personName({ username: person.username });

/** `open`: a tap opens their profile. Off where the row's own tap does something. */
function Face({ person, size = 40, open }: { person: TeamPerson; size?: number; open?: boolean }) {
  return (
    <PersonAvatar
      person={open ? person : null}
      uri={person.avatarImageUrl ? getAvatarUrl(person.avatarImageUrl) : undefined}
      size={size}
      name={person.displayName || person.username || person.address}
    />
  );
}

function PersonLine({ person, extra }: { person: TeamPerson; extra?: string }) {
  return (
    <View className="flex-1 min-w-0">
      <Text className="text-white text-sm font-medium" numberOfLines={1}>
        {personName(person)}
      </Text>
      <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>
        {[person.username && `@${person.username}`, extra].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );
}

/** A small pill button; `primary` is the white one. Fill sits on the inner View. */
function Pill({
  label,
  onPress,
  primary,
  danger,
  disabled,
  loading,
  testID,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
}) {
  // The light tone pass flips a white fill but not dark text on it, so the
  // primary colours are picked here (hsla is left alone by that pass).
  const { isLight } = useAppTheme();
  const fill = primary ? (isLight ? 'hsla(240,6%,10%,1)' : 'hsla(0,0%,100%,1)') : undefined;
  const ink = primary ? (isLight ? 'hsla(0,0%,100%,1)' : 'hsla(240,6%,4%,1)') : undefined;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.7}
      testID={testID}
    >
      <View
        className={`h-9 px-3.5 rounded-[10px] items-center justify-center ${primary ? '' : 'bg-theme-neutrals-700/60'} ${disabled ? 'opacity-40' : ''}`}
        style={fill ? { backgroundColor: fill } : undefined}
      >
        {loading ? (
          <ActivityIndicator size="small" color={ink ?? '#FFFFFF'} />
        ) : (
          <Text
            className={`text-sm font-semibold ${primary ? '' : danger ? 'text-red-300' : 'text-white'}`}
            style={ink ? { color: ink } : undefined}
          >
            {label}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
}

function PermSwitches({
  perms,
  disabled,
  onChange,
  only,
}: {
  perms: TeamPerms;
  disabled?: boolean;
  onChange: (perm: TeamPerm, value: boolean) => void;
  only?: TeamPerm[];
}) {
  const { t } = useTranslation();
  const list = only ?? [...TEAM_PERMS];
  return (
    <View>
      {list.map((perm, i) => {
        const { title, help } = teamPermCopy(t, perm);
        return (
          <React.Fragment key={perm}>
            {i > 0 && <View className="h-px bg-white/[0.06]" />}
            <TouchableOpacity
              onPress={() => onChange(perm, !perms[perm])}
              disabled={disabled}
              activeOpacity={0.7}
              accessible={false}
              testID={`team-perm-${perm}`}
            >
              <SwitchLine className="flex-row items-center py-2.5">
                <View className="flex-1 min-w-0 mr-3">
                  <Text className="text-white text-sm font-medium">{title}</Text>
                  <Text className="text-theme-neutrals-400 text-[13px] leading-[18px]">
                    {perm === 'money'
                      ? t('teamAccess.moneyWarn', 'Lets them send tips, buy and pay from your account. Off unless you turn it on.')
                      : help}
                  </Text>
                </View>
                <CustomSwitch
                  value={perms[perm] === true}
                  onValueChange={(value: boolean) => onChange(perm, value)}
                  disabled={disabled}
                  accessibilityLabel={title}
                />
              </SwitchLine>
            </TouchableOpacity>
          </React.Fragment>
        );
      })}
    </View>
  );
}

function RolePicker({ value, onChange, disabled }: { value: TeamRole; onChange: (role: TeamRole) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap -mx-1" accessibilityRole="radiogroup">
      {ROLES.map((role) => {
        const { title, help } = roleCopy(t, role);
        const selected = value === role;
        return (
          <View key={role} className="w-1/2 p-1">
            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
              onPress={() => onChange(role)}
              disabled={disabled}
              activeOpacity={0.7}
              testID={`team-role-${role}`}
            >
              <View
                className={`rounded-xl border px-3 py-2 min-h-[58px] ${selected ? 'border-white/70 bg-white/[0.16]' : 'border-theme-neutrals-700 bg-theme-neutrals-800'} ${disabled ? 'opacity-50' : ''}`}
              >
                <Text className="text-white text-sm font-semibold pr-5">{title}</Text>
                <Text className="text-theme-neutrals-400 text-[12px] leading-4">{help}</Text>
                {selected && (
                  <View className="absolute right-2.5 top-2.5">
                    <Icon name="Check" size={14} color="#FFFFFF" />
                  </View>
                )}
              </View>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

function MemberCard({ member, onSaved }: { member: TeamMemberRow; onSaved: (next: TeamOverview) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const save = async (input: { role?: TeamRole; perms?: Partial<TeamPerms> }) => {
    setBusy(true);
    try {
      onSaved(await updateTeamMember(member.address, input));
    } catch (error) {
      toastError(errorText(error, t('teamAccess.saveFailed', "Couldn't save that. Try again.")));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      onSaved(await removeTeamMember(member.address));
      toastSuccess(t('teamAccess.removed', 'Removed. Their access ended right away.'));
    } catch (error) {
      toastError(errorText(error, t('teamAccess.saveFailed', "Couldn't save that. Try again.")));
      setBusy(false);
    }
  };

  const onCount = TEAM_PERMS.filter((p) => member.perms[p]).length;
  const status = member.status === 'invited' ? t('teamAccess.invitedStatus', 'Invite sent') : roleCopy(t, member.role).title;

  return (
    <View className="border-b border-white/[0.06]" testID={`team-member-${member.username || member.address}`}>
      <TouchableOpacity onPress={() => setOpen((v) => !v)} activeOpacity={0.7} accessibilityState={{ expanded: open }}>
        <View className="flex-row items-center py-3">
          <Face person={member} />
          <View className="w-3" />
          <PersonLine person={member} extra={status} />
          <Text className="text-theme-neutrals-400 text-[13px] ml-2">
            {t('teamAccess.switchesOn', '{{count}} of {{total}} on', { count: onCount, total: TEAM_PERMS.length })}
          </Text>
          <View className="ml-1.5" style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
            <Icon name="ChevronRight" size={16} color="#A1A1AA" />
          </View>
        </View>
      </TouchableOpacity>
      {open && (
        <View className="pb-3">
          <RolePicker
            value={member.role}
            disabled={busy}
            onChange={(role) => void save(role === 'custom' ? { role, perms: member.perms } : { role, perms: { money: member.perms.money } })}
          />
          <View className="mt-2">
            <PermSwitches
              perms={member.perms}
              disabled={busy}
              onChange={(perm, value) => void save({ role: 'custom', perms: { ...member.perms, [perm]: value } })}
            />
          </View>
          {member.role !== 'custom' && (
            <Text className="text-theme-neutrals-500 text-[12px] mt-1">
              {t('teamAccess.presetNote', 'Changing a switch makes this a custom role.')}
            </Text>
          )}
          <View className="flex-row justify-end mt-3">
            {confirmRemove ? (
              <>
                <Pill label={t('common.cancel', 'Cancel')} onPress={() => setConfirmRemove(false)} disabled={busy} />
                <View className="w-2" />
                <Pill label={t('teamAccess.removeConfirm', 'Remove now')} onPress={() => void remove()} danger loading={busy} />
              </>
            ) : (
              <Pill
                label={member.status === 'invited' ? t('teamAccess.cancelInvite', 'Cancel invite') : t('teamAccess.remove', 'Remove from team')}
                onPress={() => setConfirmRemove(true)}
                danger
                disabled={busy}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function InviteForm({ overview, onSaved }: { overview: TeamOverview; onSaved: (next: TeamOverview) => void }) {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<TeamRole>('editor');
  const [perms, setPerms] = useState<TeamPerms>(() => ({ ...overview.presets.editor }));
  const [saving, setSaving] = useState(false);
  const full = overview.members.length >= overview.maxMembers;

  const owner = useUser();
  const ownerAddress = (owner?.address || owner?.walletAddress)?.toLowerCase();
  const [picked, setPicked] = useState(false);
  const term = username.trim().replace(/^@/, '');
  const debounced = useDebouncedValue(term, 250);
  const searching = !picked && !saving && !full && term.length >= 2 && term === debounced;
  const matches = useQuery({
    queryKey: ['team-invite-people', debounced],
    enabled: searching,
    staleTime: 30_000,
    queryFn: async () => {
      const users = (await searchAccounts(debounced, { limit: 6 })).items;
      return users.flatMap(user => {
        const address = user.address;
        if (!user.username || !address) return [];
        return [{ address, username: user.username, displayName: user.displayName ?? null, avatarImageUrl: user.avatarImageUrl ?? null }];
      });
    },
  });
  const suggestions = searching ? (matches.data ?? []).filter(person =>
    person.address.toLowerCase() !== ownerAddress &&
    !overview.members.some(member => member.address.toLowerCase() === person.address.toLowerCase())
  ) : [];
  const editUsername = (value: string) => {
    setPicked(false);
    setUsername(value);
  };

  const pickRole = (next: TeamRole) => {
    setRole(next);
    if (next !== 'custom') setPerms({ ...overview.presets[next], money: perms.money });
  };

  const send = async () => {
    const name = username.trim().replace(/^@/, '');
    if (!name || saving || full) return;
    setSaving(true);
    try {
      onSaved(await inviteTeamMember({ username: name, role, perms }));
      setUsername('');
      toastSuccess(t('teamAccess.invited', 'Invite sent to @{{name}}', { name }));
    } catch (error) {
      toastError(errorText(error, t('teamAccess.inviteFailed', "Couldn't send that invite. Try again.")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View testID="team-invite">
      <View className="flex-row items-center mb-3">
        <TextInput
          value={username}
          onChangeText={editUsername}
          placeholder={t('teamAccess.invitePlaceholder', 'Their username')}
          placeholderTextColor="#71717a"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!full && !saving}
          onSubmitEditing={() => void send()}
          returnKeyType="send"
          accessibilityLabel={t('teamAccess.invitePlaceholder', 'Their username')}
          className={`flex-1 mr-2 px-3 py-2.5 rounded-[12px] border border-white/10 bg-white/5 text-white text-sm ${full ? 'opacity-40' : ''}`}
        />
        <Pill label={t('teamAccess.invite', 'Invite')} onPress={() => void send()} primary loading={saving} disabled={!username.trim() || full} />
      </View>
      {suggestions.map(person => (
        <TouchableOpacity key={person.address} accessibilityRole="button"
          className="flex-row items-center gap-2 py-1.5" onPress={() => { setUsername(person.username); setPicked(true); }}>
          <Face person={person} size={32} />
          <PersonLine person={person} />
        </TouchableOpacity>
      ))}
      <RolePicker value={role} onChange={pickRole} disabled={saving} />
      <View className="mt-2">
        <PermSwitches
          perms={perms}
          disabled={saving}
          only={role === 'custom' ? undefined : ['money']}
          onChange={(perm, value) => setPerms((prev) => ({ ...prev, [perm]: value }))}
        />
      </View>
      {full && (
        <Text className="text-theme-neutrals-400 text-[13px] mt-1">
          {t('teamAccess.full', 'Your team is full ({{count}} people).', { count: overview.maxMembers })}
        </Text>
      )}
    </View>
  );
}

function DraftsSection({ canApprove, canWrite }: { canApprove: boolean; canWrite: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const drafts = useQuery({ queryKey: DRAFTS_KEY, queryFn: () => getTeamDrafts('pending'), staleTime: 15_000 });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, action: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await action();
      toastSuccess(done);
      void queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
      void queryClient.invalidateQueries({ queryKey: TEAM_QUERY_KEY });
    } catch (error) {
      toastError(errorText(error, t('teamAccess.saveFailed', "Couldn't save that. Try again.")));
    } finally {
      setBusy(null);
    }
  };

  if (!canApprove && !canWrite) return null;
  const items = drafts.data?.items ?? [];
  // Someone who only approves has nothing to do here until a draft comes in.
  if (!canWrite && items.length === 0 && !drafts.isLoadingError) return null;

  return (
    <SettingsSection label={canWrite ? t('settings.drafts') : t('teamAccess.draftsHeading', 'Drafts waiting')} icon="FileText" anchor="team-drafts">
      <View className="px-4 py-3">
        {canWrite && (
          <View className="mb-3">
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('teamAccess.draftPlaceholder', 'Write a post for the owner to approve')}
              placeholderTextColor="#71717a"
              multiline
              maxLength={5000}
              textAlignVertical="top"
              className="min-h-[88px] px-3 py-2.5 rounded-[12px] border border-white/10 bg-white/5 text-white text-sm"
            />
            <View className="flex-row justify-end mt-2">
              <Pill
                label={t('teamAccess.sendDraft', 'Send for approval')}
                primary
                disabled={!text.trim()}
                loading={busy === 'new'}
                onPress={() => void run('new', async () => { await createTeamDraft(text.trim()); setText(''); }, t('teamAccess.draftSent', 'Sent for approval'))}
              />
            </View>
          </View>
        )}
        {drafts.isLoadingError ? <LoadErrorState compact onRetry={() => void drafts.refetch()} /> : null}
        {items.map((draft) => (
          <View key={draft.id} className="border-b border-white/[0.06] py-3">
            <View className="flex-row items-center mb-2">
              <Face person={draft.author} size={24} open />
              <Text className="text-theme-neutrals-400 text-[13px] ml-2" numberOfLines={1}>
                {t('teamAccess.draftBy', 'by @{{name}}', { name: handle(draft.author) })}
              </Text>
            </View>
            <Text className="text-white text-sm">{draft.text}</Text>
            <View className="flex-row justify-end mt-3">
              {drafts.data?.canApprove ? (
                <>
                  <Pill
                    label={t('teamAccess.decline', 'Decline')}
                    disabled={!!busy}
                    onPress={() => void run(draft.id, () => declineTeamDraft(draft.id), t('teamAccess.draftDeclined', 'Draft turned down'))}
                  />
                  <View className="w-2" />
                  <Pill
                    label={t('teamAccess.approvePost', 'Approve and post')}
                    primary
                    disabled={!!busy && busy !== draft.id}
                    loading={busy === draft.id}
                    onPress={() => void run(draft.id, () => publishTeamDraft(draft.id), t('teamAccess.draftPosted', 'Posted'))}
                  />
                </>
              ) : (
                <Pill
                  label={t('teamAccess.withdraw', 'Take back')}
                  disabled={!!busy}
                  onPress={() => void run(draft.id, () => withdrawTeamDraft(draft.id), t('teamAccess.draftWithdrawn', 'Draft taken back'))}
                />
              )}
            </View>
          </View>
        ))}
      </View>
    </SettingsSection>
  );
}

const ACTIVITY_DATE = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } as const;

function ActivitySection() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const activity = useQuery({ queryKey: ['team-activity'], queryFn: getTeamActivity, enabled: open, staleTime: 30_000 });
  const items = activity.data?.items ?? [];
  // toLocaleString with options builds a date formatter per call, which is
  // slow on Hermes and ran once per row. One per loaded list, with the same
  // options; toLocaleString stays as the fallback.
  const loaded = activity.data;
  const formatAt = useMemo(() => {
    let format: Intl.DateTimeFormat | null = null;
    if (loaded) {
      try { format = new Intl.DateTimeFormat(appLocale(), ACTIVITY_DATE as any); } catch { /* fall back below */ }
    }
    return (at: string | number | Date) => {
      const date = new Date(at);
      return format && !Number.isNaN(date.getTime())
        ? format.format(date)
        : date.toLocaleString(appLocale(), ACTIVITY_DATE as any);
    };
  }, [loaded]);
  return (
    <SettingsSection label={t('teamAccess.activityHeading', 'What your team did')} icon="Activity" anchor="team-activity">
      <TouchableOpacity onPress={() => setOpen((v) => !v)} activeOpacity={0.7} accessibilityState={{ expanded: open }}>
        <View className="flex-row items-center px-4 py-3">
          <Text className="flex-1 text-white text-sm">{t('teamAccess.activityHeading', 'What your team did')}</Text>
          <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
            <Icon name="ChevronRight" size={16} color="#A1A1AA" />
          </View>
        </View>
      </TouchableOpacity>
      {open && (
        <View className="px-4 pb-3">
          {activity.isLoading ? (
            <PageContentSkeleton section count={3} style={{ paddingHorizontal: 0, paddingVertical: 0 }} />
          ) : activity.isLoadingError ? (
            <LoadErrorState compact onRetry={() => void activity.refetch()} />
          ) : items.length === 0 ? (
            <Text className="text-theme-neutrals-400 text-[13px]">{t('teamAccess.noActivity', 'Nothing yet.')}</Text>
          ) : (
            items.map((item, i) => (
              <View key={i} className="flex-row items-center py-2">
                <Face person={item.actor} size={28} open />
                <Text className="flex-1 text-theme-neutrals-300 text-[13px] mx-3" numberOfLines={1}>
                  <Text className="text-white font-medium">@{handle(item.actor)}</Text>
                  {' · '}
                  {teamPermCopy(t, item.perm).title}
                </Text>
                <Text className="text-theme-neutrals-500 text-[12px]">
                  {formatAt(item.at)}
                </Text>
              </View>
            ))
          )}
        </View>
      )}
    </SettingsSection>
  );
}

/** Inside a team session: what you may do on this account, and the way back. */
function ActingView({ overview }: { overview: TeamOverview }) {
  const { t } = useTranslation();
  const { switchToProfile, openAddProfile } = useAuthActions();
  const acting = overview.acting!;
  const perms = acting.perms;
  const [leaving, setLeaving] = useState(false);

  const back = async () => {
    setLeaving(true);
    try {
      const { switchBackFromTeam } = await import('../../libs/team-session');
      if (!(await switchBackFromTeam(switchToProfile))) openAddProfile();
    } finally {
      setLeaving(false);
    }
  };

  return (
    <>
      <SettingsAnchor id="team">
        <View className="mt-4 px-3">
        <View className="flex-row items-center p-3 rounded-xl border border-theme-neutrals-700/60 bg-theme-neutrals-800/50" testID="team-acting">
          <Face person={acting.owner} />
          <View className="flex-1 min-w-0 mx-3">
            <Text className="text-white text-sm font-medium">
              {t('teamAccess.actingTitle', 'You are helping run @{{owner}}', { owner: acting.owner.username || '' })}
            </Text>
            <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>
              {t('teamAccess.actingAs', 'Signed in as @{{me}}', { me: acting.actor.username || '' })}
            </Text>
          </View>
          <Pill label={t('teamAccess.switchBack', 'Switch back')} primary loading={leaving} onPress={() => void back()} />
        </View>
        </View>
      </SettingsAnchor>
      <SettingsSection
        label={t('teamAccess.youCan', 'What you can do here')}
        icon="Check"
        note={t('teamAccess.ownerOnly', 'Wallet, sign-in and account settings stay with the owner.')}
      >
        {TEAM_PERMS.map((perm, i) => {
          const on = perms?.[perm] === true;
          return (
            <React.Fragment key={perm}>
              {i > 0 && <Divider />}
              <View className="flex-row items-center px-4 py-2.5" testID={`team-can-${perm}`}>
                <View className="mr-3">
                  <Icon name={on ? 'Check' : 'X'} size={16} color={on ? '#FFFFFF' : '#71717A'} />
                </View>
                <Text className={`text-sm ${on ? 'text-white' : 'text-theme-neutrals-400'}`}>{teamPermCopy(t, perm).title}</Text>
              </View>
            </React.Fragment>
          );
        })}
      </SettingsSection>
      <DraftsSection canApprove={!!perms?.approve} canWrite={!!(perms?.drafts || perms?.post)} />
    </>
  );
}

const TeamPanel: React.FC<{ preview?: TeamOverview }> = ({ preview }) => {
  const { t } = useTranslation();
  const user = useUser();
  const { switchToProfile } = useAuthActions();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: TEAM_QUERY_KEY, queryFn: getTeam, staleTime: 15_000, enabled: !preview });
  const overview = preview ?? query.data;
  const [busy, setBusy] = useState<string | null>(null);
  const setOverview = (next: TeamOverview) => queryClient.setQueryData(TEAM_QUERY_KEY, next);

  const invites = useMemo(() => overview?.teams.filter((m) => m.status === 'invited') ?? [], [overview]);
  const teams = useMemo(() => overview?.teams.filter((m) => m.status === 'active') ?? [], [overview]);

  const respond = async (owner: string, accept: boolean) => {
    setBusy(owner);
    try {
      setOverview(await respondTeamInvite(owner, accept));
    } catch (error) {
      toastError(errorText(error, t('teamAccess.saveFailed', "Couldn't save that. Try again.")));
    } finally {
      setBusy(null);
    }
  };

  const open = async (owner: string) => {
    setBusy(owner);
    try {
      const { switchIntoTeam } = await import('../../libs/team-session');
      await switchIntoTeam(owner, { username: user?.username }, switchToProfile);
    } catch (error) {
      toastError(errorText(error, t('teamAccess.openFailed', "Couldn't open that account. Try again.")));
    } finally {
      setBusy(null);
    }
  };

  const leave = async (owner: string) => {
    setBusy(owner);
    try {
      setOverview(await leaveTeam(owner));
    } catch (error) {
      toastError(errorText(error, t('teamAccess.saveFailed', "Couldn't save that. Try again.")));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsScrollView
      className="flex-1"
      // Room for the "Helping run" pill that floats over the page in a team session.
      contentContainerStyle={{ paddingBottom: overview?.acting ? 140 : 40 }}
      keyboardShouldPersistTaps="handled"
    >
      {!overview ? (
        query.isLoadingError ? (
          <LoadErrorState compact onRetry={() => query.refetch()} />
        ) : (
          <PageContentSkeleton section count={5} style={{ paddingTop: 16 }} />
        )
      ) : overview.acting ? (
        <ActingView overview={overview} />
      ) : (
        <>
          <SettingsAnchor id="team">
            <View className="px-4 mt-4">
              <Text className="text-theme-neutrals-400 text-sm leading-5">
                {t('teamAccess.intro', 'Let people help run your account without sharing your login.')}
              </Text>
            </View>
          </SettingsAnchor>

          {invites.length > 0 && (
            <SettingsSection label={t('teamAccess.invitesHeading', 'Invites for you')} icon="UserPlus" anchor="team-invites">
              {invites.map((invite, i) => (
                <React.Fragment key={invite.owner.address}>
                  {i > 0 && <Divider />}
                  <View className="flex-row items-center p-3">
                    <Face person={invite.owner} open />
                    <View className="w-3" />
                    <PersonLine person={invite.owner} extra={roleCopy(t, invite.role).title} />
                    <Pill label={t('teamAccess.decline', 'Decline')} disabled={busy === invite.owner.address} onPress={() => void respond(invite.owner.address, false)} />
                    <View className="w-2" />
                    <Pill label={t('teamAccess.accept', 'Accept')} primary disabled={busy === invite.owner.address} onPress={() => void respond(invite.owner.address, true)} />
                  </View>
                </React.Fragment>
              ))}
            </SettingsSection>
          )}

          <SettingsSection label={t('teamAccess.yourTeam', 'People helping you')} icon="Users" anchor="team-members">
            <View className="px-3 pt-3 pb-3">
              {overview.members.map((member) => (
                <MemberCard key={member.address} member={member} onSaved={setOverview} />
              ))}
              <View className={overview.members.length > 0 ? 'mt-2' : ''}>
                <InviteForm overview={overview} onSaved={setOverview} />
              </View>
            </View>
          </SettingsSection>

          {(overview.pendingDrafts > 0 || overview.members.some((m) => m.perms.drafts)) && <DraftsSection canApprove canWrite={false} />}

          {teams.length > 0 && (
            <SettingsSection label={t('teamAccess.teamsHeading', 'Accounts you help run')} icon="UserCheck" anchor="team-teams">
              {teams.map((team, i) => (
                <React.Fragment key={team.owner.address}>
                  {i > 0 && <Divider />}
                  <Pressable className="flex-row items-center p-3" accessible={false} disabled={!!busy} onPress={() => void open(team.owner.address)}>
                    <Face person={team.owner} />
                    <View className="w-3" />
                    <PersonLine person={team.owner} extra={roleCopy(t, team.role).title} />
                    <Pill label={t('teamAccess.leave', 'Leave')} danger disabled={busy === team.owner.address} onPress={() => void leave(team.owner.address)} />
                    <View className="w-2" />
                    <Pill
                      label={t('teamAccess.open', 'Open')}
                      primary
                      loading={busy === team.owner.address}
                      onPress={() => void open(team.owner.address)}
                      testID={`team-open-${team.owner.username || team.owner.address}`}
                    />
                  </Pressable>
                </React.Fragment>
              ))}
            </SettingsSection>
          )}

          {overview.members.length > 0 && <ActivitySection />}
        </>
      )}
    </SettingsScrollView>
  );
};

export default TeamPanel;
