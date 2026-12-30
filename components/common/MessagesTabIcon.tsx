import React, { memo } from 'react';
import { View } from 'react-native';
import { useShowMessagesCount } from '../../libs/notification-count-setting';
import Icon from '../ui/Icon';
import NavUnreadIndicator from './NavUnreadIndicator';

export default memo(function MessagesTabIcon({ unread, size, color, letterColor, strokeWidth }: {
  unread: number;
  size: number;
  color: string;
  letterColor: string;
  strokeWidth?: number;
}) {
  const showCount = useShowMessagesCount();
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, overflow: 'visible' }}>
      <Icon name="MessageEnvelope" size={size} color={color} strokeWidth={strokeWidth} />
      <NavUnreadIndicator unread={unread} size={size} message showCount={showCount} countColor={letterColor} />
    </View>
  );
});
