/**
 * Recording files still on the phone for a stage that is over: send them,
 * keep them, or set them aside.
 *
 * The phone's files are the only copy of what this phone recorded until its
 * own upload goes through, and they are renamed when it does. So files that
 * still have their own name mean that upload never finished. A recording filed
 * for the stage in the meantime came from somewhere else (the host's browser,
 * or a second phone) and says nothing about these files: a three second scrap
 * filed from a browser once cost a whole stage, because the phone took it as
 * proof its own copy was stored and deleted it.
 *
 * Age is never a reason to let go of a recording that was not sent.
 */
export type StrandedRecordingStep = "upload" | "keep" | "setAside";

/**
 * How much bigger the phone's audio has to be than what is filed before it
 * replaces it. The phone writes AAC at about 50 kbps and a browser writes Opus
 * at up to 64 kbps, so two recordings of the same length are well inside a
 * factor of two of each other. Past it, the phone plainly holds more of the
 * stage.
 */
export const CLEARLY_MORE_AUDIO = 2;

export function strandedRecordingStep(input: {
  /** The stage was deleted, so there is nothing left to file it under. */
  gone: boolean;
  /** The stage exists and has ended. */
  ended: boolean;
  /** The account signed in on this phone hosted it. */
  mine: boolean;
  /** The stage already has a recording filed. */
  filed: boolean;
  /** Bytes of audio in the phone's files. */
  phoneBytes: number;
  /** Bytes in the recording filed for the stage, or null when that could not be read. */
  storedBytes: number | null;
}): StrandedRecordingStep {
  if (input.gone) return "setAside";
  // Still on the air (its host may yet come back to it), or another account
  // on this phone hosted it: theirs to file when they are next signed in.
  if (!input.ended || !input.mine) return "keep";
  if (!input.filed) return "upload";
  if (input.storedBytes !== null && input.phoneBytes > input.storedBytes * CLEARLY_MORE_AUDIO) return "upload";
  return "keep";
}

type StoredObject = { name?: string; metadata?: { size?: number } | null };

const bytesOf = (object: StoredObject): number => {
  const size = Number(object.metadata?.size ?? 0);
  return Number.isFinite(size) ? size : 0;
};

/** The biggest of a stage's stored files, from a bucket listing. */
export function largestStoredBytes(listed: StoredObject[]): number {
  return listed.reduce((largest, object) => Math.max(largest, bytesOf(object)), 0);
}

/**
 * The size of the file the stage points at, or the biggest one when that file
 * is not in the listing. An upload that was stored but never linked is in the
 * listing too, and must not pass for the recording people actually hear.
 */
export function linkedStoredBytes(listed: StoredObject[], recordingUrl: string): number {
  const path = recordingUrl.split(/[?#]/)[0];
  const linked = listed.find((object) => !!object.name && path.endsWith(`/${object.name}`));
  return linked ? bytesOf(linked) : largestStoredBytes(listed);
}
