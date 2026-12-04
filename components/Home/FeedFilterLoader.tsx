import React, { memo } from "react";
import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { useAppTheme } from "../../context/ThemeContext";
import { LIGHT_PAGE_FILL } from "../../theme/colors";

interface FeedFilterLoaderProps {
  /** Distance from the top of the viewport to clear the collapsible header. */
  topInset?: number;
}

const FeedFilterLoaderComponent: React.FC<FeedFilterLoaderProps> = ({ topInset = 0 }) => {
  const { isLight, pageColors } = useAppTheme();
  const { t } = useTranslation();

  return (
    <View
      style={[styles.overlay, { paddingTop: topInset, backgroundColor: isLight ? LIGHT_PAGE_FILL : pageColors.background }]}
      accessibilityRole="progressbar"
      accessibilityLabel={t("filters.updatingFeed", "Updating feed")}
      // Swallows taps on purpose: the results underneath are the OLD filter's,
      // so opening one of them mid-switch would be acting on stale content.
      pointerEvents="auto"
    >
      <FeedCardSkeleton count={2} />
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    // The pager row it covers is absolutely positioned; tree order alone is not
    // enough to keep this on top on Android.
    zIndex: 5,
    elevation: 5,
  },
});

export const FeedFilterLoader = memo(FeedFilterLoaderComponent);
export default FeedFilterLoader;
