import React from "react";
import Icon, { type IconProps } from "./Icon";

/**
 * The like glyph on a post, Short or comment readout (grid tiles, stat rows,
 * mini player): always the heart, the same glyph the feed action bar wears.
 */
export function PostLikeIcon(props: Omit<IconProps, "name">) {
  return <Icon {...props} name="Heart" />;
}

export default PostLikeIcon;
