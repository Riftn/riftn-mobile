import { useSurfaceDraft, draftIdentity } from '../../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../../hooks/useSearchFieldMaterial';
/**
 * AdministratorsTab
 * =================
 * The Administrators screen of the Manage sheet: who runs this community, what
 * each admin may do, and — for anyone holding add_admins — a search over the
 * roster to promote someone new.
 *
 * Only the owner may edit an existing admin; the server refuses one admin
 * moderating another, so those rows render inert rather than opening a sheet
 * that would fail on submit.
 */
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import PageContentSkeleton from "../../common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import Icon from "../../ui/Icon";
import { ADMIN_RIGHTS, getCommunityAbilities } from "../../../libs/community-permissions";
import { memberMatches, useCommunityMembersQuery, useMemberIdentities } from "../../../hooks/useCommunityAdmin";
import type { Community, CommunityMember } from "../../../types/community";
import { AdminRightsSheet } from "./AdminRightsSheet";
import { MemberIdentity } from "./MemberIdentity";
import LoadErrorState from "../../ui/LoadErrorState";

/** Rows are plain views in a sheet with no virtualisation — keep them bounded. */
const PAGE_SIZE = 30;
const SEARCH_LIMIT = 25;

interface Props {
  community: Community;
  membership: CommunityMember | null | undefined;
}

function countRights(member: CommunityMember): number {
  return ADMIN_RIGHTS.reduce((total, right) => total + (member.permissions?.[right.key] === true ? 1 : 0), 0);
}

