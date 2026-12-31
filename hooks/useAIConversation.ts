import { useTranslation as _useCopy } from 'react-i18next';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { useDraftConversation } from './useDraftConversation';
/**
 * Assistant conversation storage.
 * ===============================
 * Two tiers, and both matter:
 *
 *  - **AsyncStorage** stays the primary read. It is instant, it works offline,
 *    and it is where every conversation this app has ever saved already lives.
 *  - **Supabase** (`ai_conversations` / `ai_messages`) is what web writes to, so
 *    mirroring there is what makes a thread started on the desktop appear on the
 *    phone and vice versa. That was the whole gap: history was device-local, so
 *    the two apps showed different lists for the same account.
 *
 * Same shape as `useDrafts`: every remote call fails soft, so a signed-out or
 * offline user gets exactly the behaviour this hook had before the mirror
 * existed. Nothing here surfaces a remote error to the caller.
 *
 * Media follows web: a `data:` URL is uploaded to the public
 * `ai-media-uploads` bucket and the row stores the resulting https URL. Writing
 * the data URL into the row instead would put a multi-megabyte string in the
 * database and break the web client's own history view.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabase';
import { withWalletHeader } from '../libs/supabase-wallet-client';
import { materialise } from '../libs/assistantMedia';
import { fileExtension, uploadLocalFileToBucket } from '../libs/storage-upload';
import { createLogger } from '../libs/logger';
import type { AIChatMessage, AIPostContext } from '../services/ai.service';

const log = createLogger('useAIConversation');

export interface ConversationEntry {
  id: string;
  title: string;
  updatedAt: number;
  postId?: string;
  /** `ai_conversations.id`, once this thread has been mirrored. */
  remoteId?: string;
  /** True for a thread that only exists on the server (started on web). */
  remoteOnly?: boolean;
}

export interface ConversationData {
  messages: AIChatMessage[];
  mirrored?: number;
  postContext?: AIPostContext;
  remoteId?: string;
}

const INDEX_KEY = (uid: string) => `ai_assistant_convs_${uid.toLowerCase()}`;
const DATA_KEY = (uid: string, cid: string) =>
  `ai_assistant_conv_${uid.toLowerCase()}_${cid}`;

// AskAISheet legacy prefix for scanning post-based chats
const POST_CHAT_PREFIX = 'ai_chat_';

