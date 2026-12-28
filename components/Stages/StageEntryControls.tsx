import { ensureWalletSession } from '../../libs/wallet-session';
import { newStageChannelName } from '../../libs/stage-radio-show';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { stageRoomLabel, stageTopicLabel } from '../../i18n/stage-room-copy';
import React, { useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toastError } from "../../libs/toast";
import { withWalletHeader } from "../../libs/supabase-wallet-client";
import { supabase } from "../../services/supabase";
import { getAccountSummaries } from "../../services/user.service";
import { personName } from "../../libs/person-name";
import { formatCount } from "../../libs/format-count";
import Icon from "../ui/Icon";

import { STAGE_TOPICS, type StageTopic } from "../../libs/stage-topics";
import PageContentSkeleton from "../common/PageContentSkeleton";

function StageEntryControls({ spaceId, wallet, refreshSpaces }: { spaceId: string; wallet: string; refreshSpaces: () => Promise<void> }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const lockKey = ["stage-entry-lock", spaceId] as const;
  const requestsKey = ["stage-entry-requests", spaceId, wallet] as const;
  const lock = useQuery({
    queryKey: lockKey,
    // Read from the start, not only with the panel open: a locked room has
    // people waiting at the door whether or not the host is looking here.
    queryFn: async (): Promise<{ entry_locked: boolean; title: string; topic: string | null }> => {
      const { data, error } = await supabase.from("audio_spaces").select("entry_locked, title, topic").eq("id", spaceId).single();
      if (error) throw error;
      return data;
    },
  });
  const entryGate = useQuery({
    queryKey: ['stage-entry-gate'],
    enabled: expanded,
    staleTime: 60_000,
    queryFn: async () => {
      // A recognised Stage channel must exist before the new token gate issues a token.
      const { error } = await supabase.functions.invoke('agora-token', {
        body: { channelName: newStageChannelName(), role: 'subscriber' },
      });
      if (!(error instanceof FunctionsHttpError) || error.context.status !== 404) return false;
      const result = await error.context.json();
      return result?.error === 'Stage not found.';
    },
  });
  const pending = useQuery({
    queryKey: requestsKey,
    enabled: lock.data?.entry_locked === true,
    refetchInterval: lock.data?.entry_locked === true ? 10_000 : false,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await withWalletHeader(supabase.from("stage_entry_requests")
        .select("wallet_address").eq("space_id", spaceId).is("approved_at", null)
        .order("requested_at").limit(20), wallet);
      if (error) throw error;
      return (data ?? []).map((request) => request.wallet_address);
    },
  });
  const addresses = pending.data ?? [];
  const { data: profiles } = useQuery({
    queryKey: ["stage-entry-profiles", addresses],
    enabled: expanded && lock.data?.entry_locked === true && addresses.length > 0,
    // Keep the last names while the list refetches, so rows never flash blank.
    placeholderData: (previous) => previous,
    queryFn: () => getAccountSummaries(addresses),
    staleTime: 5 * 60_000,
  });
  const toggle = useMutation({
    mutationFn: async (patch: { entry_locked?: boolean; title?: string; topic?: StageTopic | null }) => {
      if (patch.entry_locked === true && entryGate.data !== true) throw new Error('Stage entry gate is unavailable');
      if (!await ensureWalletSession(wallet)) throw new Error('Stage host session unavailable');
      const { data, error } = await withWalletHeader(supabase.from('audio_spaces').update(patch)
        .eq("id", spaceId).eq("status", "live").select("entry_locked, title, topic").maybeSingle(), wallet);
      if (error || !data) throw error ?? new Error("Stage is no longer live");
      return data as { entry_locked: boolean; title: string; topic: string | null };
    },
    onSuccess: async (room, patch) => {
      // A read started when the panel opened can finish after the update.
      await queryClient.cancelQueries({ queryKey: lockKey, exact: true });
      queryClient.setQueryData(lockKey, room);
      // Broadcast updates can be missed while the host reconnects.
      void refreshSpaces().catch(() => undefined);
      if (patch.title !== undefined) setTitle(null);
    },
    onError: () => toastError(stageRoomLabel(t, 'entryUnavailable')),
  });
  const approve = useMutation({
    mutationFn: async (address: string) => {
      const { data, error } = await withWalletHeader(supabase.rpc("approve_stage_entry", {
        p_space_id: spaceId,
        p_wallet: address,
      }), wallet);
      if (error || !data) throw error ?? new Error("Entry request is no longer pending");
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: requestsKey }); },
    onError: () => toastError(stageRoomLabel(t, 'entryUnavailable')),
  });

  const waiting = lock.data?.entry_locked === true ? addresses.length : 0;
  const titleChanged = !!title?.trim() && title.trim() !== lock.data?.title;

  return (
    <View style={styles.group}>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
        activeOpacity={0.85} style={styles.toggle}>
        <Icon name={lock.data?.entry_locked ? "Lock" : "Settings"} size={15} color="rgba(255,255,255,0.85)" />
        <Text style={styles.toggleText}>{stageRoomLabel(t, 'entrySettings')}</Text>
        {/* People waiting to be let in, shown with the panel shut too. */}
        {waiting > 0 && (
          <View style={styles.badge}><Text style={styles.badgeText}>{formatCount(waiting)}</Text></View>
        )}
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={14} color="rgba(255,255,255,0.55)" />
      </TouchableOpacity>
      {expanded && (
        <View style={styles.panel}>
          {lock.isError && <Text accessibilityRole="alert" style={styles.text}>{stageRoomLabel(t, 'entryUnavailable')}</Text>}
          {lock.isLoading && <PageContentSkeleton section={false} shape="controls" count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />}
          {lock.data && (
            <>
              <Text style={styles.label}>{stageRoomLabel(t, 'editRoomTitle')}</Text>
              <View style={styles.row}>
                <TextInput value={title ?? lock.data.title} maxLength={100} onChangeText={setTitle}
                  accessibilityLabel={stageRoomLabel(t, 'editRoomTitle')} style={styles.input}
                  placeholderTextColor="rgba(255,255,255,0.35)" />
                <TouchableOpacity accessibilityRole="button" disabled={toggle.isPending || !titleChanged}
                  accessibilityState={{ disabled: toggle.isPending || !titleChanged }}
                  onPress={() => { if (title?.trim()) toggle.mutate({ title: title.trim() }); }}
                  activeOpacity={0.85} style={[styles.key, !titleChanged && styles.dim]}>
                  <Text style={styles.keyText}>{t("common.save")}</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.label}>{stageRoomLabel(t, 'roomTopic')}</Text>
              <View style={styles.topics}>
                {([null, ...STAGE_TOPICS] as const).map((topic) => {
                  const selected = (lock.data?.topic ?? null) === topic;
                  return (
                    <TouchableOpacity key={topic ?? "none"} accessibilityRole="button" accessibilityState={{ selected }}
                      disabled={toggle.isPending} onPress={() => toggle.mutate({ topic })}
                      activeOpacity={0.85}>
                      {/* The fill sits on an inner view: a fill on the pressable
                          itself is repainted as plain glass, which made the
                          picked topic look the same as the rest. */}
                      <View style={[styles.chip, selected && styles.chipOn]}>
                        <Text style={[styles.chipText, selected && styles.chipTextOn]}>{topic ? stageTopicLabel(t, topic) : stageRoomLabel(t, 'topicNone')}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {(entryGate.data === true || lock.data.entry_locked) && (
                <>
                  <TouchableOpacity accessibilityRole="button" disabled={toggle.isPending} onPress={() => toggle.mutate({ entry_locked: !lock.data?.entry_locked })}
                    accessibilityState={{ disabled: toggle.isPending }} activeOpacity={0.85} style={[styles.key, styles.wide]}>
                    <Icon name={lock.data.entry_locked ? "LockOpen" : "Lock"} size={15} color="#fff" />
                    <Text style={styles.keyText}>{lock.data.entry_locked ? stageRoomLabel(t, 'unlockEntry') : stageRoomLabel(t, 'lockEntry')}</Text>
                  </TouchableOpacity>
                  <Text style={styles.muted}>{stageRoomLabel(t, 'entryHelp')}</Text>
                </>
              )}
            </>
          )}
          {lock.data?.entry_locked === true && (
            <View style={styles.group}>
              {pending.isLoadingError && <Text accessibilityRole="alert" style={styles.text}>{stageRoomLabel(t, 'entryUnavailable')}</Text>}
              {!!pending.data && addresses.length === 0 && <Text style={styles.muted}>{stageRoomLabel(t, 'noEntryRequests')}</Text>}
              {addresses.map((address) => {
                const profile = profiles?.find((item) => item.address.toLowerCase() === address);
                return (
                  <View key={address} style={styles.request}>
                    {/* A name, or "Someone": never the raw address. */}
                    <Text style={[styles.text, styles.name]} numberOfLines={1}>{personName(profile)}</Text>
                    <TouchableOpacity accessibilityRole="button" disabled={approve.isPending} accessibilityState={{ disabled: approve.isPending }}
                      onPress={() => approve.mutate(address)} activeOpacity={0.85} style={styles.key}>
                      <Text style={styles.keyText}>{stageRoomLabel(t, 'approveEntry')}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

// The room re-renders on every reaction and voice level; nothing here changes then.
export default React.memo(StageEntryControls);

const styles = StyleSheet.create({
  group: { gap: 8 },
  toggle: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8,
    minHeight: 40, paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)",
  },
  toggleText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#111114", fontSize: 11, fontWeight: "700" },
  panel: { gap: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)", padding: 12 },
  label: { color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: "600" },
  text: { color: "#fff", fontSize: 13 },
  muted: { color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 17 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  request: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  name: { flex: 1 },
  input: {
    flex: 1, minHeight: 42, color: "#fff", fontSize: 14, paddingHorizontal: 12, paddingVertical: 8,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.06)",
  },
  key: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    minHeight: 42, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.14)",
  },
  wide: { alignSelf: "stretch" },
  keyText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  dim: { opacity: 0.45 },
  topics: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    minHeight: 34, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)",
  },
  chipOn: { backgroundColor: "#fff", borderColor: "#fff" },
  chipText: { color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: "500" },
  chipTextOn: { color: "#111114", fontWeight: "600" },
});