export function AdministratorsTab({ community, membership }: Props) {
  const { t } = useTranslation();
  const { data: members, isLoading, isError, refetch } = useCommunityMembersQuery(community.id);
  const abilities = useMemo(
    () => getCommunityAbilities(community, membership),
    [community, membership],
  );

  const [search, setSearch] = useSurfaceDraft("components/Communities/manage/AdministratorsTab.tsx:search", "", draftIdentity(community));
  const searchMaterial = useSearchFieldMaterial(true);
  const [adminLimit, setAdminLimit] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState<CommunityMember | null>(null);

  const roster = useMemo(() => {
    const list = members ?? [];
    return {
      owner: list.find((m) => m.role === "owner") ?? null,
      admins: list.filter((m) => m.role === "admin"),
      plain: list.filter((m) => m.role === "member"),
    };
  }, [members]);

  // Everyone this tab draws, owner and admins first so they always get a name.
  const lookup = useMemo(
    () => [
      ...(roster.owner ? [roster.owner.wallet_address] : []),
      ...roster.admins.map((m) => m.wallet_address),
      ...(abilities.can("add_admins") ? roster.plain.map((m) => m.wallet_address) : []),
    ],
    [roster, abilities],
  );
  const { byAddress: identities, isLoading: namesLoading } = useMemberIdentities(lookup);
  const identityOf = (m: CommunityMember) => identities.get(m.wallet_address.toLowerCase());

  const matches = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = needle
      ? roster.plain.filter((m) =>
          memberMatches(m.wallet_address, identities.get(m.wallet_address.toLowerCase()), needle),
        )
      : roster.plain;
    return { rows: filtered.slice(0, SEARCH_LIMIT), truncated: filtered.length > SEARCH_LIMIT };
  }, [roster.plain, search, identities]);

  if (isLoading) {
    return (
      <PageContentSkeleton section round count={4} style={{ paddingVertical: 12 }} />
    );
  }
  if (isError && !members) return <LoadErrorState compact onRetry={refetch} />;

  const shownAdmins = roster.admins.slice(0, adminLimit);
  const owner = roster.owner;

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text className="text-zinc-400 text-xs mb-1">
        {t("communities.manage.ownerSection", { defaultValue: "Owner" })}
      </Text>
      {owner ? (
        <View className="border-b border-white/5">
          <MemberIdentity
            waiting={namesLoading}
            address={owner.wallet_address}
            identity={identityOf(owner)}
            trailing={
              <View style={styles.roleTag}>
                <Icon name="Crown" size={14} color="#fff" />
                <Text className="text-zinc-400 text-xs">
                  {t("communities.manage.ownerLabel", { defaultValue: "Owner" })}
                </Text>
              </View>
            }
          />
        </View>
      ) : (
        <Text className="text-zinc-400 text-xs text-center py-4">
          {t("communities.manage.noOwner", { defaultValue: "No owner on record." })}
        </Text>
      )}

      <Text className="text-zinc-400 text-xs mt-6 mb-1">
        {t("communities.manage.administratorsSection", { defaultValue: "Administrators" })}
      </Text>
      {roster.admins.length === 0 ? (
        <Text className="text-zinc-400 text-xs text-center py-6 px-4">
          {t("communities.manage.noAdmins", {
            defaultValue: "No administrators yet. Promote a member to help you moderate.",
          })}
        </Text>
      ) : (
        <>
          {shownAdmins.map((admin) => (
            <Pressable
              key={admin.id}
              disabled={!abilities.isOwner}
              onPress={() => setEditing(admin)}
              className="border-b border-white/5"
            >
              <MemberIdentity
                waiting={namesLoading}
                address={admin.wallet_address}
                identity={identityOf(admin)}
                trailing={
                  <View style={styles.roleTag}>
                    <Icon name="Shield" size={14} color="#A1A1AA" />
                    <View style={styles.chip}>
                      <Text style={styles.chipText} numberOfLines={1}>
                        {admin.custom_title ||
                          t("communities.manage.adminBadge", { defaultValue: "Admin" })}
                      </Text>
                    </View>
                    {abilities.isOwner && <Icon name="ChevronRight" size={16} color="#52525b" />}
                  </View>
                }
              >
                <Text className="text-zinc-400 text-xs" style={styles.underName}>
                  {t("communities.manage.rightsSummary", {
                    defaultValue: "{{granted}} of {{total}} rights",
                    granted: countRights(admin),
                    total: ADMIN_RIGHTS.length,
                  })}
                </Text>
              </MemberIdentity>
            </Pressable>
          ))}
          {roster.admins.length > shownAdmins.length && (
            <Pressable
              onPress={() => setAdminLimit((n) => n + PAGE_SIZE)}
              style={styles.showMoreBtn}
            >
              <Text style={styles.showMoreText}>
                {t("communities.manage.showMore", { defaultValue: "Show more" })}
              </Text>
            </Pressable>
          )}
        </>
      )}

      {abilities.can("add_admins") && (
        <>
          <Text className="text-zinc-400 text-xs mt-6 mb-2">
            {t("communities.manage.addAdministrator", { defaultValue: "Add administrator" })}
          </Text>
          <View style={[styles.searchRow, searchMaterial.surface]}>
            <Icon name="Search" size={15} color="#A1A1AA" />
            <TextInput
              style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
              onFocus={searchMaterial.onFocus}
              onBlur={searchMaterial.onBlur}
              value={search}
              onChangeText={setSearch}
              placeholder={t("communities.manage.searchMembers", {
                defaultValue: "Search by name, @username or wallet",
              })}
              placeholderTextColor="#8B8D90"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {matches.rows.length === 0 ? (
            <Text className="text-zinc-400 text-xs text-center py-6">
              {search.trim()
                ? t("communities.manage.noMemberMatches", {
                    defaultValue: "No member matches that search.",
                  })
                : t("communities.manage.noPlainMembers", {
                    defaultValue: "Everyone here is already an admin.",
                  })}
            </Text>
          ) : (
            <>
              {matches.rows.map((member) => (
                <View key={member.id} className="border-b border-white/5">
                  <MemberIdentity
                    waiting={namesLoading}
                    address={member.wallet_address}
                    identity={identityOf(member)}
                    trailing={
                      <Pressable onPress={() => setEditing(member)} style={styles.promoteBtn}>
                        <Icon name="UserPlus" size={14} color="#fff" />
                        <Text style={styles.promoteBtnText}>
                          {t("communities.manage.promote", { defaultValue: "Promote" })}
                        </Text>
                      </Pressable>
                    }
                  />
                </View>
              ))}
              {matches.truncated && (
                <Text className="text-zinc-400 text-xs text-center py-3">
                  {t("communities.manage.searchTruncated", {
                    defaultValue: "Showing the first {{limit}}. Keep typing to narrow it down.",
                    limit: SEARCH_LIMIT,
                  })}
                </Text>
              )}
            </>
          )}
        </>
      )}

      <AdminRightsSheet
        community={community}
        membership={membership}
        target={editing}
        visible={!!editing}
        onClose={() => setEditing(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.06)",
    maxWidth: 120,
  },
  chipText: { color: "#a1a1aa", fontSize: 12, fontWeight: "600" },
  roleTag: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 },
  // Lines under the name start where the name does, past the 32px avatar.
  underName: { marginLeft: 40, marginTop: -4, marginBottom: 8 },
  showMoreBtn: {
    alignSelf: "center",
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  showMoreText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  searchInput: { flex: 1, color: "#fff", fontSize: 14, paddingVertical: 10 },
  promoteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  promoteBtnText: { color: "#fff", fontSize: 12, fontWeight: "600" },
});
