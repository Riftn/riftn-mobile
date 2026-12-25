import { withStereoOpus } from '../../libs/whep';

jest.mock('react-native-webrtc', () => ({ MediaStream: jest.fn(), RTCPeerConnection: jest.fn() }));

const offer = [
  'v=0',
  'm=audio 9 UDP/TLS/RTP/SAVPF 111 63',
  'a=rtpmap:111 opus/48000/2',
  'a=fmtp:111 minptime=10;useinbandfec=1',
  'a=rtpmap:63 red/48000/2',
  'a=fmtp:63 111/111',
  '',
].join('\r\n');

it('asks for stereo Opus without touching other codecs', () => {
  const out = withStereoOpus(offer);
  expect(out).toContain('a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;maxplaybackrate=48000\r\n');
  expect(out).toContain('a=fmtp:63 111/111\r\n');
});

it('keeps a value the server already set and leaves SDP without Opus alone', () => {
  const answer = 'm=audio 9 UDP/TLS/RTP/SAVPF 111\na=rtpmap:111 opus/48000/2\na=fmtp:111 stereo=0\n';
  expect(withStereoOpus(answer)).toContain('a=fmtp:111 stereo=0;sprop-stereo=1;maxplaybackrate=48000\n');
  expect(withStereoOpus('m=video 9 UDP/TLS/RTP/SAVPF 96\n')).toBe('m=video 9 UDP/TLS/RTP/SAVPF 96\n');
});
