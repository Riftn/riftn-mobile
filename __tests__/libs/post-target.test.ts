import { parsePostTarget, postIdFromInput } from '../../libs/post-target';
it('resolves the whole target without treating a slug prefix as a token', () => {
  expect(parsePostTarget('https://riftn.com/app/post/5-yildir?c=9')).toEqual({ slug: '5-yildir' });
  expect(postIdFromInput('/post/5-yildir')).toBeNull();
  expect(parsePostTarget('/video/who-i-am')).toEqual({ slug: 'who-i-am' });
  expect(parsePostTarget('dehub.io/newpost/7')).toEqual({ newPostId: '7' });
  expect(postIdFromInput('/posts/10255#top')).toBe(10255);
  for (const input of ['https://elsewhere.example/post/5', '/post/0', '/post/9007199254740992', '/post/%ZZ', '/post/a%2Fb']) {
    expect(parsePostTarget(input)).toBeNull();
  }
});
