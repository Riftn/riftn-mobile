jest.mock('../../services/supabase', () => ({ supabase: { channel: jest.fn(), removeChannel: jest.fn(), functions: { invoke: jest.fn() } } }));
jest.mock('../../libs/auth.utils', () => ({ getAuthToken: jest.fn() }));
jest.mock('react-native-agora', () => ({ RawAudioFrameOpModeType: { RawAudioFrameOpModeReadOnly: 0 } }));

import { createLineBuilder, linesToSpeak, voiceLevel } from '../../hooks/useStageCaptionPublisher';
import { countReaders, joinCaptionChannel } from '../../libs/stage-caption-channel';
import { supabase } from '../../services/supabase';

const result = (transcript: string, is_final = false, speech_final = false) =>
  ({ type: 'Results', is_final, speech_final, channel: { alternatives: [{ transcript }] } });

describe('subtitles from a speaker on the phone', () => {
  it('tells talking from a quiet room', () => {
    const quiet = new Int16Array(1024).fill(60);
    const loud = new Int16Array(1024).map((_, i) => (i % 8 < 4 ? 4000 : -4000));
    expect(voiceLevel(new Uint8Array(quiet.buffer))).toBeLessThan(0.012);
    expect(voiceLevel(new Uint8Array(loud.buffer))).toBeGreaterThan(0.1);
    expect(voiceLevel(new Uint8Array(0))).toBe(0);
  });

  it('keeps one line while it is spoken and starts a new one after a pause', () => {
    let clock = 1000;
    const out: [string, string, boolean][] = [];
    const lines = createLineBuilder((id, text, final) => out.push([id, text, final]), () => clock);
    lines.push(result('welcome'));
    clock += 400;
    lines.push(result('welcome to the', true));
    clock += 400;
    lines.push(result('town hall', true));
    lines.push(result('', true, true));
    clock += 400;
    lines.push(result('next'));
    expect(out.map(([, text, final]) => [text, final])).toEqual([
      ['welcome', false], ['welcome to the', false], ['welcome to the town hall', false], ['welcome to the town hall', true], ['next', false],
    ]);
    expect(new Set(out.slice(0, 4).map(([id]) => id)).size).toBe(1);
    expect(out[4][0]).not.toBe(out[0][0]);
  });

  it('counts only other readers, and the languages they picked', () => {
    expect(countReaders({ me: [{ lang: 'es' }], a: [{ lang: 'tr' }], b: [{ lang: 'source' }], c: [{}] }, 'me'))
      .toEqual({ languages: ['es', 'tr'], others: 2, paid: {} });
  });

  it('speaks a line only in the languages somebody is paying to hear', () => {
    const { paid } = countReaders({ a: [{ lang: 'tr', dub: 'pass' }], b: [{ lang: 'es' }], c: [{ lang: 'fr', dub: 'other' }] }, 'me');
    expect(paid).toEqual({ tr: 'pass', fr: 'other' });
    expect(linesToSpeak({ tr: 'Merhaba', es: 'Hola' }, paid)).toEqual([{ lang: 'tr', text: 'Merhaba', token: 'pass' }]);
    expect(linesToSpeak({ es: 'Hola' }, {})).toEqual([]);
  });

  it('shares one channel and closes it with the last one out', () => {
    const channel: any = { on: () => channel, subscribe: () => channel, send: jest.fn(async () => 'ok'), track: jest.fn(async () => 'ok'), untrack: jest.fn(async () => 'ok'), presenceState: () => ({}) };
    (supabase.channel as jest.Mock).mockReturnValue(channel);
    const seen: string[] = [];
    const reader = joinCaptionChannel('s1', { onCaption: (p) => seen.push(p.text) });
    const speaker = joinCaptionChannel('s1', {});
    expect(supabase.channel).toHaveBeenCalledTimes(1);
    // The speaker reads their own line: a broadcast never comes back.
    speaker.send('caption', { text: 'hello' });
    expect(seen).toEqual(['hello']);
    reader.leave();
    expect(supabase.removeChannel).not.toHaveBeenCalled();
    speaker.leave();
    speaker.leave();
    expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
  });
});
