import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';

type PlayerNavigation = Pick<NavigationProp<RootStackParamList>, 'isFocused' | 'canGoBack' | 'goBack' | 'reset'>;

export function leavePlayer(navigation: PlayerNavigation) {
  if (navigation.canGoBack()) navigation.goBack();
  else navigation.reset({ index: 0, routes: [{ name: 'Browse' }] });
}

export function handlePlayerBack(
  navigation: PlayerNavigation,
  state: { exhausted: boolean; commentsOpen: boolean; tipping: boolean },
  closeComments: () => void,
): boolean {
  if (!navigation.isFocused()) return false;
  // The error screen replaces both panels, even if their state is still set.
  if (!state.exhausted && state.commentsOpen) {
    closeComments();
    return true;
  }
  if (!state.exhausted && state.tipping) return false;
  leavePlayer(navigation);
  return true;
}
