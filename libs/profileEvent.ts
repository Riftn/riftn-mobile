import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { isSubscriberGated } from "./content-gate";
import { findDehubLinks } from "./dehub-links";

/** Only an unambiguous event can take the place of the profile viewer. */
export function profileEventNumber(post?: UnifiedFeedItem): string | undefined {
  if (!post || post.isQuotePost || post.layout === "comic" || post.articleBody || post.isHidden ||
      post.contentRating === "mature" || post.spoilerText ||
      (post.visibility && post.visibility !== "public")) return;

  const info = post.streamInfo;
  if (isSubscriberGated(post.plansDetails, !!post.isOwner)) return;
  if (!post.isOwner && info?.isLockContent) return;
  if (!post.isOwner && !post.isUnlocked && (post.isPPV || post.is_ppv || post.isLocked ||
      post.isW2E || info?.isPayPerView || post.is_w2e || info?.isAddBounty)) return;

  const title = post.name || post.title;
  const links = findDehubLinks([title === post.description ? undefined : title, post.description].filter(Boolean).join("\n"));
  const link = links[0];
  if (links.length !== 1 || link.kind !== "event" || post.hiddenLinkPreviews?.includes(link.raw)) return;
  const number = Number(link.eventNumber);
  if (Number.isSafeInteger(number) && number > 0) return link.eventNumber;
}
