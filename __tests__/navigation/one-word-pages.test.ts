/** riftn.com/live-studio, /week and the like open their page, not a profile nobody holds. */
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: jest.fn(),
}));
jest.mock('../../libs/deeplink.events', () => ({ emitProfileDeepLink: jest.fn(), emitStageDeepLink: jest.fn() }));

import { emitProfileDeepLink } from '../../libs/deeplink.events';
import linkingConfig from '../../navigation/linking.config';
import { LINKABLE_PAGES } from '../../libs/linkablePages';
import { RESERVED_LINK_SEGMENTS } from '../../libs/reserved-usernames';

const opened = (path: string) => {
  let route: any = (linkingConfig.getStateFromPath as any)(path, linkingConfig.config)?.routes?.at(-1);
  while (route?.state) route = route.state.routes.at(-1);
  return route?.name;
};

beforeEach(() => (emitProfileDeepLink as jest.Mock).mockClear());

it.each([
  ['/live-studio', 'LiveStudio'],
  ['/week', 'MyWeek'],
  ['/meet', 'MeetPeople'],
  ['/planned', 'Planned'],
  ['/playcoins', 'PlayCoins'],
  ['/fraction-earnings', 'FractionEarnings'],
  ['/requests', 'FeatureRequests'],
])('opens %s', (path, screen) => {
  expect(opened(path)).toBe(screen);
  expect(emitProfileDeepLink).not.toHaveBeenCalled();
});

it('never reads a page people can link to as a username', () => {
  const words = LINKABLE_PAGES.map((page) => page.path.split('/')[1]).filter((word) => word && word !== 'jackpot');
  expect(words.filter((word) => !RESERVED_LINK_SEGMENTS.has(word))).toEqual([]);
});
