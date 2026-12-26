import { translateCopy as _translateCopy } from '../../../i18n/copy';
/**
 * RecentActionsTab
 * ================
 * Telegram's "Recent Actions" — the community moderation log, newest first.
 *
 * The log is a moderator-only read (the service filters it by the caller's
 * wallet server-side), so the query only runs for someone holding
 * restrict_members. Rows are read-only: nothing here mutates, so there is no
 * busy state and no toast.
 *
 * Entries are bounded — the service caps at 200 and this renders 100 at a time
 * behind a "Show more" step, because these sheets have no virtualisation.
 */
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, StyleSheet } from "react-native";
import PageContentSkeleton from "../../common/PageContentSkeleton";
import { actionMatcher, logDate, logLabels, periods, shortWallet, type LogPeriod } from "../../../libs/moderation-search";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import Icon from "../../ui/Icon";
import LoadErrorState from "../../ui/LoadErrorState";
import { useEndAhead, type AskForMore } from "../../../hooks/useEndAhead";
import { memberLabel, useCommunityAdminLogQuery, useMemberIdentities } from "../../../hooks/useCommunityAdmin";
import type { AccountSummary } from "../../../services/user.service";
import { ADMIN_LOG_VERBS, getCommunityAbilities, isForever } from "../../../libs/community-permissions";
import type { Community, CommunityAdminLogEntry, CommunityMember } from "../../../types/community";

const INITIAL_CAP = 100;
const STEP = 50;
const CONTENT_MAX = 140;

type FilterKey = "all" | "members" | "messages" | "settings" | "invites";

/** Unknown actions match no bucket, so they only ever show under "All". */
const FILTER_BUCKETS: Record<Exclude<FilterKey, "all">, string[]> = {
  members: [
    "promote_admin",
    "demote_admin",
    "transfer_ownership",
    "ban_member",
    "unban_member",
    "kick_member",
    "mute_member",
    "unmute_member",
    "approve_member",
    "reject_member",
  ],
  messages: ["delete_message", "purge_messages", "pin_message", "unpin_message"],
  settings: ["update_settings"],
  invites: ["create_invite", "revoke_invite", "invite_used"],
};

const FILTER_SETS: Record<Exclude<FilterKey, "all">, Set<string>> = {
  members: new Set(FILTER_BUCKETS.members),
  messages: new Set(FILTER_BUCKETS.messages),
  settings: new Set(FILTER_BUCKETS.settings),
  invites: new Set(FILTER_BUCKETS.invites),
};

const FILTERS: { key: FilterKey; labelKey: string; label: string }[] = [
  { key: "all", labelKey: "all", get label() { return _translateCopy("copy.a52ace420f21", { defaultValue: "All" }); } },
  { key: "members", labelKey: "members", get label() { return _translateCopy("copy.1044a4c056d0", { defaultValue: "Members" }); } },
  { key: "messages", labelKey: "messages", get label() { return _translateCopy("copy.04d7b4833927", { defaultValue: "Messages" }); } },
  { key: "settings", labelKey: "settings", get label() { return _translateCopy("copy.74a883a037bc", { defaultValue: "Settings" }); } },
  { key: "invites", labelKey: "invites", get label() { return _translateCopy("copy.f212a985ab16", { defaultValue: "Invites" }); } },
];

/** Raw settings-patch keys → the chip copy. The four ticker_* keys collapse. */
const SETTING_KEY_LABELS: Record<string, { key: string; label: string }> = {
  name: { key: "name", get label() { return _translateCopy("copy.82a3537ff0db", { defaultValue: "name" }); } },
  description: { key: "description", get label() { return _translateCopy("copy.c9046f7a37ad", { defaultValue: "description" }); } },
  avatar_url: { key: "avatar", get label() { return _translateCopy("copy.87bbe879c7a5", { defaultValue: "avatar" }); } },
  banner_url: { key: "banner", get label() { return _translateCopy("copy.8c7ed2d9be59", { defaultValue: "banner" }); } },
  is_private: { key: "privacy", get label() { return _translateCopy("copy.a4cc6bc01a92", { defaultValue: "privacy" }); } },
  rules: { key: "rules", get label() { return _translateCopy("copy.6c621d1a0513", { defaultValue: "rules" }); } },
  slow_mode_seconds: { key: "slowMode", get label() { return _translateCopy("copy.127f76178911", { defaultValue: "slow mode" }); } },
  default_permissions: { key: "permissions", get label() { return _translateCopy("copy.4fe3cdd404ea", { defaultValue: "permissions" }); } },
  ticker_symbol: { key: "ticker", get label() { return _translateCopy("copy.2c6bc1588bbd", { defaultValue: "ticker" }); } },
  ticker_contract_address: { key: "ticker", get label() { return _translateCopy("copy.2c6bc1588bbd", { defaultValue: "ticker" }); } },
  ticker_chain_id: { key: "ticker", get label() { return _translateCopy("copy.2c6bc1588bbd", { defaultValue: "ticker" }); } },
  ticker_pair_address: { key: "ticker", get label() { return _translateCopy("copy.2c6bc1588bbd", { defaultValue: "ticker" }); } },
};

