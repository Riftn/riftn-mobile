import SkeletonBlock from '../Feed/SkeletonBlock';
import React from 'react';
import { View } from 'react-native';
import { RouteBusyMark } from '../../context/RouteBusyContext';
import { avatarRadius } from "../../libs/avatar-shape";

const ROWS = 10;

const LeaderboardSkeleton: React.FC = () => (
  <View className="mt-1">
    <RouteBusyMark />
    {Array.from({ length: ROWS }).map((_, i) => (
      <View key={i} className="flex-row items-center px-4 py-3.5">
        {/* Rank */}
        <View className="w-9 items-center justify-center">
          <SkeletonBlock className="w-6 h-6 rounded animate-pulse" />
        </View>
        {/* Avatar + Name. The rank medallion above stays round — that is a
            badge, not an avatar — but this one stands in for Avatar, whose
            corner is the shared avatar corner at 40px. */}
        <View className="flex-1 flex-row items-center ml-2">
          <SkeletonBlock className="w-10 h-10 mr-3 animate-pulse" style={{ borderRadius: avatarRadius(40) }} />
          <View className="flex-1">
            <SkeletonBlock className="h-3.5 w-24 rounded animate-pulse" />
            <SkeletonBlock className="h-3 w-16 rounded mt-1.5 animate-pulse" />
          </View>
        </View>
        {/* Metric */}
        <SkeletonBlock className="h-4 w-20 rounded ml-2 animate-pulse" />
      </View>
    ))}
  </View>
);

export default React.memo(LeaderboardSkeleton);