/** How many remote threads the history sheet lists, matching web's limit. */
const REMOTE_LIMIT = 50;

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function readIndex(userId: string): Promise<ConversationEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY(userId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function writeIndex(userId: string, entries: ConversationEntry[]) {
  await AsyncStorage.setItem(INDEX_KEY(userId), JSON.stringify(entries));
}

async function readConversation(
  userId: string,
  convId: string,
): Promise<ConversationData | null> {
  try {
    const raw = await AsyncStorage.getItem(DATA_KEY(userId, convId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function writeConversation(
  userId: string,
  convId: string,
  data: ConversationData,
) {
  await AsyncStorage.setItem(DATA_KEY(userId, convId), JSON.stringify(data));
}

/**
 * Generated media arrives as a multi-megabyte `data:` URL. Writing that into
 * AsyncStorage broke Android: the whole store is capped at 6 MB, and a single
 * row over the 2 MB cursor window cannot be read back, so saving failed and
 * reloading the thread returned nothing. Swap each data URL for a cache file
 * path before the write; the file is written once per data URL and reused.
 */
async function slimForStorage(
  messages: AIChatMessage[],
  files: Map<string, string>,
): Promise<AIChatMessage[]> {
  const swap = async (
    url: string | undefined,
    kind: 'image' | 'video' | 'audio',
  ): Promise<string | undefined> => {
    if (!url || !url.startsWith('data:')) return url;
    const cached = files.get(url);
    if (cached) return cached;
    try {
      const local = await materialise(url, kind);
      files.set(url, local);
      return local;
    } catch (err) {
      log.error('media materialise failed:', err);
      return undefined;
    }
  };
  return Promise.all(
    messages.map(async (m) => {
      if (
        !m.imageUrl?.startsWith('data:') &&
        !m.videoUrl?.startsWith('data:') &&
        !m.audioUrl?.startsWith('data:')
      ) {
        return m;
      }
      return {
        ...m,
        imageUrl: await swap(m.imageUrl, 'image'),
        videoUrl: await swap(m.videoUrl, 'video'),
        audioUrl: await swap(m.audioUrl, 'audio'),
      };
    }),
  );
}

/**
 * Scan legacy AskAISheet keys to include post-based chats in history.
 * Keys are `ai_chat_{userId}_{postId}`.
 */
async function scanPostChats(userId: string): Promise<ConversationEntry[]> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const prefix = `${POST_CHAT_PREFIX}${userId.toLowerCase()}_`;
    const matchingKeys = allKeys.filter((k) => k.startsWith(prefix));
    const entries: ConversationEntry[] = [];
    // All the reads go out together; one after the other, each waited a full
    // round trip to storage. A key that fails to read is skipped, as before.
    const raws = await Promise.all(
      matchingKeys.map((key) => AsyncStorage.getItem(key).catch(() => null)),
    );

    for (let i = 0; i < matchingKeys.length; i++) {
      const postId = matchingKeys[i].slice(prefix.length);
      try {
        const raw = raws[i];
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const messages: AIChatMessage[] = Array.isArray(parsed)
          ? parsed
          : parsed.messages || [];
        if (messages.length === 0) continue;

        const firstAssistant = messages.find((m: AIChatMessage) => m.role === 'assistant');
        const title = firstAssistant
          ? firstAssistant.content.slice(0, 60).replace(/\n/g, ' ')
          : _translateCopy("copy.5b930d003d06", { defaultValue: "Post chat" });

        entries.push({
          id: `post_${postId}`,
          title,
          updatedAt: 0,
          postId,
        });
      } catch {}
    }
    return entries;
  } catch {
    return [];
  }
}

/* ── Supabase mirror ─────────────────────────────────────────────────────── */

/**
 * Upload a `data:` URL and return its public https URL. Anything already
 * addressable passes through; a failure returns null so the row is still
 * written, just without the media.
 */
async function persistMediaUrl(
  url: string | undefined | null,
  kind: 'image' | 'video' | 'audio',
): Promise<string | null> {
  if (!url) return null;
  if (!url.startsWith('data:')) return url;
  try {
    const local = await materialise(url, kind);
    const ext = fileExtension({ uri: local }, kind === 'video' ? 'mp4' : 'png');
    const path = `assistant/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    return await uploadLocalFileToBucket({ bucket: 'ai-media-uploads', path, uri: local });
  } catch (err) {
    log.error('media upload failed:', err);
    return null;
  }
}

// Stable UUIDs let Postgres acknowledge a retry whose first response was lost.
function mirrorId(...parts: (string | number)[]): string {
  const bytes = sha256(utf8ToBytes(JSON.stringify(parts))).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 0x80;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const hex = bytesToHex(bytes);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

async function createRemoteConversation(
  wallet: string,
  firstMessage: string,
  localId: string,
): Promise<string | null> {
  try {
    const title =
      firstMessage.length > 50 ? `${firstMessage.substring(0, 50)}...` : firstMessage;
    const id = mirrorId("conversation", wallet.toLowerCase(), localId);
    const { error } = await withWalletHeader(
      supabase.from('ai_conversations').upsert({ id, wallet_address: wallet.toLowerCase(), title },
        { onConflict: 'id', ignoreDuplicates: true }), wallet,
    );
    if (error) throw error;
    return id;
  } catch (err) {
    log.error('remote conversation create failed:', err);
    return null;
  }
}

async function appendRemoteMessage(
  wallet: string,
  remoteId: string,
  message: AIChatMessage,
  position: number,
): Promise<boolean> {
  try {
    const [imageUrl, videoUrl, audioUrl, attachedImage] = await Promise.all([
      persistMediaUrl(message.imageUrl, 'image'),
      persistMediaUrl(message.videoUrl, 'video'),
      persistMediaUrl(message.audioUrl, 'audio'),
      persistMediaUrl(message.attachedImage, 'image'),
    ]);

    const { error } = await withWalletHeader(
      supabase.from('ai_messages').upsert({
        id: mirrorId(remoteId, message.id ?? position),
        conversation_id: remoteId,
        role: message.role,
        // The column is NOT NULL and an image-only turn has no text, which is
        // why web writes this placeholder rather than an empty string.
        content: message.content || '(image)',
        image_url: imageUrl,
        video_url: videoUrl,
        audio_url: audioUrl,
        attached_image: attachedImage,
      }, { onConflict: "id", ignoreDuplicates: true }),
      wallet,
    );
    if (error) throw error;

    await withWalletHeader(
      supabase
        .from('ai_conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', remoteId),
      wallet,
    );
    return true;
  } catch (err) {
    log.error('remote message append failed:', err);
    return false;
  }
}

/** Null when the account's list could not be read: that is not the same as having no threads. */
async function fetchRemoteConversations(wallet: string): Promise<ConversationEntry[] | null> {
  try {
    const { data, error } = await withWalletHeader(
      supabase
        .from('ai_conversations')
        .select('id, title, updated_at')
        .order('updated_at', { ascending: false })
        .limit(REMOTE_LIMIT),
      wallet,
    );
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: `remote_${row.id}`,
      remoteId: row.id,
      remoteOnly: true,
      title: row.title || _translateCopy("copy.ccca18175753", { defaultValue: "Conversation" }),
      updatedAt: row.updated_at ? Date.parse(row.updated_at) : 0,
    }));
  } catch (err) {
    log.error('remote conversation list failed:', err);
    return null;
  }
}

async function fetchRemoteMessages(
  wallet: string,
  remoteId: string,
): Promise<AIChatMessage[]> {
  try {
    const { data, error } = await withWalletHeader(
      supabase
        .from('ai_messages')
        .select('role, content, image_url, video_url, audio_url, attached_image, created_at')
        .eq('conversation_id', remoteId)
        .order('created_at', { ascending: true }),
      wallet,
    );
    if (error) throw error;
    return (data || []).map((row: any) => ({
      role: row.role === 'assistant' ? 'assistant' : 'user',
      content: row.content === '(image)' ? '' : row.content || '',
      ...(row.image_url ? { imageUrl: row.image_url } : {}),
      ...(row.video_url ? { videoUrl: row.video_url } : {}),
      ...(row.audio_url ? { audioUrl: row.audio_url } : {}),
      ...(row.attached_image ? { attachedImage: row.attached_image } : {}),
    })) as AIChatMessage[];
  } catch (err) {
    log.error('remote message fetch failed:', err);
    return [];
  }
}

export interface AssistantMediaItem {
  id: string;
  url: string;
  type: 'image' | 'video' | 'audio';
  conversationId: string;
  createdAt: string;
}

/**
 * Everything the assistant has generated for this account, newest first — the
 * media tab web's history drawer opens with. Reads the server rather than the
 * local index so media made on the desktop shows up too.
 */
export async function fetchAssistantMedia(wallet: string): Promise<AssistantMediaItem[]> {
  try {
    const { data: convs, error: convError } = await withWalletHeader(
      supabase
        .from('ai_conversations')
        .select('id')
        .order('updated_at', { ascending: false })
        .limit(REMOTE_LIMIT),
      wallet,
    );
    if (convError) throw convError;
    const ids = (convs || []).map((row: any) => row.id);
    if (ids.length === 0) return [];

    const { data, error } = await withWalletHeader(
      supabase
        .from('ai_messages')
        .select('id, image_url, video_url, audio_url, conversation_id, created_at')
        .in('conversation_id', ids)
        .or('image_url.neq.,video_url.neq.,audio_url.neq.')
        .order('created_at', { ascending: false })
        .limit(200),
      wallet,
    );
    if (error) throw error;

    const items: AssistantMediaItem[] = [];
    for (const row of data || []) {
      const base = { conversationId: row.conversation_id, createdAt: row.created_at };
      if (row.image_url) {
        items.push({ id: `${row.id}-img`, url: row.image_url, type: 'image', ...base });
      }
      if (row.video_url) {
        items.push({ id: `${row.id}-vid`, url: row.video_url, type: 'video', ...base });
      }
      if (row.audio_url) {
        items.push({ id: `${row.id}-aud`, url: row.audio_url, type: 'audio', ...base });
      }
    }
    return items;
  } catch (err) {
    log.error('media fetch failed:', err);
    throw err;
  }
}

type WriteContext = { id: string | null; remote: string | null; mirrored: number };

export function useAIConversation(userId: string, surface = 'assistant') {
  const draftSession = useDraftConversation(surface);
  const { t: _copy } = _useCopy();
  const conversationId = draftSession.id;
  // Live copy for saveMessage. The reply is committed by a callback captured
  // before the first save assigned an id, so reading the state value there
  // minted a second id and wrote the thread twice.
  const conversationIdRef = useRef<string | null>(conversationId);
  // data URL -> cache file path, so a thread saved on every turn does not
  // rewrite the same image to disk each time (see slimForStorage).
  const dataUrlFilesRef = useRef(new Map<string, string>());
  const selectionVersion = useRef(0);
  const [restoring, setRestoring] = useState(!!conversationId);
  const historyIndexLoaded = useRef(false);
  const updateConversationId = useCallback((id: string | null) => {
    selectionVersion.current += 1;
    setRestoring(false);
    conversationIdRef.current = id;
    if (id === null) draftSession.start();
    else draftSession.select(id);
  }, [draftSession.start, draftSession.select]);
  /** The live conversation id, for work that outlives the render it started in. */
  const getConversationId = useCallback(() => conversationIdRef.current, []);
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [conversations, setConversations] = useState<ConversationEntry[]>([]);
  const [postContext, setPostContext] = useState<AIPostContext | undefined>();
  const [loading, setLoading] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const isMounted = useRef(true);
  /** Remote id for the open thread, so each turn appends to the same row set. */
  const remoteIdRef = useRef<string | null>(null);
  /** How many turns of the open thread have already been mirrored. */
  const mirroredCountRef = useRef(0);
  const signedIn = !!userId && userId !== 'anon';

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  /** The thread that was open last time, until it has been put back on screen. */
  const restoreId = useRef(conversationId);
  const loadConversationRef = useRef<(entry: ConversationEntry) => Promise<void>>(async () => {});

  const refreshConversations = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const localRead = Promise.all([readIndex(userId), scanPostChats(userId)]);
      const remoteRead = signedIn ? fetchRemoteConversations(userId) : Promise.resolve([]);
      // A thread saved on this phone is put back as soon as the local list is
      // read. It used to wait for the server's list as well, so on a slow
      // connection the page opened empty and Send did nothing until that
      // request came back. The list itself still appears once, complete.
      void localRead.then(([localIndex, localPostChats]) => {
        const id = restoreId.current;
        if (!id || conversationIdRef.current !== id || !isMounted.current) return;
        const entry = localIndex.find((item) => item.id === id)
          ?? localPostChats.find((item) => item.id === id);
        if (!entry) return;
        restoreId.current = null;
        void loadConversationRef.current(entry);
      }, () => { /* a failed read is handled by the await below */ });
      const [[index, postChats], remote] = await Promise.all([localRead, remoteRead]);
      // Local wins on a collision: it holds the media URIs and needs no network.
      const localRemoteIds = new Set(
        index.map((e) => e.remoteId).filter(Boolean) as string[],
      );
      const seenIds = new Set(index.map((e) => e.id));
      const merged = [
        ...index,
        ...postChats.filter((p) => !seenIds.has(p.id)),
        ...(remote ?? []).filter((r) => !localRemoteIds.has(r.remoteId!)),
      ];
      merged.sort((a, b) => b.updatedAt - a.updatedAt);
      if (isMounted.current) { setConversations(merged); setHistoryFailed(remote === null); }
    } catch (err) {
      log.error('Failed to load conversations', err);
      if (isMounted.current) setHistoryFailed(true);
    } finally {
      historyIndexLoaded.current = true;
      if (isMounted.current) setLoading(false);
    }
  }, [userId, signedIn]);

  useEffect(() => {
    refreshConversations();
  }, [refreshConversations]);

  const startNewConversation = useCallback(() => {
    updateConversationId(null);
    setMessages([]);
    setPostContext(undefined);
    remoteIdRef.current = null;
    mirroredCountRef.current = 0;
  }, [updateConversationId]);

  /**
   * Put a turn on screen without saving it.
   *
   * Used to re-inject the placeholder for a render that outlived the app: the
   * job is real and already paid for, but a "generating…" stub is not worth a
   * conversation of its own. It gets persisted when the result lands and the
   * turn is patched.
   */
  const appendLocalMessage = useCallback((message: AIChatMessage) => {
    setMessages((prev) =>
      prev.some((m) => m.id && m.id === message.id) ? prev : [...prev, message],
    );
    // Deliberately not counted as mirrored: when the job finishes and the turn
    // is patched, the *finished* version is what gets written to the server.
  }, []);

  const loadConversation = useCallback(
    async (entry: ConversationEntry) => {
      if (!userId) return;
      updateConversationId(entry.id);
      const version = selectionVersion.current;
      setRestoring(true);
      try {

      // Post-based chats stored in legacy format
      if (entry.postId) {
        const legacyKey = `${POST_CHAT_PREFIX}${userId.toLowerCase()}_${entry.postId}`;
        try {
          const raw = await AsyncStorage.getItem(legacyKey);
      if (!isMounted.current || version !== selectionVersion.current) return;
          if (raw) {
            const parsed = JSON.parse(raw);
            const msgs: AIChatMessage[] = Array.isArray(parsed)
              ? parsed
              : parsed.messages || [];
            const ctx: AIPostContext | undefined = Array.isArray(parsed)
              ? undefined
              : parsed.postContext;
            setMessages(msgs);
            setPostContext(ctx);
            remoteIdRef.current = null;
            mirroredCountRef.current = msgs.length;
          }
        } catch (err) {
          log.error('Failed to load post chat', err);
        }
        return;
      }

      // A thread that only exists on the server — started on web, or on another
      // device.
      if (entry.remoteOnly && entry.remoteId) {
        const msgs = await fetchRemoteMessages(userId, entry.remoteId);
      if (!isMounted.current || version !== selectionVersion.current) return;
        setMessages(msgs);
        setPostContext(undefined);
        remoteIdRef.current = entry.remoteId;
        mirroredCountRef.current = msgs.length;
        return;
      }

      // Standard local conversation
      const data = await readConversation(userId, entry.id);
      if (!isMounted.current || version !== selectionVersion.current) return;
      if (data) {
        setMessages(data.messages);
        setPostContext(data.postContext);
        remoteIdRef.current = data.remoteId ?? entry.remoteId ?? null;
        mirroredCountRef.current = data.mirrored ?? (remoteIdRef.current ? data.messages.length : 0);
        if (signedIn && mirroredCountRef.current < data.messages.length) {
          const context = { id: entry.id, remote: remoteIdRef.current, mirrored: mirroredCountRef.current };
          const current = () => isMounted.current && version === selectionVersion.current;
          const replay = () => current()
            ? persistRef.current(data.messages, entry.id, current, context, userId, data.postContext)
            : Promise.resolve();
          saveQueue.current = saveQueue.current.then(replay, replay).catch(err => log.warn('Mirror retry failed', err));
        }
      }
      } finally { if (isMounted.current && version === selectionVersion.current) setRestoring(false); }
    },
    [userId, signedIn, updateConversationId],
  );

  loadConversationRef.current = loadConversation;
  useEffect(() => {
    const id = restoreId.current;
    if (!id || conversationIdRef.current !== id) return;
    const entry = conversations.find(item => item.id === id);
    if (!entry) {
      if (historyIndexLoaded.current) { restoreId.current = null; setRestoring(false); }
      return;
    }
    restoreId.current = null;
    void loadConversation(entry);
  }, [conversations, loading, loadConversation]);

  // Bind pending replies to the logical draft they started in, even after New Chat.
  const writeKey = `${userId}|${draftSession.draft}`;
  const liveWriteKey = useRef(writeKey);
  liveWriteKey.current = writeKey;
  const writeContexts = useRef(new Map<string, WriteContext>());
  if (!writeContexts.current.has(writeKey)) writeContexts.current.set(writeKey, { id: conversationId, remote: null, mirrored: 0 });
  const writeContext = writeContexts.current.get(writeKey)!;
  if (conversationId) writeContext.id = conversationId;
  const writeVersion = selectionVersion.current;
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const persistRef = useRef<(m: AIChatMessage[], cid: string, isCurrent: () => boolean, ctx: WriteContext, account: string, post: AIPostContext | undefined) => Promise<void>>(async () => {});
  const saveMessage = useCallback(
    (newMessages: AIChatMessage[]): Promise<void> => {
      if (!userId) return Promise.resolve();
      const isCurrent = () => liveWriteKey.current === writeKey && selectionVersion.current === writeVersion;
      // The screen updates now; the upload and storage writes queue behind any
      // earlier save, so a caller that does not wait cannot race the next turn.
      if (isCurrent()) setMessages(newMessages);
      let cid = writeContext.id;
      if (!cid) {
        cid = generateId();
        writeContext.id = cid;
        if (isCurrent()) conversationIdRef.current = cid;
        draftSession.assign(cid);
      }
      const context = writeContext, account = userId, post = postContext;
      const persist = () => persistRef.current(newMessages, cid!, isCurrent, context, account, post);
      const run = saveQueue.current.then(persist, persist);
      saveQueue.current = run.catch(() => {});
      return run;
    },
    [userId, writeKey, writeVersion, writeContext, draftSession.assign, postContext],
  );
  const persistMessages = useCallback(
    async (newMessages: AIChatMessage[], cid: string, isCurrent: () => boolean, writeContext: WriteContext, userId: string, postContext: AIPostContext | undefined) => {
      if (isCurrent()) {
        writeContext.remote = remoteIdRef.current;
        writeContext.mirrored = mirroredCountRef.current;
      }
      const now = Date.now();

      // Mirror before writing the index, so the entry lands with its remoteId
      // and a later turn does not create a second remote thread.
      const newlyAdded = newMessages.slice(writeContext.mirrored);
      if (signedIn && newlyAdded.length > 0) {
        if (!writeContext.remote) {
          const firstUser = newMessages.find((m) => m.role === 'user');
          writeContext.remote = await createRemoteConversation(
            userId,
            firstUser?.content || 'New conversation',
            cid,
          );
        }
        if (writeContext.remote) {
          for (const message of newlyAdded) {
            if (!await appendRemoteMessage(userId, writeContext.remote, message, writeContext.mirrored)) break;
            writeContext.mirrored++;
          }
        }
      }
      if (isCurrent()) {
        remoteIdRef.current = writeContext.remote;
        mirroredCountRef.current = writeContext.mirrored;
      }

      await writeConversation(userId, cid, {
        messages: await slimForStorage(newMessages, dataUrlFilesRef.current),
        postContext,
        remoteId: writeContext.remote ?? undefined,
        mirrored: writeContext.mirrored,
      });

      const index = await readIndex(userId);
      const existingIdx = index.findIndex((e) => e.id === cid);
      const firstUser = newMessages.find((m) => m.role === 'user');
      const title = firstUser
        ? firstUser.content.slice(0, 60).replace(/\n/g, ' ')
        : _copy("copy.396c946f0c79", { defaultValue: "New conversation" });

      if (existingIdx >= 0) {
        index[existingIdx].updatedAt = now;
        index[existingIdx].remoteId = writeContext.remote ?? index[existingIdx].remoteId;
        if (newMessages.length <= 2) index[existingIdx].title = title;
      } else {
        index.unshift({
          id: cid!,
          title,
          updatedAt: now,
          remoteId: writeContext.remote ?? undefined,
        });
      }

      await writeIndex(userId, index);
      if (isMounted.current && isCurrent()) setConversations([...index]);
    },
    [signedIn, _copy],
  );
  persistRef.current = persistMessages;

  const deleteConversation = useCallback(
    async (entry: ConversationEntry) => {
      if (!userId) return;

      if (entry.postId) {
        const legacyKey = `${POST_CHAT_PREFIX}${userId.toLowerCase()}_${entry.postId}`;
        await AsyncStorage.removeItem(legacyKey);
      } else if (!entry.remoteOnly) {
        await AsyncStorage.removeItem(DATA_KEY(userId, entry.id));
      }

      // `ai_messages` cascades on the conversation row, so one delete is enough.
      if (entry.remoteId && signedIn) {
        try {
          const { error } = await withWalletHeader(
            supabase.from('ai_conversations').delete().eq('id', entry.remoteId),
            userId,
          );
          if (error) throw error;
        } catch (err) {
          log.error('remote conversation delete failed:', err);
        }
      }

      const index = await readIndex(userId);
      const filtered = index.filter((e) => e.id !== entry.id);
      await writeIndex(userId, filtered);
      if (isMounted.current) {
        setConversations((prev) => prev.filter((e) => e.id !== entry.id));
      }

      if (conversationId === entry.id) {
        startNewConversation();
      }
      refreshConversations();
    },
    [userId, conversationId, startNewConversation, signedIn, refreshConversations],
  );

  const clearAll = useCallback(async () => {
    if (!userId) return;
    const index = await readIndex(userId);
    for (const entry of index) {
      if (entry.postId) {
        const legacyKey = `${POST_CHAT_PREFIX}${userId.toLowerCase()}_${entry.postId}`;
        await AsyncStorage.removeItem(legacyKey);
      } else {
        await AsyncStorage.removeItem(DATA_KEY(userId, entry.id));
      }
    }
    await writeIndex(userId, []);

    // Clear the account's server-side history too — otherwise "clear all" wipes
    // the phone and everything reappears from web on the next refresh.
    if (signedIn) {
      try {
        const { error } = await withWalletHeader(
          supabase
            .from('ai_conversations')
            .delete()
            .eq('wallet_address', userId.toLowerCase()),
          userId,
        );
        if (error) throw error;
      } catch (err) {
        log.error('remote clear-all failed:', err);
      }
    }

    if (isMounted.current) {
      setConversations([]);
      startNewConversation();
    }
  }, [userId, startNewConversation, signedIn]);

  /**
   * Patch one message in a stored thread that is not the one on screen. A
   * video or tool render takes minutes; if the reader opened another thread
   * meanwhile, the result used to be dropped and the placeholder kept its
   * "Generating…" skeleton for good.
   */
  const patchStoredMessage = useCallback(
    async (cid: string, id: string, patch: Partial<AIChatMessage>): Promise<boolean> => {
      if (!userId) return false;
      const data = await readConversation(userId, cid);
      if (!data) return false;
      const idx = data.messages.findIndex((m) => m.id === id);
      if (idx === -1) return false;
      const next = [...data.messages];
      next[idx] = { ...next[idx], ...patch };
      await writeConversation(userId, cid, {
        ...data,
        messages: await slimForStorage(next, dataUrlFilesRef.current),
      });
      return true;
    },
    [userId],
  );

  return {
    draftScope: draftSession.draft,
    conversationId,
    getConversationId,
    patchStoredMessage,
    messages,
    conversations,
    postContext,
    loading,
    historyFailed,
    restoring,
    startNewConversation,
    isStale: draftSession.isStale,
    appendLocalMessage,
    loadConversation,
    saveMessage,
    deleteConversation,
    clearAll,
    refreshConversations,
  };
}
