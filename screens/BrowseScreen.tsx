import { MusicThumbnail } from '../components/MusicThumbnail';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';
import { BackHandler } from '../lib/remoteKeys';
import { SideNav, type NavKey } from '../components/SideNav';
import { ThemeBackdrop } from '../components/ThemeBackdrop';
import { ExitPrompt } from '../components/ExitPrompt';
import { NAV_RAIL_WIDTH } from '../config/theme';
import { HomeScreen } from './HomeScreen';
import { VideosScreen } from './VideosScreen';
import { LiveScreen } from './LiveScreen';
import { TVScreen } from './TVScreen';
import { StagesScreen } from './StagesScreen';
import { MusicScreen } from './MusicScreen';
import { useLanguage } from '../contexts/LanguageContext';
import { SearchScreen } from './SearchScreen';
import { AccountScreen } from './AccountScreen';
import { GamesScreen } from './GamesScreen';
import { ThemesScreen } from './ThemesScreen';

/**
 * The browse shell: persistent nav on the left, one section on the right.
 *
 * Sections are a state switch rather than a navigator. React Navigation would
 * give each one its own back-stack entry, which on a remote means that after
 * browsing Videos → Live → TV the Back button walks the user backwards through
 * their own sightseeing three presses before it offers to leave. On a TV, Back
 * means "up a level", not "undo".
 *
 * So Back is defined explicitly: anywhere else goes Home, and Home asks
 * before leaving. The prompt always offers Leave, so the viewer is never
 * trapped with no way out but the physical Home button.
 */
export function BrowseScreen() {
  const [section, setSection] = useState<NavKey>('home');
  const { lang } = useLanguage();

  const handleSelect = useCallback((key: NavKey) => setSection(key), []);

  // Back on Home asks "Are you sure you want to leave?" instead of closing
  // the app. A stray press, or a second press meant for a video that already
  // closed, must not drop the viewer out to the launcher. Back while the
  // prompt is open means Stay.
  const [confirmExit, setConfirmExit] = useState(false);
  const navigation = useNavigation();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // A pushed screen without its own Back handler (Creator) is popped by
      // the navigator, not treated as Back on Home.
      if (!navigation.isFocused()) return false;
      if (confirmExit) {
        setConfirmExit(false);
        return true;
      }
      if (section !== 'home') {
        setSection('home');
        return true;
      }
      setConfirmExit(true);
      return true;
    });
    return () => sub.remove();
  }, [section, confirmExit, navigation]);

  return (
    <View style={styles.root}>
      <ThemeBackdrop />
      {/* Keyed by language so a new language repaints every label at once,
          without leaving the section the viewer is on. */}
      <SideNav key={`nav-${lang}`} active={section} onSelect={handleSelect} />
      <View key={`content-${lang}`} style={styles.content}>
        {/*
          Each section is keyed and mounted fresh. Keeping all five alive would
          hold five video-thumbnail caches and five live queries in memory on a
          box with 1–2 GB of RAM, and a TV app that is killed by the system for
          memory relaunches to a cold splash screen.
        */}
        {section === 'home' && <HomeScreen key="home" />}
        {section === 'videos' && <VideosScreen key="videos" />}
        {section === 'shorts' && <VideosScreen key="shorts" mode="shorts" />}
        {section === 'live' && <LiveScreen key="live" />}
        {section === 'stages' && <StagesScreen key="stages" />}
        {section === 'tv' && <TVScreen key="tv" />}
        {section === 'music' && <MusicScreen key="music" />}
        {section === 'games' && <GamesScreen key="games" />}
        {section === 'search' && <SearchScreen key="search" />}
        {section === 'themes' && <ThemesScreen key="themes" />}
        {section === 'account' && <AccountScreen key="account" />}
      </View>
      {!confirmExit && <MusicThumbnail />}
      {confirmExit && (
        <ExitPrompt onStay={() => setConfirmExit(false)} onLeave={() => BackHandler.exitApp()} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    // Fixed gutter for the collapsed nav rail. The expanded panel floats over
    // this rather than pushing it, so the gutter never changes width.
    marginLeft: NAV_RAIL_WIDTH,
  },
});
