import React, { memo } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { useSearchFieldMaterial } from "../../hooks/useSearchFieldMaterial";
import { formatCompactNumber } from "../../libs/numbers.util";
import { MONO_TEXT } from "../../theme/skins";
import { COMMENT_SORTS, type CommentSort } from "../../libs/comment-order";

const SORT_LABEL: Record<CommentSort, string> = {
  recent: "comments.sortRecent",
  oldest: "comments.sortOldest",
  liked: "comments.sortLiked",
};
const SORT_A11Y: Record<CommentSort, string> = {
  recent: "comments.sortedByRecent",
  oldest: "comments.sortedByOldest",
  liked: "comments.sortedByLiked",
};

export type CommentsSheetTab = "comments" | "quotes" | "reposts";

interface Props {
  tab: CommentsSheetTab;
  onTab: (tab: CommentsSheetTab) => void;
  count: number;
  sort: CommentSort;
  onSortChange: (sort: CommentSort) => void;
  searchOpen: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onToggleSearch: () => void;
  /** Beside a playing Short there is no page above to tap, so it closes here. */
  onClose?: () => void;
}

/**
 * The top of the comments drawer, as on web: "Comments N" with quotes, reposts,
 * search and the sort (it cycles Recent, Oldest and Liked) as bare icons.
 * Quotes and reposts take the title's place, with a way back.
 */
function CommentsSheetHeadComponent({ tab, onTab, count, sort, onSortChange, searchOpen, query, onQueryChange, onToggleSearch, onClose }: Props) {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const searchMaterial = useSearchFieldMaterial();
  const mono = skin?.mono ? MONO_TEXT : null;
  return (
    <View testID="comments-sheet-head" style={styles.head}>
      <View style={styles.row}>
        {tab === "comments" ? (
          <Text numberOfLines={1} style={[styles.title, mono]}>
            {t("postInfo.comments")}
            {count > 0 ? <Text style={styles.count}>{`  ${formatCompactNumber(count)}`}</Text> : null}
          </Text>
        ) : (
          <Pressable onPress={() => onTab("comments")} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("common.goBack")} style={styles.back}>
            <Icon name="ChevronLeft" size={20} color="#F4F4F5" />
            <Text numberOfLines={1} style={[styles.title, mono]}>{t(tab === "quotes" ? "screens.quotesTab" : "screens.repostsTab")}</Text>
          </Pressable>
        )}
        {tab === "comments" ? (
          <>
            <Pressable onPress={() => onTab("quotes")} accessibilityRole="button" accessibilityLabel={t("comments.tabQuotes")} style={styles.icon}>
              <Icon name="Quote" size={18} color="#D4D4D8" />
            </Pressable>
            <Pressable onPress={() => onTab("reposts")} accessibilityRole="button" accessibilityLabel={t("comments.tabReposts")} style={styles.icon}>
              <Icon name="Repeat2" size={20} color="#D4D4D8" />
            </Pressable>
            <Pressable
              onPress={onToggleSearch}
              accessibilityRole="button"
              accessibilityLabel={t("comments.tabSearch")}
              accessibilityState={{ selected: searchOpen }}
              style={styles.icon}
            >
              <Icon name="Search" size={18} color={searchOpen ? "#FFFFFF" : "#D4D4D8"} />
            </Pressable>
            <Pressable
              onPress={() => onSortChange(COMMENT_SORTS[(COMMENT_SORTS.indexOf(sort) + 1) % COMMENT_SORTS.length])}
              accessibilityRole="button"
              accessibilityLabel={t(SORT_A11Y[sort])}
              style={onClose ? styles.icon : styles.sort}
            >
              <Icon name="ListFilter" size={16} color="#D4D4D8" />
              {onClose ? null : <Text style={styles.sortText}>{t(SORT_LABEL[sort])}</Text>}
            </Pressable>
          </>
        ) : null}
        {onClose ? (
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("comments.closeComments")} style={styles.icon}>
            <Icon name="ChevronDown" size={22} color="#F9FBFF" />
          </Pressable>
        ) : null}
      </View>
      {tab === "comments" && searchOpen && (
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          placeholder={t("common.search")}
          placeholderTextColor="#8B8D90"
          autoFocus
          returnKeyType="search"
          style={[styles.search, skin?.square && { borderRadius: 0 }, searchMaterial.surface]}
          onFocus={searchMaterial.onFocus}
          onBlur={searchMaterial.onBlur}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.08)" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingStart: 16, paddingEnd: 8, paddingBottom: 4 },
  title: { flex: 1, color: "#F4F4F5", fontSize: 16, fontWeight: "700" },
  count: { color: "#9A9AA2", fontSize: 14, fontWeight: "600" },
  back: { flex: 1, minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, marginStart: -6 },
  // Bare, no chips: the same weight as the post's own action row.
  icon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  sort: { height: 40, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8 },
  sortText: { color: "#D4D4D8", fontSize: 13, fontWeight: "600" },
  search: {
    height: 40,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    color: "#F9FBFF",
    fontSize: 14,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
});

export const CommentsSheetHead = memo(CommentsSheetHeadComponent);
export default CommentsSheetHead;
