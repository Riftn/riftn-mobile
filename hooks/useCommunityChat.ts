import { choiceClears, moveChoice } from "../libs/community-choices";
import { setCommunityReaction } from "../libs/community-reactions";
/**
 * Community chat data layer
 * =========================
 * Native port of web's use-community-chat.ts, against the same
 * `community_chat_messages` table, so a message sent on either client shows up
 * identically on the other. Structurally this is useTvChat plus the moderation
 * the community system needs: pinning, delete-anyone's-message, and the
 * restriction states (mute, slow mode, revoked send rights).
 *
 * Two things differ from useTvChat, both forced by the newer RLS:
 *
 * - The fetch carries the wallet header. A private community's history is no
 *   longer world-readable, so without it the list comes back empty for members
 *   too, silently.
 * - Private communities poll instead of relying on realtime. Replication
 *   evaluates the same SELECT policy but has no way to send a request header,
 *   so a private community receives no live events at all.
 */
import { chatPetSnackPing } from "../services/stream-pet.service";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { useTranslation as _useCopy } from 'react-i18next';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { useUser } from "../context/AuthContext";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import {
  deleteCommunityMessage,
  hiddenCommunityMessageIds,
  hideCommunityMessage,
  pinCommunityMessage,
} from "../services/communities.service";
import { communityErrorMessage } from "../libs/community-permissions";
import { notifyCommunityMentions } from "../libs/community-mention-notify";
import { COMMUNITY_CHAT_SEEN_INTERVAL_MS, markCommunityChatSeen, reportCommunityChatMessage, reportCommunityChatReaction } from "../libs/community-chat-notify";
import { lineWords } from "../libs/group-gift";
import { toastError, toastSuccess } from "../libs/toast";
import { createLogger } from "../libs/logger";
import type { CommunityChatMessage } from "../types/community";
import { useCommunityChatHistory } from "./useCommunityChatHistory";
import { updateCommunityChatCache, type CommunityChatHistory, type CommunityChatCursor, type CommunityChatPage } from "../libs/community-chat-history";
import { useIsScreenFocused } from "./useFocusedInterval";
import { useRoomChatReading } from "./useRoomChatSummaries";

const log = createLogger("useCommunityChat");


async function readCommunityPage({ communityId, walletAddress, cursor, anchorId, signal }: {
  communityId: string; walletAddress: string | null; cursor: CommunityChatCursor | null;
  anchorId: string | null; signal: AbortSignal;
}): Promise<CommunityChatPage<CommunityChatMessage>> {
  const { data, error } = await withWalletHeader(
    (supabase as any).rpc('community_chat_page_v1', {
      _community_id: communityId, _before_at: cursor?.created_at ?? null,
      _before_id: cursor?.id ?? null, _anchor_id: anchorId, _limit: 50,
    }).abortSignal(signal), walletAddress,
  );
  if (error) throw error;
  return data as CommunityChatPage<CommunityChatMessage>;
}

