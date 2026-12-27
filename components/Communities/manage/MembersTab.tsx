import { useSurfaceDraft, draftIdentity } from '../../../hooks/useSurfaceDraft';
import LoadErrorState from "../../ui/LoadErrorState";
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../../hooks/useSearchFieldMaterial';
/**
 * MembersTab
 * ==========
 * The roster: pending join requests on top, the member list in the middle, the
 * ban list at the bottom — Telegram's Members / Removed users screens folded
 * into one tab.
 *
 * The tab owns its own scroller — the Manage sheet mounts tab content into a
 * plain flex-1 View. There is no virtualisation to lean on either, so the roster
 * renders PAGE at a time behind a "Show more".
 * Owner first, then admins, then members by join date — the same order the web
 * roster uses.
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, ScrollView, StyleSheet } from "react-native";
import PageContentSkeleton from "../../common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import { rosterCopy, rosterFilters } from "../../../libs/community-rights-reason";
import { useMemberRoster } from "../../../libs/use-member-roster";
import Icon from "../../ui/Icon";
import { MemberActionsSheet, canTargetMember, formatRestrictionDate } from "./MemberActionsSheet";
import { AdminRightsSheet } from "./AdminRightsSheet";
import { MemberIdentity } from "./MemberIdentity";
import { getCommunityAbilities, isForever } from "../../../libs/community-permissions";
import {
  isMuted,
  memberLabel,
  memberMatches,
  useBannedMembersQuery,
  useCommunityMembersQuery,
  useCommunityModeration,
  useMemberIdentities,
  usePendingMembersQuery,
  useWalletAddress,
} from "../../../hooks/useCommunityAdmin";
import type { Community, CommunityMember } from "../../../types/community";
import SheetEmpty from "../../ui/SheetEmpty";

const PAGE = 30;

const roleRank = (role: string): number => (role === "owner" ? 0 : role === "admin" ? 1 : 2);

const ShowMoreButton: React.FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => (
  <TouchableOpacity style={styles.showMore} onPress={onPress}>
    <Text style={styles.showMoreText}>{label}</Text>
  </TouchableOpacity>
);

interface MembersTabProps {
  community: Community;
  membership: CommunityMember | null | undefined;
}

export function MembersTab({ community, membership }: MembersTabProps) {
  const { t, i18n } = useTranslation();
  const labels = rosterCopy(i18n?.language);
  const myWallet = useWalletAddress();
  const abilities = getCommunityAbilities(community, membership);
  const canRestrict = abilities.can("restrict_members");

  const membersQuery = useCommunityMembersQuery(community.id);
  const pendingQuery = usePendingMembersQuery(community.id, canRestrict);
  const bannedQuery = useBannedMembersQuery(community.id, canRestrict);
  const moderation = useCommunityModeration(community.id);

  const [search, setSearch] = useSurfaceDraft("components/Communities/manage/MembersTab.tsx:search", "", draftIdentity(community));
  const searchMaterial = useSearchFieldMaterial(true);
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const [pendingCount, setPendingCount] = useState(PAGE);
  const [bannedCount, setBannedCount] = useState(PAGE);
  const [actionTarget, setActionTarget] = useState<CommunityMember | null>(null);
  const [actionVisible, setActionVisible] = useState(false);
  const [rightsTarget, setRightsTarget] = useState<CommunityMember | null>(null);
  const [rightsVisible, setRightsVisible] = useState(false);
  /** Which button is mid-flight — `busy` only knows the wallet, not the action. */
  const [actingKey, setActingKey] = useState<string | null>(null);

  const members = membersQuery.data ?? [];
  const pending = pendingQuery.data ?? [];
  const banned = bannedQuery.data ?? [];

  const ordered = useMemo(
    () =>
      [...members].sort((a, b) => {
        const rank = roleRank(a.role) - roleRank(b.role);
        if (rank !== 0) return rank;
        return new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime();
      }),
    [members],
  );
  // Names, @handles, pictures and badges for the roster, so rows read like
  // the feed and the search finds people by name, not only by wallet.
  // Join requests and bans first: they are short lists and always get names.
  const lookup = useMemo(
    () => [...pending, ...banned, ...ordered].map((m) => m.wallet_address),
    [pending, banned, ordered],
  );
  const { byAddress: identities, isLoading: namesLoading } = useMemberIdentities(lookup);

  const { selected: roster, filter, choose } = useMemberRoster(community.id, ordered);
  useEffect(() => {
    setVisibleCount(PAGE);
  }, [search, filter, community.id]);

  const sorted = useMemo(() => {
    const query = search.trim().toLowerCase();
    return roster.filter((m) =>
      memberMatches(m.wallet_address, identities.get(m.wallet_address.toLowerCase()), query),
    );
  }, [roster, search, identities]);

  const shown = sorted.slice(0, visibleCount);

  const run = (key: string, action: () => Promise<void>) => {
    setActingKey(key);
    void action().finally(() => setActingKey(null));
  };

  const openActions = (member: CommunityMember) => {
    setActionTarget(member);
    setActionVisible(true);
  };

  const showMoreLabel = t("communities.manage.showMore", { defaultValue: "Show more" });

  const canOpenActions = (member: CommunityMember): boolean =>
    canTargetMember(abilities, myWallet, member) &&
    (canRestrict || abilities.can("delete_messages") || abilities.can("add_admins"));

  const renderRoleChip = (member: CommunityMember) => {
    if (member.role === "owner") {
      return (
        <View style={[styles.chip, styles.chipNeutral]}>
          <Icon name="Crown" size={11} color="#fff" />
          <Text style={[styles.chipText, { color: "#d4d4d8" }]}>
            {t("communities.roles.owner", { defaultValue: "Owner" })}
          </Text>
        </View>
      );
    }
    if (member.role === "admin") {
      return (
        <View style={[styles.chip, styles.chipNeutral]}>
          <Icon name="Shield" size={11} color="#A1A1AA" />
          <Text style={[styles.chipText, { color: "#d4d4d8" }]}>
            {t("communities.roles.admin", { defaultValue: "Admin" })}
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      {canRestrict && pending.length > 0 && (
        <View className="mb-5">
          <Text className="text-white text-sm font-medium mb-2">
            {t("communities.manage.joinRequests", { defaultValue: "Join requests" })}
          </Text>
          {pending.slice(0, pendingCount).map((member) => {
            const identity = identities.get(member.wallet_address.toLowerCase());
            const name = memberLabel(member.wallet_address, identity);
            const busy = moderation.busy === member.wallet_address;
            return (
              <View key={member.id} className="border-b border-white/5">
                <MemberIdentity
                  waiting={namesLoading}
                  address={member.wallet_address}
                  identity={identity}
                  trailing={
                    <View style={styles.trailing}>
                      <TouchableOpacity
                        style={[styles.approveBtn, busy && { opacity: 0.6 }]}
                        disabled={busy}
                        onPress={() => run(`${member.id}:approve`, () => moderation.approve(member.wallet_address, name))}
                      >
                        {actingKey === `${member.id}:approve` ? (
                          <ActivityIndicator size="small" color="#000" />
                        ) : (
                          <Text style={styles.approveText}>
                            {t("communities.manage.approve", { defaultValue: "Approve" })}
                          </Text>
                        )}
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, busy && { opacity: 0.6 }]}
                        disabled={busy}
                        onPress={() => run(`${member.id}:reject`, () => moderation.reject(member.wallet_address, name))}
                      >
                        {actingKey === `${member.id}:reject` ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Text style={styles.secondaryText}>
                            {t("communities.manage.reject", { defaultValue: "Reject" })}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  }
                />
              </View>
            );
          })}
          {pending.length > pendingCount && (
            <ShowMoreButton label={showMoreLabel} onPress={() => setPendingCount((n) => n + PAGE)} />
          )}
        </View>
      )}

      <View className="mb-5">
        <Text className="text-white text-sm font-medium mb-2">
          {t("communities.manage.members", { defaultValue: "Members" })}
        </Text>

        <View style={[styles.searchBox, searchMaterial.surface]}>
          <Icon name="Search" size={14} color="#808089" />
          <TextInput
            style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
            onFocus={searchMaterial.onFocus}
            onBlur={searchMaterial.onBlur}
            placeholder={t("communities.manage.searchMembers", {
              defaultValue: "Search by name, @username or wallet",
            })}
            placeholderTextColor="#8B8D90"
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!!search && (
            <TouchableOpacity
              onPress={() => setSearch.complete(search, "")}
              hitSlop={15}
              accessibilityRole="button"
              accessibilityLabel={t("sidebar.clearSearch")}
            >
              <Icon name="X" size={14} color="#808089" />
            </TouchableOpacity>
          )}
        </View>

        <View className="flex-row flex-wrap gap-2 my-2">
          {rosterFilters.map(key => (
            <TouchableOpacity key={key} accessibilityRole="button"
              accessibilityState={{ selected: filter === key }}
              onPress={() => choose(key)}
              className={filter === key
                ? "min-h-11 justify-center rounded-lg border border-white/60 bg-white/15 px-3"
                : "min-h-11 justify-center rounded-lg border border-white/10 px-3"}>
              <Text className={filter === key ? "text-sm font-medium text-white" : "text-sm text-zinc-300 font-medium"}>
                {labels[key]}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {membersQuery.isLoading ? (
          <PageContentSkeleton section round count={5} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />
        ) : membersQuery.isLoadingError ? (
          <LoadErrorState compact onRetry={() => membersQuery.refetch()} />
        ) : shown.length === 0 ? (
          <SheetEmpty
            icon="profile"
            text={search.trim() || filter !== "all"
              ? t("communities.manage.noMembersMatch", { defaultValue: "No member matches that." })
              : t("communities.manage.noMembers", { defaultValue: "No members yet." })}
          />
        ) : (
          <>
            {shown.map((member) => {
              const tappable = canOpenActions(member);
              return (
                <TouchableOpacity
                  key={member.id}
                  className="border-b border-white/5"
                  disabled={!tappable}
                  onPress={() => openActions(member)}
                >
                  <MemberIdentity
                    waiting={namesLoading}
                    address={member.wallet_address}
                    identity={identities.get(member.wallet_address.toLowerCase())}
                    trailing={
                      <View style={styles.trailing}>
                        {isMuted(member) && (
                          <View style={[styles.chip, styles.chipWarning]}>
                            <Icon name="VolumeX" size={11} color="#D4D4D8" />
                            <Text style={[styles.chipText, { color: "#D4D4D8" }]}>
                              {t("communities.manage.muted", { defaultValue: "Muted" })}
                            </Text>
                          </View>
                        )}
                        {renderRoleChip(member)}
                        {tappable && <Icon name="ChevronRight" size={16} color="#52525b" />}
                      </View>
                    }
                  >
                    {!!member.custom_title && (
                      <Text className="text-zinc-400 text-xs" style={styles.underName}>
                        {member.custom_title}
                      </Text>
                    )}
                  </MemberIdentity>
                </TouchableOpacity>
              );
            })}

            {sorted.length > shown.length && (
              <ShowMoreButton label={showMoreLabel} onPress={() => setVisibleCount((n) => n + PAGE)} />
            )}
          </>
        )}
      </View>

      {canRestrict && banned.length > 0 && (
        <View>
          <Text className="text-white text-sm font-medium mb-2">
            {t("communities.manage.banned", { defaultValue: "Banned" })}
          </Text>
          {banned.slice(0, bannedCount).map((member) => {
            const identity = identities.get(member.wallet_address.toLowerCase());
            const name = memberLabel(member.wallet_address, identity);
            const busy = moderation.busy === member.wallet_address;
            const until = member.banned_until ? new Date(member.banned_until) : null;
            const untilText =
              until && !Number.isNaN(until.getTime()) && !isForever(until)
                ? t("communities.manage.bannedUntilShort", {
                    defaultValue: "Until {{date}}",
                    date: formatRestrictionDate(member.banned_until),
                  })
                : null;
            return (
              <View key={member.id} className="border-b border-white/5">
                {/*
                  No "Remove" here on purpose. Kicking a banned member deletes
                  the row that IS the ban, so the weaker action would quietly
                  undo the stronger one and let them rejoin. Unban is the only
                  way out of this list.
                */}
                <MemberIdentity
                  waiting={namesLoading}
                  address={member.wallet_address}
                  identity={identity}
                  trailing={
                    <TouchableOpacity
                      style={[styles.secondaryBtn, busy && { opacity: 0.6 }]}
                      disabled={busy}
                      onPress={() => run(`${member.id}:unban`, () => moderation.unban(member.wallet_address, name))}
                    >
                      {actingKey === `${member.id}:unban` ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.secondaryText}>
                          {t("communities.manage.unban", { defaultValue: "Unban" })}
                        </Text>
                      )}
                    </TouchableOpacity>
                  }
                >
                  {!!member.ban_reason && (
                    <Text className="text-zinc-400 text-xs" style={styles.underName}>{member.ban_reason}</Text>
                  )}
                  {!!untilText && (
                    <Text className="text-zinc-400 text-xs" style={styles.underName}>{untilText}</Text>
                  )}
                </MemberIdentity>
              </View>
            );
          })}
          {banned.length > bannedCount && (
            <ShowMoreButton label={showMoreLabel} onPress={() => setBannedCount((n) => n + PAGE)} />
          )}
        </View>
      )}

      <MemberActionsSheet
        community={community}
        membership={membership}
        target={actionTarget}
        visible={actionVisible}
        onClose={() => setActionVisible(false)}
        onEditRights={(member) => {
          setActionVisible(false);
          setRightsTarget(member);
          // The actions sheet is still dismissing; iOS drops a modal presented
          // in the same beat as another one leaving.
          setTimeout(() => setRightsVisible(true), 220);
        }}
      />

      <AdminRightsSheet
        community={community}
        membership={membership}
        target={rightsTarget}
        visible={rightsVisible}
        onClose={() => setRightsVisible(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
    marginBottom: 6,
  },
  searchInput: { flex: 1, color: "#fff", fontSize: 14, padding: 0 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipNeutral: { backgroundColor: "rgba(255,255,255,0.06)", borderColor: "rgba(255,255,255,0.1)" },
  chipWarning: { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.3)" },
  chipText: { fontSize: 11, fontWeight: "600" },
  trailing: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  // Lines under the name start where the name does, past the 32px avatar.
  underName: { marginLeft: 40, marginTop: -4, marginBottom: 8 },
  approveBtn: {
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    minWidth: 84,
    alignItems: "center",
  },
  approveText: { color: "#000", fontWeight: "700", fontSize: 13 },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    minWidth: 76,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  secondaryText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  showMore: {
    alignSelf: "center",
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  showMoreText: { color: "#fff", fontSize: 13, fontWeight: "600" },
});
