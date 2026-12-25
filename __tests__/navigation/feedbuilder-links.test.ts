/**
 * riftn.com/feedbuilder (and the old /prompt address) open the Feed Builder screen.
 */

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: () => ({ path: '', queryParams: {} }),
}));

jest.mock('@react-navigation/native', () => ({
  getStateFromPath: jest.fn(() => ({ routes: [{ name: 'fallback' }] })),
}));

jest.mock('../../libs/deeplink.events', () => ({
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

import { getStateFromPath as defaultGetStateFromPath } from '@react-navigation/native';
import { emitProfileDeepLink } from '../../libs/deeplink.events';
import linkingConfig from '../../navigation/linking.config';
import { ScreenNames } from '../../navigation/ScreenNames';

const fallback = defaultGetStateFromPath as jest.Mock;
const resolve = (path: string) => (linkingConfig.getStateFromPath as any)(path, {});

beforeEach(() => {
  fallback.mockClear();
  (emitProfileDeepLink as jest.Mock).mockClear();
});

it('maps the Feed Builder screen to /feedbuilder', () => {
  expect(JSON.stringify(linkingConfig.config)).toContain(`"${ScreenNames.Prompt}":"feedbuilder"`);
});

it.each(['/feedbuilder', '/prompt', '/app/prompt', '/app/feedbuilder'])('opens %s as the Feed Builder', (path) => {
  resolve(`${path}?hl=es`);
  expect(fallback).toHaveBeenCalledWith('/feedbuilder?hl=es', expect.anything());
  expect(emitProfileDeepLink).not.toHaveBeenCalled();
});
