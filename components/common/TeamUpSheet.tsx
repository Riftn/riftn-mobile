import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../hooks/useSearchFieldMaterial';
import React, { useDeferredValue, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  useApproveTeamUpRequest,
  useCancelTeamUpRequest,
  useCreateTeamUp,
  useDenyTeamUpRequest,
  useJoinTeamUp,
  useLeaveTeamUp,
  useDeleteTeamUp,
  useRemoveTeamUpMember,
  useTeamUp,
  useTeamUpTeams,
  useUpdateTeamUp,
} from '../../hooks/useSuperpowers';
import type { TeamUpTeam } from '../../services/superpower.service';
import { getAvatarUrl, toastError, toastSuccess } from '../../libs';
import { useAuthActions } from '../../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { useBadgeTierLabel } from '../../i18n/badge-tier-label';
import Avatar from './Avatar';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import Icon from '../ui/Icon';
import SuperPowerIcon from './SuperPowerIcon';
import { personName, personHandle } from "../../libs/person-name";
import { ConfirmTick } from '../ui/ConfirmTick';
import { haptic } from '../../libs/haptics';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
// Pooled totals decide the team badge, so show the exact whole amount, never rounded up.
const exactTokens = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const formatPooled = (n: number) => exactTokens.format(Math.floor(Number(n) || 0));
// Mirrors the server's caps so the counter and the refusal never disagree.
const DESCRIPTION_MAX = 280;
const REQUEST_MESSAGE_MAX = 200;
const SWITCH_TRACK = { false: 'rgba(255,255,255,0.2)', true: 'rgba(255,255,255,0.5)' };

interface Named {
  username: string | null;
  displayName: string | null;
  address: string;
}

function memberName(account: Named) {
  return account.displayName
    || personHandle(account, personName(account));
}

function errorText(error: any, fallback: string) {
  return typeof error?.message === 'string' && error.message ? error.message : fallback;
}

function PrivateBadge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Icon name="Lock" size={9} color="#D4D4D8" />
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function PrivacyToggle({
  value,
  onValueChange,
  disabled,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.grow}>
        <Text style={styles.toggleLabel}>{t('teamUp.privateLabel')}</Text>
        <Text style={styles.muted}>{t('teamUp.privateHint')}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={SWITCH_TRACK}
        thumbColor="#F4F4F5"
      />
    </View>
  );
}

