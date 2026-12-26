import { ScreenNames } from "./ScreenNames";
import { navigationRef } from "../App";
import { canOpenPostVideoViewer, postVideoViewerParams } from "./postVideoViewerParams";
import { getNFT } from "../services/nft.service";
import { isReelVideo } from "../libs/profileReel";
import { seedPostDetail } from "../libs/navPrefetch";

type Go = { navigate: (...args: any[]) => void };

/** The longest a tap waits to learn what kind of post it opens. */
const LOOKUP_MS = 1200;
let looking: string | null = null;

/**
 * A post opened from the Stories viewer goes straight to its own screen, on top
 * of the viewer. The link resolver is a page of its own: over the viewer an
 * iPhone slid it up, slid it away and then slid the post up. `known` is the post
 * the page was drawn from, so the first frame already shows it.
 */
export async function openPostOverStory(navigation: Go, tokenId: string, known?: any): Promise<void> {
  if (looking === tokenId) return;
  let post = known;
  if (!post) {
    const from = navigationRef.getCurrentRoute()?.key;
    looking = tokenId;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      post = await Promise.race([
        getNFT(tokenId).then((res: any) => res?.result ?? null),
        new Promise(done => { timer = setTimeout(() => done(null), LOOKUP_MS); }),
      ]);
    } catch {
      // The post page says what went wrong.
    } finally {
      clearTimeout(timer);
      looking = null;
    }
    // Closed or moved on while it looked: nothing opens on top of that.
    if (navigationRef.getCurrentRoute()?.key !== from) return;
  }
  if (post) seedPostDetail(tokenId, post);
  if (post && isReelVideo(post) && canOpenPostVideoViewer(post)) {
    navigation.navigate(ScreenNames.ShortsViewer, postVideoViewerParams(post, tokenId));
    return;
  }
  navigation.navigate(ScreenNames.FeedDetail, { tokenId, postType: post?.postType, overDrawer: true });
}
