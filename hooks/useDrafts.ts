/**
 * useDrafts
 *
 * Hook for persisting post drafts, to AsyncStorage on the device and to the
 * post_drafts table so they follow the account onto another device or survive
 * a reinstall.
 *
 * AsyncStorage stays the primary read: it is instant, it works offline, and it
 * is the only place the media lives. Every Supabase call here fails soft — a
 * signed-out or offline user gets exactly the behaviour this hook had before
 * the table existed, which is why none of them surface an error to the caller.
 *
 * Media URIs are deliberately NOT synced. They are device-local file paths, so
 * a URI written on a phone resolves to nothing on the web client or on a second
 * device; sending them would only produce drafts with broken attachments. What
 * travels is the text, description, categories and monetisation settings, and a
 * draft restored from the server comes back with its media fields empty. On the
 * device that created it the local copy still has everything, because the local
 * copy is never replaced by the remote one.
 *
 * Media URIs may also become stale if the underlying files are cleaned up by
 * the OS, but text, categories, and monetisation settings will always survive.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation as _useCopy } from 'react-i18next';
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../services/supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import type { MonetizationState } from "../components/Upload/MonetizationPanel";


/**
 * A draft's poll, in the web client's shape — option ids and a duration in
 * hours. Both clients read the same `metadata.payload` off the server, so a
 * draft saved on a phone opens on the web with its poll intact.
 */
export interface DraftPoll {
  question: string;
  options: { id: string; text: string }[];
  duration: number;
  isMultipleChoice?: boolean;
}

export interface Draft {
  id: string;
  bodyText: string;
  description: string;
  /**
   * Post title, present since the composer gained a separate title field.
   * Older drafts don't have it — for those, a video draft's title lives in
   * `bodyText` and its body in `description` (the pre-split field mapping).
   */
  titleText?: string;
  /** Keep the public post reference. Resolve its current contents when reopened. */
  quotedTokenId?: number;
  articleBody?: string;
  lyrics?: string;
  articleImageUri?: string | null;
  socialImageUri?: string | null;
  categories: string[];
  imageUris: string[];
  /** Local files may have extensionless URIs. Older drafts only saved the URIs. */
  imageMimeTypes?: string[];
  videoUri: string | null;
  audio?: import("./useUploadPost").PickedAudio | null;
  videoTrim?: import("../components/Upload/VideoTrimSheet").VideoTrim | null;
  videoEdits?: import("../libs/post-video-edits").PostVideoEdits | null;
  videoDestruct?: number | null;
  videoCoverAt?: number;
  videoDuration?: number | null;
  videoWidth?: number;
  videoHeight?: number;
  thumbnailUri: string | null;
  coverUri: string | null;
  monetization: MonetizationState;
  /** Absent on drafts saved before polls were kept. */
  poll?: DraftPoll | null;
  /** ISO string — a Date does not survive JSON. */
  scheduledDate?: string | null;
  isMature?: boolean;
  isForKids?: boolean;
  /**
   * Who may see, quote and reply, and the content warning. Absent on drafts
   * saved before these existed — a draft without them must not reopen public.
   */
  visibility?: "public" | "followers" | "direct" | "self" | "lists";
  /** With "lists": which ones, and who is left out. */
  listAudience?: import("../libs/post-lists").ListAudience;
  contentWarning?: string | null;
  quotePolicy?: "public" | "followers" | "nobody";
  /** The license picked for this post; absent follows the account default. */
  license?: string;
  /** The file the post hands out; same shape as the website's drafts. */
  postFile?: import("../services/post-files.service").PostFileDraft | null;
  replyPolicy?: "public" | "followers" | "following" | "mentioned";
  /** Alt text per image, in `imageUris` order, and for the video. */
  imageAlts?: (string | null)[];
  videoAlt?: string | null;
  createdAt: number; // epoch ms
  /** Row id in post_drafts, once this draft has reached the server. */
  remoteId?: string;
}


