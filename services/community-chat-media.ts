/**
 * Photos, GIFs and voice notes sent in your group, channel and community
 * chats, newest first. Reads `community_chat_messages` under your own
 * row-level access, so a private chat's media stays members-only. Twin of
 * riftn-web src/lib/community-chat-media.ts.
 */
import { supabase } from "./supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";

export type ChatMediaKind = "all" | "image" | "gif" | "voice";

export interface ChatMediaItem {
  id: string;
  communityId: string;
  kind: Exclude<ChatMediaKind, "all">;
  url: string;
  caption: string;
  sender: { address: string; name: string; avatarUrl: string | null };
  at: string;
}

export const CHAT_MEDIA_PAGE = 60;

interface Row {
  id: string;
  community_id: string;
  wallet_address: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  content: string | null;
  message_type: string;
  image_url: string | null;
  created_at: string;
}

export function toChatMediaItem(row: Row): ChatMediaItem | null {
  const kind = row.message_type === "image" || row.message_type === "gif" || row.message_type === "voice" ? row.message_type : null;
  // A GIF line keeps its url in content when image_url is empty.
  const url = row.image_url || (kind === "gif" ? row.content : null);
  if (!kind || !url || !/^https?:\/\//.test(url)) return null;
  return {
    id: row.id,
    communityId: row.community_id,
    kind,
    url,
    caption: kind === "image" ? (row.content ?? "").trim() : "",
    sender: {
      address: row.wallet_address,
      name: row.display_name || row.username || `${row.wallet_address.slice(0, 6)}…${row.wallet_address.slice(-4)}`,
      avatarUrl: row.avatar_url,
    },
    at: row.created_at,
  };
}

export async function fetchChatMedia(opts: {
  communityIds: string[];
  kind: ChatMediaKind;
  before?: string | null;
  walletAddress: string | null | undefined;
}): Promise<{ items: ChatMediaItem[]; next: string | null }> {
  if (!opts.communityIds.length) return { items: [], next: null };
  let query = (supabase as any)
    .from("community_chat_messages")
    .select("id,community_id,wallet_address,username,display_name,avatar_url,content,message_type,image_url,created_at")
    .in("community_id", opts.communityIds)
    .in("message_type", opts.kind === "all" ? ["image", "gif", "voice"] : [opts.kind])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHAT_MEDIA_PAGE);
  if (opts.before) query = query.lt("created_at", opts.before);
  const { data, error } = await withWalletHeader(query, opts.walletAddress ?? null);
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  return {
    items: rows.map(toChatMediaItem).filter((i): i is ChatMediaItem => !!i),
    next: rows.length === CHAT_MEDIA_PAGE ? rows[rows.length - 1].created_at : null,
  };
}
