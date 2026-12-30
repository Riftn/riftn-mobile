import React from 'react';
import { Share } from 'react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render } from '@testing-library/react-native';
import ShareSheet from '../../components/Home/ShareSheet';
import RepostShareSheet, { shareTargetUrl } from '../../components/Home/RepostShareSheet';
import CommentsSheetHead from '../../components/Comments/CommentsSheetHead';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  View: 'View', Pressable: 'Pressable', TouchableOpacity: 'TouchableOpacity', Text: 'Text',
  StyleSheet: { create: (s: unknown) => s, flatten: (style: unknown) => style, hairlineWidth: 1 },
  Linking: { openURL: jest.fn(() => Promise.resolve()) },
  Share: { sharedAction: 'sharedAction', share: jest.fn().mockResolvedValue({ action: 'dismissedAction' }) },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string; [name: string]: unknown }) => (options?.defaultValue ?? key).replace(/{{(\w+)}}/g, (token, name) => String(options?.[name] ?? token)) }) }));
jest.mock('../../components/Stories/MomentIcons', () => ({ MomentAdd: 'MomentAdd' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/GlassModal', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('../../components/Home/ReactionPicker', () => 'ReactionPicker');
jest.mock('../../components/Home/ReactionEmoji', () => ({ ReactionEmoji: 'ReactionEmoji' }));
jest.mock('../../components/Home/TipGemIcon', () => ({ TipGemIcon: () => null }));
jest.mock('../../components/Home/CommentedIcon', () => ({ CommentedIcon: () => null }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ skin: null, isMinimal: false }) }));
jest.mock('../../libs/haptics', () => ({ haptic: { tap: jest.fn(), press: jest.fn() } }));
jest.mock('../../libs/reaction-tip', () => ({ maybeShowReactionTip: jest.fn(), markReactionTipSeen: jest.fn() }));
jest.mock('../../hooks/useViewerTippedPost', () => ({ useViewerTippedPost: () => false }));
jest.mock('../../services/post-stats.service', () => ({ reportPostEvent: jest.fn() }));

const readSource = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');

describe('post page action bar', () => {
  it('is the feed row, not the boxed tiles', () => {
    const card = readSource('components/Home/FeedCard.tsx');
    const stage = card.slice(card.indexOf('if (stage) {'), card.indexOf('if (cinematicFeed) {'));
    expect(stage).toContain('<FeedActionBar');
    expect(stage).toContain('onShare={handleOpenRepostSheet}');
    expect(card).not.toContain('PostStageActionBar');
  });
});

