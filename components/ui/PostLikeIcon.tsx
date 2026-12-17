import React from "react";
import Icon, { type IconProps } from "./Icon";
import { useAppPrefs } from "../../hooks/useAppPrefs";

/**
 * The like glyph on a post, Short or comment readout (grid tiles, stat rows,
 * mini player): the heart by default, the thumbs-up for anyone who switched
 * the heart off in Settings. Same choice the feed action bar follows.
 */
export function PostLikeIcon(props: Omit<IconProps, "name">) {
  const { postHeart } = useAppPrefs();
  return <Icon {...props} name={postHeart ? "Heart" : "ThumbsUp"} />;
}

export default PostLikeIcon;
