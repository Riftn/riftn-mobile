/**
 * Event chat, a port of dehubweb's use-event-chat: the last 200 messages of
 * `event_chat_messages`, kept live over a realtime channel, with send, edit
 * and emoji reactions. Writes carry the wallet header RLS checks.
 */
import { useCallback, useEffect, useMemo } from "react";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "../services/supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { toastError } from "../libs/toast";

export interface EventChatMessage {
  id: string;
  event_id: string;
  wallet_address: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  badge_balance: number | null;
  content: string;
  message_type: string;
  image_url: string | null;
  reply_to_id: string | null;
  reactions: Record<string, string[]>;
  created_at: string;
  reply_to?: { id: string; content: string; sender_name: string };
}

const QUERY_KEY = "event-chat-messages";

export interface ChatProfile {
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  badgeBalance?: number;
}

export function useEventChat(eventId: string | undefined, walletAddress: string | null | undefined, restricted = false) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const key = useMemo(() => [QUERY_KEY, eventId, walletAddress?.toLowerCase()], [eventId, walletAddress]);

  const { data: raw = [], isLoading } = useQuery({
    queryKey: key,
    enabled: !!eventId,
    refetchInterval: restricted ? 5000 : false,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await withWalletHeader(supabase
        .from("event_chat_messages" as any)
        .select("*")
        .eq("event_id", eventId!)
        .order("created_at", { ascending: false })
        .limit(200), walletAddress);
      if (error) throw error;
      // The newest 200, shown oldest first.
      return ((data || []) as unknown as EventChatMessage[]).reverse();
    },
  });

  const messages = useMemo<EventChatMessage[]>(
    () => {
      // One lookup table for the whole list: a scan per reply was 200 x 200
      // on every refetch of a busy chat. Built only when a reply needs it.
      let byId: Map<string, EventChatMessage> | null = null;
      return raw.map((msg) => {
        if (!msg.reply_to_id) return msg;
        if (!byId) {
          byId = new Map();
          // First row wins, as find() did.
          for (const m of raw) if (!byId.has(m.id)) byId.set(m.id, m);
        }
        const parent = byId.get(msg.reply_to_id);
        if (!parent) return msg;
        return {
          ...msg,
          reply_to: {
            id: parent.id,
            content: parent.content || (parent.message_type === "gif" ? t("emojiPicker.tabGif") : t("communities.chatPanel.mediaMessage")),
            sender_name: parent.display_name || parent.username || t("liveChat.user"),
          },
        };
      });
    },
    [raw, t],
  );

  useEffect(() => {
    if (!eventId) return;
    const channel = supabase
      .channel(`event-chat-${eventId}`)
      .on(
        "postgres_changes" as any,
        { event: "*", schema: "public", table: "event_chat_messages", filter: `event_id=eq.${eventId}` },
        () => { void queryClient.invalidateQueries({ queryKey: key }); },
      )
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED") queryClient.invalidateQueries({ queryKey: key });
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, key, queryClient]);

  const sendMessage = useCallback(
    async (content: string, replyToId?: string, profile?: ChatProfile) => {
      if (!eventId || !walletAddress) throw new Error("Sign in to send a message");
      const { error } = await withWalletHeader(
        supabase.from("event_chat_messages" as any).insert({
          event_id: eventId,
          wallet_address: walletAddress.toLowerCase(),
          username: profile?.username || null,
          display_name: profile?.displayName || null,
          avatar_url: profile?.avatarUrl || null,
          badge_balance: profile?.badgeBalance || null,
          content,
          message_type: "text",
          image_url: null,
          reply_to_id: replyToId || null,
          reactions: {},
        } as any),
        walletAddress,
      );
      if (error) {
        toastError(t("copy.66b8e077d85f", { defaultValue: "Failed to send message" }));
        throw error;
      }
      await queryClient.invalidateQueries({ queryKey: key });
    },
    [eventId, walletAddress, queryClient, key, t],
  );

  const setReaction = useCallback(async (messageId: string, emoji: string, add: boolean) => {
    if (!eventId || !walletAddress) return;
    const { error } = await withWalletHeader(supabase.rpc('set_event_chat_reaction' as any, {
      p_event: eventId, p_message: messageId, p_emoji: emoji, p_add: add,
    } as any), walletAddress);
    if (error) toastError(error);
    await queryClient.invalidateQueries({ queryKey: key });
  }, [eventId, walletAddress, queryClient, key]);
  const addReaction = useCallback((id: string, emoji: string) => setReaction(id, emoji, true), [setReaction]);
  const removeReaction = useCallback((id: string, emoji: string) => setReaction(id, emoji, false), [setReaction]);

  const editMessage = useCallback(
    async (messageId: string, newContent: string) => {
      const trimmed = newContent.trim();
      if (!walletAddress || !eventId || !trimmed) return false;
      queryClient.setQueryData<EventChatMessage[]>(key, (old = []) =>
        old.map((m) => (m.id === messageId ? { ...m, content: trimmed } : m)),
      );
      const { error } = await withWalletHeader(
        supabase
          .from("event_chat_messages" as any)
          .update({ content: trimmed } as any)
          .eq("id", messageId)
          .eq("wallet_address", walletAddress.toLowerCase()),
        walletAddress,
      );
      if (error) {
        toastError(t("copy.da8e926af644", { defaultValue: "Failed to edit message" }));
        queryClient.invalidateQueries({ queryKey: key });
        return false;
      }
      return true;
    },
    [walletAddress, eventId, key, queryClient, t],
  );

  // Someone the user blocked disappears from the chat at once (App Store 1.2).
  const blockedVersion = useBlockedAuthorsVersion();
  const visibleMessages = useMemo(
    () => messages.filter((m) => !isAuthorBlocked(m.wallet_address)),
    // blockedVersion re-runs the filter when the block list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, blockedVersion],
  );

  return { messages: visibleMessages, isLoading, sendMessage, editMessage, addReaction, removeReaction };
}