describe('repost and share sheet', () => {
  function sheetProps() {
    return {
      visible: true, onClose: jest.fn(), isReposted: false,
      onRepost: jest.fn(), onUndoRepost: jest.fn(), onQuote: jest.fn(), onCopyLink: jest.fn(),
      shareUrl: 'https://dehub.io/app/post/1', shareText: 'Sunset',
      quoteCount: 12, repostCount: 34, onViewQuotes: jest.fn(), onViewReposts: jest.fn(),
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it('offers repost, quote, the share targets and both lists with their counts', () => {
    const p = sheetProps();
    const view = render(<RepostShareSheet {...p} />);
    expect(view.getByText('feedCard.repostAndShare')).toBeTruthy();
    expect(view.getByLabelText('feedCard.repost')).toBeTruthy();
    expect(view.getByLabelText('transcript.quote')).toBeTruthy();
    for (const label of ['postOptions.copyLink', 'X', 'careers.telegram', 'feedCard.shareTo']) {
      expect(view.getByLabelText(label)).toBeTruthy();
    }
    fireEvent.press(view.getByLabelText('feedCard.viewQuotes, 12'));
    fireEvent.press(view.getByLabelText('feedCard.viewReposts, 34'));
    jest.runAllTimers();
    expect(p.onViewQuotes).toHaveBeenCalledTimes(1);
    expect(p.onViewReposts).toHaveBeenCalledTimes(1);
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });

  it.each(['feed', 'post'])('shares the link from the %s menu after closing it', (menu) => {
    const p = sheetProps();
    const view = render(menu === 'feed' ? <ShareSheet {...p} /> : <RepostShareSheet {...p} />);
    expect(view.queryByText('WhatsApp')).toBeNull();
    expect(view.queryByText('feedCard.moreShare')).toBeNull();
    expect(view.queryByText('communities.shareLink')).toBeNull();
    fireEvent.press(view.getByText('feedCard.shareTo'));
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(Share.share).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(Share.share).toHaveBeenCalledWith({
      message: menu === 'feed' ? p.shareUrl : `${p.shareText}\n${p.shareUrl}`,
      url: p.shareUrl,
    });
  });

  it('turns repost into undo once reposted', () => {
    const p = { ...sheetProps(), isReposted: true };
    const view = render(<RepostShareSheet {...p} />);
    fireEvent.press(view.getByLabelText('feedCard.undoRepost'));
    expect(p.onUndoRepost).toHaveBeenCalledTimes(1);
    expect(p.onRepost).not.toHaveBeenCalled();
  });

  it('builds share links that carry the post url', () => {
    const url = 'https://dehub.io/app/post/1';
    expect(shareTargetUrl('x', url)).toBe('https://x.com/intent/post?url=https%3A%2F%2Fdehub.io%2Fapp%2Fpost%2F1');
    expect(shareTargetUrl('telegram', url, 'Hi')).toContain('t.me/share/url?url=https%3A%2F%2Fdehub.io');
  });
});

describe('post page on phones', () => {
  const detail = readSource('screens/FeedDetailScreen.tsx');
  const navigator = readSource('navigation/AppNavigator.tsx');
  const card = readSource('components/Home/FeedCard.tsx');

  it('leaves comments and the typing box to the drawer, and shows no bottom nav', () => {
    // The post page is a root stack screen, outside the tab navigator, and
    // mounts no stand-in tab bar of its own. Comments laid on the page ran on
    // behind the docked box and the bar.
    const tabsStart = navigator.indexOf('BottomTabNavigator');
    expect(navigator).toContain('name={ScreenNames.FeedDetail}');
    expect(detail).not.toMatch(/StandaloneTabBar|FloatingBottomTabBar/);
    expect(tabsStart).toBeGreaterThan(-1);
    expect(detail).toContain('data={NO_ROWS}');
    expect(detail).not.toContain('<CommentComposer');
    expect(detail).toContain('<PostCommentsPeek count={displayCommentCount} first={peekComment} onOpen={readComments} />');
  });

  it('opens the drawer on the comment a notification points at, once', () => {
    expect(detail).toContain('if (!arrivalReady || !focusCommentId || arrivedRef.current === focusCommentId) return;');
    expect(detail).toContain('if (!onAuthorPart) setCommentSheet({ highlight: focusCommentId });');
    expect(detail).toContain('highlightCommentId={commentSheet.highlight}');
  });

  it('pins a mini player, not the tab strip', () => {
    // Tablets too: one post page, its comments always in the drawer.
    expect(detail).not.toMatch(/CommentTabRow|pinTabs/);
    expect(detail).toContain('<PostStageMiniPlayer');
  });

  it('leaves the feed card untouched outside the post page', () => {
    expect(card).toContain('const stage = stageProp && (immersive || flat);');
    expect(card).toContain('if (stage) {');
    expect(card).toContain('<FeedActionBar');
  });

  it('keeps image controls below the photo', () => {
    expect(card).toContain('!postVideo && !postImage && <PostStageChrome overMedia');
    expect(card).toContain('openOptions: handleOpenOptions');
    expect(card).toContain('onMore={handleOpenOptions}');
    expect(detail).not.toContain('onMore={stageMedia.openOptions}');
    expect(detail).toContain('<FrostedContent>');
    expect(detail).not.toContain('backgroundColor: stagePage');
    expect(detail).not.toContain('backgroundColor: Platform.OS === "android" ? stageSurface');
  });

  it('keeps options beside Follow', () => {
    const creator = readSource('components/Home/PostStage.tsx').split('export const PostStageCreator')[1];
    expect(creator.indexOf('icon="Ellipsis"')).toBeGreaterThan(creator.indexOf('onPress={onFollow}'));
  });
});

describe('top of the comments drawer', () => {
  const head = (over: object = {}) => {
    const p = { tab: 'comments' as const, onTab: jest.fn(), count: 1234, sort: 'recent' as const, onSortChange: jest.fn(), searchOpen: false, query: '', onQueryChange: jest.fn(), onToggleSearch: jest.fn(), ...over };
    return { p, view: render(<CommentsSheetHead {...p} />) };
  };
  const icons = (view: ReturnType<typeof render>) => view.UNSAFE_getAllByType('Icon' as any).map((node) => node.props.name);

  it('says how many and carries quotes, reposts, search and the order', () => {
    const { p, view } = head();
    expect(view.getByText(/1\.2K/)).toBeTruthy();
    expect(icons(view)).toEqual(['Quote', 'Repeat2', 'Search', 'ListFilter']);
    fireEvent.press(view.getByLabelText('comments.sortedByRecent'));
    expect(p.onSortChange).toHaveBeenCalledWith('oldest');
    fireEvent.press(view.getByLabelText('comments.tabQuotes'));
    expect(p.onTab).toHaveBeenCalledWith('quotes');
  });

  it('says no zero, and has a way back from quotes', () => {
    expect(head({ count: 0 }).view.queryByText(/0/)).toBeNull();
    const { p, view } = head({ tab: 'quotes' });
    expect(icons(view)).toEqual(['ChevronLeft']);
    fireEvent.press(view.getByLabelText('common.goBack'));
    expect(p.onTab).toHaveBeenCalledWith('comments');
  });

  it('closes from the head only beside a playing Short', () => {
    expect(head().view.queryByLabelText('comments.closeComments')).toBeNull();
    const { p, view } = head({ onClose: jest.fn() });
    fireEvent.press(view.getByLabelText('comments.closeComments'));
    expect((p as unknown as { onClose: jest.Mock }).onClose).toHaveBeenCalled();
  });
});
