import SkeletonBlock from './SkeletonBlock';
import React from "react";
import { View } from "react-native";
import { avatarRadius } from "../../libs/avatar-shape";

const CommentsSkeleton: React.FC = () => (
  <View className="px-4 pt-4">
    {Array.from({ length: 5 }).map((_, i) => (
      <View key={i} className="flex-row items-start gap-3 mb-5">
        {/* Same corner as the real 28px avatar, so nothing reshapes on load. */}
        <SkeletonBlock className="w-7 h-7" style={{ borderRadius: avatarRadius(28) }} />
        <View className="flex-1">
          <SkeletonBlock className="h-4 rounded w-1/3 mb-1" />
          <SkeletonBlock className="h-3 rounded w-2/3 mb-2" />
          <SkeletonBlock className="h-3 rounded w-1/2 mb-2" />
          <View className="flex-row gap-2 mt-1">
            <SkeletonBlock className="w-10 h-3 rounded" />
            <SkeletonBlock className="w-10 h-3 rounded" />
          </View>
        </View>
      </View>
    ))}
  </View>
);

export default CommentsSkeleton;
