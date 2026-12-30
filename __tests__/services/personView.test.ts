import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Hide and mute are quiet and one-way, block is not. On web a hook named for
 * muting once called the block API. These keep the two apart.
 */
const read = (...p: string[]) => readFileSync(join(__dirname, '..', '..', ...p), 'utf8');
const code = (...p: string[]) => read(...p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const HIDE = code('services', 'person-view.service.ts') + code('components', 'Hide', 'HidePersonPanel.tsx');
const MENU = read('components', 'common', 'PostOptionsMenu.tsx');

it('never reaches for the block routes, and shows nobody who hid them', () => {
  expect(HIDE).toContain('/person-view/');
  expect(HIDE).not.toMatch(/\/block|blockUser|mutedYou|hidYou|muted-?by|hidden-?by/i);
});

it('keeps Hide and Block as separate rows of the post menu', () => {
  expect(MENU).toContain('t("hidePerson.menu")');
  expect(MENU).toContain('<HidePersonSheet');
  expect(MENU).toContain('t("postOptions.blockUser"');
  expect(MENU).toContain('await blockUser(creatorIdentifier)');
});