const DURATION_ACTIONS = new Set(["ban_member", "mute_member"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

/** Minute resolution, unlike the day-resolution one on CommunityCard. */
function formatRelativeTime(dateString: string, t: TFunction): string {
  const stamp = new Date(dateString).getTime();
  if (Number.isNaN(stamp)) return "";
  const minutes = Math.floor((Date.now() - stamp) / 60000);
  if (minutes < 1) return t("communities.manage.log.justNow", { defaultValue: "just now" });
  if (minutes < 60) {
    return t("communities.manage.log.minutesAgo", { defaultValue: "{{value}}m ago", value: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t("communities.manage.log.hoursAgo", { defaultValue: "{{value}}h ago", value: hours });
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return t("communities.manage.log.daysAgo", { defaultValue: "{{value}}d ago", value: days });
  }
  if (days < 30) {
    return t("communities.manage.log.weeksAgo", {
      defaultValue: "{{value}}w ago",
      value: Math.floor(days / 7),
    });
  }
  if (days < 365) {
    return t("communities.manage.log.monthsAgo", {
      defaultValue: "{{value}}mo ago",
      value: Math.floor(days / 30),
    });
  }
  return t("communities.manage.log.yearsAgo", {
    defaultValue: "{{value}}y ago",
    value: Math.floor(days / 365),
  });
}

/** created_at → detail.until, which is how a restriction's length is recorded. */
function formatRestriction(entry: CommunityAdminLogEntry, t: TFunction): string {
  const forever = t("communities.manage.log.permanently", { defaultValue: "permanently" });
  const until = asString(asRecord(entry.detail)?.until);
  if (!until) return forever;

  const end = new Date(until);
  const start = new Date(entry.created_at).getTime();
  if (Number.isNaN(end.getTime()) || Number.isNaN(start) || isForever(end)) return forever;

  const minutes = Math.max(1, Math.round((end.getTime() - start) / 60000));
  if (minutes < 60) {
    return t("communities.manage.log.forMinutes", { defaultValue: "for {{value}} min", value: minutes });
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return t("communities.manage.log.forHours", { defaultValue: "for {{value}}h", value: hours });
  }
  const days = Math.round(hours / 24);
  if (days < 7) {
    return t("communities.manage.log.forDays", { defaultValue: "for {{value}}d", value: days });
  }
  return t("communities.manage.log.forWeeks", {
    defaultValue: "for {{value}}w",
    value: Math.round(days / 7),
  });
}

/** The patch may be the bare detail object or nested under detail.patch. */
function settingChips(detail: unknown): { key: string; label: string }[] {
  const root = asRecord(detail);
  if (!root) return [];
  const patch = asRecord(root.patch) ?? root;

  const chips: { key: string; label: string }[] = [];
  const seen = new Set<string>();
  for (const raw of Object.keys(patch)) {
    if (raw === "patch") continue;
    const mapped = SETTING_KEY_LABELS[raw] ?? { key: raw, label: raw.replace(/_/g, " ") };
    if (seen.has(mapped.key)) continue;
    seen.add(mapped.key);
    chips.push(mapped);
  }
  return chips;
}

const LogRow = memo(function LogRow({
  entry,
  identities,
  onPerson,
}: {
  entry: CommunityAdminLogEntry;
  identities: Map<string, AccountSummary>;
  onPerson: (wallet: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const hint = logLabels(i18n?.language).byPerson;

  const verb = t(`communities.manage.log.verbs.${entry.action}`, {
    defaultValue: ADMIN_LOG_VERBS[entry.action] ?? entry.action.replace(/_/g, " "),
  });
  const actor = entry.actor_wallet_address
    ? memberLabel(entry.actor_wallet_address, identities.get(entry.actor_wallet_address.toLowerCase()))
    : t("communities.manage.log.unknownActor", { defaultValue: "Someone" });
  const target = entry.target_wallet_address
    ? memberLabel(entry.target_wallet_address, identities.get(entry.target_wallet_address.toLowerCase()))
    : null;

  const detail = asRecord(entry.detail);
  const chips: { key: string; label: string }[] =
    entry.action === "update_settings" ? settingChips(entry.detail) : [];
  const rawContent = entry.action === "delete_message" ? asString(detail?.content) : null;
  const quoted =
    rawContent && rawContent.length > CONTENT_MAX
      ? `${rawContent.slice(0, CONTENT_MAX)}…`
      : rawContent;
  const restriction = DURATION_ACTIONS.has(entry.action) ? formatRestriction(entry, t) : null;
  const reason = DURATION_ACTIONS.has(entry.action) ? asString(detail?.reason) : null;

  return (
    <View className="py-3 border-b border-white/5">
      <Text className="text-zinc-300 text-sm leading-5">
        <Text accessibilityHint={hint} onPress={entry.actor_wallet_address ? () => onPerson(entry.actor_wallet_address) : undefined}
          className="text-white text-sm font-semibold underline">{actor}</Text>
        <Text>{` ${verb}`}</Text>
        {!!target && <Text accessibilityHint={hint} onPress={() => onPerson(entry.target_wallet_address ?? "")}
          className="text-white text-sm font-semibold underline">{` ${target}`}</Text>}
        {!!restriction && <Text className="text-zinc-400">{` ${restriction}`}</Text>}
      </Text>

      {chips.length > 0 && (
        <View className="flex-row flex-wrap gap-1.5 mt-2">
          {chips.map((chip) => (
            <View key={chip.key} style={styles.chip}>
              <Text style={styles.chipText}>
                {t(`communities.manage.log.settingKeys.${chip.key}`, { defaultValue: chip.label })}
              </Text>
            </View>
          ))}
        </View>
      )}

      {!!quoted && (
        <View style={styles.quote}>
          <Text className="text-zinc-400 text-xs leading-5">{quoted}</Text>
        </View>
      )}

      {!!reason && (
        <Text className="text-zinc-400 text-xs mt-1.5">
          {t("communities.manage.log.reason", { defaultValue: "Reason: {{value}}", value: reason })}
        </Text>
      )}

      <Text className="text-zinc-400 text-xs mt-1.5">{logDate(new Date(entry.created_at))} · {formatRelativeTime(entry.created_at, t)}</Text>
    </View>
  );
});

interface RecentActionsTabProps {
  community: Community;
  membership: CommunityMember | null | undefined;
}

export function RecentActionsTab(props: RecentActionsTabProps) {
  return <ActionHistory key={props.community.id} {...props} />;
}

function ActionHistory({ community, membership }: RecentActionsTabProps) {
  const { t, i18n } = useTranslation();
  const copy = logLabels(i18n?.language);
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState('');
  const [period, setPeriod] = useState<LogPeriod>('all');
  const scroll = useRef<ScrollView>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [limit, setLimit] = useState(INITIAL_CAP);

  const abilities = useMemo(
    () => getCommunityAbilities(community, membership),
    [community, membership],
  );
  const canView = abilities.can("restrict_members");

  const { data, isLoading, failed, refetch, hasOlder, loadingOlder, olderFailed, loadOlder } = useCommunityAdminLogQuery(community.id, canView);

  const onPerson = useCallback((address: string) => {
    setPerson(address);
    setLimit(INITIAL_CAP);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const searching = Boolean(query.trim() || person || period !== "all");
  const category = useMemo(() => {
    if (!canView) return [];
    const rows = [...(data ?? [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    if (filter === "all") return rows;
    const bucket = FILTER_SETS[filter];
    return rows.filter(entry => bucket.has(entry.action));
  }, [data, filter, canView]);
  const entries = useMemo(() => {
    if (!searching) return category;
    const matches = actionMatcher(query, person, period);
    return category.filter(entry => {
      return matches(entry, t(`communities.manage.log.verbs.${entry.action}`, {
        defaultValue: ADMIN_LOG_VERBS[entry.action] ?? entry.action.replace(/_/g, " "),
      }));
    });
  }, [category, query, person, period, searching, t]);

  const visible = entries.slice(0, limit);
  const remaining = entries.length - visible.length;
  // Keep the existing identity batch stable while typing, even when matches are on later pages.
  const people = useMemo(
    () => category.slice(0, limit).flatMap((e) => [e.actor_wallet_address, e.target_wallet_address]).filter((w): w is string => !!w),
    [category, limit],
  );
  const { byAddress: identities } = useMemberIdentities(people);

  const more: AskForMore = useRef(undefined);
  // A search over the log only reads further when asked: it could run through all of it for one match.
  more.current = remaining > 0 ? () => setLimit((n) => n + STEP)
    : hasOlder && !loadingOlder && !olderFailed && !searching ? () => loadOlder() : undefined;
  const endAhead = useEndAhead(more);

  const selectFilter = (key: FilterKey) => {
    setFilter(key);
    setLimit(INITIAL_CAP);
  };

  if (!canView) {
    return (
      <View className="px-4 py-10">
        <Text className="text-zinc-400 text-sm text-center">
          {t("communities.manage.log.restricted", {
            defaultValue: "Only moderators can see the moderation log.",
          })}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView ref={scroll} {...endAhead} className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <TextInput value={query} accessibilityLabel={copy.search} placeholder={copy.search}
        autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={120}
        returnKeyType="search" placeholderTextColor="#a1a1aa"
        className="text-white text-sm rounded-xl border border-white/10 bg-white/5 px-3 py-3 mb-2"
        onChangeText={value => { setQuery(value); setLimit(INITIAL_CAP); }} />
      <View className="flex-row flex-wrap items-center gap-2 mb-2">
        {periods.map(value => (
          <TouchableOpacity key={value} accessibilityRole="button" accessibilityState={{ selected: period === value }}
            style={[styles.filterChip, period === value && styles.filterChipActive]}
            onPress={() => { setPeriod(value); setLimit(INITIAL_CAP); }}>
            <Text style={[styles.filterText, period === value && styles.filterTextActive]}>{copy[value]}</Text>
          </TouchableOpacity>
        ))}
        {!!person && <TouchableOpacity accessibilityRole="button" style={[styles.filterChip, { flexDirection: "row", alignItems: "center", gap: 6 }]} onPress={() => onPerson("")}>
          <Text style={styles.filterText}>{shortWallet(person)}</Text>
          <Icon name="X" size={14} color="#fff" />
        </TouchableOpacity>}
        {(searching || filter !== "all") && (
          <TouchableOpacity accessibilityRole="button" style={styles.filterChip} onPress={() => {
            selectFilter("all"); setQuery(""); setPeriod("all"); onPerson("");
          }}>
            <Text style={styles.filterText}>{copy.clear}</Text>
          </TouchableOpacity>
        )}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((item) => {
          const active = filter === item.key;
          return (
            <TouchableOpacity accessibilityState={{ selected: active }}
              key={item.key}
              onPress={() => selectFilter(item.key)}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {t(`communities.manage.log.filters.${item.labelKey}`, { defaultValue: item.label })}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {data && searching && <Text className="text-zinc-400 text-xs mt-2">{copy.matches} · {entries.length} / {data.length}</Text>}
      {isLoading ? (
        <PageContentSkeleton section round count={5} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />
      ) : failed ? (
        <LoadErrorState compact onRetry={refetch} />
      ) : searching && !visible.length ? null : visible.length === 0 ? (
        <View className="py-10 items-center gap-2">
          <Icon name="History" size={24} color="#A1A1AA" />
          <Text className="text-zinc-400 text-sm text-center">
            {t("communities.manage.log.empty", {
              defaultValue: "Nothing here yet.",
            })}
          </Text>
        </View>
      ) : (
        <View className="mt-1">
          {visible.map((entry) => (
            <LogRow key={entry.id} entry={entry} identities={identities} onPerson={onPerson} />
          ))}
          {remaining > 0 && (
            <TouchableOpacity style={styles.showMore} onPress={() => setLimit((n) => n + STEP)}>
              <Text style={styles.showMoreText}>
                {t("communities.manage.log.showMore", {
                  defaultValue: "Show more ({{value}})",
                  value: remaining,
                })}
              </Text>
            </TouchableOpacity>
          )}
          {remaining <= 0 && hasOlder && (
            <TouchableOpacity style={styles.showMore} disabled={loadingOlder} onPress={() => void loadOlder()}>
              {loadingOlder ? <ActivityIndicator color="#A1A1AA" size="small" /> : <Text style={styles.showMoreText}>{copy.older}</Text>}
            </TouchableOpacity>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 4, paddingBottom: 4 },
  filterChip: {
    paddingHorizontal: 12,
    // A fixed height, not vertical padding: text-only chips in a centred
    // horizontal ScrollView were measured into the strip's leftover height on
    // Android and rendered with their labels cut through the middle.
    height: 37,
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  filterChipActive: { backgroundColor: "#fff", borderColor: "#fff" },
  filterText: { color: "#a1a1aa", fontSize: 12, lineHeight: 16, fontWeight: "600" },
  filterTextActive: { color: "#000" },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  chipText: { color: "#d4d4d8", fontSize: 11, fontWeight: "600" },
  quote: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderLeftWidth: 2,
    borderLeftColor: "rgba(255,255,255,0.15)",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  showMore: {
    marginTop: 12,
    marginBottom: 4,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  showMoreText: { color: "#fff", fontSize: 13, fontWeight: "600" },
});