export default function TeamUpSheet({
  visible,
  onClose,
  address,
  initialSearch,
}: {
  visible: boolean;
  onClose: () => void;
  address: string | null;
  /** Opened from a badge card's team line: browse with this team's name searched. */
  initialSearch?: string;
}) {
  const { t } = useTranslation();
  const badgeLabel = useBadgeTierLabel();
  const { requireAuth } = useAuthActions();
  const [name, setName] = useSurfaceDraft("components/common/TeamUpSheet.tsx:name", '');
  const [description, setDescription] = useSurfaceDraft("components/common/TeamUpSheet.tsx:description", '');
  const [isPrivate, setIsPrivate] = useState(false);
  const [search, setSearch] = useSurfaceDraft("components/common/TeamUpSheet.tsx:search", '');
  const searchMaterial = useSearchFieldMaterial();
  // The private team whose request note is being written, if any.
  const [requesting, setRequesting] = useState<string | null>(null);
  const [requestMessage, setRequestMessage] = useSurfaceDraft("components/common/TeamUpSheet.tsx:requestMessage", '', requesting);
  const [editing, setEditing] = useState(false);
  const [editPrivate, setEditPrivate] = useState(false);
  const deferredSearch = useDeferredValue(search);
  const mine = useTeamUp(visible);
  const [browsing, setBrowsing] = useState(false);
  const teams = useTeamUpTeams(deferredSearch, visible && !!address && (!mine.data || browsing));
  const create = useCreateTeamUp();
  const update = useUpdateTeamUp();
  const join = useJoinTeamUp();
  const cancelRequest = useCancelTeamUpRequest();
  const approve = useApproveTeamUpRequest();
  const deny = useDenyTeamUpRequest();
  const leave = useLeaveTeamUp();
  const disband = useDeleteTeamUp();
  const remove = useRemoveTeamUpMember();
  const busy = create.isPending || update.isPending || join.isPending || cancelRequest.isPending
    || approve.isPending || deny.isPending || leave.isPending || remove.isPending || disband.isPending;
  const myAddress = address?.toLowerCase() ?? '';
  const team = mine.data;
  useEffect(() => { setBrowsing(false); }, [visible, team?.id]);
  // A linked team that isn't yours: show it in the list, searched by name.
  useEffect(() => {
    if (!visible || !initialSearch) return;
    if (team && team.name.toLowerCase() === initialSearch.toLowerCase()) return;
    setSearch(initialSearch);
    setBrowsing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialSearch, team?.id]);
  const [editDescription, setEditDescription] = useSurfaceDraft("components/common/TeamUpSheet.tsx:editDescription", '', team?.id ?? null);
  const [editName, setEditName] = useState('');
  const isOwner = !!team && team.ownerAddress.toLowerCase() === myAddress;
  const tierLabel = (tier: string | null) => tier ? badgeLabel(tier) : t('teamUp.noBadgeYet');

  const startEditing = () => {
    setEditDescription.initialize(team?.description ?? '');
    setEditName(team?.name ?? '');
    setEditPrivate(team?.isPrivate ?? false);
    setEditing(true);
  };

  // Once the team is on screen the search row is done saying so.
  const { reset: resetJoin } = join;
  useEffect(() => { if (team?.id) resetJoin(); }, [team?.id, resetJoin]);

  const sendJoin = (target: TeamUpTeam, message?: string) => join.mutate(
    { teamId: target.id, message },
    {
      onSuccess: result => {
        if ('requested' in result && result.requested) {
          toastSuccess(t('teamUp.requestSent'));
        } else {
          toastSuccess(t('teamUp.joined', { name: target.name }));
        }
        setRequesting(null);
        setRequestMessage.complete(requestMessage, '');
      },
      onError: (error: any) => toastError(errorText(
        error,
        target.isPrivate ? t('teamUp.requestFailed') : t('teamUp.joinFailed'),
      )),
    },
  );

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <SuperPowerIcon power="team_up" style={styles.powerIcon} />
              <Text style={styles.title}>{t('teamUp.title')}</Text>
            </View>
            <Text style={styles.subtitle}>
              {t('teamUp.subtitle')}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
            <Icon name="X" size={18} color="#A1A1AA" />
          </Pressable>
        </View>

        {!address ? (
          <View style={styles.panel}>
            <Text style={styles.body}>{t('teamUp.signInPrompt')}</Text>
            <Pressable onPress={() => requireAuth(() => {})} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{t('common.signIn')}</Text>
            </Pressable>
          </View>
        ) : mine.isLoading ? (
          <View style={styles.loading}><ActivityIndicator color="#A1A1AA" /></View>
        ) : team && !browsing ? (
          <SheetScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => setBrowsing(true)}>
                <Text style={styles.primaryButtonText}>{t('teamUp.searchPlaceholder')}</Text>
              </Pressable>
            <View style={styles.teamSummary}>
              <View style={styles.summaryTop}>
                <View style={styles.grow}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.teamName, styles.shrink]} numberOfLines={1}>{team.name}</Text>
                    {team.isPrivate ? <PrivateBadge label={t('teamUp.privateBadge')} /> : null}
                  </View>
                  <Text style={styles.muted}>
                    {t('teamUp.membersCount', { count: team.memberCount, max: team.maxMembers })}
                  </Text>
                </View>
                <View style={styles.right}>
                  <Text style={styles.teamTier}>{tierLabel(team.tier)}</Text>
                  <Text style={styles.muted}>
                    {t('teamUp.pooled', { amount: formatPooled(team.pooledBadgeBalance) })}
                  </Text>
                </View>
              </View>

              {editing ? (
                <View style={styles.editBlock}>
                  <TextInput
                    value={editName}
                    onChangeText={setEditName}
                    maxLength={40}
                    placeholder={t('teamUp.namePlaceholder')}
                    placeholderTextColor="#61616B"
                    style={styles.input}
                    accessibilityLabel={t('teamUp.namePlaceholder')}
                  />
                  <TextInput
                    value={editDescription}
                    onChangeText={setEditDescription}
                    maxLength={DESCRIPTION_MAX}
                    multiline
                    placeholder={t('teamUp.descriptionPlaceholder')}
                    placeholderTextColor="#61616B"
                    style={[styles.input, styles.multiline]}
                    accessibilityLabel={t('teamUp.descriptionPlaceholder')}
                  />
                  <PrivacyToggle value={editPrivate} onValueChange={setEditPrivate} disabled={busy} />
                  <View style={styles.buttonRow}>
                    <Pressable
                      disabled={busy || editName.trim().length < 3}
                      style={[styles.primaryButton, (busy || editName.trim().length < 3) && styles.disabled]}
                      onPress={() => update.mutate(
                        {
                          description: editDescription,
                          isPrivate: editPrivate,
                          ...(editName.trim().replace(/\s+/g, ' ') !== team.name ? { name: editName.trim() } : {}),
                        },
                        {
                          onSuccess: () => { setEditDescription.complete(editDescription, editDescription); setEditing(false); toastSuccess(t('teamUp.updated')); },
                          onError: (error: any) => toastError(errorText(error, t('teamUp.updateFailed'))),
                        },
                      )}
                    >
                      <Text style={styles.primaryButtonText}>{t('common.save')}</Text>
                    </Pressable>
                    <Pressable disabled={busy} style={styles.ghostButton} onPress={() => setEditing(false)}>
                      <Text style={styles.link}>{t('common.cancel')}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <>
                  {team.description ? <Text style={styles.description}>{team.description}</Text> : null}
                  {isOwner ? (
                    <Pressable onPress={startEditing} hitSlop={6} style={styles.selfStart}>
                      <Text style={styles.link}>{t('common.edit')}</Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </View>

            {isOwner && team.isPrivate ? (
              <>
                <View style={styles.sectionLabelRow}>
                  <Text style={styles.sectionLabel}>{t('teamUp.joinRequests')}</Text>
                  {team.pendingCount > 0 ? (
                    <Text style={styles.muted}>{t('teamUp.waiting', { count: team.pendingCount })}</Text>
                  ) : null}
                </View>
                {(team.joinRequests ?? []).length === 0 ? (
                  <View style={styles.emptyRow}>
                    <Text style={styles.muted}>{t('teamUp.noRequests')}</Text>
                  </View>
                ) : (team.joinRequests ?? []).map(request => (
                  <View key={request.address} style={styles.requestRow}>
                    <View style={styles.memberLine}>
                      <Avatar
                        uri={getAvatarUrl(request.avatarImageUrl || '')}
                        size={36}
                        name={memberName(request)}
                      />
                      <View style={styles.grow}>
                        <Text style={styles.memberName} numberOfLines={1}>{memberName(request)}</Text>
                        {request.message ? <Text style={styles.requestMessage}>{request.message}</Text> : null}
                      </View>
                    </View>
                    <View style={styles.requestActions}>
                      <Pressable
                        disabled={busy}
                        style={[styles.primaryButton, styles.smallButton, busy && styles.disabled]}
                        onPress={() => approve.mutate(
                          { teamId: team.id, address: request.address },
                          {
                            onSuccess: () => toastSuccess(t('teamUp.approved', { name: memberName(request) })),
                            onError: (error: any) => toastError(errorText(error, t('teamUp.approveFailed'))),
                          },
                        )}
                      >
                        <Text style={styles.primaryButtonText}>{t('teamUp.approve')}</Text>
                      </Pressable>
                      <Pressable
                        disabled={busy}
                        style={[styles.joinButton, busy && styles.disabled]}
                        onPress={() => deny.mutate(
                          { teamId: team.id, address: request.address },
                          {
                            onSuccess: () => toastSuccess(t('teamUp.declined')),
                            onError: (error: any) => toastError(errorText(error, t('teamUp.declineFailed'))),
                          },
                        )}
                      >
                        <Text style={styles.joinButtonText}>{t('teamUp.decline')}</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </>
            ) : null}

            <Text style={styles.sectionLabel}>{t('teamUp.members')}</Text>
            {team.members.map(member => {
              const owner = member.address.toLowerCase() === team.ownerAddress.toLowerCase();
              const canRemove = isOwner && !owner;
              return (
                <View key={member.address} style={styles.memberRow}>
                  <Avatar
                    uri={getAvatarUrl(member.avatarImageUrl || '')}
                    size={36}
                    name={memberName(member)}
                  />
                  <View style={styles.grow}>
                    <Text style={styles.memberName} numberOfLines={1}>
                      {memberName(member)} {owner ? <Text style={styles.owner}>{t('communities.owner')}</Text> : null}
                    </Text>
                    <Text style={styles.muted}>{t('teamUp.memberTokens', { amount: compact.format(member.ownBadgeBalance) })}</Text>
                  </View>
                  {canRemove ? (
                    <Pressable
                      disabled={busy}
                      onPress={() => Alert.alert(
                        t('teamUp.removeTitle'),
                        t('teamUp.removeBody', { name: memberName(member), team: team.name }),
                        [
                          { text: t('common.cancel'), style: 'cancel' },
                          {
                            text: t('follow.remove'),
                            style: 'destructive',
                            onPress: () => remove.mutate(
                              { teamId: team.id, address: member.address },
                              { onError: (error: any) => toastError(errorText(error, t('teamUp.removeFailed'))) },
                            ),
                          },
                        ],
                      )}
                    >
                      <Text style={styles.link}>{t('follow.remove')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}

            <Pressable
              disabled={busy}
              style={styles.secondaryButton}
              onPress={() => Alert.alert(
                t('teamUp.leaveTitle'),
                t('teamUp.leaveBody', { name: team.name }),
                [
                  { text: t('common.cancel'), style: 'cancel' },
                  {
                    text: t('teamUp.leaveAction'),
                    style: 'destructive',
                    onPress: () => leave.mutate(undefined, {
                      onSuccess: () => toastSuccess(t('teamUp.left')),
                      onError: (error: any) => toastError(errorText(error, t('teamUp.leaveFailed'))),
                    }),
                  },
                ],
              )}
            >
              <Text style={styles.secondaryButtonText}>{t('teamUp.leave')}</Text>
            </Pressable>
            {isOwner ? (
              <Pressable
                disabled={busy}
                testID="team-up-delete"
                style={[styles.secondaryButton, styles.deleteButton]}
                onPress={() => Alert.alert(
                  t('teamUp.deleteTitle'),
                  t('teamUp.deleteBody', { name: team.name }),
                  [
                    { text: t('common.cancel'), style: 'cancel' },
                    {
                      text: t('teamUp.deleteAction'),
                      style: 'destructive',
                      onPress: () => disband.mutate(team.id, {
                        onSuccess: () => toastSuccess(t('teamUp.deleted')),
                        onError: (error: any) => toastError(errorText(error, t('teamUp.deleteFailed'))),
                      }),
                    },
                  ],
                )}
              >
                <Text style={[styles.secondaryButtonText, styles.deleteButtonText]}>{t('teamUp.deleteTeam')}</Text>
              </Pressable>
            ) : null}
          </SheetScrollView>
        ) : (
          <SheetScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {team ? (
              <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => setBrowsing(false)}>
                <Text style={styles.primaryButtonText}>{team.name}</Text>
              </Pressable>
            ) : (
              <View style={styles.panel}>
                <Text style={styles.panelTitle}>{t('teamUp.make')}</Text>
                <Text style={styles.muted}>{t('teamUp.makeHint')}</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  maxLength={40}
                  placeholder={t('teamUp.namePlaceholder')}
                  placeholderTextColor="#61616B"
                  style={styles.input}
                  accessibilityLabel={t('teamUp.namePlaceholder')}
                />
                <View>
                  <TextInput
                    value={description}
                    onChangeText={setDescription}
                    maxLength={DESCRIPTION_MAX}
                    multiline
                    placeholder={t('teamUp.descriptionPlaceholder')}
                    placeholderTextColor="#61616B"
                    style={[styles.input, styles.multiline]}
                    accessibilityLabel={t('teamUp.descriptionPlaceholder')}
                  />
                  <Text style={[styles.muted, styles.hint]}>{t('teamUp.descriptionHint')}</Text>
                </View>
                <PrivacyToggle value={isPrivate} onValueChange={setIsPrivate} disabled={busy} />
                <Pressable
                  disabled={busy || name.trim().length < 3}
                  style={[styles.primaryButton, (busy || name.trim().length < 3) && styles.disabled]}
                  onPress={() => create.mutate(
                    { name, description, isPrivate },
                    {
                      onSuccess: () => {
                        setName.complete(name, '');
                        setDescription.complete(description, '');
                        setIsPrivate(false);
                        toastSuccess(t('teamUp.created'));
                      },
                      onError: (error: any) => toastError(errorText(error, t('teamUp.createFailed'))),
                    },
                  )}
                >
                  <Text style={styles.primaryButtonText}>{t('communities.create')}</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.sectionHead}>
              <Text style={styles.panelTitle}>{team ? t('teamUp.searchPlaceholder') : t('teamUp.join')}</Text>
              <Text style={styles.muted}>{t('teamUp.joinHint')}</Text>
            </View>
            <View style={[styles.searchWrap, searchMaterial.surface]}>
              <Icon name="Search" size={16} color="#71717A" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t('teamUp.searchPlaceholder')}
                placeholderTextColor="#61616B"
                style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
                onFocus={searchMaterial.onFocus}
                onBlur={searchMaterial.onBlur}
                accessibilityLabel={t('teamUp.searchPlaceholder')}
              />
            </View>

            {teams.isLoading ? (
              <View style={styles.loading}><ActivityIndicator color="#A1A1AA" /></View>
            ) : (teams.data ?? []).length === 0 ? (
              <View style={styles.empty}>
                <Icon name="Users" size={24} color="#52525B" />
                <Text style={styles.emptyText}>{t('teamUp.none')}</Text>
              </View>
            ) : (teams.data ?? []).map(candidate => {
              const full = candidate.memberCount >= candidate.maxMembers;
              const pending = !team && candidate.myRequestPending === true;
              const composing = !team && requesting === candidate.id;
              const joined = !team && !candidate.isPrivate && join.variables?.teamId === candidate.id && (join.isPending || join.isSuccess);
              return (
                <View key={candidate.id} style={styles.teamCard}>
                  <View style={styles.teamRow}>
                    <View style={styles.grow}>
                      <View style={styles.nameRow}>
                        <Text style={[styles.memberName, styles.shrink]} numberOfLines={1}>{candidate.name}</Text>
                        {candidate.isPrivate ? <PrivateBadge label={t('teamUp.privateBadge')} /> : null}
                      </View>
                      <Text style={styles.muted} numberOfLines={1}>
                        {t('teamUp.teamMeta', {
                          count: candidate.memberCount + Number(joined),
                          max: candidate.maxMembers,
                          tier: tierLabel(candidate.tier),
                          amount: formatPooled(candidate.pooledBadgeBalance),
                        })}
                      </Text>
                    </View>
                    {joined ? (
                      <View style={[styles.joinButton, styles.joinedButton]} accessibilityRole="text">
                        <ConfirmTick cheer={1} color="#0B0B0C" size={13} />
                        <Text style={[styles.joinButtonText, styles.joinedText]}>{t('communities.joined')}</Text>
                      </View>
                    ) : full ? (
                      <View style={[styles.joinButton, styles.disabled]}>
                        <Text style={styles.joinButtonText}>{t('teamUp.full')}</Text>
                      </View>
                    ) : team ? null : pending ? (
                      <Pressable
                        disabled={busy}
                        style={[styles.joinButton, busy && styles.disabled]}
                        onPress={() => cancelRequest.mutate(candidate.id, {
                          onSuccess: () => toastSuccess(t('teamUp.requestCancelled')),
                          onError: (error: any) => toastError(errorText(error, t('teamUp.cancelRequestFailed'))),
                        })}
                      >
                        <Text style={styles.joinButtonText}>{t('teamUp.cancelRequest')}</Text>
                      </Pressable>
                    ) : candidate.isPrivate ? (
                      <Pressable
                        disabled={busy || composing}
                        style={[styles.joinButton, (busy || composing) && styles.disabled]}
                        onPress={() => { setRequesting(candidate.id); }}
                      >
                        <Text style={styles.joinButtonText}>{t('teamUp.requestToJoin')}</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        disabled={busy}
                        style={[styles.joinButton, busy && styles.disabled]}
                        onPress={() => { haptic.tap(); sendJoin(candidate); }}
                      >
                        <Text style={styles.joinButtonText}>{t('teamUp.joinAction')}</Text>
                      </Pressable>
                    )}
                  </View>
                  {candidate.description ? (
                    <Text style={styles.cardDescription}>{candidate.description}</Text>
                  ) : null}
                  {pending ? (
                    <Text style={styles.muted}>{t('teamUp.requestPending')}</Text>
                  ) : candidate.isPrivate && !composing ? (
                    <Text style={styles.muted}>{t('teamUp.privateCardHint')}</Text>
                  ) : null}
                  {composing ? (
                    <View style={styles.editBlock}>
                      <TextInput
                        value={requestMessage}
                        onChangeText={setRequestMessage}
                        maxLength={REQUEST_MESSAGE_MAX}
                        multiline
                        autoFocus
                        placeholder={t('teamUp.requestMessagePlaceholder')}
                        placeholderTextColor="#61616B"
                        style={[styles.input, styles.multiline]}
                        accessibilityLabel={t('teamUp.requestMessagePlaceholder')}
                      />
                      <View style={styles.buttonRow}>
                        <Pressable
                          disabled={busy}
                          style={[styles.primaryButton, styles.smallButton, busy && styles.disabled]}
                          onPress={() => sendJoin(candidate, requestMessage)}
                        >
                          <Text style={styles.primaryButtonText}>{t('teamUp.sendRequest')}</Text>
                        </Pressable>
                        <Pressable disabled={busy} style={styles.ghostButton} onPress={() => setRequesting(null)}>
                          <Text style={styles.link}>{t('common.cancel')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </SheetScrollView>
        )}
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  // Shrink to the panel's cap rather than a % max-height, which resolves
  // against nothing, and a fixed 560 list, which outgrew small phones.
  sheet: { width: '100%', flexShrink: 1, paddingHorizontal: 16, paddingBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  headerText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  powerIcon: { width: 32, height: 32 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  subtitle: { color: '#A1A1AA', fontSize: 12, lineHeight: 17, marginTop: 4 },
  scroll: { flexShrink: 1 },
  scrollContent: { gap: 12, paddingBottom: 8 },
  panel: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 14, gap: 9 },
  panelTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  body: { color: '#D4D4D8', fontSize: 13, lineHeight: 18 },
  muted: { color: '#808089', fontSize: 11.5, lineHeight: 16 },
  hint: { marginTop: 4 },
  loading: { paddingVertical: 32, alignItems: 'center' },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  right: { alignItems: 'flex-end' },
  selfStart: { alignSelf: 'flex-start' },
  teamSummary: { gap: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, padding: 14 },
  summaryTop: { flexDirection: 'row', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teamName: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  teamTier: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  description: { color: '#D4D4D8', fontSize: 12.5, lineHeight: 17 },
  cardDescription: { color: '#A1A1AA', fontSize: 12, lineHeight: 16 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#D4D4D8', fontSize: 9.5, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
  sectionLabel: { color: '#71717A', fontSize: 10.5, fontWeight: '600', letterSpacing: 1.1, marginTop: 4, textTransform: 'uppercase' },
  sectionLabelRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: 10 },
  memberLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberName: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '500' },
  owner: { color: '#71717A', fontSize: 11 },
  link: { color: '#A1A1AA', fontSize: 12 },
  requestRow: { gap: 8, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: 10 },
  requestMessage: { color: '#A1A1AA', fontSize: 12, lineHeight: 16 },
  requestActions: { flexDirection: 'row', gap: 8, paddingLeft: 46 },
  emptyRow: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: 12 },
  primaryButton: { minHeight: 40, alignSelf: 'flex-start', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F4F4F5', paddingHorizontal: 16 },
  smallButton: { minHeight: 34, borderRadius: 9, paddingHorizontal: 13 },
  primaryButtonText: { color: '#18181B', fontSize: 13, fontWeight: '700' },
  deleteButton: { borderColor: 'hsla(0, 84%, 60%, 0.45)' },
  deleteButtonText: { color: 'hsla(0, 91%, 71%, 1)' },
  secondaryButton: { minHeight: 40, alignSelf: 'flex-start', justifyContent: 'center', borderRadius: 11, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 16, marginTop: 4 },
  secondaryButtonText: { color: '#F4F4F5', fontSize: 13 },
  ghostButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10 },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { minHeight: 40, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 10, color: '#FFFFFF', paddingHorizontal: 12, fontSize: 14 },
  multiline: { minHeight: 64, paddingTop: 10, paddingBottom: 10, textAlignVertical: 'top' },
  editBlock: { gap: 9, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingTop: 10 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleLabel: { color: '#FFFFFF', fontSize: 13.5 },
  sectionHead: { gap: 3, marginTop: 4 },
  searchWrap: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 10, paddingHorizontal: 11 },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 8 },
  empty: { alignItems: 'center', gap: 7, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingVertical: 24 },
  emptyText: { color: '#A1A1AA', fontSize: 13 },
  teamCard: { gap: 6, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: 11 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  joinButton: { minHeight: 34, justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 9, paddingHorizontal: 13 },
  joinedButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  joinedText: { color: '#0B0B0C' },
  joinButtonText: { color: '#F4F4F5', fontSize: 12, fontWeight: '600' },
  disabled: { opacity: 0.4 },
});
