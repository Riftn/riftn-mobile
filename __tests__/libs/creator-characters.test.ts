jest.mock('../../services/supabase', () => ({ supabase: {} }));
jest.mock('../../hooks/useDraftState', () => ({}));
jest.mock('../../libs/storage-upload', () => ({}));

import { marketingHandoff } from '../../hooks/useMarketingStudioDraft';
import { creatorSettingsForEditorDraft } from '../../libs/creatorStudio';
import { characterCover, characterPrompt, slugifyCharacter } from '../../services/characters.service';

const nova = { name: 'Nova', description: ' silver hair ', primary_image_url: null, reference_image_urls: ['https://cdn.example.com/nova.jpg'] };

it('writes the name with its looks, and the name alone without them', () => {
  expect(characterPrompt(nova)).toBe('Nova (silver hair)');
  expect(characterPrompt({ ...nova, description: ' ' })).toBe('Nova');
});

it('falls back to the first photo and makes the same slugs as the website', () => {
  expect(characterCover(nova)).toBe('https://cdn.example.com/nova.jpg');
  expect(characterCover({ primary_image_url: null, reference_image_urls: [] })).toBeNull();
  expect(slugifyCharacter(' Captain  Nova! ')).toBe('captain-nova');
  expect(slugifyCharacter('ノヴァ')).toBe('character');
});

it.each(['image', 'video'] as const)('opens the studio on %s with the picture attached', (kind) => {
  const handoff = marketingHandoff({ id: 'character-1-abc', owner: '0xABC', draft: { kind, prompt: characterPrompt(nova), references: [{ url: characterCover(nova)!, label: nova.name }] } }, '0xabc');
  const prepared = creatorSettingsForEditorDraft(handoff?.draft);
  expect(prepared?.settings.mode).toBe(kind);
  expect(prepared?.settings.referenceAssets).toEqual([{ uri: nova.reference_image_urls[0], label: 'Nova', kind: 'image' }]);
  expect(prepared?.draft.prompt).toBe('Nova (silver hair)');
});
