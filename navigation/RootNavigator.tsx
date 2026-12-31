import React from 'react';
import { NavigationContainer, DarkTheme, useNavigationContainerRef, type Theme } from '@react-navigation/native';
import { musicPlayback } from '../lib/musicPlayback';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BrowseScreen } from '../screens/BrowseScreen';
import { PlayerScreen } from '../screens/PlayerScreen';
import { CreatorScreen } from '../screens/CreatorScreen';
import { ShortsScreen } from '../screens/ShortsScreen';
import { MomentsScreen } from '../screens/MomentsScreen';
import { PrivacyScreen } from '../screens/PrivacyScreen';
import { GameScreen } from '../screens/GameScreen';
import { colors } from '../config/theme';
import { useRootBack } from '../lib/remoteKeys';
import { useTvTheme } from '../contexts/ThemeContext';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();


/**
 * Two screens, deliberately.
 *
 * Browse is one shell that switches sections internally; the player is a real
 * push so that Back from playback lands exactly where the user left, with focus
 * restored to the tile they came from. That focus restoration is the whole
 * reason the player is a separate route rather than a modal overlay — a TV user
 * who backs out of a two-hour film to find the focus ring at the top-left of
 * the home screen has lost their place entirely.
 */
export function RootNavigator() {
  React.useEffect(() => musicPlayback.stop, []);
  const { theme } = useTvTheme();
  const navigation = useNavigationContainerRef<RootStackParamList>();
  useRootBack(() => {
    if (!navigation.isReady() || !navigation.canGoBack()) return false;
    navigation.goBack();
    return true;
  });
  const navTheme = React.useMemo<Theme>(
    () => ({
      ...DarkTheme,
      colors: {
        ...DarkTheme.colors,
        background: theme.page,
        card: theme.page,
        text: colors.foreground,
        border: colors.border,
        primary: colors.foreground,
      },
    }),
    [theme.page],
  );
  return (
    <NavigationContainer
      ref={navigation}
      theme={navTheme}
      onStateChange={(state) => {
        const route = state?.routes[state.index];
        if (route) musicPlayback.onRouteChange(route);
      }}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          // There is no edge-swipe on a remote, and the default slide costs a
          // frame drop on the low-powered chips these boxes ship with.
          animation: 'fade',
          contentStyle: { backgroundColor: theme.page },
        }}
      >
        <Stack.Screen name="Browse" component={BrowseScreen} />
        <Stack.Screen
          name="Player"
          component={PlayerScreen}
          options={{ contentStyle: { backgroundColor: '#000' } }}
        />
        <Stack.Screen name="Creator" component={CreatorScreen} />
        <Stack.Screen name="Privacy" component={PrivacyScreen} />
        <Stack.Screen name="Game" component={GameScreen} />
        <Stack.Screen
          name="Shorts"
          component={ShortsScreen}
          options={{ contentStyle: { backgroundColor: '#000' } }}
        />
        <Stack.Screen
          name="Moments"
          component={MomentsScreen}
          options={{ contentStyle: { backgroundColor: '#000' } }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
