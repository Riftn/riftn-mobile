import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..');
const readSource = (...path: string[]) => readFileSync(join(root, ...path), 'utf8');

describe('video gesture wiring', () => {
  it('uses a native distance-limited tap recognizer inside the shorts pager', () => {
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');

    expect(viewer).toContain('Gesture.Tap()');
    expect(viewer).toContain('.maxDistance(MEDIA_TAP_SLOP_PX)');
    expect(viewer).toContain('Gesture.Race(makeEdgeBack(edgeBackMediaRef), minimizePan, dismissPan, restorePan, hold, tap)');
    expect(viewer).not.toContain('onPress={handleScreenPress}');
  });

  it('keeps the shorts video tap out of the top button strip while it shows', () => {
    // The video's Tap used to win taps on the edge of Back (RN hitSlop is
    // invisible to gesture-handler) and cancel the press: back only hid the buttons.
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');

    expect(viewer).toContain('const mediaHitSlop = { top: chromeLive ? -topChromeBand : 0 };');
    expect(viewer.match(/\.hitSlop\(mediaHitSlop\)/g)?.length).toBe(2);
  });

  it('lets shorts buttons take the first tap while the pager settles', () => {
    // A tap right after a swipe also reached the settling pager, which took it
    // to stop the glide and cancelled the button's press.
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');
    const chrome = readSource('components', 'common', 'ViewerChrome.tsx');

    expect(chrome).toContain('export const ChromeTouchTarget');
    expect(viewer.match(/<ChromeTouchTarget>/g)?.length).toBeGreaterThanOrEqual(5);
    expect(viewer).toContain('if (pagerGesture) tap.simultaneousWithExternalGesture(pagerGesture);');
    expect(viewer.match(/pagerGesture=\{pagerGesture\}/g)?.length).toBeGreaterThanOrEqual(5);
  });

  it('keeps auto-faded shorts buttons tappable', () => {
    // A tap on a faded Back used to only bring the chrome back: two taps.
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');

    expect(viewer).toContain('const chromeLive = !showComments && !overlaysHidden;');
    expect(viewer.match(/pointerEvents=\{chromeLive \? "box-none" : "none"\}/g)?.length).toBe(2);
  });

  it('leaves shorts on a sideways drag right from anywhere on the clip', () => {
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');

    expect(viewer).not.toContain('EDGE_BACK_ZONE');
    expect(viewer).toContain('.activeOffsetX(EDGE_BACK_CLAIM)');
    expect(viewer).toContain('.failOffsetY([-EDGE_BACK_FAIL_Y, EDGE_BACK_FAIL_Y])');
    expect(viewer).toContain('Gesture.Race(makeEdgeBack(edgeBackStackRef), hidePan)');
  });

  it('lets a drag that starts on the scrubber seek instead of going back', () => {
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');

    expect(viewer).toContain('.withRef(ref)');
    expect(viewer).toContain('const scrubBlocks = useMemo(() => [pagerGesture, edgeBackMediaRef, edgeBackStackRef], [pagerGesture]);');
  });

  it('keeps the feed timeline outside the play-pause press target', () => {
    const player = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    const interaction = player.indexOf('{!hideControls && !isContentGated && !isProcessing && !isFailed && (');
    const videoPressClose = player.indexOf('/>', player.indexOf('<Pressable {...mediaTap}', interaction));
    const controls = player.indexOf('<VideoScrubZone', interaction);

    expect(interaction).toBeGreaterThan(-1);
    expect(videoPressClose).toBeGreaterThan(interaction);
    expect(controls).toBeGreaterThan(videoPressClose);
  });

  it('scrubs the feed timeline with a gesture that can outrank the pager', () => {
    const player = readSource('components', 'Home', 'FeedVideoPlayer.tsx');

    // A PanResponder here loses to the Home pager's gesture-handler pan: the
    // page turned sideways instead of the video seeking.
    expect(player).toContain('useScrubGesture({');
    expect(player).toContain('<VideoScrubZone');
    expect(player).not.toContain('seekPanResponder');
    const zone = readSource('components', 'Home', 'VideoScrubZone.tsx');
    expect(zone).toContain('useScrubGesture({');
    expect(zone).toContain('tapEnabled: false');
    expect(zone).toMatch(/zone:\s*\{[^}]*height: SCRUB_HIT_HEIGHT/);
  });

  it('gives the shorts viewer a draggable timeline that outranks its pager', () => {
    const viewer = readSource('screens', 'ShortsViewerScreen.tsx');

    expect(viewer).toContain('useScrubGesture({');
    expect(viewer).toContain('blocks: scrubBlocks');
    expect(viewer).toContain('<GestureDetector gesture={scrubGesture}>');
    // Only the short being watched runs a time-update clock.
    expect(viewer).toContain('player.timeUpdateEventInterval = 0.25;');
    expect(viewer).toContain('player.timeUpdateEventInterval = 0;');
  });

  it('keeps every in-feed scrubber on a pager-blocking gesture', () => {
    const scrub = readSource('hooks', 'useScrubGesture.ts');
    const audio = readSource('components', 'Home', 'AudioPostPlayer.tsx');

    expect(scrub).toContain('pan.blocksExternalGesture(...blocked)');
    expect(scrub).toContain('tap.blocksExternalGesture(...blocked)');
    expect(audio).toContain('return useScrubGesture({');
    expect(audio).not.toContain('PanResponder.create(');
  });

  it('guards both loaded videos and posters against scroll travel', () => {
    const player = readSource('components', 'Home', 'FeedVideoPlayer.tsx');

    expect(player).toContain('const mediaTap = useTapOnlyPress(handleMediaSurfacePress, holdHandlers);');
    expect(player).toContain('const mediaTap = useTapOnlyPress(() => onPress());');
    expect(player.match(/<Pressable \{\.\.\.mediaTap\}/g)).toHaveLength(2);
  });

  it('plays 2x while a playing video is held, with the pill, in feed, post page and full screen', () => {
    const player = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    const fullscreen = readSource('screens', 'FullscreenVideoScreen.tsx');

    expect(player).toContain('onHold={holdSpeed.start} onHoldEnd={holdSpeed.end}');
    expect(player).toContain('<HoldSpeedPill visible={holdSpeed.held}');
    expect(fullscreen).toContain('onLongPress={() => { holdSpeed.start(); }} onPressOut={holdSpeed.end}');
    expect(fullscreen).toContain('onPress={handleCycleSpeed}');
  });

  it('wires the double tap reaction and triple Love through the feed video player', () => {
    const player = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    const card = readSource('components', 'Home', 'FeedCard.tsx');

    expect(player).toContain('const reaction = doubleTapReaction();');
    expect(player).toContain('showTapReactionAnimation(reaction, locationX, locationY, pageX, pageY);');
    expect(player).toContain('showTapReactionAnimation("love", locationX, locationY, pageX, pageY);');
    expect(player).toContain('onTapReaction(reaction);');
    expect(player).toContain('onTapReaction("love");');
    expect(card).toContain('onTapReaction={handleVideoTapReaction}');
  });

  it('keeps video views out of native focus decoration', () => {
    const feedPlayer = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    const corePlayer = readSource('components', 'VideoPlayerCore', 'index.tsx');

    expect(feedPlayer).toContain('focusable={false}');
    expect(corePlayer).toContain('focusable={false}');
  });
});
