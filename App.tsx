import React, { useCallback, useEffect } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import {
  useFonts,
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { RootNavigator } from './navigation/RootNavigator';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { queryClient } from './config/queryClient';
import { colors } from './config/theme';
import { OfflineNotice } from './components/OfflineNotice';
import { tellXbox } from './lib/xbox';

void SplashScreen.preventAutoHideAsync();

/**
 * Manrope is the Riftn typeface (web and the phone app moved to it in
 * November 2026) and the app does not render before it has loaded.
 *
 * On a phone a font swap is a flicker. On a TV it re-flows every rail's title
 * and every card's two-line clamp at once, half a second after the user is
 * already looking at the screen — so the splash is held until the fonts are in
 * rather than shipping that.
 */
export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });

  useEffect(() => {
    // Paints the window background before the first React frame. Without it the
    // gap between splash and first render is the platform's default white, and
    // a white flash on a dark app in a dark room is genuinely unpleasant.
    void SystemUI.setBackgroundColorAsync(colors.background);
  }, []);

  const onReady = useCallback(() => {
    // A font error is not fatal — the system face is ugly, not broken — so the
    // splash is dismissed either way rather than leaving a permanent splash on
    // a device where Google Fonts is unreachable.
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
      tellXbox('ready');
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider>
            <LanguageProvider>
              <View style={styles.root}>
                <StatusBar hidden />
                <RootNavigator />
                <OfflineNotice />
              </View>
            </LanguageProvider>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
