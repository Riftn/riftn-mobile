import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Shorts audio ownership', () => {
  const source = readFileSync(
    resolve(__dirname, '../../screens/ShortsViewerScreen.tsx'),
    'utf8',
  );

  it('gives the active short’s player to the subtitle and dub controls', () => {
    expect(source).toMatch(/hasPlaybackRow && isActive && ownsVideo[^<]+<ShortSubtitles[^>]*player=\{player\}/);
  });

  it('keeps the timeline off released players when a swipe recycles a short', () => {
    expect(source).toContain('const getClipDuration = useCallback(() => durationRef.current, []);');
    expect(source).toContain('duration={getClipDuration()}');
    expect(source).toContain('getDuration={getClipDuration}');
    expect(source).toContain('try { total = player.duration; } catch { return; }');
    expect(source).not.toContain('durationRef.current || player.duration');
  });

  it('uses one stable stop callback for both focus managers', () => {
    expect(source).toContain('requestFeedVideoFocus(stopPlayback);');
    expect(source).toContain('requestAudioFocus(stopPlayback);');
    expect(source).toContain('releaseFeedVideoFocus(stopPlayback);');
    expect(source).toContain('releaseAudioFocus(stopPlayback);');
  });

  it('rejects native playback events after a short becomes inactive', () => {
    expect(source).toContain('if (playing && ((!isActiveRef.current && !peekingRef.current && !isPictureInPicturePlayer(player)) || !canStartVideo(player)))');
    expect(source).toContain('if ((!isActiveRef.current && !isPictureInPicturePlayer(player)) || !canStartVideo(player))');
    expect(source).toMatch(/return \(\) => \{[\s\S]{0,200}?stopPlayback\(\);\s*releaseFeedVideoFocus/);
  });

  it('lets only the drag peek play ahead, and keeps it playing as it becomes active', () => {
    // The cleanup skips its pause only on the way from inactive to active.
    expect(source).toContain('if (!isActive && peekingRef.current) return;');
    // Only a loaded player is started early, silently.
    expect(source).toContain('if (player.status !== "readyToPlay" || player.playing) return;');
    expect(source).toContain('setPlayerProp(player, "muted", true);');
    // The sound belongs to the active cell until the page is committed.
    const drag = source.slice(source.indexOf('const updatePeek ='), source.indexOf('const commitPage ='));
    expect(drag).toContain('peekHandles.get(key)?.start()');
    expect(drag).not.toMatch(/silence|hear\(|muted/);
    expect(source).toContain('if (!ownsVideo || !isActive) return;');
    expect(source).not.toMatch(/onFirstFrameRender=.*recovery\.progress/);
    expect(source).toContain('setPlayerProp(player, "muted", isMutedRef.current);');
  });

  it('never takes the sound session itself: it follows the sound (backgroundVideoAudio), so a muted viewer keeps other apps playing', () => {
    expect(source).not.toMatch(/configureForBackgroundPlayback\(\)/);
    const item = source.slice(source.indexOf('const ShortItem = React.memo'), source.indexOf('const ShortsViewerScreen ='));
    expect(item).not.toContain('configureForBackgroundPlayback');
    expect(item).not.toContain('releaseBackgroundPlayback');
  });
});
