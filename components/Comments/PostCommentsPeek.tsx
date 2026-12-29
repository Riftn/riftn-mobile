import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { ScenePane } from "../page/PageKit";
import { useAppTheme } from "../../context/ThemeContext";
import { getAvatarUrl } from "../../libs";
import { formatCompactNumber } from "../../libs/numbers.util";
import { onwardChevron, RTL_ALIGN, useRtlRows } from "../../libs/rtl-rows";
import { MONO_TEXT } from "../../theme/skins";
import type { Comment } from "../../services/nft.service";

/** The comment the row shows: the first with words in it. */
export function firstWrittenComment<T extends Comment>(rows: T[], skip: (c: T) => boolean): T | undefined {
  return rows.find((c) => !!c.content?.trim() && !c.hiddenByCreator && !skip(c));
}

interface Props {
  count: number;
  first?: Comment;
  onOpen: () => void;
}

/**
 * The way into a phone post's comments: how many there are and the first one.
 * The list itself is the drawer over the post (CommentBottomSheet). Laid on the
 * page it ran on behind the docked typing box and the bottom bar.
 */
function PostCommentsPeekComponent({ count, first, onOpen }: Props) {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const rtl = useRtlRows();
  const flip = rtl ? styles.flip : null;
  const name = first?.user?.displayName || first?.user?.username || undefined;
  return (
    <ScenePane edge style={styles.pane} openStyle={styles.open}>
      <Pressable
        onPress={onOpen}
        hitSlop={{ top: 12, bottom: 12 }}
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `${t("postInfo.comments")}, ${formatCompactNumber(count)}` : t("features.addComment")}
        testID="post-comments-peek"
        style={({ pressed }) => [styles.press, pressed && styles.pressed]}
      >
        <View style={[styles.line, flip]}>
          <Text style={[styles.title, skin?.mono ? MONO_TEXT : null]}>{t("postInfo.comments")}</Text>
          {count > 0 ? <Text style={styles.count}>{formatCompactNumber(count)}</Text> : null}
          <View style={styles.gap} />
          <Icon name={onwardChevron(rtl)} size={16} color="#A6A9AC" />
        </View>
        {count > 0 ? (
          // Its line is there from the start, so nothing under it moves when the comment lands.
          <View style={[styles.line, styles.first, flip]}>
            {first ? (
              <>
                <Avatar uri={getAvatarUrl(first.user?.avatarImageUrl)} size={24} name={name} />
                <Text numberOfLines={1} style={[styles.words, rtl && RTL_ALIGN]}>{first.content?.trim()}</Text>
              </>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.invite, rtl && RTL_ALIGN]}>{t("features.addComment")}</Text>
        )}
      </Pressable>
    </ScenePane>
  );
}

const styles = StyleSheet.create({
  pane: { marginTop: 8 },
  // No pane: its words line up with the ones in the post above.
  open: { paddingVertical: 12, paddingHorizontal: 8 },
  press: { paddingHorizontal: 12 },
  pressed: { opacity: 0.7 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  flip: { flexDirection: "row-reverse" },
  title: { color: "#F4F4F5", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  count: { color: "#A6A9AC", fontSize: 13, lineHeight: 20 },
  gap: { flex: 1 },
  first: { marginTop: 8, height: 24, gap: 8 },
  words: { flex: 1, color: "#D4D4D8", fontSize: 13, lineHeight: 18 },
  invite: { marginTop: 4, color: "#A6A9AC", fontSize: 13, lineHeight: 18 },
});

export const PostCommentsPeek = memo(PostCommentsPeekComponent);
export default PostCommentsPeek;
