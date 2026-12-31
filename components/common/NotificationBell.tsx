import React, { memo } from 'react';
import { View } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { useIsFocusedLazy } from '../../hooks/useIsFocusedLazy';
import { useShowNotificationCount } from '../../libs/notification-count-setting';
import Icon from '../ui/Icon';
import NavUnreadIndicator from './NavUnreadIndicator';

export default memo(function NotificationBell({ unread = 0, size = 26, color, active = true }: {
  unread?: number;
  size?: number;
  color: string;
  active?: boolean;
}) {
  const { isLight } = useAppTheme();
  const focused = useIsFocusedLazy();
  const showCount = useShowNotificationCount();
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, overflow: 'visible' }}>
      <Icon name="Bell" size={size} color={color} />
      <NavUnreadIndicator unread={unread} size={size} active={active && focused}
        showCount={showCount} countColor={isLight ? '#dc3545' : '#ff6874'} />
    </View>
  );
});
