import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..');
const readSource = (...path: string[]) => readFileSync(join(root, ...path), 'utf8');

/**
 * The iPhone room can use WebRTC or the AAC HLS ladder. Both playback
 * paths check access to the stream.
 */
describe('live viewer transport', () => {
  it('distinguishes confirmed HLS audio from a pending video track', () => {
    const core = readSource('components', 'VideoPlayerCore', 'index.tsx');
    expect(core).toContain('player.playing && !player.videoTrack && player.availableVideoTracks.length === 0');
    expect(core).toContain('player.audioTrack || player.availableAudioTracks.length > 0');
    expect(core).toContain('if (liveMode && videoTrack) setSoundOnlySource(null)');
    expect(core).toContain('!soundOnly && waitingForPlayback');
    expect(core).toContain("t('liveViewer.soundOnly'");
  });

  it('opens a WebRTC session only for a stream this viewer may watch', () => {
    const player = readSource('components', 'VideoPlayer', 'LiveStreamPlayer.tsx');

    expect(player).toContain('const whepLive = useWhepStream({');
    // Same three conditions the HLS URL is built under: playable, live, and
    // not a replay. A paywall that the transport can step around is not one.
    expect(player).toContain('enabled: !external && Platform.OS !== "android" && isPlayable && isLiveEffective && !isPlayingReplay && (!timeshifted || rejoining)');
  });

  it('keeps HLS as the fallback rather than replacing it', () => {
    const player = readSource('components', 'VideoPlayer', 'LiveStreamPlayer.tsx');

    // The ladder draws whenever WebRTC does not, and while WebRTC comes back.
    expect(player).toMatch(/whepLive\.stream && !rejoining \? null\s[\s\S]*?effectiveVideoUrl \? "video"/);
    expect(player).toContain('{surface === "video" ? videoArea :');
    expect(player).toMatch(/whepPictures\.map\(\(stream\) =>[\s\S]*?<LiveWebRtcView/);
  });

  it('latches failure so the picture cannot flap between transports', () => {
    const hook = readSource('hooks', 'useWhepStream.ts');

    expect(hook).toContain('setResult({ attempt, media: null })');
    expect(hook).toContain('const failed = result?.attempt === attempt && result.media === null');
  });

  it('mutes the remote track, since there is no element to mute', () => {
    const hook = readSource('hooks', 'useWhepStream.ts');

    expect(hook).toContain('track.enabled = !muted');
  });

  it('asks for nothing it could be denied — playback is receive-only', () => {
    const whep = readSource('libs', 'whep.ts');

    expect(whep).toContain("pc.addTransceiver('video', { direction: 'recvonly' })");
    expect(whep).toContain("pc.addTransceiver('audio', { direction: 'recvonly' })");
    // Receive-only means no getUserMedia, so a viewer is never prompted for a
    // camera or a microphone to watch a stream.
    expect(whep).not.toContain('getUserMedia');
  });
});

describe('live viewer transport handover', () => {
  it('does not repeat a live HLS timeline as a recorded file', () => {
    const area = readSource('components', 'VideoPlayer', 'VideoArea.tsx');
    const core = readSource('components', 'VideoPlayerCore', 'index.tsx');
    expect(area).toContain('liveMode={!!isLive}');
    expect(area).not.toContain('loop={!isLive}');
    expect(core).toContain('const isLooping = !liveMode && (loop ?? savedLooping);');
    expect(core).toContain('p.loop = !liveMode && (loop ?? getIsLooping());');
  });

  it('starts live playback after setup rather than during native player creation', () => {
    const core = readSource('components', 'VideoPlayerCore', 'index.tsx');
    const setup = core.slice(core.indexOf('const ownPlayer:'), core.indexOf('const player = sharedLivePlayer'));
    expect(setup).not.toMatch(/\.play\(/);
    expect(core).toMatch(/useEffect\(\(\) => \{\s+if \(autoplay && sourceUrl && !visualActivity\.isCallBusy\(\) && canStartVideo\(player\)\) \{\s+recovery\.start\(\)/);
  });

  it('preloads the shared iOS ladder without displaying it during a WebRTC attempt', () => {
    const player = readSource('components', 'VideoPlayer', 'LiveStreamPlayer.tsx');
    const hook = readSource('hooks', 'useWhepStream.ts');

    expect(player).toContain('isSharedLivePlayerPlaying(iosLiveUrl)');
    expect(player).toContain('((!keepSharedHls && !(restoredMiniPlaying && restoredFromMini?.url === effectiveVideoUrl)) || hlsFailedHere)');
    expect(player).toContain('(whepLive.pending || (whepLive.stream && !whepLive.hasPicture) || warmHls) ? iosLiveUrl : null');
    expect(player).toContain('whepLive.pending && !rejoining && !isPausedEffective ? "poster"');
    expect(player).toContain('useSharedLivePlayer(!isPausedEffective && !refreshingPlayback');
    expect(player).toContain('paused: isPausedEffective || refreshingPlayback');
    expect(player).toContain('suppressLoadingFeedback={isPausedEffective || refreshingPlayback}');
    expect(hook).toContain('pending: !!endpoint && !media && !failed');
  });

  it('moves an iPhone to WebRTC once the HLS player fails to load the live', () => {
    const player = readSource('components', 'VideoPlayer', 'LiveStreamPlayer.tsx');
    const core = readSource('components', 'VideoPlayerCore', 'index.tsx');

    expect(player).toContain('onPlaybackTrouble={isPlayingReplay ? undefined : onHlsTrouble}');
    expect(player).toContain('const hlsFailedHere = !!iosLiveUrl && hlsTroubleUrl === iosLiveUrl');
    expect(core).toContain("if (playbackPhase === 'retrying' || playbackPhase === 'failed') troubleRef.current?.();");
  });

  it('never leaves a Livepeer stream or a replay waiting on a session it will not open', () => {
    const hook = readSource('hooks', 'useWhepStream.ts');

    // pending is derived from the endpoint, which is null for anything without
    // a WHEP route — so those fall straight through to HLS.
    expect(hook).toContain('const endpoint = enabled && !silentBefore ? whepEndpointFor(stream) : null');
  });
});

describe('live viewer silent WebRTC', () => {
  const hook = readSource('hooks', 'useWhepStream.ts');

  it('waits for a real picture, not just a connection, before keeping WebRTC', () => {
    // Only a picture stops the start timeout; a connection does not.
    expect(hook).toContain('if (cancelled || pictured) return;');
    expect(hook).toContain('pictureRef.current?.attempt === attempt && isRealPicture(size)');
    expect(hook).toContain('rememberWhepSilent(playbackId);');
  });

  it('gives a connection that never comes up two seconds, then skips WebRTC on this network', () => {
    expect(hook).toContain('const CONNECT_TIMEOUT_MS = 2000;');
    expect(hook).toContain('if (cancelled || connected || pictured) return;');
    expect(hook).toContain('rememberWebRtcBlocked();');
    expect(hook).toContain('whepRecentlySilent(playbackId) || webRtcRecentlyBlocked()');
  });

  it('sends the offer on the first candidate instead of waiting for every STUN answer', () => {
    const whep = readSource('libs', 'whep.ts');
    expect(whep).toContain("pc.addEventListener?.('icecandidate', onCandidate);");
    expect(whep).toContain('throw new WhepRefusedError(response.status)');
  });

  it('gives a locked live its panel, over the taps of the picture', () => {
    const player = readSource('components', 'VideoPlayer', 'LiveStreamPlayer.tsx');
    // A locked stream has no URL, so asking for one left the room black.
    expect(player).toContain('(isPlayable ? isLiveEffective && !isSignedIn && !!effectiveVideoUrl : isLiveEffective || isPlayingReplay)');
    const taps = player.indexOf('<GestureDetector gesture={pictureGesture}>');
    const panel = player.indexOf('{gated ? <View pointerEvents="box-none"');
    expect(taps).toBeGreaterThan(-1);
    expect(panel).toBeGreaterThan(taps);
    expect(readSource('components', 'VideoPlayer', 'VideoArea.tsx')).not.toMatch(/<View className=\{gate/);
  });
});
