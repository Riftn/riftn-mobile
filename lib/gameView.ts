import { TurboModuleRegistry } from 'react-native';

/**
 * The games are web pages, so they need the web view. An app installed before
 * it was added still gets code updates: there the menu leaves Games out.
 */
export const GAMES_ENABLED = TurboModuleRegistry.get('RNCWebViewModule') != null;
