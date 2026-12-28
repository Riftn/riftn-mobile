import { BaseRouter, StackRouter } from '@react-navigation/native';
import { swapScreen } from '../../navigation/swapScreen';

const options = { routeNames: ['Root', 'PostResolver', 'SignIn', 'FeedDetail', 'ShortsViewer'], routeParamList: {}, routeGetIdList: {} } as any;
const router = StackRouter({});
const stack = (...names: string[]) => ({
  ...router.getInitialState(options), index: names.length - 1, routes: names.map((name) => ({ key: `${name}-key`, name })),
}) as any;

/** What the stack looks like after the call, or null when it is left alone. */
function after(state: any, screens: any[], last?: any) {
  let next: any = null;
  swapScreen({ dispatch: (to) => {
    const action = to(state);
    if (action) next = router.getStateForAction(state, action, options) ?? BaseRouter.getStateForAction(state, action);
  } }, 'PostResolver-key', screens, last);
  return next && { names: next.routes.map((r: any) => r.name), index: next.index, keys: next.routes.map((r: any) => r.key), key: next.key };
}
const post = { name: 'FeedDetail', params: { tokenId: '1' } };
const viewer = { name: 'ShortsViewer', params: {} };

it('puts the post where its link stood', () => {
  const state = stack('Root', 'PostResolver');
  const next = after(state, [post]);
  expect(next).toMatchObject({ names: ['Root', 'FeedDetail'], index: 1, key: state.key });
  expect(next?.keys[0]).toBe('Root-key');
  expect(after(state, [post, viewer])).toMatchObject({ names: ['Root', 'FeedDetail', 'ShortsViewer'], index: 2 });
});

it('goes in under a page opened meanwhile, which stays as it is', () => {
  const next = after(stack('Root', 'PostResolver', 'SignIn'), [post, viewer]);
  expect(next).toMatchObject({ names: ['Root', 'FeedDetail', 'SignIn'], index: 2 });
  expect(next?.keys[2]).toBe('SignIn-key');
});

it('does nothing once the link has been left', () => {
  expect(after(stack('Root'), [post])).toBeNull();
});

it('a link that cannot be opened only takes itself away', () => {
  expect(after(stack('Root', 'PostResolver', 'SignIn'), [], { name: 'Root' })).toMatchObject({ names: ['Root', 'SignIn'], index: 1 });
  expect(after(stack('PostResolver'), [], { name: 'Root' })).toMatchObject({ names: ['Root'], index: 0 });
});
