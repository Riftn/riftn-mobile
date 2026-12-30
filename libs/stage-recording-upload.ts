/**
 * Getting a host's stage recording off the phone without losing it.
 *
 * A recording is sent once it is stored and its stage points at it. Until then
 * its files stay where they are and the next app open tries again, however old
 * they get. Once sent they are renamed, so they are not sent twice, and stay on
 * the phone for a day before they are deleted.
 */
import * as FileSystem from "expo-file-system/legacy";
import env from "../config/env";
import { supabase } from "../services/supabase";
import { createLogger } from "./logger";
import { linkedStoredBytes, strandedRecordingStep } from "./stage-recording-keep";
import { storageWalletHeaders } from "./storage-upload";
import { withWalletHeader } from "./supabase-wallet-client";

const log = createLogger("stageRecordingUpload");

const BUCKET = "stage-recordings";
/**
 * Agora writes a raw ADTS AAC elementary stream (startAudioRecording with
 * encode: true) and has no option to write a container, so the files are named
 * after what they are.
 */
const RECORDING_EXT = "aac";
const RECORDING_OBJECT = `recording.${RECORDING_EXT}`;
/**
 * Not audio/aac: the bucket accepts only webm, ogg, mp4, mpeg and wav, and
 * refuses the upload. finalize-stage-recording goes by the bytes, not this
 * label, and files the audio again as a real M4A.
 */
const RECORDING_MIME = "audio/mp4";

/** How long a copy stays on the phone after it was sent or set aside. */
export const KEEP_AFTER_SENT_MS = 24 * 60 * 60 * 1000;

/** A recording still to be sent: stage_<stage id>_<started at>.aac */
const UNSENT_FILE = new RegExp(`^stage_([0-9a-f-]{36})_(\\d+)\\.${RECORDING_EXT}$`, "i");
/** One that is done with: sent_<when>_<its old name> */
const SENT_FILE = /^sent_(\d+)_stage_/i;

/** Documents, because the system may empty the cache whenever space is low. */
function recordingDir(): string | null {
  return FileSystem.documentDirectory ? `${FileSystem.documentDirectory}stage-recordings/` : null;
}

async function openRecordingDir(): Promise<string | null> {
  const dir = recordingDir();
  if (dir) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  return dir;
}

/** Where to record a stage. Makes the folder, so call it before recording. */
export async function newStageRecordingPath(spaceId: string): Promise<string> {
  let dir: string | null = null;
  try {
    dir = await openRecordingDir();
  } catch (err) {
    log.warn("No recordings folder, recording to the cache instead:", err);
  }
  return `${dir ?? FileSystem.cacheDirectory}stage_${spaceId}_${Date.now()}.${RECORDING_EXT}`;
}

type RecordingFile = { path: string; spaceId: string; at: number };

