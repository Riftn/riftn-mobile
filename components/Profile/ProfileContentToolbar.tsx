import { useTranslation as _useCopy } from 'react-i18next';
import { glowLine } from "../ui/glow";
import React from "react";
import { Keyboard, Platform, Pressable, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import Icon from "../ui/Icon";
import { useTranslation } from "react-i18next";
import { FIELD_TEXT } from "../../theme/inputs";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE } from "../../theme/minimal";
import GlassModal from "../ui/GlassModal";
import { SceneGlass, useTilePane } from "../page/tileGlass";
import { useProfileViewMode, useSetProfileViewMode } from "../../libs/profileViewMode";


import { formatCount } from '../../libs/format-count';
/**
 * Sort, search and filter over one creator's own posts.
 *
 * The web profile grew these first (dehubweb #547, #696); this is the same
 * contract on a phone. All of it runs server-side — `/feed` takes
 * `sortBy`/`sortOrder`/`search` and the whole filter set next to `minter` —
 * because sorting only the pages already downloaded would put the oldest
 * *loaded* post first rather than the creator's first upload, and a search
 * would only ever find what the reader had already scrolled past.
 *
 * The button beside search opens the home feed's filter controls in a bottom
 * drawer (`FeedFilterPanel`, sort row hidden because this toolbar already has
 * one with an ascending option that row cannot express). Its badge carries the
 * active count, so the closed drawer still says a filter is on.
 *
 * Rendered inside the profile's list header so it scrolls with the content
 * rather than pinning a bar over a small screen.
 */

export type ProfileSortMode = "newest" | "oldest" | "views" | "likes" | "custom";

/** What the feed API wants for each mode. `asc` flips the whole sort rule. */
export const PROFILE_SORT_PARAMS: Record<
  ProfileSortMode,
  { sortBy: "createdAt" | "views" | "likes" | "custom"; sortOrder: "asc" | "desc" }
> = {
  newest: { sortBy: "createdAt", sortOrder: "desc" },
  oldest: { sortBy: "createdAt", sortOrder: "asc" },
  views: { sortBy: "views", sortOrder: "desc" },
  likes: { sortBy: "likes", sortOrder: "desc" },
  // The creator's own arrangement (PUT /profile-order).
  custom: { sortBy: "custom", sortOrder: "desc" },
};

/** The Quiet Row's menu says each sort in full; there is room for it. */
const SORT_MENU_LABELS: { key: ProfileSortMode; labelKey: string; fallback: string }[] = [
  { key: "newest", labelKey: "profile.sortNewest", fallback: "Newest" },
  { key: "oldest", labelKey: "profile.sortOldest", fallback: "Oldest" },
  { key: "views", labelKey: "profile.sortMostViewed", fallback: "Most viewed" },
  { key: "likes", labelKey: "profile.sortMostLiked", fallback: "Most liked" },
];

/** Offered only on a profile whose creator saved their own order. */
const CUSTOM_SORT_LABEL = { key: "custom" as const, labelKey: "profile.sortCustom", fallback: "Custom order" };


interface ProfileContentToolbarProps {
  sort: ProfileSortMode;
  onSortChange: (sort: ProfileSortMode) => void;
  search: string;
  onSearchChange: (search: string) => void;
  /** Lift a covered search row in a full-screen profile sheet. */
  revealSearch?: (distance: number) => (() => void) | undefined;
  filtersOpen: boolean;
  onFiltersToggle: () => void;
  /** How many filter rows are narrowing the list right now. 0 hides the badge. */
  activeFilterCount: number;
  /** Content tabs: show the grid / list toggle on the left of the row. */
  showViewToggle?: boolean;
  /** The creator saved their own order: adds it to the sort choices. */
  hasCustomOrder?: boolean;
  /** Own profile: opens the sheet where the creator arranges their posts. */
  onArrange?: () => void;
  /** Own profile: opens the sheet where the creator ticks posts to delete. */
  onSelect?: () => void;
}

