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
  action?: React.ReactNode;
  /** Side padding of the list it stands in. */
  gutter?: number;
}

const ProfileEmptyState: React.FC<ProfileEmptyStateProps> = ({ kind, title, subtitle, action, gutter }) => (
  <PageEmpty icon={ICONS[kind]} title={title} body={subtitle} action={action} gutter={gutter} />
);

export default memo(ProfileEmptyState);
