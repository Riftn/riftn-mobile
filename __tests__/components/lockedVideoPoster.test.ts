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
