import React from "react";
import { View, type ViewStyle } from "react-native";

/**
 * The profile header (cover, name, counts, tab bar) is drawn again at the top
 * of every tab's list. Some lists pad their content (a card grid, a padded
 * list), and that padding used to move the header with it: switching tabs
 * slid the whole top of the profile sideways and down. These pull the header
 * back out of the list's padding, so it sits at the same spot on every tab,
 * and keep the list's top gap under it instead of over it.
 */
const styles = new Map<string, ViewStyle>();

export function profileHeaderBleed(side: number, top: number): ViewStyle | undefined {
  if (!side && !top) return undefined;
  const key = `${side}:${top}`;
  let style = styles.get(key);
  if (!style) {
    style = { marginHorizontal: -side, marginTop: -top, marginBottom: top };
    styles.set(key, style);
  }
  return style;
}

/** For a list header that has more under the profile header (a create row). */
export function ProfileHeaderBleed({ side, top, children }: { side: number; top: number; children?: React.ReactNode }) {
  if (!children) return null;
  const style = profileHeaderBleed(side, top);
  return style ? <View style={style}>{children}</View> : <>{children}</>;
}
