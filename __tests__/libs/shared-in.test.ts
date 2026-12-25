import { groupCanTake, handOverShare, isSharedInLink, parseShareTarget, postCanTake, readSharedIn, shareTargetId, sharedText, takeShare } from '../../libs/shared-in';

const file = (mimeType: string, name: string) => ({ uri: `file:///cache/${name}`, name, mimeType });

it('reads files, words and the chat that was tapped', () => {
  const share = readSharedIn({
    id: '1', text: 'look', target: '0xme|dm|abc',
    files: [file('image/jpeg', 'a.jpg'), file('application/octet-stream', 'b.mp4'), file('application/pdf', 'c.pdf')],
  });
  expect(share?.files.map((f) => f.kind)).toEqual(['image', 'video', 'file']);
  expect(share?.text).toBe('look');
  expect(share?.target).toEqual({ account: '0xme', kind: 'dm', id: 'abc' });
});

it('ignores a share with nothing in it', () => {
  expect(readSharedIn(null)).toBeNull();
  expect(readSharedIn({ id: '1', text: '  ', files: [] })).toBeNull();
});

it('puts a page title above its bare link only', () => {
  expect(sharedText('https://riftn.com', 'Riftn')).toBe('Riftn\nhttps://riftn.com');
  expect(sharedText('see https://riftn.com', 'Riftn')).toBe('see https://riftn.com');
  expect(sharedText(undefined, 'Riftn')).toBe('Riftn');
});

it('refuses a chat id it did not write', () => {
  expect(parseShareTarget('0xme|page|abc')).toBeUndefined();
  expect(parseShareTarget('abc')).toBeUndefined();
  expect(parseShareTarget('a|dm|b|c')).toBeUndefined();
  expect(shareTargetId({ account: '0xME', kind: 'group', id: 'riftn' })).toBe('0xme|group|riftn');
});

it('knows what a group chat and a post can hold', () => {
  const photo = readSharedIn({ id: '1', files: [file('image/png', 'a.png')] })!;
  const pdf = readSharedIn({ id: '2', files: [file('application/pdf', 'a.pdf')] })!;
  const link = readSharedIn({ id: '3', text: 'https://riftn.com' })!;
  expect([photo, pdf, link].map(groupCanTake)).toEqual([true, false, true]);
  expect([photo, pdf, link].map(postCanTake)).toEqual([true, false, true]);
});

it('hands a share over once, to the screen that has its id', () => {
  const share = readSharedIn({ id: '9', text: 'hi' })!;
  const id = handOverShare(share);
  expect(takeShare('other')).toBeNull();
  expect(takeShare(id)).toBe(share);
  expect(takeShare(id)).toBeNull();
});

it('spots the link the iPhone share menu opens the app with', () => {
  expect(isSharedInLink('dehub://shared-in')).toBe(true);
  expect(isSharedInLink('dehub://shared-in-club')).toBe(false);
});