const STORAGE_PREFIX = "@dhb_drafts";
const draftListeners = new Set<(key: string, drafts: Draft[]) => void>();

function draftsKey(address?: string): string {
  if (address) return `${STORAGE_PREFIX}:${address.toLowerCase()}`;
  return STORAGE_PREFIX;
}


const generateId = (): string =>
  `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

// Serialize local read/modify/write cycles across mounted composers. Never
// hold this queue over a network call.
const pending = new Map<string, Promise<void>>();
function serial<T>(address: string | undefined, work: () => Promise<T>): Promise<T> {
  const key = draftsKey(address);
  const result = (pending.get(key) ?? Promise.resolve()).then(work);
  const tail = result.then(() => {}, () => {});
  pending.set(key, tail);
  void tail.then(() => {
    if (pending.get(key) === tail) pending.delete(key);
  });
  return result;
}

const readDrafts = async (address?: string): Promise<Draft[] | null> => {
  try {
    const raw = await AsyncStorage.getItem(draftsKey(address));
    if (raw == null) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const writeDrafts = async (drafts: Draft[], address?: string): Promise<boolean> => {
  const key = draftsKey(address);
  try {
    await AsyncStorage.setItem(key, JSON.stringify(drafts));
  } catch (e) {
    console.error("[useDrafts] write error:", e);
    return false;
  }
  // The composer stays mounted behind Drafts and needs the same saved list.
  draftListeners.forEach(listener => listener(key, drafts));
  return true;
};


/**
 * A web-created draft has no metadata.monetization; restoring `undefined` into
 * the composer would crash on the first `monetization.ppvEnabled` read.
 */
export const emptyMonetization = (): MonetizationState => ({
  ppvEnabled: false,
  ppvData: { price: "" },
  bountyEnabled: false,
  bountyData: { viewers: "", commenters: "", rewardPerPerson: "" },
  tokenGatedEnabled: false,
  subscribersEnabled: false,
  tokenGateData: { minAmount: "" },
});

/** A server row rebuilt as a Draft. Media comes back empty — see the note above. */
const fromRow = (row: any): Draft => ({
  id: `remote_${row.id}`,
  bodyText: row.text ?? "",
  description: row.description ?? "",
  titleText: row.metadata?.titleText || row.metadata?.articleTitle,
  articleBody: row.metadata?.articleBody,
  lyrics: row.metadata?.lyrics,
  articleImageUri: null,
  socialImageUri: null,
  categories: row.metadata?.categories ?? (row.selected_category ? [row.selected_category] : []),
  imageUris: [],
  videoUri: null,
  thumbnailUri: null,
  coverUri: null,
  monetization: row.metadata?.monetization ?? emptyMonetization(),
  // `payload` is what the web client writes; a draft from either side reads
  // back the same poll, schedule and rating.
  poll: row.metadata?.payload?.poll ?? row.metadata?.poll ?? null,
  scheduledDate: row.metadata?.payload?.scheduledDate ?? null,
  isMature: row.metadata?.payload?.isMature ?? false,
  isForKids: row.metadata?.payload?.isForKids ?? false,
  visibility: row.metadata?.payload?.visibility,
  listAudience: row.metadata?.payload?.listAudience,
  contentWarning: row.metadata?.payload?.contentWarning,
  quotedTokenId: row.metadata?.payload?.quotedTokenId,
  quotePolicy: row.metadata?.payload?.quotePolicy,
  license: row.metadata?.payload?.license,
  postFile: row.metadata?.payload?.postFile ?? null,
  replyPolicy: row.metadata?.payload?.replyPolicy,
  createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  remoteId: row.id,
});

/**
 * Pull the account's drafts from the server and fold in the ones this device
 * has not seen. Local copies win on conflict: they are the same draft plus the
 * media, so replacing one with its server twin would silently drop attachments.
 */
const mergeRemote = async (local: Draft[], address?: string): Promise<Draft[]> => {
  if (!address) return local;
  try {
    // post_drafts RLS keys ENTIRELY off the x-wallet-address header — without
    // withWalletHeader the policy compares against NULL, SELECT returns zero
    // rows, and every write is refused. This sync was silently dead.
    const { data, error } = await withWalletHeader(
      supabase
        .from("post_drafts")
        .select("*")
        .eq("wallet_address", address.toLowerCase())
        .order("created_at", { ascending: false })
        .limit(50),
      address,
    );
    if (error || !data) return local;

    const known = new Set(local.map((d) => d.remoteId).filter(Boolean));
    const extra = data.filter((row: any) => !known.has(row.id)).map(fromRow);
    if (extra.length === 0) return local;

    return [...local, ...extra].sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return local;
  }
};

/** Push a draft to the server, returning its row id. Null when it could not be stored. */
const pushRemote = async (draft: Draft, address?: string): Promise<string | null> => {
  // wallet_address is NOT NULL on the table, so without an address there is
  // nothing valid to write; the draft simply stays on the device.
  if (!address) return null;
  try {
    const { data, error } = await withWalletHeader(
      supabase
        .from("post_drafts")
        .insert({
          wallet_address: address.toLowerCase(),
          text: draft.bodyText,
          description: draft.description,
          selected_category: draft.categories[0] ?? "",
          has_image: draft.imageUris.length > 0,
          has_video: Boolean(draft.videoUri),
          metadata: {
            categories: draft.categories,
            monetization: draft.monetization,
            titleText: draft.titleText ?? "",
            articleBody: draft.articleBody ?? "",
            lyrics: draft.lyrics ?? "",
            payload: {
              titleText: draft.titleText ?? "",
              selectedCategory: draft.categories[0] ?? "",
              poll: draft.poll ?? null,
              scheduledDate: draft.scheduledDate ?? null,
              isMature: draft.isMature ?? false,
              isForKids: draft.isForKids ?? false,
              visibility: draft.visibility ?? "public",
              ...(draft.listAudience ? { listAudience: draft.listAudience } : {}),
              contentWarning: draft.contentWarning ?? null,
              ...(draft.quotedTokenId ? { quotedTokenId: draft.quotedTokenId } : {}),
              quotePolicy: draft.quotePolicy ?? "public",
              replyPolicy: draft.replyPolicy ?? "public",
              ...(draft.license ? { license: draft.license } : {}),
              ...(draft.postFile ? { postFile: draft.postFile } : {}),
            },
            source: "mobile",
          },
        })
        .select("id")
        .single(),
      address,
    );
    if (error || !data) return null;
    return data.id as string;
  } catch {
    return null;
  }
};

const removeRemote = async (remoteId?: string, address?: string): Promise<void> => {
  if (!remoteId) return;
  try {
    await withWalletHeader(
      supabase.from("post_drafts").delete().eq("id", remoteId),
      address,
    );
  } catch {
    // Offline deletes stay local. The row reappears on the next merge, which is
    // the safe direction to fail: a draft that will not die beats one that
    // vanishes from a device the user never deleted it on.
  }
};


export async function consumePublishedDraft(id: string, address: string): Promise<void> {
  const target = await serial(address, async () => {
    const drafts = await readDrafts(address);
    const found = drafts?.find(draft => draft.id === id);
    if (!drafts || !found) return;
    await writeDrafts(drafts.filter(draft => draft.id !== id), address);
    return found;
  });
  await removeRemote(target?.remoteId, address);
}

export function useDrafts(address?: string) {
  const { t: _copy } = _useCopy();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);
  const revision = useRef(0);

  // Load drafts on mount or when address changes. Local first so the list
  // paints immediately, then the server pass folds in anything new.
  useEffect(() => {
    const key = draftsKey(address);
    setDrafts([]);
    setLoading(true);
    const onWrite = (changedKey: string, latest: Draft[]) => {
      if (changedKey !== key) return;
      revision.current += 1;
      setDrafts(latest);
      setLoading(false);
    };
    draftListeners.add(onWrite);
    const start = revision.current;
    (async () => {
      const data = await readDrafts(address);
      if (revision.current !== start) return;
      setLoading(false);
      if (!data) {
        const remote = await mergeRemote([], address);
        if (revision.current === start) setDrafts(remote);
        return;
      }
      setDrafts(data);
      const merged = await mergeRemote(data, address);
      if (revision.current === start && merged !== data) {
        await serial(address, async () => {
          if (revision.current !== start) return;
          setDrafts(merged);
          await writeDrafts(merged, address);
        });
      }
    })();
    return () => {
      draftListeners.delete(onWrite);
      revision.current += 1;
    };
  }, [address]);

  /** Reload drafts from storage and the server (useful after navigating back) */
  const reload = useCallback(async () => {
    const start = revision.current;
    const data = await readDrafts(address);
    if (!data) return;
    const merged = await mergeRemote(data, address);
    if (revision.current !== start) return;
    if (merged === data) setDrafts(data);
    else await serial(address, async () => {
      if (revision.current !== start) return;
      setDrafts(merged);
      await writeDrafts(merged, address);
    });
  }, [address]);

  /** Save a new draft and return its id */
  // Both writes below start from what is in storage, not from `drafts`: the
  // composer saves the edited copy and then deletes the draft it reopened in
  // the same tick, through callbacks made before the save re-rendered. Built
  // from that stale list, the delete wrote the list back without the copy it
  // had just saved, so an edited draft vanished from Drafts.
  const saveDraft = useCallback(
    async (draft: Omit<Draft, "id" | "createdAt">): Promise<string> => {
      const id = generateId();
      const entry: Draft = { ...draft, id, createdAt: Date.now() };
      const savedLocally = await serial(address, async () => {
        const current = await readDrafts(address);
        return current !== null && writeDrafts([entry, ...current], address);
      });

      const saveError = () => new Error(_copy("copy.028afecc47a4", { defaultValue: "Could not save this draft. Your text is still in the composer." }));
      // A server copy omits device-only files. Keep the composer open
      // if closing it would discard the only copy of those attachments.
      const needsLocal = entry.imageUris.length > 0 || entry.videoUri || entry.audio ||
        entry.articleImageUri || entry.socialImageUri || entry.thumbnailUri || entry.coverUri;
      if (!savedLocally && needsLocal) throw saveError();

      const remoteId = await pushRemote(entry, address);
      if (remoteId) {
        await serial(address, async () => {
          const latest = await readDrafts(address);
          if (!latest) return;
          const linked = { ...entry, remoteId };
          if (latest.some(d => d.id === id)) {
            await writeDrafts(latest.map(d => d.id === id ? { ...d, remoteId } : d), address);
          } else if (!savedLocally) {
            await writeDrafts([linked, ...latest], address);
          }
        });
      }
      if (!savedLocally && !remoteId) throw saveError();
      return id;
    },
    [address, _copy],
  );

  /** Delete a draft by id */
  const deleteDraft = useCallback(
    async (id: string): Promise<void> => {
      const target = await serial(address, async () => {
        const current = await readDrafts(address);
        if (!current) return;
        const found = current.find(d => d.id === id) ?? drafts.find(d => d.id === id);
        await writeDrafts(current.filter(d => d.id !== id), address);
        return found;
      });
      await removeRemote(target?.remoteId, address);
    },
    [drafts, address],
  );

  /** Delete all drafts */
  const clearAllDrafts = useCallback(async (): Promise<void> => {
    const remoteIds = drafts.map((d) => d.remoteId).filter(Boolean) as string[];
    await serial(address, () => writeDrafts([], address));
    await Promise.all(remoteIds.map((rid) => removeRemote(rid, address)));
  }, [drafts, address]);

  return {
    drafts,
    loading,
    reload,
    saveDraft,
    deleteDraft,
    clearAllDrafts,
  };
}
