import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import FeedActionBar from '../../components/Home/FeedActionBar';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  View: 'View', Pressable: 'Pressable', Text: 'Text',
  StyleSheet: { flatten: (style: unknown) => style },
  Animated: {
    View: 'View',
    createAnimatedComponent: (component: unknown) => component,
    Value: class { stopAnimation = jest.fn(); setValue = jest.fn(); interpolate = jest.fn(() => 0); },
    timing: jest.fn(() => ({ start: jest.fn() })),
    spring: jest.fn(() => ({ start: jest.fn() })),
    sequence: jest.fn(() => ({ start: jest.fn() })),
    loop: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
  },
  Easing: { linear: (v: number) => v },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string; [name: string]: unknown }) => (options?.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (token, name) => String(options?.[name] ?? token)) }) }));
jest.mock('react-native-gesture-handler', () => ({ Pressable: 'NativeTapPressable' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../components/Home/ReactionPicker', () => 'ReactionPicker');
jest.mock('../../components/Home/ReactionEmoji', () => ({ ReactionEmoji: 'ReactionEmoji' }));
jest.mock('../../components/Home/ThumbNod', () => ({ ThumbNod: 'ThumbNod' }));
const mockPrefs = { leftHanded: false, postHeart: true };
jest.mock('../../hooks/useAppPrefs', () => ({ useAppPrefs: () => mockPrefs }));
jest.mock('../../libs/haptics', () => ({ haptic: { tap: jest.fn(), press: jest.fn() } }));
jest.mock('../../libs/reaction-tip', () => ({ maybeShowReactionTip: jest.fn(), markReactionTipSeen: jest.fn() }));
jest.mock('../../hooks/useViewerTippedPost', () => ({ useViewerTippedPost: () => false }));
const mockTopGift: { key?: string } = {};
jest.mock('../../hooks/usePostTopGift', () => ({ usePostTopGift: () => mockTopGift.key, biggerGift: (a?: string, b?: string) => a ?? b }));
jest.mock('../../components/Home/TipGemIcon', () => ({ TipGemIcon: 'TipGemIcon' }));
jest.mock('../../components/Home/CommentedIcon', () => ({ CommentedIcon: () => null }));
jest.mock('../../components/ui/DistributeIcon', () => ({ DistributeIcon: () => null }));
jest.mock('../../components/ui/HeartIcon', () => ({ HeartIcon: 'HeartIcon' }));

function props() {
  return {
    liked: false, disliked: false, saved: false, reposted: false,
    likeCount: 3, commentCount: 2, repostCount: 0, tipCount: 0,
    onLike: jest.fn(), onComment: jest.fn(),
    onCommentPressIn: jest.fn(), onShare: jest.fn(), onSave: jest.fn(),
    onInfo: jest.fn(), onReact: jest.fn(),
  };
}

beforeEach(() => { mockPrefs.postHeart = true; });

it('casts Love on a plain tap by default — the heart is the base reaction', () => {
  const handlers = props();
  const view = render(<FeedActionBar {...handlers} />);
  const heart = view.UNSAFE_getByType('HeartIcon' as any);
  expect(heart.parent?.props.style?.transform).toBeUndefined();
  fireEvent.press(view.getByLabelText(/Love.*hold to react/));
  expect(handlers.onReact).toHaveBeenCalledWith('love');
  view.unmount();
});

it('matches the filled heart to the outline inside the same post icon slot', () => {
  const view = render(<FeedActionBar {...props()} liked myReaction="love" />);
  const heart = view.UNSAFE_getByType('HeartIcon' as any);
  expect(heart.props.size).toBe(23.76);
  expect(heart.parent?.props.style.transform).toEqual([{ scale: 1.1 }]);
  view.unmount();
});

it('keeps every tap away from the card behind it, which would open the post', () => {
  const view = render(<FeedActionBar {...props()} />);
  const buttons = view.UNSAFE_getAllByType('NativeTapPressable' as any);
  // Share, comment, heart, save, info: each answers while the feed is still gliding.
  expect(buttons).toHaveLength(5);
  for (const button of buttons) {
    expect(button.parent?.props.onStartShouldSetResponder()).toBe(true);
    // Same reach as the button, or its edges would still open the post.
    expect(button.parent?.props.hitSlop).toEqual(button.props.hitSlop);
  }
});

describe('with the heart switched off (thumbs opt-out)', () => {
beforeEach(() => { mockPrefs.postHeart = false; });

it('preserves comment prefetch and opens the thread once after a tap', () => {
  const handlers = props();
  const view = render(<FeedActionBar {...handlers} />);
  const comments = view.getByLabelText('postInfo.comments, 2');
  fireEvent(comments, 'pressIn');
  expect(handlers.onCommentPressIn).toHaveBeenCalledTimes(1);
  expect(handlers.onComment).not.toHaveBeenCalled();
  fireEvent.press(comments);
  expect(handlers.onComment).toHaveBeenCalledTimes(1);
  expect(handlers.onLike).not.toHaveBeenCalled();
  view.unmount();
});

it('keeps holding for the reaction tray distinct from casting a reaction', () => {
  const handlers = props();
  const view = render(<FeedActionBar {...handlers} />);
  const like = view.getByLabelText(/Like.*hold to react, 3/);
  fireEvent(like, 'longPress');
  expect(handlers.onLike).not.toHaveBeenCalled();
  expect(handlers.onReact).not.toHaveBeenCalled();
  const tray = view.UNSAFE_getAllByType('ReactionPicker' as any).find(node => node.props.open);
  expect(tray).toBeDefined();
  fireEvent(tray!, 'select', 'love');
  expect(handlers.onReact).toHaveBeenCalledWith('love');
  expect(handlers.onLike).not.toHaveBeenCalled();
});

it('has no thumbs-down button — 👎 is the last pick in the like tray', () => {
  const handlers = props();
  const view = render(
    <FeedActionBar {...handlers} reactionCounts={{ like: 2, love: 1, dislike: 2 }} />,
  );
  expect(view.queryByLabelText(/Dislike/)).toBeNull();
  const icons = view.UNSAFE_getAllByType('Icon' as any).map(node => node.props.name);
  expect(icons).not.toContain('ThumbsDown');
  const trays = view.UNSAFE_getAllByType('ReactionPicker' as any);
  expect(trays).toHaveLength(1);
  fireEvent(view.getByLabelText(/Like.*hold to react, 3/), 'longPress');
  const tray = view.UNSAFE_getByType('ReactionPicker' as any);
  expect(tray.props.open).toBe(true);
  expect(tray.props.counts).toEqual({ like: 2, love: 1, dislike: 2 });
  fireEvent(tray, 'select', 'dislike');
  expect(handlers.onReact).toHaveBeenCalledWith('dislike');
});

it('shows 👎 and the dislike total when dislikes outnumber likes, and a tap still likes', () => {
  const handlers = props();
  const view = render(
    <FeedActionBar {...handlers} likeCount={3} dislikeCount={4} reactionCounts={{ like: 2, love: 1, dislike: 4 }} />,
  );
  const thumb = view.getByLabelText(/hold to react, 4/);
  fireEvent.press(thumb);
  expect(handlers.onLike).toHaveBeenCalled();
});

it('wears the viewer\'s 👎 on the thumbs-up, and a tap takes it back', () => {
  const handlers = props();
  const view = render(
    <FeedActionBar {...handlers} disliked myReaction="dislike" reactionCounts={{ like: 3, dislike: 1 }} />,
  );
  const thumb = view.getByLabelText(/Dislike: hold to change your reaction, 1/);
  expect(thumb.props.accessibilityState).toEqual({ selected: true });
  // Your own 👎 is the plain thumbs-down icon, nodding — not the emoji.
  expect(view.UNSAFE_queryAllByType('ReactionEmoji' as any)).toHaveLength(0);
  expect(view.UNSAFE_getAllByType('ThumbNod' as any)[0].props.down).toBe(true);
  fireEvent.press(thumb);
  expect(handlers.onLike).toHaveBeenCalledTimes(1);
});

it('shows the first dislike with no likes, then restores the like total when removed', () => {
  const handlers = props();
  const view = render(
    <FeedActionBar {...handlers} likeCount={0} dislikeCount={1} disliked myReaction="dislike" />,
  );
  expect(view.getByLabelText(/Dislike.*hold to change your reaction, 1/)).toBeTruthy();
  view.rerender(<FeedActionBar {...handlers} likeCount={0} dislikeCount={0} />);
  expect(view.getByLabelText(/Like.*hold to react, 0/)).toBeTruthy();
});

});

it('uses the preferred heart over the crowd reaction and undoes a previous like by its real key', () => {
  const handlers = props();
  mockPrefs.postHeart = true;
  try {
    const view = render(<FeedActionBar {...handlers} reactionCounts={{ hot: 8 }} />);
    const heart = () => view.UNSAFE_getByType('HeartIcon' as any);
    expect(heart().props.liked).toBe(false);
    fireEvent.press(view.getByLabelText(/Love.*hold to react, 3/));
    expect(handlers.onReact).toHaveBeenCalledWith('love');
    view.rerender(<FeedActionBar {...handlers} liked myReaction="like" />);
    expect(heart().props.liked).toBe(true);
    fireEvent.press(view.getByLabelText(/Like.*hold to change your reaction, 3/));
    expect(handlers.onReact).toHaveBeenLastCalledWith('like');
    view.unmount();
  } finally {
    mockPrefs.postHeart = true;
  }
});

it("puts the post's biggest gift in the diamond's place, and keeps the diamond when there is none", () => {
  mockTopGift.key = 'bouquet';
  const view = render(<FeedActionBar {...props()} tokenId={41} tipCount={26100} onTip={jest.fn()} />);
  expect(view.UNSAFE_getByType('TipGemIcon' as any).props.gift).toBe('bouquet');
  view.unmount();
  mockTopGift.key = undefined;
  const bare = render(<FeedActionBar {...props()} tokenId={42} onTip={jest.fn()} />);
  expect(bare.UNSAFE_queryByType('TipGemIcon' as any)).toBeNull();
  bare.unmount();
});
