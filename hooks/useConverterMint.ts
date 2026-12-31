import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getMintFee, getMintStorage, getNFT, type EditionChoice } from "../services/nft.service";
import { getPostQuota } from "../services/post-quota.service";
import type { ConverterImport } from "../services/converter.service";
import { mintTakesCoins } from "../libs/own-gas";
import { getAuthMethod } from "../libs/auth.utils";
import { getDefaultChainId } from "../libs/defaultChain";
import { paysMintStorage } from "./useMintStorage";
import { useMintExistingPost } from "./useMintExistingPost";

/** Imports whose creator switched Mint on, by job id, on this device. */
const KEY = "dehub:converter:mint";
/** Full or fractions and the royalty picked for those imports, by job id. */
const EDITIONS = "dehub:converter:editions";

let marked: string[] = [];
let editions: Record<string, EditionChoice> = {};
let loading: Promise<void> | null = null;

/** The saved list, read once; the copy in memory is the truth after that. */
function load(): Promise<void> {
  loading ??= Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(EDITIONS)])
    .then(([raw, picked]) => {
      const kept = picked ? JSON.parse(picked) : null;
      if (kept && typeof kept === "object" && !Array.isArray(kept)) editions = { ...kept, ...editions };
      const saved = raw ? JSON.parse(raw) : [];
      if (Array.isArray(saved)) marked = [...new Set([...saved.map(String), ...marked])];
    })
    .catch(() => undefined);
  return loading;
}

function save(ids: string[]) {
  marked = ids.slice(-200);
  void AsyncStorage.setItem(KEY, JSON.stringify(marked)).catch(() => undefined);
}

export const wantsMint = (jobId: string | number) => marked.includes(String(jobId));

export async function markForMint(jobIds: (string | number)[], edition?: EditionChoice): Promise<void> {
  await load();
  if (edition) {
    editions = Object.fromEntries([
      ...Object.entries(editions).filter(([id]) => wantsMint(id)),
      ...jobIds.map((id) => [String(id), edition] as const),
    ]);
    void AsyncStorage.setItem(EDITIONS, JSON.stringify(editions)).catch(() => undefined);
  }
  save([...new Set([...marked, ...jobIds.map(String)])]);
}

/** Every price has to be read and be zero. Anything unknown asks first. */
async function isFreeMint(chainId: number, postType: string): Promise<boolean> {
  // Only sponsored sessions mint for nothing; an own wallet pays the gas.
  const { method } = await getAuthMethod().catch(() => ({ method: null as null }));
  if (method !== "local") return false;
  const [fee, storage, quota] = await Promise.all([
    getMintFee(chainId),
    paysMintStorage(postType) ? getMintStorage(postType) : null,
    getPostQuota().catch(() => null),
  ]);
  if (!fee || fee.ownGas || mintTakesCoins(fee)) return false;
  if (paysMintStorage(postType) && (!storage || storage.chargeable)) return false;
  return !(quota && Number(quota.mintsPerDay) > 0 && quota.homeMintsRemaining === 0);
}

/** Posts minted from this screen since the app opened, or being minted now. */
const mintedHere = new Set<string>();

/** Whether a finished import still has something to mint. */
export function canMint(job: ConverterImport): boolean {
  const tokenId = job.result?.createdTokenId;
  return job.state === "completed" && !!tokenId && (job.postStatus ?? "signed") === "signed"
    && !mintedHere.has(String(tokenId)) && !wantsMint(job.jobId);
}

export interface MintAsk { tokenId: number; postType: string; edition?: EditionChoice }

/**
 * Mints finished imports whose Mint switch was on, one at a time. A free mint
 * goes straight through; one that costs something waits in `ask` for the sheet.
 * `paused` holds it back while another sheet is open.
 */
export function useConverterMint(imports: ConverterImport[], paused = false) {
  const { mint: mintPost, isMinting } = useMintExistingPost();
  const [ask, setAsk] = useState<MintAsk | null>(null);
  const [turn, setTurn] = useState(0);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    void load().then(() => { if (alive.current) setTurn((n) => n + 1); });
    return () => { alive.current = false; };
  }, []);

  const mint = useCallback(async (...args: Parameters<typeof mintPost>) => {
    const id = String(args[0]);
    mintedHere.add(id);
    const ok = await mintPost(...args);
    if (!ok) mintedHere.delete(id);
    if (alive.current) setTurn((n) => n + 1);
    return ok;
  }, [mintPost]);

  useEffect(() => {
    if (paused || busy.current || ask || isMinting) return;
    const job = imports.find((j) => wantsMint(j.jobId) && j.state === "completed" && j.result?.createdTokenId);
    if (!job) return;
    busy.current = true;
    const id = String(job.jobId);
    const tokenId = Number(job.result!.createdTokenId);
    const done = () => save(marked.filter((m) => m !== id));
    void (async () => {
      try {
        // Already on the profile before this import: not a new post to mint.
        if (job.result!.duplicate) return done();
        // The post itself says what it is; the mint price goes by that.
        const post = (await getNFT(tokenId).catch(() => null))?.result as { postType?: string } | undefined;
        const postType = post?.postType || job.mediaKind || "video";
        const chainId = getDefaultChainId();
        const free = await isFreeMint(chainId, postType).catch(() => false);
        // Left the screen meanwhile: it is picked up on the next visit.
        if (!alive.current) return;
        done();
        if (free) await mint(tokenId, chainId, chainId, editions[id]);
        else setAsk({ tokenId, postType, edition: editions[id] });
      } finally {
        busy.current = false;
        if (alive.current) setTurn((n) => n + 1);
      }
    })();
  }, [imports, paused, ask, isMinting, mint, turn]);

  const close = useCallback(() => setAsk(null), []);
  return { ask, close, mint, isMinting };
}