/** Every unsent recording on the phone, oldest first. Earlier versions recorded to the cache. */
async function unsentRecordings(): Promise<RecordingFile[]> {
  const found: RecordingFile[] = [];
  for (const dir of [recordingDir(), FileSystem.cacheDirectory]) {
    if (!dir) continue;
    let names: string[] = [];
    try {
      names = await FileSystem.readDirectoryAsync(dir);
    } catch {
      continue; // Nothing has been recorded there yet.
    }
    for (const name of names) {
      const match = UNSENT_FILE.exec(name);
      if (match) found.push({ path: `${dir}${name}`, spaceId: match[1].toLowerCase(), at: Number(match[2]) });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Done with, but not deleted: clearSentRecordings does that a day from now. */
async function setAside(path: string): Promise<void> {
  try {
    const dir = await openRecordingDir();
    if (!dir) return;
    const name = path.slice(path.lastIndexOf("/") + 1);
    await FileSystem.moveAsync({ from: path, to: `${dir}sent_${Date.now()}_${name}` });
  } catch (err) {
    log.warn("Could not set a recording aside, leaving it where it is:", err);
  }
}

/** Delete the copies that were sent or set aside at least a day ago. */
export async function clearSentRecordings(): Promise<void> {
  const dir = recordingDir();
  if (!dir) return;
  let names: string[] = [];
  try {
    names = await FileSystem.readDirectoryAsync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const match = SENT_FILE.exec(name);
    if (match && Date.now() - Number(match[1]) >= KEEP_AFTER_SENT_MS) {
      await FileSystem.deleteAsync(`${dir}${name}`, { idempotent: true });
    }
  }
}

async function uploadFile(path: string, spaceId: string, objectName: string): Promise<void> {
  const result = await FileSystem.uploadAsync(
    `${env.SUPABASE_URL}/storage/v1/object/${BUCKET}/${spaceId}/${objectName}`,
    path,
    {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        ...await storageWalletHeaders(),
        Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": RECORDING_MIME,
        "x-upsert": "true",
      },
    },
  );
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Upload of ${objectName} refused with status ${result.status}: ${result.body}`);
  }
}

/** Stages whose recording is being uploaded right now, so it is never sent twice. */
const sending = new Set<string>();

/** Send everything recorded for a stage. True once it is stored and linked. */
export async function sendStageRecording(
  recPath: string,
  spaceId: string,
  wallet: string | null | undefined,
): Promise<boolean> {
  if (sending.has(spaceId)) return false;
  sending.add(spaceId);
  try {
    // Wait up to 3 seconds for the Agora SDK to finish writing the file to disk
    let info = await FileSystem.getInfoAsync(recPath);
    for (let i = 0; (!info.exists || info.size === 0) && i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      info = await FileSystem.getInfoAsync(recPath);
    }

    // A host whose app was closed mid-stage comes back with a new recording
    // file; the ones from before are still on the phone. Every file with
    // audio in it goes up, oldest first, so the stage is kept whole.
    const known = (await unsentRecordings())
      .filter((file) => file.spaceId === spaceId.toLowerCase() && file.path !== recPath)
      .map((file) => file.path);
    const files: string[] = [];
    for (const path of [...known, recPath]) {
      const file = await FileSystem.getInfoAsync(path);
      if (!file.exists) continue;
      if (file.size === 0) {
        await FileSystem.deleteAsync(path, { idempotent: true });
        continue;
      }
      files.push(path);
    }
    if (files.length === 0) {
      log.error("No recording audio on disk for stage:", spaceId);
      return false;
    }

    // The last file is the recording; the earlier ones sit beside it as
    // numbered parts and are joined in front of it when it is finalized.
    for (let i = 0; i < files.length - 1; i++) {
      await uploadFile(files[i], spaceId, `recording.part${i + 1}.${RECORDING_EXT}`);
    }
    await uploadFile(files[files.length - 1], spaceId, RECORDING_OBJECT);

    // A refused write is not an error here, it just changes no rows.
    const { data: linked, error: linkError } = await withWalletHeader(
      supabase
        .from("audio_spaces")
        .update({
          recording_url: `${env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${spaceId}/${RECORDING_OBJECT}`,
        })
        .eq("id", spaceId)
        .select("id"),
      wallet,
    );
    if (linkError) throw linkError;
    if (!linked?.length) throw new Error("Recording stored, but its stage could not be pointed at it");

    for (const path of files) await setAside(path);

    // Finalize, then transcribe. An ADTS stream carries no duration and no
    // index, so ExoPlayer reports duration 0 and drops every seek until this
    // runs. finalize-stage-recording re-wraps the same AAC frames in an MP4 (no
    // transcode, identical audio), repoints recording_url at it, and chains
    // into transcribe-stage itself, including when the remux fails.
    try {
      await supabase.functions.invoke("finalize-stage-recording", { body: { stageId: spaceId, timeline: [] } });
    } catch (finalizeErr) {
      log.error("Failed to trigger stage finalize:", finalizeErr);
    }
    return true;
  } catch (err) {
    log.error("Stage recording not sent, kept on the phone for the next try:", err);
    return false;
  } finally {
    sending.delete(spaceId);
  }
}

/**
 * A recording left on the phone (the app was closed before it could be
 * uploaded, the upload was refused, or the stage was closed while its host was
 * away) is filed the next time they open the app.
 */
export async function resendStageRecordings(
  wallet: string,
  isInRoom: (spaceId: string) => boolean,
): Promise<void> {
  const bySpace = new Map<string, RecordingFile[]>();
  for (const file of await unsentRecordings()) {
    bySpace.set(file.spaceId, [...(bySpace.get(file.spaceId) ?? []), file]);
  }
  for (const [spaceId, files] of bySpace) {
    if (isInRoom(spaceId) || sending.has(spaceId)) continue;
    const { data, error } = await supabase
      .from("audio_spaces")
      .select("id,status,recording_url,host_wallet_address")
      .eq("id", spaceId)
      .maybeSingle();
    if (error) continue;
    const row = data as {
      status?: string; recording_url?: string | null; host_wallet_address?: string | null;
    } | null;
    const ended = row?.status === "ended";
    const mine = !!row?.host_wallet_address && row.host_wallet_address.toLowerCase() === wallet.toLowerCase();
    const recordingUrl = row?.recording_url;
    // A recording filed for the stage did not come from these files: they are
    // renamed once their own upload is through. Weigh the two first.
    let phoneBytes = 0;
    let storedBytes: number | null = null;
    if (ended && mine && recordingUrl) {
      for (const file of files) {
        const info = await FileSystem.getInfoAsync(file.path);
        if (info.exists) phoneBytes += info.size ?? 0;
      }
      const { data: listed, error: listError } = await supabase.storage.from(BUCKET).list(spaceId, { limit: 200 });
      if (!listError && listed) storedBytes = linkedStoredBytes(listed, recordingUrl);
    }
    const step = strandedRecordingStep({ gone: !row, ended, mine, filed: !!recordingUrl, phoneBytes, storedBytes });
    if (step === "setAside") for (const file of files) await setAside(file.path);
    if (step === "upload") await sendStageRecording(files[files.length - 1].path, spaceId, wallet);
  }
}
