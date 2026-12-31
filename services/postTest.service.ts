/** Trying other covers and titles on a video or short of your own. */
import * as ImageManipulator from "expo-image-manipulator";
import { apiClient } from "../libs";
import type { CoverTest } from "../libs/cover-test";

const LONG_SIDE = 1920;

/** A JPEG the server takes: at most 1920 on its long side. */
async function coverFile(uri: string): Promise<string> {
  const options = { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG };
  const plain = await ImageManipulator.manipulateAsync(uri, [], options);
  if (Math.max(plain.width, plain.height) <= LONG_SIDE) return plain.uri;
  const resize = plain.width >= plain.height ? { width: LONG_SIDE } : { height: LONG_SIDE };
  return (await ImageManipulator.manipulateAsync(uri, [{ resize }], options)).uri;
}

/** Starts the test on the post that was just made. */
export async function startPostTest(tokenId: number, test: CoverTest): Promise<void> {
  const form = new FormData();
  for (const [i, cover] of test.covers.entries()) {
    form.append("covers", { uri: await coverFile(cover), name: `cover-${i + 1}.jpg`, type: "image/jpeg" } as any);
  }
  form.append("titles", JSON.stringify(test.titles));
  form.append("hours", String(test.hours));
  await apiClient.post(`/post-tests/${tokenId}`, form, { isAuthRequired: true });
}

export interface TestVersion {
  version: number;
  imageUrl?: string;
  text?: string;
  people: number;
  watched: number;
  followers: number;
  tokens: number;
  plays: number;
  /** Of those plays, how many got as far as each of `marks`. */
  still: number[];
}

/** `few`: too few people to compare. `close`: no clear winner. `best`: sure of it. */
interface Verdict { state: "few" | "close" | "best"; best: number | null; surePct: number | null }

export interface TestPart extends Verdict {
  versions: TestVersion[];
  settled: { version: number; by: "numbers" | "creator" | "kept" | "edited"; at: string } | null;
}

export interface PostTestResults {
  tokenId: number;
  hours: number;
  /** Null until people can see the post. */
  startsAt: string | null;
  endsAt: string | null;
  done: boolean;
  people: number;
  watchedSeconds: number;
  /** Seconds into the video. */
  marks: number[];
  covers: TestPart | null;
  titles: TestPart | null;
  /** By when they saw it: 0 night, 1 morning, 2 afternoon, 3 evening. */
  day: Verdict & { parts: Array<{ part: number; people: number; watched: number }> };
}

const tz = () => encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);

export async function getPostTest(tokenId: number | string): Promise<PostTestResults> {
  const res: any = await apiClient.get(`/post-tests/${tokenId}?tz=${tz()}`, { isAuthRequired: true });
  return res.result;
}

/** One version for everyone from now on. */
export async function pickPostTest(tokenId: number | string, part: "cover" | "title", version: number): Promise<PostTestResults> {
  const res: any = await apiClient.post(`/post-tests/${tokenId}/pick?tz=${tz()}`, { part, version }, { isAuthRequired: true });
  return res.result;
}
