import React, { memo } from "react";
import { PageEmpty } from "../page/PageKit";

/** The theme's own picture for each kind of empty tab. */
const ICONS = {
  home: "home",
  posts: "posts",
  images: "images",
  videos: "videos",
  subscribers: "subscriptions",
  songs: "audio",
  live: "live",
  fractions: "fractions",
  pinned: "pinned",
  playlists: "bookmarks",
} as const;

export type ProfileEmptyStateKind = keyof typeof ICONS;

interface ProfileEmptyStateProps {
  kind: ProfileEmptyStateKind;
  title: string;
  subtitle?: string;
}

const ProfileEmptyState: React.FC<ProfileEmptyStateProps> = ({ kind, title, subtitle }) => (
  <PageEmpty icon={ICONS[kind]} title={title} body={subtitle} />
);

export default memo(ProfileEmptyState);
