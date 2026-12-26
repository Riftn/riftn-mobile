import { createSavedPreviews } from '../../libs/saved-link-previews';
import { storage } from '../../libs/storage';

const DAY = 24 * 60 * 60_000;

beforeEach(() => storage.delete('link-previews-v1'));

it('gives a link card back on the next launch', () => {
  const first = createSavedPreviews<{ title: string }>(() => DAY);
  first.set('https://a.example', { title: 'A' });
  first.write();
  expect(createSavedPreviews<{ title: string }>(() => 2 * DAY).get('https://a.example')).toEqual({ title: 'A' });
});

it('asks again after three days, and after a refresh', () => {
  const first = createSavedPreviews<{ title: string }>(() => 0);
  first.set('https://a.example', { title: 'A' });
  first.set('https://b.example', { title: 'B' });
  first.delete('https://b.example');
  first.write();
  expect(createSavedPreviews(() => 3 * DAY).get('https://a.example')).toBeNull();
  expect(createSavedPreviews(() => 1).get('https://b.example')).toBeNull();
});

it('keeps the newest 150 and survives a broken store', () => {
  const many = createSavedPreviews<number>(() => 0);
  for (let i = 0; i < 160; i++) many.set(`u${i}`, i);
  expect(many.get('u9')).toBeNull();
  expect(many.get('u10')).toBe(10);
  storage.set('link-previews-v1', '{');
  expect(createSavedPreviews().get('u10')).toBeNull();
});