export function useCommunityChat(
  communityId: string | undefined,
  options?: { enabled?: boolean; isPrivate?: boolean },
) {
  const { t: _copy } = _useCopy();
  const user = useUser() as any;
  const queryClient = useQueryClient();
  const walletAddress = (user?.walletAddress || user?.address || "") || null;
  const focused = useIsScreenFocused();
  const active = !!communityId && (options?.enabled ?? true) && focused;
  const isPrivate = !!options?.isPrivate;

  const history = useCommunityChatHistory({
    communityId, walletAddress, isPrivate, enabled: active, readPage: readCommunityPage,
  });
  const { rawMessages: storedMessages, referenceMessages, messagesKey: key, isLoading } = history;

  // "Delete for me": ids this person hid. Everyone else still sees them.
  const hiddenKey = useMemo(() => ["community-chat-hidden", communityId, walletAddress?.toLowerCase() ?? ""], [communityId, walletAddress]);
  const { data: hiddenIds } = useQuery({
    queryKey: hiddenKey,
    queryFn: () => hiddenCommunityMessageIds(walletAddress!, communityId!).catch(() => [] as string[]),
    enabled: !!communityId && !!walletAddress,
    staleTime: 5 * 60_000,
  });
  const rawMessages = useMemo(() => {
    if (!hiddenIds?.length) return storedMessages;
    const hidden = new Set(hiddenIds);
    return storedMessages.filter((m) => !hidden.has(m.id));
  }, [storedMessages, hiddenIds]);

  // Clears this chat's unread number in the Messages list.
  useRoomChatReading(communityId, walletAddress, active);

  // While the chat is on screen its notification is cleared and new pings are
  // held (libs/community-chat-notify). Re-sent every minute, and it stops when
  // the screen loses focus, so walking away starts the pings again.
  useEffect(() => {
    if (!active || !walletAddress || !communityId) return;
    const ping = () => {
      void markCommunityChatSeen(communityId).then(() =>
        queryClient.invalidateQueries({ queryKey: ["notifications"] }));
    };
    ping();
    const timer = setInterval(ping, COMMUNITY_CHAT_SEEN_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, walletAddress, communityId, queryClient]);

  const messages: CommunityChatMessage[] = useMemo(() => {
    const byId = new Map([...referenceMessages, ...rawMessages].map((m) => [m.id, m]));
    return rawMessages.map((msg) => {
      if (!msg.reply_to_id) return msg;
      const parent = byId.get(msg.reply_to_id);
      if (!parent) return msg;
      return {
        ...msg,
        reply_to: {
          id: parent.id,
          content: lineWords(parent.content) || (parent.message_type === "gif" ? "GIF" : _copy("copy.d357175cfe89", { defaultValue: "Media" })),
          sender_name: parent.display_name || parent.username || _copy("copy.b512d97e7cbf", { defaultValue: "User" }),
        },
      };
    });
  }, [rawMessages, referenceMessages, _copy]);

  /**
   * Every pin we can see, newest first: pinned lines in the loaded pages plus
   * the newest pin the history read returns. The server sends only that one
   * pin with history, so older pins outside the loaded pages are not listed.
   */
  const pinnedMessages = useMemo(() => {
    const byId = new Map<string, CommunityChatMessage>();
    for (const m of [...(history.pinned ? [history.pinned] : []), ...messages]) if (m.pinned_at) byId.set(m.id, m);
    return [...byId.values()].sort((a, b) => (b.pinned_at ?? "").localeCompare(a.pinned_at ?? ""));
  }, [messages, history.pinned]);
  const pinnedMessage = pinnedMessages[0] ?? null;

  useEffect(() => {
    if (!active || isPrivate) return;
    const chan = supabase
      .channel(`community-chat-${communityId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "community_chat_messages",
          filter: `community_id=eq.${communityId}`,
        },
        (payload: any) => {
          const currentPin = queryClient.getQueryData<CommunityChatHistory<CommunityChatMessage>>(key)?.pages[0]?.pinned_message?.id;
          if ((payload.eventType === "UPDATE" && (payload.new.pinned_at || payload.new.id === currentPin))
            || (payload.eventType === "DELETE" && payload.old.id === currentPin)) {
            void queryClient.invalidateQueries({ queryKey: key });
          }
          if (payload.eventType === "INSERT" && !history.isHistoryWindow) {
            updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) => {
              if (old.some((m) => m.id === payload.new.id)) return old;
              return [...old, payload.new as CommunityChatMessage];
            });
          } else if (payload.eventType === "UPDATE") {
            updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) =>
              old.map((m) =>
                m.id === payload.new.id ? { ...m, ...(payload.new as CommunityChatMessage) } : m,
              ),
            );
          } else if (payload.eventType === "DELETE") {
            updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) =>
              old.filter((m) => m.id !== payload.old.id),
            );
          }
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void queryClient.invalidateQueries({ queryKey: key });
      });

    return () => {
      void supabase.removeChannel(chan);
    };
  }, [active, isPrivate, history.isHistoryWindow, communityId, queryClient, key]);

  const sendMessage = useCallback(
    async (content: string, replyToId?: string, media?: { type: "gif" | "voice" | "image" | "video_note" | "gift"; url?: string }) => {
      if (!communityId || !walletAddress) throw new Error(_copy("copy.bc30560b2f21", { defaultValue: "Sign in to send a message" }));
      const msg = {
        community_id: communityId,
        wallet_address: walletAddress.toLowerCase(),
        username: user?.username || null,
        display_name: user?.displayName || null,
        avatar_url: user?.avatarImageUrl || user?.avatarUrl || null,
        badge_balance: user?.badgeBalance ?? null,
        content,
        // Same shapes web writes: a GIF or voice note carries its URL in
        // image_url, and the body is empty (GIF) or the URL again (voice).
        message_type: media?.type ?? "text",
        image_url: media?.url ?? null,
        reply_to_id: replyToId || null,
        reactions: {},
      };

      const { data: inserted, error } = await withWalletHeader(
        supabase.from("community_chat_messages").insert(msg as any).select("*").single(),
        walletAddress,
      );
      if (error) {
        log.error("send failed", error);
        // Slow mode, mute and revoked send rights all arrive here as raised
        // conditions — say which one rather than a generic failure.
        toastError(communityErrorMessage(error, _copy("copy.66b8e077d85f", { defaultValue: "Couldn't send message" })));
        throw error;
      }
      // Chatting feeds your stream pet (the server caps it).
      chatPetSnackPing();
      if (inserted && !history.isHistoryWindow) {
        updateCommunityChatCache<CommunityChatMessage>(queryClient, key,
          old => old.some(row => row.id === (inserted as CommunityChatMessage).id)
            ? old : [...old, inserted as CommunityChatMessage]);
      }
      void queryClient.invalidateQueries({ queryKey: key });
      if (history.isHistoryWindow) void history.showLatest().catch(() => {});
      // Fire and forget: a failed notify must never read as a failed send.
      const messageId = (inserted as { id?: string } | null)?.id;
      if (messageId) {
        void reportCommunityChatMessage(communityId, messageId, walletAddress);
        void notifyCommunityMentions({ communityId, messageId, content, walletAddress });
      }
    },
    [communityId, walletAddress, user, history.isHistoryWindow, history.showLatest, queryClient, key, _copy],
  );

  const editMessage = useCallback(
    async (messageId: string, newContent: string) => {
      if (!walletAddress || !communityId) throw new Error(_copy("copy.fb948766d6ed", { defaultValue: "Sign in to edit a message" }));
      const trimmed = newContent.trim();
      if (!trimmed) return;

      const prev = queryClient.getQueryData<CommunityChatHistory<CommunityChatMessage>>(key);
      updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) =>
        old.map((m) => (m.id === messageId ? { ...m, content: trimmed } : m)),
      );

      const { error } = await withWalletHeader(
        supabase
          .from("community_chat_messages")
          .update({ content: trimmed } as any)
          .eq("id", messageId)
          .eq("wallet_address", walletAddress.toLowerCase()),
        walletAddress,
      );
      if (error) {
        log.error("edit failed", error);
        toastError(communityErrorMessage(error, _copy("copy.da8e926af644", { defaultValue: "Couldn't edit message" })));
        if (prev) queryClient.setQueryData(key, prev);
        // Rethrow like sendMessage does, so the composer can keep the revised
        // text for a retry instead of clearing it on a refusal.
        throw error;
      }
    },
    [walletAddress, communityId, queryClient, key, _copy],
  );

  const reactionWrite = useCallback(
    async (messageId: string, reactions: Record<string, string[]>, fallback: string, report: { emoji: string; removed: boolean; author?: string; clear?: string[] }) => {
      if (!walletAddress) return;
      const prev = queryClient.getQueryData<CommunityChatHistory<CommunityChatMessage>>(key);
      updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) =>
        old.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
      );

      const { error, reactions: saved } = await setCommunityReaction(
        messageId, report.emoji, !report.removed, report.clear ?? [], walletAddress,
        () => withWalletHeader(
          supabase
            .from("community_chat_messages")
            .update({ reactions } as any)
            .eq("id", messageId),
          walletAddress,
        ),
      );
      if (saved) {
        updateCommunityChatCache<CommunityChatMessage>(queryClient, key, (old = []) =>
          old.map((m) => (m.id === messageId ? { ...m, reactions: saved } : m)),
        );
      }
      if (error) {
        toastError(communityErrorMessage(error, fallback));
        if (prev) queryClient.setQueryData(key, prev);
      } else if (communityId && report.author && report.author.toLowerCase() !== walletAddress.toLowerCase()) {
        // The author sees the emoji in their Chat list until they open the chat.
        void reportCommunityChatReaction(communityId, messageId, report.emoji, walletAddress, report.removed);
      }
    },
    [walletAddress, queryClient, key, communityId],
  );

  // Read through a ref so the two reaction callbacks keep their identity when
  // a message arrives; they are handed down to every row of the chat.
  const rawMessagesRef = useRef(rawMessages);
  rawMessagesRef.current = rawMessages;

  const addReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!walletAddress) return;
      const msg = rawMessagesRef.current.find((m) => m.id === messageId);
      if (!msg) return;
      const previous = { ...(msg.reactions || {}) };
      const reactions = msg.message_type === "text" && !msg.edited_at
        ? moveChoice(previous, msg.content || "", emoji, walletAddress) : previous;
      const addresses = reactions[emoji] || [];
      if (addresses.some((a) => a.toLowerCase() === walletAddress.toLowerCase())) return;
      reactions[emoji] = [...addresses, walletAddress.toLowerCase()];
      const clear = msg.message_type === "text" && !msg.edited_at ? choiceClears(msg.content || "", emoji) : [];
      await reactionWrite(messageId, reactions, _copy("copy.13931898084d", { defaultValue: "Couldn't react" }), { emoji, removed: false, author: msg.wallet_address, clear });
    },
    [walletAddress, reactionWrite, _copy],
  );

  const removeReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!walletAddress) return;
      const msg = rawMessagesRef.current.find((m) => m.id === messageId);
      if (!msg) return;
      const reactions = { ...(msg.reactions || {}) };
      const addresses = reactions[emoji] || [];
      reactions[emoji] = addresses.filter((a) => a.toLowerCase() !== walletAddress.toLowerCase());
      if (reactions[emoji].length === 0) delete reactions[emoji];
      await reactionWrite(messageId, reactions, _copy("copy.bf206a215a1f", { defaultValue: "Couldn't remove reaction" }), { emoji, removed: true, author: msg.wallet_address });
    },
    [walletAddress, reactionWrite, _copy],
  );

  /** Own message, or a moderator deleting anyone's. Raises on refusal. */
  const deleteMessage = useCallback(
    async (messageId: string) => {
      if (!walletAddress || !communityId) return;
      const prev = queryClient.getQueryData<CommunityChatHistory<CommunityChatMessage>>(key);
      updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) =>
        old.filter((m) => m.id !== messageId),
      );
      try {
        await deleteCommunityMessage(walletAddress, messageId);
      } catch (error) {
        log.error("delete failed", error);
        toastError(communityErrorMessage(error, _copy("copy.5ce4aeba4357", { defaultValue: "Couldn't delete message" })));
        if (prev) queryClient.setQueryData(key, prev);
      }
    },
    [walletAddress, communityId, queryClient, key, _copy],
  );

  /** Delete for me: any message, gone from your view only. */
  const hideMessage = useCallback(
    async (messageId: string) => {
      if (!walletAddress || !communityId) return;
      const prev = queryClient.getQueryData<string[]>(hiddenKey);
      queryClient.setQueryData<string[]>(hiddenKey, (old = []) => (old.includes(messageId) ? old : [...old, messageId]));
      try {
        await hideCommunityMessage(walletAddress, messageId);
      } catch (error) {
        log.error("hide failed", error);
        toastError(_copy("msgDelete.failed", { defaultValue: "Could not delete the message" }));
        queryClient.setQueryData(hiddenKey, prev ?? []);
      }
    },
    [walletAddress, communityId, queryClient, hiddenKey, _copy],
  );

  const setPinned = useCallback(
    async (messageId: string, pinned: boolean) => {
      if (!walletAddress || !communityId) return;
      try {
        await pinCommunityMessage(walletAddress, messageId, pinned);
        updateCommunityChatCache<CommunityChatMessage>(queryClient,key, (old = []) =>
          old.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  pinned_at: pinned ? new Date().toISOString() : null,
                  pinned_by: pinned ? walletAddress.toLowerCase() : null,
                }
              : m,
          ),
        );
        void queryClient.invalidateQueries({ queryKey: key });
        toastSuccess(pinned ? _copy("copy.480e61cdab71", { defaultValue: "Message pinned" }) : _copy("copy.dc1e29e33dc7", { defaultValue: "Message unpinned" }));
      } catch (error) {
        toastError(
          communityErrorMessage(error, pinned ? _copy("copy.675c5fe95089", { defaultValue: "Couldn't pin message" }) : _copy("copy.3b69de078742", { defaultValue: "Couldn't unpin message" })),
        );
      }
    },
    [walletAddress, communityId, queryClient, key, _copy],
  );

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["community-chat-messages", communityId] });
  }, [queryClient, communityId]);

  // Someone the user blocked disappears from the chat at once (App Store 1.2).
  const blockedVersion = useBlockedAuthorsVersion();
  const visibleMessages = useMemo(
    () => messages.filter((m) => !isAuthorBlocked(m.wallet_address)),
    // blockedVersion re-runs the filter when the block list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, blockedVersion],
  );

  return {
    ...history,
    messages: visibleMessages,
    pinnedMessage,
    pinnedMessages,
    isLoading,
    sendMessage,
    editMessage,
    deleteMessage,
    hideMessage,
    setPinned,
    addReaction,
    removeReaction,
    refresh,
  };
}
