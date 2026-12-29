import React from "react";

import {
  DISCORD_SVG_XML, FACEBOOK_SVG_XML, FARCASTER_SVG_XML, GOOGLE_SVG_XML, INSTAGRAM_SVG_XML, LINKEDIN_SVG_XML,
  PINTEREST_SVG_XML, REDDIT_SVG_XML, SNAPCHAT_SVG_XML, THREADS_SVG_XML, TIKTOK_SVG_XML, TWITTER_SVG_XML, YOUTUBE_SVG_XML,
} from "../../config/socialIcons";
import { BrandMark } from "./BrandMark";
import Icon from "./Icon";

const MARKS: Record<string, string> = {
  twitter: TWITTER_SVG_XML, instagram: INSTAGRAM_SVG_XML, facebook: FACEBOOK_SVG_XML, youtube: YOUTUBE_SVG_XML,
  tiktok: TIKTOK_SVG_XML, linkedin: LINKEDIN_SVG_XML, threads: THREADS_SVG_XML, pinterest: PINTEREST_SVG_XML,
  reddit: REDDIT_SVG_XML, googlebusiness: GOOGLE_SVG_XML, snapchat: SNAPCHAT_SVG_XML, discord: DISCORD_SVG_XML,
  farcaster: FARCASTER_SVG_XML,
};

/** The network's own mark, for lists where one globe per row told nobody which is which. */
export default function PlatformMark({ platform, size, color = "#A1A1AA" }: { platform: string; size: number; color?: string }) {
  const xml = MARKS[platform];
  return xml ? <BrandMark xml={xml} size={size} color={color} /> : <Icon name="Globe" size={size} color={color} />;
}
