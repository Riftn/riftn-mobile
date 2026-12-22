/**
 * Recording files still on the phone for a stage that is over: send them,
 * keep them, or let them go.
 *
 * The phone's files are the only copy of what this phone recorded until its
 * own upload goes through, and the upload deletes them itself when it does. So
 * files that are still here mean that upload never finished. A recording filed
 * for the stage in the meantime came from somewhere else (the host's browser,
 * or a second phone) and says nothing about these files: a three second scrap
 * filed from a browser once cost a whole stage, because the phone took it as
 * proof its own copy was stored and deleted it.
 */
export type StrandedRecordingStep = "upload" | "keep" | "forget";

/**
 * How much bigger the phone's audio has to be than what is filed before it
 * replaces it. The phone writes AAC at about 50 kbps and a browser writes Opus
 * at up to 64 kbps, so two recordings of the same length are well inside a
 * factor of two of each other. Past it, the phone plainly holds more of the
 * stage.
 */
export const CLEARLY_MORE_AUDIO = 2;

export function strandedRecordingStep(input: {
  /** The stage exists and has ended. */
  ended: boolean;
  /** The account signed in on this phone hosted it. */
  mine: boolean;
  /** The files have been sitting here for days. */
  old: boolean;
  /** The stage already has a recording filed. */
  filed: boolean;
  /** Bytes of audio in the phone's files. */
  phoneBytes: number;
  /** The biggest file filed for the stage, or null when that could not be read. */
  storedBytes: number | null;
}): StrandedRecordingStep {
  const wait: StrandedRecordingStep = input.old ? "forget" : "keep";
  // Still on the air (its host may yet come back to it), or another account
  // on this phone hosted it: theirs to file when they are next signed in.
  if (!input.ended || !input.mine) return wait;
  if (!input.filed) return "upload";
  if (input.storedBytes !== null && input.phoneBytes > input.storedBytes * CLEARLY_MORE_AUDIO) return "upload";
  return wait;
}

/** The biggest of a stage's stored files, from a bucket listing. */
export function largestStoredBytes(listed: { metadata?: { size?: number } | null }[]): number {
  let largest = 0;
  for (const object of listed) {
    const size = Number(object.metadata?.size ?? 0);
    if (Number.isFinite(size) && size > largest) largest = size;
  }
  return largest;
}