const ProfileContentToolbar: React.FC<ProfileContentToolbarProps> = ({
  sort,
  onSortChange,
  search,
  onSearchChange,
  revealSearch,
  filtersOpen,
  onFiltersToggle,
  activeFilterCount,
  showViewToggle,
  hasCustomOrder = false,
  onArrange,
  onSelect,
}) => {
  const { t: _copy } = _useCopy();
  // Translated through `t(key, fallback)` rather than new locale entries: the
  // fallback ships the English immediately, and a key added to the catalogue
  // later starts being used without touching this file.
  const { t } = useTranslation();
  const [isSearchOpen, setIsSearchOpen] = React.useState(Boolean(search));
  const [isSortOpen, setIsSortOpen] = React.useState(false);
  const glass = useTilePane();
  // Written dark; System Light's tone pass turns these to ink on white.
  const { isMinimal, theme } = useAppTheme();
  const ink = "#FFFFFF";
  const sub = "rgba(255,255,255,0.5)";
  const solid = theme === "osaka" ? "#FF6FB5" : ink;
  const solidInk = theme === "osaka" ? "#1A0C16" : "#000000";
  const sortChoices = hasCustomOrder ? [CUSTOM_SORT_LABEL, ...SORT_MENU_LABELS] : SORT_MENU_LABELS;
  const current = sortChoices.find((item) => item.key === sort) ?? SORT_MENU_LABELS[0];
  const searchInputRef = React.useRef<TextInput>(null);
  const closeAfterBlur = React.useRef(false);
  const searchRow = React.useRef<View>(null);
  const viewMode = useProfileViewMode();
  const setProfileViewMode = useSetProfileViewMode();

  React.useEffect(() => {
    if (!isSearchOpen) return;
    const frame = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isSearchOpen]);

  React.useEffect(() => {
    if (!isSearchOpen || !revealSearch || Platform.OS !== "android") return;
    let restore: (() => void) | undefined;
    let visible = false;
    const show = Keyboard.addListener("keyboardDidShow", ({ endCoordinates }) => {
      visible = true;
      searchRow.current?.measureInWindow((_x, y, _width, height) => {
        if (!visible || restore || !searchInputRef.current?.isFocused()) return;
        // Android measures from the visible window, but screenY includes
        // the status bar and camera cutout above that window.
        const rowBottom = y + height + (StatusBar.currentHeight ?? 0);
        const overlap = rowBottom + 12 - endCoordinates.screenY;
        if (overlap > 0) restore = revealSearch(overlap);
      });
    });
    const reset = () => {
      visible = false;
      restore?.();
      restore = undefined;
    };
    const hide = Keyboard.addListener("keyboardDidHide", reset);
    return () => {
      show.remove();
      hide.remove();
      reset();
    };
  }, [isSearchOpen, revealSearch]);

  const finishClose = () => {
    closeAfterBlur.current = false;
    onSearchChange("");
    setIsSearchOpen(false);
  };

  const closeSearch = () => {
    const field = searchInputRef.current;
    if (!field?.isFocused()) {
      finishClose();
      return;
    }
    // Android needs the input attached while it dismisses the keyboard.
    closeAfterBlur.current = true;
    field.blur();
  };

  return (
    <View className="px-2 pb-2">
      {isSearchOpen ? (
        // The open search is a field drawn by a glowing Beam line, not a box.
        <View ref={searchRow} collapsable={false} style={[styles.row, glass && styles.onGlass]}>
          <SceneGlass />
          <Icon name="Search" size={16} color={ink} />
          <TextInput
            ref={searchInputRef}
            onBlur={() => {
              if (closeAfterBlur.current) finishClose();
            }}
            value={search}
            onChangeText={onSearchChange}
            placeholder={t("profile.searchThisChannel", "Search this channel")}
            placeholderTextColor={sub}
            // A phone keyboard offering autocorrect on a search field turns
            // "dehub" into "debug" and the reader blames the search.
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            className="flex-1 ml-2 text-white text-sm"
            style={FIELD_TEXT}
          />
          <Pressable
            onPress={closeSearch}
            style={styles.iconButton}
            accessibilityRole="button"
            hitSlop={2}
            accessibilityLabel={search ? _copy("copy.3b7ea51793e9", { defaultValue: "Clear search" }) : _copy("copy.55656b5e434f", { defaultValue: "Close search" })}
          >
            <Icon name="X" size={18} color={ink} />
          </Pressable>
          <View
            pointerEvents="none"
            style={[
              styles.beam,
              isMinimal || theme === "scroller" || theme === "immersive"
                ? { backgroundColor: MINIMAL_HAIRLINE, height: 1 }
                : glowLine(ink, 9),
            ]}
          />
        </View>
      ) : (
        // Quiet Row: one sort word that opens a glass menu, then bare search
        // and filter icons. No boxes.
        <View style={[styles.row, glass && styles.onGlass]}>
          <SceneGlass />
          {showViewToggle && (
            // Grid or list, on the side away from search and filters. The
            // chosen view is lit, the other dimmed.
            <View style={styles.viewToggle} accessibilityRole="radiogroup">
              {([
                { key: "grid", icon: "LayoutGrid", label: t("profile.viewGrid", "Grid view") },
                { key: "list", icon: "List", label: t("profile.viewList", "List view") },
              ] as const).map(({ key, icon, label }) => (
                <Pressable
                  key={key}
                  onPress={() => setProfileViewMode(key)}
                  hitSlop={4}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: viewMode === key }}
                  accessibilityLabel={label}
                  style={styles.viewButton}
                >
                  <Icon name={icon} size={17} color={viewMode === key ? ink : sub} />
                </Pressable>
              ))}
            </View>
          )}
          <Pressable
            onPress={() => setIsSortOpen(true)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t("profile.sortBy", "Sort by")}
            accessibilityValue={{ text: t(current.labelKey, current.fallback) }}
            style={styles.sortTrigger}
          >
            <Text className="text-white text-sm font-semibold" numberOfLines={1}>{t(current.labelKey, current.fallback)}</Text>
            <Icon name="ChevronDown" size={15} color={ink} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => setIsSearchOpen(true)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t("profile.searchThisChannel", "Search this channel")}
            style={styles.iconButton}
          >
            <Icon name="Search" size={18} color={ink} />
          </Pressable>
          <Pressable
            onPress={onFiltersToggle}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ expanded: filtersOpen }}
            accessibilityLabel={t("filters.filters", "Filters")}
            style={styles.iconButton}
          >
            <Icon name="SlidersHorizontal" size={18} color={ink} />
            {activeFilterCount > 0 && (
              <View style={[styles.count, { backgroundColor: solid }]}>
                <Text style={[styles.countText, { color: solidInk }]}>{formatCount(activeFilterCount)}</Text>
              </View>
            )}
          </Pressable>
        </View>
      )}

      <GlassModal surface="theme" visible={isSortOpen} onClose={() => setIsSortOpen(false)} presentation="bottom" blurIntensity={30}>
        <View className="pb-6 pt-2 px-3">
          <Text className="text-theme-neutrals-400 text-xs text-center py-3 font-semibold">
            {t("profile.sortBy", "Sort by")}
          </Text>
          {sortChoices.map(({ key, labelKey, fallback }) => {
            const isActive = sort === key;
            return (
              <Pressable
                key={key}
                onPress={() => { onSortChange(key); setIsSortOpen(false); }}
                accessibilityRole="radio"
                accessibilityState={{ checked: isActive }}
                className={isActive ? "flex-row items-center justify-between rounded-2xl px-4 h-12 bg-white/10" : "flex-row items-center justify-between rounded-2xl px-4 h-12"}
              >
                <Text className={isActive ? "text-white text-base font-semibold" : "text-white/80 text-base"}>{t(labelKey, fallback)}</Text>
                {isActive && <Icon name="Check" size={18} color={ink} />}
              </Pressable>
            );
          })}
          {onArrange && (
            <Pressable
              onPress={() => { setIsSortOpen(false); onArrange(); }}
              accessibilityRole="button"
              className="flex-row items-center justify-between rounded-2xl px-4 h-12 mt-1 border-t border-white/10"
            >
              <Text className="text-white/80 text-base">{t("profile.arrangeButton", "Arrange posts")}</Text>
              <Icon name="ArrowUpDown" size={18} color={ink} />
            </Pressable>
          )}
          {onSelect && (
            <Pressable
              onPress={() => { setIsSortOpen(false); onSelect(); }}
              accessibilityRole="button"
              className="flex-row items-center justify-between rounded-2xl px-4 h-12"
            >
              <Text className="text-white/80 text-base">{t("profile.select.button", "Select posts")}</Text>
              <Icon name="CircleCheck" size={18} color={ink} />
            </Pressable>
          )}
        </View>
      </GlassModal>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", height: 40, gap: 2 },
  onGlass: { paddingHorizontal: 4 },
  sortTrigger: { flexDirection: "row", alignItems: "center", gap: 4, height: 40, paddingLeft: 4, paddingRight: 8 },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  viewToggle: { flexDirection: "row", alignItems: "center", marginRight: 2 },
  viewButton: { width: 32, height: 40, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: 4, right: 3, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  countText: { fontSize: 10, fontWeight: "700" },
  beam: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, borderRadius: 2 },
});

export default React.memo(ProfileContentToolbar);
