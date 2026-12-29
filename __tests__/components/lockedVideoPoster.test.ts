import { readFileSync } from 'fs';
import { join } from 'path';

const home = join(__dirname, '../../components/Home');
const player = readFileSync(join(home, 'FeedVideoPlayer.tsx'), 'utf8');
const shared = player.indexOf('const FeedVideoPoster:');
const posters = [player.slice(0, shared), player.slice(shared)];

describe('paid video posters', () => {
  it.each(['detail', 'shared'])('keeps blur and recycling tied to the PPV lock on the %s poster', surface => {
    const source = posters[surface === 'detail' ? 0 : 1];
    const poster = source.match(/<SmartImage\s+source=\{\{ uri: thumbnail \}\}[\s\S]*?\/>/)?.[0];
    expect(poster).toContain('blurRadius={isPPVLocked ? 20 : undefined}');
    expect(poster).toContain('recyclingKey={isPPVLocked ? `locked:${thumbnail}` : thumbnail}');
    expect(poster).toContain('transition={0}');
  });

  it('passes the lock to the shared poster and keeps the watermark over both PPV gates', () => {
    expect(player).toMatch(/<FeedVideoPoster\s+isPPVLocked=\{props\.isPPVLocked\}/);
    expect(player).toContain('{(isPPVLocked || isHoldingsLocked || isSubLocked) && <GateWatermarks />}');
    const overlay = readFileSync(join(home, 'FeedGatePreview.tsx'), 'utf8');
    expect(overlay).toContain('RIFTN');
    expect(overlay).toContain('pointerEvents="none"');
  });
});

describe('a clip that has ended', () => {
  it('uncovers the poster behind it, in the feed just before the file runs out', () => {
    expect(player).toContain('const ended = atEnd && !!thumbnail;');
    expect(player).toContain('clipEndCover(player, setAtEnd, () => ownsPlayerRef.current() && !postPageRef.current)');
    expect(player).toContain('endCover.tick(ct);');
    expect(player).toContain('return () => { endCover.stop();');
    expect(player).toMatch(/const clipShowing = [^;]*&& !ended &&/);
    expect(player).toContain('opacity: clipShowing ? 1 : 0');
  });

  it('runs on into its own start in the full screen viewer on Android, and starts over when opened again', () => {
    const viewer = readFileSync(join(home, '../../screens/ShortsViewerScreen.tsx'), 'utf8');
    expect(viewer).toContain('player.loop = !!photoMedia || RUNS_ON || isLooping;');
    expect(viewer).toContain('return () => { try { player.loop = !!photoMedia || getIsLooping(); } catch {} };');
    expect(viewer).toContain('if (RUNS_ON) noteShortSeek();');
    // Its poster is there the moment the surface goes, on the way to the next one.
    expect(viewer).toContain('const posterUp = !firstFrameRendered || !viewMounted || (melts && !stillGone);');
    expect(viewer).toContain('{directSurface && !noVideo && thumbnail ? poster : null}');
    expect(viewer).toContain('player.currentTime >= player.duration - 0.15) player.currentTime = 0;');
  });
});
