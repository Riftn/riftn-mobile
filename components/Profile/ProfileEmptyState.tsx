import React, { memo } from "react";
import {
  Image,
  Text,
  View,
  type ImageSourcePropType,
} from "react-native";
import { useAppTheme } from '../../context/ThemeContext';
import { ThemeIcon } from '../page/PageKit';

export type ProfileEmptyStateKind =
  | "home"
  | "posts"
  | "images"
  | "videos"
  | "subscribers"
  | "songs"
  | "live"
  | "fractions"
  | "pinned"
  | "playlists";

const ICONS: Record<ProfileEmptyStateKind, ImageSourcePropType> = {
  home: require("../../assets/web-icons/home-3d-icon.png"),
  posts: require("../../assets/web-icons/comment-3d-icon.png"),
  images: require("../../assets/web-icons/image-frame-3d-icon.png"),
  videos: require("../../assets/web-icons/filmstrip-3d-icon.png"),
  subscribers: require("../../assets/web-icons/subs-3d-icon.png"),
  songs: require("../../assets/web-icons/audio-3d-icon.png"),
  live: require("../../assets/web-icons/live-3d-icon.png"),
  fractions: require("../../assets/web-icons/fractions-3d-icon.png"),
  pinned: require("../../assets/web-icons/bookmark-3d-icon.png"),
  playlists: require("../../assets/web-icons/bookmark-3d-icon.png"),
};

interface ProfileEmptyStateProps {
  kind: ProfileEmptyStateKind;
  title: string;
  subtitle?: string;
}

const ProfileEmptyState: React.FC<ProfileEmptyStateProps> = ({
  kind,
  title,
  subtitle,
}) => {
  const { theme } = useAppTheme();
  const icon = kind === 'songs' ? 'audio' : kind === 'subscribers' ? 'subscriptions' : kind === 'playlists' ? 'bookmarks' : kind;
  return (
  <View className="items-center justify-center px-6 py-12">
    {theme === 'glass' ? <ThemeIcon icon={icon} size={64} style={{ marginBottom: 12 }} /> : <Image
      source={ICONS[kind]}
      accessibilityLabel={title}
      resizeMode="contain"
      style={{ width: 64, height: 64, marginBottom: 12 }}
    />}
    <Text className="text-white text-lg font-medium text-center">{title}</Text>
    {subtitle ? <Text className="text-white/70 text-sm mt-1 text-center">{subtitle}</Text> : null}
  </View>
  );
};

export default memo(ProfileEmptyState);
