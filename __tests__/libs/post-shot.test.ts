import { canScreenshotComment, canScreenshotPost, postShotScript, readPostShotAnswer, setPostShotClosed } from '../../libs/post-shot';

const open = { tokenId: 11196, postType: 'feed-simple', visibility: 'public' };

it('offers a picture for posts anyone can open', () => {
  expect(canScreenshotPost(open)).toBe(true);
  expect(canScreenshotPost({ ...open, contentRating: 'safe', visibility: undefined })).toBe(true);
});

it.each([
  ['paid', { streamInfo: { isPayPerView: true } }],
  ['held', { streamInfo: { isLockContent: true, lockContentAmount: 5 } }],
  ['subscriber', { plansDetails: [{ id: 1 }] }],
  ['followers-only', { visibility: 'followers' }],
  ['age-rated', { contentRating: 'mature' }],
  ['behind a warning', { spoilerText: 'Spoiler' }],
  ['hidden', { isHidden: true }],
  ['not on the site yet', { tokenId: 'draft-1' }],
])('leaves it out for a %s post', (_name, change) => {
  expect(canScreenshotPost({ ...open, ...change })).toBe(false);
});

it('drops the comment option with its post', () => {
  expect(canScreenshotComment(10024, 4836)).toBe(true);
  expect(canScreenshotComment('request:9', 4836)).toBe(false);
  setPostShotClosed(10024, true);
  expect(canScreenshotComment('10024', 4836)).toBe(false);
  setPostShotClosed(10024, false);
  expect(canScreenshotComment(10024, 4836)).toBe(true);
});

it('reads only well-formed answers from the page', () => {
  const say = (message: object) => readPostShotAnswer(JSON.stringify({ source: 'post-shot', ...message }));
  expect(say({ type: 'ready' })).toEqual({ type: 'ready' });
  expect(say({ type: 'done', id: 2, png: 'data:image/png;base64,iVBO', width: 1120, height: 900 }))
    .toEqual({ type: 'done', id: 2, base64: 'iVBO', width: 1120, height: 900 });
  expect(say({ type: 'failed', id: 2, reason: 'photo' })).toEqual({ type: 'failed', id: 2, reason: 'photo' });
  expect(say({ type: 'failed', id: 2, reason: 'other' })).toEqual({ type: 'failed', id: 2, reason: 'unavailable' });
  expect(say({ type: 'done', id: 2, png: 'https://example.com/a.png', width: 1, height: 1 })).toBeNull();
  expect(readPostShotAnswer('{"source":"gift-show","type":"ready"}')).toBeNull();
  expect(readPostShotAnswer('nope')).toBeNull();
});

it('asks the page with the words of the app', () => {
  const script = postShotScript({ id: 1, tokenId: '5', theme: 'light', showPost: false, labels: { quoteGone: `It's "gone"` } });
  const ask = JSON.parse(script.slice(script.indexOf('riftnShot(') + 10, script.lastIndexOf('); true;')));
  expect(ask).toEqual({ id: 1, tokenId: '5', theme: 'light', showPost: false, labels: { quoteGone: `It's "gone"` } });
});
