import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { useSceneText } from '../../theme/sceneText';
import { FrostCard } from '../theme/CardFrost';

/** Under the last line of a profile's details, on themes where they stand on glass. */
export const PROFILE_PANE_END = 16;

/**
 * What a profile's cover, name and details stand on. Over a painted scene that
 * is one glass pane, as on the website: the words were lost in the picture.
 * On the open page there is nothing.
 */
export default function ProfilePane({ children }: { children: React.ReactNode }) {
  const { skin } = useAppTheme();
  const onScene = !!useSceneText() && !!skin;
  return (
    <View collapsable={false} style={onScene ? { paddingBottom: PROFILE_PANE_END } : undefined}>
      {onScene ? <FrostCard pointerEvents="none" style={[skin.card, StyleSheet.absoluteFill]} /> : null}
      {children}
    </View>
  );
}
